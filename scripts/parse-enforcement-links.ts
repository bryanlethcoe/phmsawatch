import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseReportNumberField, type RelatedIncidentReport } from "../lib/incident-links";

const SOURCE = "https://primis.phmsa.dot.gov/enforcement-documents/PHMSA%20Pipeline%20Enforcement%20Raw%20Data.txt";
const MAX_CHUNK = 1_000;

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

const filePath = process.argv[2];
const outPath = arg("--out");
const chunkDir = arg("--chunks");
if (!filePath || filePath.startsWith("--") || (!outPath && !chunkDir)) {
  console.error("Usage: npx tsx scripts/parse-enforcement-links.ts <PHMSA Pipeline Enforcement Raw Data.txt> --out <links.json> [--chunks <dir>]");
  process.exit(1);
}

const rows = parseTsv(readFileSync(filePath, "utf8"));
const links: Record<string, RelatedIncidentReport[]> = {};
let refs = 0;
for (const row of rows) {
  const cpf = (row.CPF_Number ?? "").trim();
  const reportType = (row.Report_Type ?? "").trim();
  const reportNumber = row.Report_Number ?? "";
  if (!cpf) continue;
  if (reportType && reportType.toLowerCase() !== "incident report") continue;
  const reports = parseReportNumberField(reportNumber);
  if (reports.length === 0) continue;
  links[cpf] = reports;
  refs += reports.length;
}

const payload = {
  meta: { source: SOURCE, cases: Object.keys(links).length, refs },
  links,
};

if (outPath) {
  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`);
  console.error(`Wrote ${payload.meta.cases} cases, ${refs} incident refs to ${outPath}`);
}

if (chunkDir) {
  mkdirSync(chunkDir, { recursive: true });
  const updates = Object.entries(links).map(([caseId, related]) => ({
    case_or_report_id: caseId,
    related_incident_reports: related,
  }));
  let index = 0;
  for (let start = 0; start < updates.length; start += MAX_CHUNK) {
    const file = path.join(chunkDir, `enforcement-links-${String(index).padStart(3, "0")}.json`);
    writeFileSync(file, JSON.stringify({ enforcement_links: updates.slice(start, start + MAX_CHUNK) }));
    index += 1;
  }
  console.error(`Wrote ${index} import chunk(s) to ${chunkDir}`);
}

function parseTsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  const headers = splitTsv(lines[0] ?? "");
  return lines.slice(1).map((line) => {
    const cells = splitTsv(line);
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] ?? "";
    });
    return row;
  });
}

function splitTsv(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (char === "\t" && !quoted) {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current);
  return cells;
}
