/**
 * Add-only migration rules (#1932, Phase 0 slice 1 of #1931). Pure: no file system, no process.
 *
 * Both deploy workflows build, migrate, then deploy the Worker, so for a few minutes the OLD
 * Worker serves every store (the Aheed Food Centre cell included) against the NEW schema — and it
 * keeps doing so for as long as a rollback leaves the old code running. A migration is safe in
 * that window only if old code keeps working against it, which in practice means it only adds.
 *
 * `findDestructiveStatements` reports the statements that break that. Matching runs on SQL with
 * `--` comments, `/* *\/` comments and single-quoted literals blanked out (offsets preserved, so
 * line numbers stay true), so an explanatory comment or a backfill string never triggers a rule.
 * Dollar-quoted bodies (`DO $$ … $$`) are kept: a DROP inside one is real. The rule table and
 * what is deliberately excluded (DROP CONSTRAINT, DROP DEFAULT, ordinary DROP INDEX, UPDATE) is in
 * `specs/2026-12-26-add-only-migrations/plan.md`.
 */
import { createHash } from "node:crypto";

export type MigrationRule =
  | "drop-object"
  | "drop-column"
  | "alter-column-type"
  | "set-not-null"
  | "add-required-column"
  | "rename"
  | "drop-trigram-index"
  | "delete-rows";

export interface MigrationFinding {
  rule: MigrationRule;
  /** 1-based line in the original file where the statement starts. */
  line: number;
  /** The statement as written (comments and literals blanked), whitespace collapsed. */
  statement: string;
}

export interface MigrationApproval {
  issue: number;
  reason: string;
}

/** The minimum length of the reason on an `approved-destructive` header. */
export const MIN_APPROVAL_REASON = 10;

/** How each rule can be done safely instead — printed beside every error. */
export const RULE_ADVICE: Record<MigrationRule, string> = {
  "drop-object":
    "old code still uses it during the deploy window. Expand and contract: stop using it in one release, drop it in a later approved one.",
  "drop-column":
    "old code still selects or inserts it. Expand and contract: stop reading and writing it in one release, drop it in a later approved one.",
  "alter-column-type":
    "old code's values may no longer fit. Expand and contract: add a new column, write both, backfill, switch reads, drop the old one later.",
  "set-not-null":
    "old code inserting without the value will fail. Expand and contract: write the value everywhere first, backfill, then set NOT NULL in a later approved release.",
  "add-required-column":
    "old code's inserts omit it and fail. Add it with a DEFAULT, or nullable, and tighten it in a later approved release.",
  rename:
    "old code uses the old name. Expand and contract: add the new name, write both, switch reads, drop the old one later.",
  "drop-trigram-index":
    "Prisma proposes dropping the hand-authored pg_trgm indexes on every migration (#508). Delete the DROP INDEX from the generated SQL.",
  "delete-rows":
    "rows deleted by a migration cannot be brought back by a code rollback. Do it as an audited, approved data change.",
};

const APPROVAL_LINE = /^[ \t]*--[ \t]*approved-destructive:[ \t]*(.*)$/gm;

/**
 * Parses `-- approved-destructive: #NNN <reason>` anywhere in the file. A header with no issue
 * number, or a reason under MIN_APPROVAL_REASON characters, is not an approval.
 */
export function parseApproval(sql: string): MigrationApproval | null {
  for (const match of sql.matchAll(APPROVAL_LINE)) {
    const body = /^#(\d+)\s+(.+?)\s*$/.exec(match[1]);
    if (body && body[2].length >= MIN_APPROVAL_REASON) {
      return { issue: Number(body[1]), reason: body[2] };
    }
  }
  return null;
}

/** SHA-256 of a migration file with CRLF converted to LF, so a Windows checkout hashes like CI. */
export function hashMigration(sql: string): string {
  return createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
}

/**
 * Blanks comments and single-quoted literals with spaces (newlines kept), and dollar-quote
 * delimiters, keeping dollar-quoted bodies as code. Every offset in the result matches the input.
 */
export function maskSql(sql: string): string {
  const out = sql.split("");
  const blank = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (out[i] !== "\n" && out[i] !== "\r") out[i] = " ";
  };
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      const stop = end === -1 ? sql.length : end;
      blank(i, stop);
      i = stop;
    } else if (c === "/" && next === "*") {
      let depth = 1;
      let j = i + 2;
      while (j < sql.length && depth > 0) {
        if (sql[j] === "/" && sql[j + 1] === "*") {
          depth++;
          j += 2;
        } else if (sql[j] === "*" && sql[j + 1] === "/") {
          depth--;
          j += 2;
        } else j++;
      }
      blank(i, j);
      i = j;
    } else if (c === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") break;
        else j++;
      }
      blank(i, Math.min(j + 1, sql.length));
      i = j + 1;
    } else if (c === '"') {
      const end = sql.indexOf('"', i + 1);
      i = end === -1 ? sql.length : end + 1;
    } else if (c === "$") {
      const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i));
      if (tag) {
        blank(i, i + tag[0].length);
        i += tag[0].length;
      } else i++;
    } else i++;
  }
  return out.join("");
}

interface Statement {
  start: number;
  text: string;
}

// The first keyword that begins a real statement inside a piece. Splitting at PL/pgSQL block
// words as well as `;` lets `IF EXISTS (SELECT …) THEN ALTER TABLE …` yield the ALTER.
const STATEMENT_START =
  /\b(ALTER|DROP|DELETE|TRUNCATE|CREATE|UPDATE|INSERT|COMMENT|GRANT|REVOKE|SELECT|PERFORM|RAISE|EXECUTE)\b/i;
