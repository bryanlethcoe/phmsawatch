import { readFileSync } from "node:fs";
import { deriveCompanyFamilies, SAFETY_PROGRAMS, type SafetyProgram, type SafetyProgramRow } from "../lib/company-families";
import { readWorkbookSheet } from "../lib/nrc-xlsx";

const workbook = process.argv[2];
const csvPath = process.argv[3];
if (!workbook || !csvPath) {
  console.error("Usage: tsx scripts/compare-families.ts <xlsx> <csv>");
  process.exit(1);
}

const sheet = readWorkbookSheet(new Uint8Array(readFileSync(workbook)), "Safety Program Data");
const headerIndex = sheet.rows.findIndex((row) => row[0] === "DATA_AS_OF");
const headers = sheet.rows[headerIndex] ?? [];
const index = new Map(headers.map((header, position) => [header, position]));
const cell = (row: string[], name: string) => (row[index.get(name) ?? -1] ?? "").trim();

const parsed: SafetyProgramRow[] = [];
for (const row of sheet.rows.slice(headerIndex + 1)) {
  const submitting = cell(row, "SUBMITTING_OPID");
  if (!submitting) continue;
  const programs: SafetyProgramRow["programs"] = {};
  for (const program of SAFETY_PROGRAMS) {
    const primary = cell(row, `${program}_PRIMARY_OPID`);
    if (!primary) continue;
    programs[program as SafetyProgram] = {
      primary_opid: primary,
      primary_name: cell(row, `${program}_PRIMARY_NAME`) || null,
      status: cell(row, `${program}_STATUS`) || null,
      enter_date: cell(row, `${program}_ENTER_DATE`) || null,
      exit_date: cell(row, `${program}_EXIT_DATE`) || null,
    };
  }
  parsed.push({
    submitting_opid: submitting,
    submitting_name: cell(row, "SUBMITTING_OPID_NAME") || null,
    submitting_status: cell(row, "SUBMITTING_OPID_STATUS") || null,
    system_type: cell(row, "SYSTEM_TYPE") || null,
    record_source: cell(row, "RECORD_SOURCE") || null,
    record_created: cell(row, "RECORD_CREATED") || null,
    data_as_of: cell(row, "DATA_AS_OF") || null,
    programs,
  });
}

const families = deriveCompanyFamilies(parsed, { exclude_primary_opids: [] });
const csv = readFileSync(csvPath, "utf8")
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [family, opids] = splitCsv(line);
    return { family, opids: Number(opids) };
  });

console.log("parsed rows", parsed.length, "families", families.length, "csv", csv.length);
const key = (name: string, count: number) => `${name}\t${count}`;
const derived = new Map<string, number>();
for (const family of families) {
  const id = key(family.display_name, family.opid_count);
  derived.set(id, (derived.get(id) ?? 0) + 1);
}
const expected = new Map<string, number>();
for (const row of csv) {
  const id = key(row.family, row.opids);
  expected.set(id, (expected.get(id) ?? 0) + 1);
}
let matched = 0;
for (const [id, count] of expected) matched += Math.min(count, derived.get(id) ?? 0);
const missing = [...expected.keys()].filter((id) => (derived.get(id) ?? 0) < (expected.get(id) ?? 0));
const extra = [...derived.keys()].filter((id) => (expected.get(id) ?? 0) < (derived.get(id) ?? 0));
console.log("exact name+size match", matched, "of", csv.length);
console.log("missing", missing);
console.log("extra", extra);

function splitCsv(line: string): [string, string] {
  const match = line.match(/^"([^"]*)",(\d+)/) ?? line.match(/^([^,]*),(\d+)/);
  return [match?.[1] ?? line, match?.[2] ?? "0"];
}
