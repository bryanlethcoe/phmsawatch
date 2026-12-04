import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildNrcRecords, NRC_HOME_URL, nrcWorkbookUrl, yearFromWorkbookName } from "../lib/nrc-build";
import type { NrcReport } from "../lib/types";

const MAX_CHUNK = 1_000;

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function usage(): void {
  console.error(`Usage: npx tsx scripts/parse-nrc.ts <CY{YY}.xlsx> --out <records.json> [--chunks <dir>] [--replace] [--year YYYY]`);
  process.exit(1);
}

const workbookPath = process.argv[2];
if (!workbookPath || workbookPath.startsWith("--")) usage();
const outPath = arg("--out");
const chunkDir = arg("--chunks");
const yearArg = arg("--year");
const replace = process.argv.includes("--replace");
if (!outPath && !chunkDir) usage();

const parsedYear = yearArg ? Number(yearArg) : yearFromWorkbookName(path.basename(workbookPath));
if (yearArg && (parsedYear == null || !Number.isInteger(parsedYear) || parsedYear < 1990 || parsedYear > 2100)) {
  console.error("--year must be a four-digit year.");
  process.exit(1);
}
const year = parsedYear;

const bytes = new Uint8Array(readFileSync(workbookPath));
const built = buildNrcRecords(bytes, {
  year,
  sourceUrl: year ? nrcWorkbookUrl(year) : NRC_HOME_URL,
});
const payload = {
  meta: {
    generated: new Date().toISOString(),
    source: year ? nrcWorkbookUrl(year) : NRC_HOME_URL,
    source_page: NRC_HOME_URL,
    year,
    scanned: built.scanned,
    drills: built.drills,
    qualified: built.qualified,
    note: "Oil and gas NRC initial notifications. Emails, phone numbers, and cued personal names are redacted in lib/redact.ts before the content hash is stored.",
  },
  records: built.records,
};

if (outPath) {
  writeFileSync(outPath, JSON.stringify(payload));
  console.error(`Wrote ${built.qualified} qualifying reports (${built.scanned} scanned, ${built.drills} drills) to ${outPath}`);
}

if (chunkDir) {
  mkdirSync(chunkDir, { recursive: true });
  const chunks = chunkRecords(built.records);
  chunks.forEach((records, index) => {
    const file = path.join(chunkDir, `nrc-${String(index).padStart(3, "0")}.json`);
    writeFileSync(
      file,
      JSON.stringify({
        nrc: records,
        replaceExisting: replace && index === 0,
      }),
    );
  });
  console.error(`Wrote ${chunks.length} import chunk(s) to ${chunkDir}`);
}

function chunkRecords(records: NrcReport[]): NrcReport[][] {
  const chunks: NrcReport[][] = [];
  for (let index = 0; index < records.length; index += MAX_CHUNK) {
    chunks.push(records.slice(index, index + MAX_CHUNK));
  }
  return chunks;
}
