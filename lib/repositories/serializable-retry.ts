/**
 * Retry a `Serializable` transaction that lost a serialization conflict (#1949).
 *
 * Under `Serializable`, Postgres aborts one of two transactions whose reads and writes overlap
 * (SQLSTATE `40001`). Prisma reports that as `P2034` ("Transaction failed due to a write conflict
 * or a deadlock. Please retry your transaction"). The standard answer is to run the whole
 * transaction again: the aborted attempt was rolled back completely, so a fresh attempt starts
 * from a clean state.
 *
 * `placeOrder` is the reason this exists. Two shoppers checking out at the same moment on one cell
 * database collided, and the loser's server action threw, leaving them on a blank page.
 *
 * Both adapters' codes are accepted, as CLAUDE.md requires: `getPrismaWs()` (`PrismaNeon`) and
 * `getPrisma()` (`PrismaNeonHttp`) can report the same Postgres error under different `.code`
 * values. `scripts/verify-serializable-retry.ts` proves which code the WebSocket adapter really
 * raises. `lib/repositories/auth-rate-limit.ts` has the same check, inline, for its own transaction.
 *
 * Takes nothing from the request: the caller passes the function that opens its own transaction
 * on its own client.
 */

export const MAX_ATTEMPTS = 3;

/** The pause before attempt 2 and attempt 3, in milliseconds: [minimum, maximum). */
const PAUSE_MS: readonly (readonly [number, number])[] = [
  [50, 150],
  [100, 300],
];

export class SerializationRetryExhausted extends Error {
  constructor(
    readonly label: string,
    readonly lastError: unknown,
  ) {
    super(`${label}: still conflicting after ${MAX_ATTEMPTS} attempts`);
    this.name = "SerializationRetryExhausted";
  }
}

/**
 * The codes an error carries: `code`, then `cause.originalCode` (#1958). A conflict Postgres raises
 * at COMMIT reaches the caller as the adapter's raw `DriverAdapterError`, which has no `code` and
 * keeps the SQLSTATE in `cause.originalCode`; a conflict at a statement is mapped to `P2034`.
 */
export function errorCodes(error: unknown): string[] {
  if (typeof error !== "object" || error === null) return [];
  const codes: string[] = [];
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string") codes.push(code);
  const cause = (error as { cause?: unknown }).cause;
  if (typeof cause === "object" && cause !== null) {
    const originalCode = (cause as { originalCode?: unknown }).originalCode;
    if (typeof originalCode === "string") codes.push(originalCode);
  }
  return codes;
}

/** True for a serialization conflict from either adapter, at a statement or at COMMIT, and nothing else. */
export function isSerializationConflict(error: unknown): boolean {
  return errorCodes(error).some((code) => code === "P2034" || code === "40001");
}

export type RetryOptions = {
  /** Names the transaction in the log lines, e.g. `"placeOrder"`. Never buyer data. */
  label: string;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  warn?: (line: string) => void;
};

/**
 * Pause length before `attempt` (2 or 3), drawn uniformly from that attempt's range.
 * Exported for the tests that pin the bounds.
 */
export function pauseBefore(attempt: number, random: () => number = Math.random): number {
  const [min, max] = PAUSE_MS[attempt - 2];
  return min + Math.floor(random() * (max - min));
}

/**
 * The client form, for code that already calls `prisma.$transaction(fn, options)`: the returned
 * object's `$transaction` runs that same call through `runSerializableWithRetry`. When every
 * attempt conflicts it throws whatever `onExhausted` returns, so a caller can give the user its own
 * error. The call site keeps its shape, and only the receiver changes.
 */
export function withSerializableRetry<C extends { $transaction: (...args: never[]) => unknown }>(
  client: C,
  options: RetryOptions & { onExhausted?: (error: SerializationRetryExhausted) => Error },
): Pick<C, "$transaction"> {
  const $transaction = (...args: Parameters<C["$transaction"]>) =>
    runSerializableWithRetry(
      // Explicitly ON the client: PrismaClient's `$transaction` is a method that reads `this`.
      // (The earlier parenthesised call kept `this` too; this form just can't lose it in a refactor.)
      () => (client.$transaction as (...a: unknown[]) => Promise<unknown>).apply(client, args),
      options,
    ).catch((error: unknown) => {
      if (error instanceof SerializationRetryExhausted && options.onExhausted)
        throw options.onExhausted(error);
      throw error;
    });
  return { $transaction: $transaction as unknown as C["$transaction"] };
}

export async function runSerializableWithRetry<T>(
  transaction: () => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = options.random ?? Math.random;
  const warn = options.warn ?? ((line: string) => console.warn(line));

  for (let attempt = 1; ; attempt++) {
    try {
      return await transaction();
    } catch (error) {
      if (!isSerializationConflict(error)) throw error;
      if (attempt >= MAX_ATTEMPTS) {
        warn(
          `[serializable-retry] ${options.label}: attempt ${attempt} of ${MAX_ATTEMPTS} conflicted; giving up`,
        );
        throw new SerializationRetryExhausted(options.label, error);
      }
      const pause = pauseBefore(attempt + 1, random);
      warn(
        `[serializable-retry] ${options.label}: attempt ${attempt} of ${MAX_ATTEMPTS} conflicted; retrying in ${pause}ms`,
      );
      await sleep(pause);
    }
  }
}
