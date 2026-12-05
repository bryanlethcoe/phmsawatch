import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { reductionPercent } from "@/lib/penalty";
import { buildOperators, emptyFilters, hasActiveFilters, parseSearchFilters, recordsInOpids, summarizeRecords, tallyPropertyDamage } from "@/lib/records";
import type { PhmsaRecord } from "@/lib/types";

function filing(partial: Partial<PhmsaRecord>): PhmsaRecord {
  return {
    case_or_report_id: "case",
    record_type: "enforcement",
    opid: "1",
    operator_name: "Operator",
    proposed_penalty: null,
    assessed_penalty: null,
    date: "2020-01-01",
    ...partial,
  } as PhmsaRecord;
}

test("a company slug is a filter and junk is dropped", () => {
  const filters = parseSearchFilters({ company: "energy-transfer", year: "2024" });
  assert.equal(filters.company, "energy-transfer");
  assert.equal(filters.year, "2024");
  assert.equal(hasActiveFilters(filters), true);
  assert.equal(hasActiveFilters({ ...emptyFilters(), company: "energy-transfer" }), true);
  assert.equal(parseSearchFilters({ company: "Owned By" }).company, "");
  assert.equal(hasActiveFilters(emptyFilters()), false);
});

test("company filter totals use only that family's cases, and null assessments stay out", () => {
  const family = ["10", "11"];
  const records = [
    filing({ case_or_report_id: "a", opid: "10", proposed_penalty: 100, assessed_penalty: 40, date: "2018-06-01" }),
    filing({ case_or_report_id: "b", opid: "11", proposed_penalty: 50, assessed_penalty: null, date: "2002-01-01" }),
    filing({ case_or_report_id: "c", opid: "99", proposed_penalty: 999, assessed_penalty: 999 }),
    filing({ case_or_report_id: "d", opid: "10", record_type: "incident", proposed_penalty: 500, assessed_penalty: 5, property_damage: 1000 }),
    filing({ case_or_report_id: "e", opid: "11", record_type: "incident", property_damage: null }),
    filing({ case_or_report_id: "f", opid: "10", record_type: "enforcement", property_damage: 999999, proposed_penalty: 0, assessed_penalty: null }),
  ];
  const summary = summarizeRecords(recordsInOpids(records, family));
  assert.equal(summary.enforcement, 3);
  assert.equal(summary.incident, 2);
  assert.equal(summary.operators, 2);
  assert.equal(summary.proposed_penalty, 150);
  assert.equal(buildOperators(recordsInOpids(records, family)).find((operator) => operator.opid === "10")?.proposed_penalty, 100);
  assert.equal(summary.assessed_penalty, 40);
  assert.equal(summary.assessed_cases, 1);
  assert.equal(summary.assessed_since, 2018);
  assert.equal(summary.property_damage, 1000);
  assert.equal(summary.property_damage_incidents, 1);
  assert.deepEqual(tallyPropertyDamage(records), { amount: 1000, incidents: 1 });
  assert.equal(reductionPercent(summary.assessed_penalty, summary.proposed_penalty), ((40 - 150) / 150) * 100);
  assert.equal(recordsInOpids(records, []).length, 0);
  assert.equal(recordsInOpids(records, null).length, records.length);
});

test("proposed civil penalty sums over entries count enforcement cases only", () => {
  const files = ["lib/data.ts", "lib/company-read.ts", "lib/trends-data.ts", "lib/penalty-stats.ts"];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const statement of source.matchAll(/`([^`]*)`/g)) {
      const sql = statement[1];
      if (!/SUM\((?:e\.)?proposed_penalty\)/.test(sql) || !/FROM entries/.test(sql)) continue;
      assert.match(sql, /record_type = 'enforcement'/, `${file} sums proposed_penalty across record types`);
    }
  }
});

test("Energy Transfer is the 31-OpID family from the safety-program roll-up", () => {
  const file = JSON.parse(readFileSync("data/company-families.json", "utf8")) as {
    families: { slug: string; display_name: string; members: { opid: string; excluded: boolean }[] }[];
  };
  const family = file.families.find((item) => item.slug === "energy-transfer");
  assert.ok(family);
  assert.equal(family.display_name, "Energy Transfer");
  assert.equal(family.members.filter((member) => !member.excluded).length, 31);
});