const PIECE_BREAK = /;|\b(?:THEN|ELSE|ELSIF|LOOP|BEGIN|DECLARE)\b/gi;

function statements(masked: string): Statement[] {
  const result: Statement[] = [];
  let from = 0;
  const pieces: Array<[number, number]> = [];
  for (const match of masked.matchAll(PIECE_BREAK)) {
    pieces.push([from, match.index]);
    from = match.index + match[0].length;
  }
  pieces.push([from, masked.length]);
  for (const [a, b] of pieces) {
    const piece = masked.slice(a, b);
    const head = STATEMENT_START.exec(piece);
    if (!head) continue;
    const text = piece.slice(head.index).replace(/\s+/g, " ").trim();
    if (text) result.push({ start: a + head.index, text });
  }
  return result;
}

function lineAt(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (source[i] === "\n") line++;
  return line;
}

/** Splits at commas outside parentheses and double-quoted identifiers. */
function topLevelActions(text: string): string[] {
  const actions: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = "";
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "(") depth++;
    else if (!quoted && ch === ")") depth--;
    if (ch === "," && depth === 0 && !quoted) {
      actions.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) actions.push(current.trim());
  return actions;
}

const IDENT = String.raw`(?:"[^"]*"|[A-Za-z_][\w$]*)`;
const QUALIFIED = String.raw`${IDENT}(?:\s*\.\s*${IDENT})?`;
const ALTER_TABLE_HEAD = new RegExp(
  String.raw`^ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${QUALIFIED}\s*`,
  "i",
);
const COLUMN_TARGET = String.raw`^ALTER\s+(?:COLUMN\s+)?${IDENT}\s+`;

function unquote(name: string): string {
  const bare = name.trim().split(".").pop() ?? name;
  return bare.replace(/"/g, "").trim().toLowerCase();
}

function tableActionRule(action: string): MigrationRule | null {
  if (/^RENAME\b/i.test(action)) return "rename";
  if (/^DROP\s+/i.test(action) && !/^DROP\s+CONSTRAINT\b/i.test(action)) return "drop-column";
  if (new RegExp(COLUMN_TARGET + String.raw`(?:SET\s+DATA\s+)?TYPE\b`, "i").test(action))
    return "alter-column-type";
  if (new RegExp(COLUMN_TARGET + String.raw`SET\s+NOT\s+NULL\b`, "i").test(action))
    return "set-not-null";
  if (
    /^ADD\b/i.test(action) &&
    !/^ADD\s+(?:CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK|EXCLUDE)\b/i.test(action) &&
    /\bNOT\s+NULL\b/i.test(action) &&
    !/\bDEFAULT\b/i.test(action) &&
    !/\bGENERATED\b/i.test(action)
  )
    return "add-required-column";
  return null;
}

function droppedIndexNames(text: string): string[] {
  const rest = text
    .replace(/^DROP\s+INDEX\s+/i, "")
    .replace(/^CONCURRENTLY\s+/i, "")
    .replace(/^IF\s+EXISTS\s+/i, "")
    .replace(/\s+(?:CASCADE|RESTRICT)\s*$/i, "");
  return topLevelActions(rest).map(unquote);
}

/**
 * Names of every index created with `gin_trgm_ops` across the given migrations — the
 * hand-authored trigram indexes Prisma keeps proposing to drop. Derived, so a new one is
 * protected without editing this file.
 */
export function trigramIndexNames(migrations: Iterable<string>): Set<string> {
  const names = new Set<string>();
  const create = new RegExp(
    String.raw`^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(${IDENT})`,
    "i",
  );
  for (const sql of migrations) {
    for (const statement of statements(maskSql(sql))) {
      const match = create.exec(statement.text);
      if (match && /\bgin_trgm_ops\b/i.test(statement.text)) names.add(unquote(match[1]));
    }
  }
  return names;
}

export interface FindOptions {
  /** Index names `drop-trigram-index` protects; see `trigramIndexNames`. */
  trigramIndexes?: ReadonlySet<string>;
}

/** Every destructive statement in one migration file, in file order. */
export function findDestructiveStatements(
  sql: string,
  options: FindOptions = {},
): MigrationFinding[] {
  const trigram = options.trigramIndexes ?? new Set<string>();
  const findings: MigrationFinding[] = [];
  for (const { start, text } of statements(maskSql(sql))) {
    const add = (rule: MigrationRule) =>
      findings.push({ rule, line: lineAt(sql, start), statement: text });

    if (/^DROP\s+INDEX\b/i.test(text)) {
      if (droppedIndexNames(text).some((name) => trigram.has(name))) add("drop-trigram-index");
    } else if (/^DROP\s+/i.test(text)) {
      add("drop-object");
    } else if (/^(?:DELETE\s+FROM|TRUNCATE)\b/i.test(text)) {
      add("delete-rows");
    } else if (/^ALTER\s+TYPE\b/i.test(text)) {
      if (/\bRENAME\s+(?:TO|VALUE)\b/i.test(text)) add("rename");
    } else if (/^ALTER\s+TABLE\b/i.test(text)) {
      const head = ALTER_TABLE_HEAD.exec(text);
      const body = head ? text.slice(head[0].length) : "";
      for (const action of topLevelActions(body)) {
        const rule = tableActionRule(action);
        if (rule) add(rule);
      }
    }
  }
  return findings;
}
