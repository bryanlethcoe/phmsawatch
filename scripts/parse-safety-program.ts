import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deriveCompanyFamilies, SAFETY_PROGRAMS, type CompanyOverrides, type SafetyProgram, type SafetyProgramRow } from "../lib/company-families";
import { readWorkbookSheet } from "../lib/nrc-xlsx";
import { collapseNameSpaces } from "../lib/text-normalize";

const MAX_CHUNK = 1_000;

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

const workbook = process.argv[2];
if (!workbook || workbook.startsWith("--")) {
  console.error("Usage: npx tsx scripts/parse-safety-program.ts <Safety_Program_Data.xlsx> [--out <families.json>] [--chunks <dir>]");
  process.exit(1);
}

const sheet = readWorkbookSheet(new Uint8Array(readFileSync(workbook)), "Safety Program Data");
const headerIndex = sheet.rows.findIndex((row) => row[0] === "DATA_AS_OF");
if (headerIndex < 0) throw new Error("Safety Program Data sheet has no DATA_AS_OF header.");
const headers = sheet.rows[headerIndex] ?? [];
const column = new Map(headers.map((header, position) => [header, position]));
const cell = (row: string[], name: string) => (row[column.get(name) ?? -1] ?? "").trim();

const rows: SafetyProgramRow[] = [];
for (const row of sheet.rows.slice(headerIndex + 1)) {
  const submitting = cell(row, "SUBMITTING_OPID");
  if (!submitting) continue;
  const programs: SafetyProgramRow["programs"] = {};
  for (const program of SAFETY_PROGRAMS) {
    const primary = cell(row, `${program}_PRIMARY_OPID`);
    if (!primary) continue;
    programs[program as SafetyProgram] = {
      primary_opid: primary,
      primary_name: collapseNameSpaces(cell(row, `${program}_PRIMARY_NAME`)),
      status: cell(row, `${program}_STATUS`) || null,
      enter_date: excelDate(cell(row, `${program}_ENTER_DATE`)),
      exit_date: excelDate(cell(row, `${program}_EXIT_DATE`)),
    };
  }
  rows.push({
    submitting_opid: submitting,
    submitting_name: collapseNameSpaces(cell(row, "SUBMITTING_OPID_NAME")),
    submitting_status: cell(row, "SUBMITTING_OPID_STATUS") || null,
    system_type: cell(row, "SYSTEM_TYPE") || null,
    record_source: cell(row, "RECORD_SOURCE") || null,
    record_created: excelDate(cell(row, "RECORD_CREATED")),
    data_as_of: excelDate(cell(row, "DATA_AS_OF")),
    programs,
  });
}

const overrides = JSON.parse(readFileSync(path.join(process.cwd(), "data", "company-overrides.json"), "utf8")) as CompanyOverrides;
const families = deriveCompanyFamilies(rows, overrides);
const dataAsOf = rows.find((row) => row.data_as_of)?.data_as_of ?? null;
const payload = {
  data_as_of: dataAsOf,
  source_url: "https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/data_statistics/pipeline/Safety_Program_Data.zip",
  source_page: "https://www.phmsa.dot.gov/data-and-statistics/pipeline/safety-program-data-pipeline-and-lng-operators",
  rule: "Current links that share at least 3 of the 8 safety programs with the same primary OpID.",
  families,
};

const out = arg("--out");
if (out) {
  writeFileSync(out, JSON.stringify(payload));
  console.error(`Wrote ${families.length} families (${families.reduce((sum, family) => sum + family.opid_count, 0)} OPIDs) to ${out}`);
}

const chunkDir = arg("--chunks");
if (chunkDir) {
  mkdirSync(chunkDir, { recursive: true });
  const snapshot = (dataAsOf ?? "safety-program").slice(0, 10);
  for (let index = 0; index < rows.length; index += MAX_CHUNK) {
    const slice = rows.slice(index, index + MAX_CHUNK);
    const last = index + MAX_CHUNK >= rows.length;
    const body = {
      snapshot_id: snapshot,
      replace: index === 0,
      rebuild: last,
      rows: slice,
    };
    const file = path.join(chunkDir, `safety-program-${String(index / MAX_CHUNK).padStart(3, "0")}.json`);
    writeFileSync(file, JSON.stringify(body));
  }
  console.error(`Wrote ${Math.ceil(rows.length / MAX_CHUNK)} chunks of at most ${MAX_CHUNK} rows to ${chunkDir}`);
}

console.log(JSON.stringify({ rows: rows.length, families: families.length, data_as_of: dataAsOf }, null, 2));

function excelDate(value: string): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  const serial = Number(value);
  if (!Number.isFinite(serial)) return null;
  const ms = Date.UTC(1899, 11, 30) + Math.round(serial * 86400) * 1000;
  return new Date(ms).toISOString();
}
