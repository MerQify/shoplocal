/**
 * Creates or reconciles the staging regression suite's accounts (#440, R6).
 *
 *   npx tsx scripts/e2e-accounts.ts add --db-env DIRECT_URL      # shared cell (Aheed + SriMart)
 *   npx tsx scripts/e2e-accounts.ts add --db-env AFC_DIRECT_URL  # Aheed Food Centre cell
 *
 * Idempotent: a missing account is signed up, and every account has its name, platform role,
 * `emailVerified` and STAFF membership reconciled. It reuses `scripts/demo-accounts.ts` for that,
 * the same email-free Better Auth instance (`demoAuthOptions`), so no verification email is ever
 * sent. Only `scripts/lib/e2e-roster.ts` addresses are passed in, so no demo account is read or
 * written.
 *
 * The database guard (`scripts/lib/e2e-db-guard.ts`) and the password check both run BEFORE any
 * Prisma or Better Auth module is loaded. A refusal therefore constructs nothing. The URL is taken
 * from the named variable only, never from `.env`.
 */
import { pathToFileURL } from "node:url";
import { resolveGuardedDatabase } from "./lib/e2e-db-guard";
import { e2eAccountsFor } from "./lib/e2e-roster";

/** The password every e2e account signs in with. Throws, naming the variable, when unusable. */
export function e2ePassword(env: Record<string, string | undefined>): string {
  const password = env.E2E_ACCOUNT_PASSWORD ?? "";
  if (password.length < 8) {
    throw new Error(
      "E2E_ACCOUNT_PASSWORD is empty or shorter than 8 characters. Nothing was written.",
    );
  }
  return password;
}

async function main(): Promise<void> {
  if (process.argv[2] !== "add") {
    throw new Error(
      "usage: npx tsx scripts/e2e-accounts.ts add --db-env <DIRECT_URL|AFC_DIRECT_URL>",
    );
  }
  const password = e2ePassword(process.env);
  const { dbEnv, url, host } = resolveGuardedDatabase(process.argv, process.env, process.cwd());
  console.log(`e2e-accounts add -> ${dbEnv} (${host})`);

  const [{ PrismaClient }, { PrismaNeon }, { betterAuth }, demo] = await Promise.all([
    import("@prisma/client"),
    import("@prisma/adapter-neon"),
    import("better-auth"),
    import("./demo-accounts"),
  ]);
  const prisma = new PrismaClient({ adapter: new PrismaNeon({ connectionString: url }) });
  try {
    const auth = betterAuth(demo.demoAuthOptions(prisma));
    await demo.addDemoAccounts(
      prisma,
      async (account, pw) => {
        await auth.api.signUpEmail({
          body: { email: account.email, name: account.name, password: pw },
        });
      },
      password,
      e2eAccountsFor(dbEnv),
      null,
    );
  } finally {
    await prisma.$disconnect();
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
