import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { familiesMatchingQuery } from "@/lib/company-read";
import { nameSearchKey, nameSearchMatches, normalizedNameHitSkipsMissLog, sqlNameSearchKey } from "@/lib/name-search";
import { emptyFilters, filterRecords } from "@/lib/records";
import type { CompanyFamily } from "@/lib/company-families";
import type { PhmsaRecord } from "@/lib/types";

const families = JSON.parse(readFileSync("data/company-families.json", "utf8")).families as CompanyFamily[];

function filing(name: string): PhmsaRecord {
  return {
    case_or_report_id: "case",
    record_type: "incident",
    opid: "32099",
    operator_name: name,
    proposed_penalty: null,
    assessed_penalty: null,
    date: "2020-01-01",
  } as PhmsaRecord;
}

test("Mid-Valley, Mid Valley, and Midvalley share one name key", () => {
  const stored = "MID - VALLEY PIPELINE CO";
  const key = nameSearchKey(stored);
  assert.equal(nameSearchKey("Mid-Valley"), "midvalley");
  assert.equal(nameSearchKey("Mid Valley"), "midvalley");
  assert.equal(nameSearchKey("Midvalley"), "midvalley");
  assert.equal(key.includes("midvalley"), true);
  for (const query of ["Mid-Valley", "Mid Valley", "Midvalley"]) {
    assert.equal(nameSearchMatches(stored, query), true);
    const matched = familiesMatchingQuery(families, query).map((family) => family.slug);
    assert.deepEqual(matched, ["energy-transfer"]);
    const filings = filterRecords([filing(stored), filing("VALLEY CROSSING PIPELINE, LLC")], { ...emptyFilters(), q: query });
    assert.deepEqual(
      filings.map((record) => record.operator_name),
      [stored],
    );
  }
});

test("an ampersand and the word and are the same conjunction", () => {
  const stored = "KATY STORAGE & TRANSPORTATION LP";
  assert.equal(nameSearchKey(stored), nameSearchKey("Katy Storage and Transportation LP"));
  assert.equal(nameSearchMatches(stored, "Katy Storage and Transportation"), true);
  assert.equal(nameSearchMatches("Kinder Morgan", "Kinder & Morgan"), true);
  assert.equal(nameSearchMatches("DIVERSIFIED GAS & OIL CORPORATION", "Diversified Gas and Oil"), true);
  const katy = familiesMatchingQuery(families, "Katy Storage and Transportation").map((family) => family.slug);
  assert.deepEqual(katy, ["katy-storage-and-transportation-lp"]);
  const kinder = familiesMatchingQuery(families, "Kinder & Morgan").map((family) => family.slug);
  assert.ok(kinder.includes("kinder-morgan"));
});

test("periods, commas, and apostrophes do not change the name key", () => {
  assert.equal(nameSearchKey("MARITIMES & NORTHEAST PIPELINE, L.L.C."), nameSearchKey("Maritimes and Northeast Pipeline LLC"));
  assert.equal(nameSearchKey("O'Brien Pipeline"), nameSearchKey("OBrien Pipeline"));
  assert.equal(nameSearchMatches("Pipeline, Inc.", "Pipeline Inc"), true);
});

test("a normalized name hit is not logged as a search miss", () => {
  assert.equal(normalizedNameHitSkipsMissLog("Midvalley", { recordType: "all" }, true), true);
  assert.equal(normalizedNameHitSkipsMissLog("Mid Valley", {}, true), true);
  assert.equal(normalizedNameHitSkipsMissLog("Midvalley", { year: "2020" }, true), false);
  assert.equal(normalizedNameHitSkipsMissLog("Midvalley", { recordType: "all" }, false), false);
  assert.equal(normalizedNameHitSkipsMissLog("---", {}, true), false);
});

const nameKeyCases = [
  "MID - VALLEY PIPELINE CO",
  "Mid-Valley",
  "Mid Valley",
  "Midvalley",
  "KATY STORAGE & TRANSPORTATION LP",
  "Katy Storage and Transportation LP",
  "Kinder Morgan",
  "Kinder & Morgan",
  "DIVERSIFIED GAS & OIL CORPORATION",
  "Diversified Gas and Oil",
  "MARITIMES & NORTHEAST PIPELINE, L.L.C.",
  "Maritimes and Northeast Pipeline LLC",
  "O'Brien Pipeline",
  "OBrien Pipeline",
  "Pipeline, Inc.",
  "Pipeline Inc",
  "Anderson Pipeline",
  "and",
  "A and B",
  "A & B",
  "Pipeline AND Co",
  "",
  "---",
  "  ",
  "Enbridge",
];

test("the SQL name key equals the JavaScript name key", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec("CREATE TABLE name_key_cases (value text)");
    for (const value of nameKeyCases) {
      await db.query("INSERT INTO name_key_cases (value) VALUES ($1)", [value]);
    }
    const result = await db.query<{ value: string | null; key: string }>(
      `SELECT value, ${sqlNameSearchKey("value")} AS key FROM name_key_cases`,
    );
    assert.equal(result.rows.length, nameKeyCases.length);
    for (const row of result.rows) {
      assert.equal(row.key, nameSearchKey(row.value ?? ""), JSON.stringify(row.value));
    }
  } finally {
    await db.close();
  }
});
