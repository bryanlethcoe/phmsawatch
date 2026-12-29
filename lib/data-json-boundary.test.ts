import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { cachedDataJson } from "@/lib/data-json";

const skipDirs = new Set(["node_modules", ".next", ".git"]);
const allowed = new Set([path.join("lib", "data-json.ts")]);

const topLevelCacheDecl = /^let\s+[A-Za-z_$][\w$]*\s*(?::[^=]+)?=\s*(?:null|undefined)\s*;/m;
const jsonReadCall = /JSON\.parse\(\s*readFileSync\(/;
const cachedReturn = /\bif\s*\(\s*cached\s*\)\s*return\s+cached\b/;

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

test("cached data JSON file loaders use cachedDataJson() from lib/data-json.ts", () => {
  const hits: string[] = [];
  for (const file of sourceFiles(".")) {
    const source = readFileSync(file, "utf8");
    if (!jsonReadCall.test(source)) continue;
    const lines = source.split("\n");
    const hasTopLevelCache = topLevelCacheDecl.test(source);
    const hasCachedReturn = cachedReturn.test(source);
    if (!hasTopLevelCache && !hasCachedReturn) continue;
    lines.forEach((line, index) => {
      if (jsonReadCall.test(line)) {
        hits.push(`${file}:${index + 1}: use cachedDataJson() from lib/data-json.ts`);
      }
    });
  }
  assert.deepEqual(hits, []);
});

test("cachedDataJson caches parsed results, transforms once, and falls back when a file is absent", () => {
  let transforms = 0;
  const load = cachedDataJson<{ settlements?: unknown[]; actions?: unknown[] }, { count: number }>(
    "incident-related-federal-actions.json",
    (parsed) => {
      transforms += 1;
      return { count: (parsed.settlements ?? parsed.actions ?? []).length };
    },
  );
  const first = load();
  const second = load();
  assert.equal(first, second);
  assert.equal(transforms, 1);
  assert.equal(first.count > 0, true);

  let fallbacks = 0;
  const loadMissing = cachedDataJson<unknown, { missing: boolean }>(
    "does-not-exist-in-data.json",
    () => ({ missing: false }),
    () => {
      fallbacks += 1;
      return { missing: true };
    },
  );
  const missingFirst = loadMissing();
  const missingSecond = loadMissing();
  assert.equal(missingFirst, missingSecond);
  assert.equal(fallbacks, 1);
  assert.deepEqual(missingFirst, { missing: true });
});
