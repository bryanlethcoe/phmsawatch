import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const skipDirs = new Set(["node_modules", ".next", ".git"]);
const allowed = new Set([path.join("lib", "outcomes.ts")]);

const rules: { pattern: RegExp; fix: string }[] = [
  {
    pattern: /\bfunction median\s*\(/,
    fix: "use median() from lib/outcomes.ts",
  },
  {
    pattern: /\b(?:const|let|var)\s+median\s*=\s*(?:\(|function\b)/,
    fix: "use median() from lib/outcomes.ts",
  },
  {
    pattern: /Math\.floor\(sorted\.length \/ 2\)/,
    fix: "use median() from lib/outcomes.ts",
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
    if (allowed.has(full)) continue;
    found.push(full);
  }
  return found;
}

test("median calculations stay in median() in lib/outcomes.ts", () => {
  const hits: string[] = [];
  for (const file of sourceFiles(".")) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      for (const rule of rules) {
        if (rule.pattern.test(line)) hits.push(`${file}:${index + 1}: ${rule.fix}`);
      }
    });
  }
  assert.deepEqual(hits, []);
});
