import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const skipDirs = new Set(["node_modules", ".next", ".git"]);

const rules: { pattern: RegExp; fix: string }[] = [
  {
    pattern: /sqlNameSearchKey\s*\(/,
    fix: "use sqlNameMatchClause() from lib/name-search.ts",
  },
  {
    pattern: /nameSearchMatches\s*\(/,
    fix: "use nameQueryHit() or anyNameQueryHit() from lib/name-search.ts",
  },
  {
    pattern: /operator_name\s+ILIKE/,
    fix: 'use sqlNameMatchClause("operator_name", ...) from lib/name-search.ts',
  },
  {
    pattern: /responsible_company\b[^\n;]{0,120}ILIKE|ILIKE[^\n;]{0,120}responsible_company\b/,
    fix: "use sqlNameMatchClause() from lib/name-search.ts for the company column",
  },
  {
    pattern: /display_name\.toLowerCase\(\)\.includes|slug\.includes\(needle\)|\(member\.name \?\? ""\)\.toLowerCase\(\)\.includes/,
    fix: "use anyNameQueryHit() from lib/name-search.ts",
  },
];

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...sourceFiles(full));
      continue;
    }
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
    if (entry.name.endsWith(".test.ts")) continue;
    if (full === path.join("lib", "name-search.ts")) continue;
    found.push(full);
  }
  return found;
}

test("name matching outside lib/name-search.ts goes through the shared matcher", () => {
  const hits: string[] = [];
  for (const file of sourceFiles(".")) {
    const lines = readFileSync(file, "utf8").split("\n");
    const buildsIlikeList = lines.some((line) => line.includes("${column} ILIKE"));
    lines.forEach((line, index) => {
      for (const rule of rules) {
        if (rule.pattern.test(line)) hits.push(`${file}:${index + 1}: ${rule.fix}`);
      }
      if (buildsIlikeList && /^\s*"operator_name",\s*$/.test(line)) {
        hits.push(`${file}:${index + 1}: use sqlNameMatchClause("operator_name", ...) from lib/name-search.ts`);
      }
    });
  }
  assert.deepEqual(hits, []);
});
