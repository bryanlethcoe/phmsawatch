import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { browseFiltersCacheable, filterCacheKey, isStableRecordId } from "@/lib/public-cache";
import { CRAWL_DELAY_SECONDS, crawlerDisallow } from "@/lib/crawler-policy";
import { ENTRY_DETAIL_SELECT_LIST, ENTRY_SELECT_LIST, entryConflictSql, omittedImportFieldsAreClassified } from "@/lib/db";
import { emptyFilters } from "@/lib/records";

test("list queries leave narrative and summary text on the detail select", () => {
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("narrative"), false);
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("summary"), false);
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("pdf_documents"), false);
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("property_damage_current"), false);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("property_damage_current"), false);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("narrative"), true);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("summary"), true);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("nrc_report_numbers"), true);
});

test("an omitted import field keeps the stored value, and pdf cache columns stay out of the upsert", () => {
  assert.equal(omittedImportFieldsAreClassified, true);
  const sql = entryConflictSql();
  assert.match(
    sql,
    /narrative = CASE WHEN EXCLUDED\.narrative IS NULL OR btrim\(EXCLUDED\.narrative\) = '' THEN entries\.narrative ELSE EXCLUDED\.narrative END/,
  );
  for (const column of [
    "nrc_report_numbers",
    "related_incident_reports",
    "property_damage_current",
    "resolution_type",
    "resolution_date",
    "penalty_withdrawn_date",
    "penalty_reduction_basis",
  ]) {
    assert.match(sql, new RegExp(`${column} = COALESCE\\(EXCLUDED\\.${column}, entries\\.${column}\\)`));
  }
  assert.equal(sql.includes("pdf_url"), false);
  assert.equal(sql.includes("pdf_documents"), false);
});

test("filter cache keys change when a browse filter changes and ignore page", () => {
  const base = filterCacheKey(emptyFilters());
  const year = filterCacheKey({ ...emptyFilters(), year: "2024" });
  const search = filterCacheKey({ ...emptyFilters(), q: "energy" });
  assert.notEqual(base, year);
  assert.notEqual(base, search);
  assert.equal(filterCacheKey(emptyFilters()), base);
});

function libTestFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...libTestFiles(full));
    else if (entry.name.endsWith(".test.ts")) found.push(full);
  }
  return found.sort();
}

test("npm test discovers every lib test file", () => {
  const files = libTestFiles("lib");
  const script = (JSON.parse(readFileSync("package.json", "utf8")) as { scripts: { test: string } }).scripts.test;
  assert.ok(files.length >= 12);
  const globsLibTests = /(?:^|[\s"'])lib\/\*\*\/\*\.test\.ts(?:[\s"']|$)/.test(script);
  if (globsLibTests) return;
  const missing = files.filter((name) => !script.includes(name));
  assert.deepEqual(missing, [], `npm test lists test files by hand and skipped ${missing.join(", ")}; use lib/**/*.test.ts`);
});

test("robots still allows the canonical pages and blocks filter combinations", () => {
  const rules = crawlerDisallow();
  assert.equal(rules.includes("/api/"), true);
  assert.equal(rules.includes("/*?year="), true);
  assert.equal(rules.includes("/*&q="), true);
  assert.equal(rules.includes("/*?company="), true);
  assert.equal(rules.includes("/*?opid="), true);
  assert.equal(rules.includes("/*?from="), true);
  assert.equal(rules.includes("/*?cause="), true);
  assert.equal(rules.includes("/*?state="), true);
  assert.equal(CRAWL_DELAY_SECONDS >= 5, true);
  assert.equal(rules.some((rule) => rule.includes("page")), false);
  assert.equal(rules.includes("/"), false);
  assert.equal(rules.includes("/cfr"), false);
  assert.equal(rules.includes("/trends"), false);
});

test("free-text browse filters are not cached, and record ids have a stable shape", () => {
  assert.equal(browseFiltersCacheable(emptyFilters(), 1), true);
  assert.equal(browseFiltersCacheable({ ...emptyFilters(), company: "energy-transfer" }, 2), true);
  assert.equal(browseFiltersCacheable({ ...emptyFilters(), q: "energy" }, 1), false);
  assert.equal(browseFiltersCacheable({ ...emptyFilters(), cfr: "192.614" }, 1), false);
  assert.equal(browseFiltersCacheable(emptyFilters(), 10_000), false);
  assert.equal(isStableRecordId("42026039NOPSO"), true);
  assert.equal(isStableRecordId("a"), false);
  assert.equal(isStableRecordId("../etc"), false);
  const db = readFileSync("lib/db.ts", "utf8");
  assert.match(db, /SET LOCAL statement_timeout = \$\{STATEMENT_TIMEOUT_MS\}/);
  assert.match(db, /STATEMENT_TIMEOUT_MS = 3_000/);
});
