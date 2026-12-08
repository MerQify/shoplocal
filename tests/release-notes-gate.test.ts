import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * #1806 R9 — the release-notes step in gates.yml. Checked as text: no YAML parser is a declared
 * dependency (same reasoning as tests/pricing-review-workflow.test.ts).
 */

const GATES = readFileSync(".github/workflows/gates.yml", "utf8");

function step(name: string): string {
  const start = GATES.indexOf(`- name: ${name}`);
  expect(start, `step "${name}" exists`).toBeGreaterThan(-1);
  const next = GATES.indexOf("\n      - ", start + 1);
  return next === -1 ? GATES.slice(start) : GATES.slice(start, next);
}

describe("gates.yml Gate 5 step (R9)", () => {
  const gate5 = step("Gate 5 — release notes for a promotion");

  it("runs only on pull requests into main", () => {
    expect(gate5).toMatch(/^\s+if: github\.base_ref == 'main'$/m);
  });

  it("checks a releases/*.md file changed in the PR with release:notes --check over the promotion's range", () => {
    expect(gate5).toContain("-- 'releases/*.md'");
    expect(gate5).toContain('release:notes -- --check "$f" --from origin/main --to "$HEAD_SHA"');
    expect(gate5).toContain("HEAD_SHA: ${{ github.event.pull_request.head.sha }}");
  });

  it("fails when no release file changed or none passes", () => {
    expect(gate5.match(/exit 1/g)).toHaveLength(2);
  });

  it("keeps the full history: no step in docs-gates fetches with --depth", () => {
    // A depth-limited fetch turns actions/checkout's full clone shallow, so main...staging has no
    // merge base and every promotion fails Gate 5 (found at #1806's validation).
    const job = GATES.slice(GATES.indexOf("docs-gates:"));
    expect(job).toContain("fetch-depth: 0");
    expect(job).not.toMatch(/git fetch[^\n]*--depth/);
  });

  it("sits beside Gate 4 in the PR-only docs-gates job", () => {
    const job = GATES.slice(GATES.indexOf("docs-gates:"));
    expect(job.indexOf("Gate 4")).toBeGreaterThan(-1);
    expect(job.indexOf("Gate 5")).toBeGreaterThan(job.indexOf("Gate 4"));
  });
});
