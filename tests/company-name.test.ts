import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * #1837 — the company name is always "MerQify" (capital Q), and never "MerQify Ltd" while company
 * registration is pending (owner, 2026-12-12). Lowercase `merqify` stays legal: it is how domains,
 * hostnames, emails and file names are spelt.
 */

/** Files allowed to contain an old spelling, and why. */
const EXEMPT_PREFIXES = [
  // Applied migrations: editing even a comment changes the checksum.
  "prisma/migrations/",
  // Release records are quoted history and keep the spelling they were published with.
  "releases/",
  // Generated copies of the files above (and of guarded ones); `kms:check-generated` keeps them in
  // step with their sources, so checking the sources is enough.
  "ARTIFACT_INDEX.md",
  "app/(admin)/staff/runbook/docs.ts",
  // This slice's own spec quotes the old spellings it forbids.
  "specs/2026-12-12-merqify-company-name/",
  // This guard names them too.
  "tests/company-name.test.ts",
];

/** Literal external identifiers that keep their own spelling wherever they appear. */
const EXEMPT_LITERALS = [
  "@Merqify_alerts_bot", // Telegram bot username
  "Merqifyhub@gmail.com", // Cloudflare account label
  "@MERQIFY.com", // email-domain case-insensitivity test input
];

function trackedTextFiles(): string[] {
  return execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean)
    .filter((file) => !EXEMPT_PREFIXES.some((prefix) => file.startsWith(prefix)))
    .filter((file) => file !== "package-lock.json" && !file.startsWith("graft/"));
}

function offendingLines(pattern: RegExp): string[] {
  const offences: string[] = [];
  for (const file of trackedTextFiles()) {
    let buffer: Buffer;
    try {
      buffer = readFileSync(file);
    } catch {
      continue; // deleted in the working tree
    }
    if (buffer.includes(0)) continue; // binary
    buffer
      .toString("utf8")
      .split("\n")
      .forEach((line, index) => {
        const cleaned = EXEMPT_LITERALS.reduce(
          (text, literal) => text.split(literal).join(""),
          line,
        );
        if (pattern.test(cleaned)) offences.push(`${file}:${index + 1}`);
      });
  }
  return offences;
}

// It reads every tracked file, which takes 7-20 s on a loaded machine (#1844 saw the 5 s default
// time out under the full suite), so it gets the same 30 s allowance as the other real-process scans.
describe("company name (#1837)", { timeout: 30000 }, () => {
  it('spells the company "MerQify", never "Merqify" or "MERQIFY"', () => {
    expect(offendingLines(/Merqify|MERQIFY/)).toEqual([]);
  });

  it('never calls the company "MerQify Ltd" while registration is pending', () => {
    expect(offendingLines(/merqify\s+(ltd|limited)\b/i)).toEqual([]);
  });
});
