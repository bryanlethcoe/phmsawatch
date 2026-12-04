import { readFileSync, writeFileSync } from "node:fs";
import { dojCasesFromPageData } from "../lib/doj";

const file = process.argv[2];
const out = process.argv[4] === "--out" ? process.argv[5] : process.argv[3] === "--out" ? process.argv[4] : undefined;
if (!file || file.startsWith("--")) {
  console.error("Usage: npx tsx scripts/parse-doj.ts <doj-cases-page-data.json> --out <payload.json>");
  process.exit(1);
}
const cases = dojCasesFromPageData(JSON.parse(readFileSync(file, "utf8")));
const payload = {
  data_as_of: "2026-12-02",
  cases,
};
if (out) writeFileSync(out, JSON.stringify(payload, null, 2));
console.log(JSON.stringify({ cases: cases.length, cpfs: cases.flatMap((item) => item.cpfs) }, null, 2));
