import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { deriveCompanyFamilies, unpivotSafetyProgramRow, type SafetyProgramRow } from "@/lib/company-families";
import { collapseNameSpaces } from "@/lib/text-normalize";
import { familySearchNames } from "@/lib/company-read";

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

test("safety-program names collapse repeated spaces and keep historical spelling", () => {
  assert.equal(collapseNameSpaces("MOBIL  PIPE  LINE COMPANY"), "MOBIL PIPE LINE COMPANY");
  assert.equal(collapseNameSpaces("HAWAI`IGAS"), "HAWAI`IGAS");
  assert.equal(
    collapseNameSpaces("ENTEX, A NORAM ENERGY COMPANY (FORM. DIV OF ARKLA"),
    "ENTEX, A NORAM ENERGY COMPANY (FORM. DIV OF ARKLA",
  );
  const links = unpivotSafetyProgramRow(
    row("6243", "HAWAI`IGAS", { "D&A": "6243", OME: "6243", IM: "6243" }),
  );
  assert.equal(links[0]?.submitting_name, "HAWAI`IGAS");
  const doubled = unpivotSafetyProgramRow({
    ...row("99", "MOBIL  PIPE  LINE COMPANY", { "D&A": "99" }),
    programs: {
      "D&A": {
        primary_opid: "99",
        primary_name: "MOBIL  PIPE  LINE COMPANY",
        status: "Current",
        enter_date: null,
        exit_date: null,
      },
    },
  });
  assert.equal(doubled[0]?.submitting_name, "MOBIL PIPE LINE COMPANY");
  assert.equal(doubled[0]?.primary_label, "MOBIL PIPE LINE COMPANY");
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

const familyNameList = /\[\s*family\.display_name\s*,\s*family\.slug\s*,\s*\.\.\.family\.members\.map\(\(member\)\s*=>\s*member\.name\)\s*\]/g;
const skipDirs = new Set(["node_modules", ".next", ".git"]);

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(full));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      if (!entry.name.endsWith(".test.ts")) found.push(full);
    }
  }
  return found;
}

test("family search names are the display name, the slug, and each member name", () => {
  assert.deepEqual(
    familySearchNames({
      display_name: "Energy Transfer",
      slug: "energy-transfer",
      members: [{ name: "MID - VALLEY PIPELINE CO" }, { name: null }],
    }),
    ["Energy Transfer", "energy-transfer", "MID - VALLEY PIPELINE CO", null],
  );
});

test("the company name list is written once, in familySearchNames", () => {
  const hits: string[] = [];
  for (const file of sourceFiles(".")) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(familyNameList)) {
      const line = text.slice(0, match.index ?? 0).split("\n").length;
      hits.push(`${file}:${line}`);
    }
  }
  assert.equal(
    hits.length,
    1,
    `use familySearchNames() from lib/company-read.ts; found ${hits.join(", ") || "no list"}`,
  );
  assert.equal(hits[0]?.startsWith("lib/company-read.ts:"), true, hits.join(", "));
  const owner = readFileSync("lib/company-read.ts", "utf8");
  const start = owner.indexOf("function familySearchNames");
  const body = owner.slice(start, start + 500);
  familyNameList.lastIndex = 0;
  assert.match(body, familyNameList);
});
