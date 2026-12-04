import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { deriveCompanyFamilies, type SafetyProgramRow } from "@/lib/company-families";

test("three shared programs join a family and two do not", () => {
  const rows = [
    row("1", "Anchor Co", { "D&A": "1", OME: "1", IM: "1" }),
    row("2", "Sister Co", { "D&A": "1", OME: "1", IM: "1" }),
    row("3", "Weak Co", { "D&A": "1", OME: "1" }),
  ];
  const families = deriveCompanyFamilies(rows);
  assert.equal(families.length, 1);
  assert.deepEqual(families[0]?.members.map((member) => member.opid).sort(), ["1", "2"]);
});

test("an excluded primary does not form a family", () => {
  const rows = [row("10", "Customer", { "D&A": "31442", OQ: "31442", PA: "31442" }), row("31442", "Douglas", { "D&A": "31442" })];
  const families = deriveCompanyFamilies(rows, { exclude_primary_opids: ["31442"] });
  assert.equal(families.length, 0);
});

test("the bundled families match the approved roll-up, minus the provider overrides", () => {
  const seed = JSON.parse(readFileSync("data/company-families.json", "utf8")) as {
    families: { display_name: string; opid_count: number; slug: string }[];
  };
  const names = new Set(seed.families.map((family) => family.display_name));
  assert.equal(seed.families.length, 165);
  assert.equal(names.has("Douglas"), false);
  assert.equal(names.has("Northwest Gas"), false);
  const kinder = seed.families.find((family) => family.slug === "kinder-morgan");
  const transfer = seed.families.find((family) => family.slug === "energy-transfer");
  const enbridge = seed.families.find((family) => family.slug === "enbridge");
  assert.equal(kinder?.opid_count, 48);
  assert.equal(transfer?.opid_count, 31);
  assert.equal(enbridge?.opid_count, 34);
});

function row(opid: string, name: string, primaries: Record<string, string>): SafetyProgramRow {
  const programs: SafetyProgramRow["programs"] = {};
  for (const [program, primary] of Object.entries(primaries)) {
    programs[program as keyof typeof programs] = {
      primary_opid: primary,
      primary_name: primary === "1" ? "Anchor Co" : primary === "31442" ? "Douglas" : name,
      status: "Current",
      enter_date: null,
      exit_date: null,
    };
  }
  return {
    submitting_opid: opid,
    submitting_name: name,
    submitting_status: "ACTIVE",
    system_type: "Gas Transmission",
    record_source: null,
    record_created: null,
    data_as_of: "2026-11-16T09:41:19.000Z",
    programs,
  };
}
