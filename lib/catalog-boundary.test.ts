import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const skipDirs = new Set(["node_modules", ".next", ".git"]);
const allowed = new Set([path.join("lib", "catalog.ts"), path.join("lib", "catalog-scroll.ts")]);
const pageResetAllowed = new Set([path.join("components", "use-catalog-page.ts")]);

const rules: { pattern: RegExp; fix: string }[] = [
  {
    pattern: /function normalizeSearch\s*\(/,
    fix: "use normalizeCatalogSearch() from lib/catalog.ts",
  },
  {
    pattern: /function matchesQuery\s*\(/,
    fix: "use catalogMatchesQuery() from lib/catalog.ts",
  },
  {
    pattern: /\.replaceAll\("§", " "\)/,
    fix: "use normalizeCatalogSearch() from lib/catalog.ts",
  },
  {
    pattern: /blob\.replaceAll\(" ", ""\)\.includes/,
    fix: "use catalogMatchesQuery() from lib/catalog.ts",
  },
  {
    pattern: /\(sliced\.page - 1\) \* pageSize \+ 1/,
    fix: "use paginateCatalog() from lib/catalog.ts",
  },
  {
    pattern: /Showing 0 of \$\{formatNumber\(catalog\)\}/,
    fix: "use catalogResultLabel() from lib/catalog.ts",
  },
  {
    pattern: /function record\s*\(/,
    fix: "use catalogRecord() from lib/catalog.ts",
  },
  {
    pattern: /function requireString\s*\(/,
    fix: "use catalogRequireString() from lib/catalog.ts",
  },
  {
    pattern: /function requireDate\s*\(/,
    fix: "use catalogRequireDate() from lib/catalog.ts",
  },
  {
    pattern: /function stringList\s*\(\s*row:/,
    fix: "use catalogStringList() from lib/catalog.ts",
  },
  {
    pattern: /typeof value !== "object" \|\| value === null \|\| Array\.isArray\(value\)/,
    fix: "use catalogRecord() from lib/catalog.ts",
  },
  {
    pattern: /typeof value !== "string" \|\| value\.trim\(\) === ""/,
    fix: "use catalogRequireString() from lib/catalog.ts",
  },
  {
    pattern: /ISO_DATE\.test\(value\)/,
    fix: "use catalogRequireDate() from lib/catalog.ts",
  },
  {
    pattern: /typeof item !== "string" \|\| item\.trim\(\) === ""/,
    fix: "use catalogStringList() from lib/catalog.ts",
  },
  {
    pattern: /scrollIntoView\(\{\s*block:\s*"start"\s*\}\)/,
    fix: "use scrollCatalogCount() from lib/catalog-scroll.ts",
  },
];

const pageResetRules: { pattern: RegExp; fix: string }[] = [
  {
    pattern: /\bpageFilterKey\b/,
    fix: "use useCatalogPage() from components/use-catalog-page.ts",
  },
  {
    pattern: /\bsetPageFilterKey\b/,
    fix: "use useCatalogPage() from components/use-catalog-page.ts",
  },
  {
    pattern: /\bconst requestedPage\s*=\s*[^;\n]+\?\s*page\s*:\s*1/,
    fix: "use useCatalogPage() from components/use-catalog-page.ts",
  },
  {
    pattern: /\bconst filterKey\s*=\s*\[[^\]]+\]\.join\("\\0"\)/,
    fix: "use useCatalogPage() from components/use-catalog-page.ts",
  },
];

function sourceFiles(dir: string, skipFiles: ReadonlySet<string>): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...sourceFiles(full, skipFiles));
      continue;
    }
    if (!entry.name.endsWith(".ts") && !entry.name.endsWith(".tsx")) continue;
    if (entry.name.endsWith(".test.ts")) continue;
    if (skipFiles.has(full)) continue;
    found.push(full);
  }
  return found;
}

test("catalog search, pagination, labels, and JSON field checks stay in the shared helpers", () => {
  const hits: string[] = [];
  for (const file of sourceFiles(".", allowed)) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      for (const rule of rules) {
        if (rule.pattern.test(line)) hits.push(`${file}:${index + 1}: ${rule.fix}`);
      }
    });
  }
  assert.deepEqual(hits, []);
});

test("catalog browser page-reset state stays in useCatalogPage", () => {
  const hits: string[] = [];
  for (const file of sourceFiles(".", pageResetAllowed)) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      for (const rule of pageResetRules) {
        if (rule.pattern.test(line)) hits.push(`${file}:${index + 1}: ${rule.fix}`);
      }
    });
  }
  assert.deepEqual(hits, []);
});
