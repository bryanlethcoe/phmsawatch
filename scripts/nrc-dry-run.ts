import { writeFileSync } from "node:fs";
import { importNrcWorkbooks } from "../lib/nrc-import";
import type { NrcSourceState } from "../lib/nrc-store";
import type { NrcReport } from "../lib/types";

/** Download and parse the live NRC workbooks. Does not write to the database. */
async function main(): Promise<void> {
  const result = await importNrcWorkbooks({
    dryRun: true,
    ignoreLastModified: true,
    store: {
      async getState(): Promise<NrcSourceState | null> {
        return null;
      },
      async saveState(): Promise<void> {},
      async upsert(records: NrcReport[]) {
        return { upserted: 0, unchanged: records.length };
      },
    },
  });
  if (result.ok) {
    writeFileSync(
      "/tmp/nrc-dry-run-hashes.json",
      JSON.stringify(result.records.map((record) => ({ seqnos: record.seqnos, content_hash: record.content_hash }))),
    );
  }
  const summary = result.ok
    ? {
        ok: true,
        skipped: result.skipped,
        reason: result.reason ?? null,
        year: result.year,
        years: result.years,
        results: result.results,
        scanned: result.scanned,
        drills: result.drills,
        qualified: result.qualified,
        report_1481390_has_address: result.records.some(
          (record) => record.seqnos === "1481390" && /STEILACOOM|UNIT 95|9101/.test(record.description ?? ""),
        ),
      }
    : result;
  console.log(JSON.stringify(summary, null, 2));
  if (!result.ok) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
