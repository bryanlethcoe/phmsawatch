import { cronGuard, json, withErrors } from "@/lib/api";
import { refreshPublicData } from "@/lib/public-cache";
import { ensureSchema } from "@/lib/db";
import { importNrcWorkbooks } from "@/lib/nrc-import";
import { getNrcSourceState, saveNrcSourceState, upsertNrcReports } from "@/lib/nrc-store";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}

async function run(request: Request) {
  return withErrors("api/cron/nrc", async () => {
    const denied = cronGuard(request);
    if (denied) return denied;
    await ensureSchema();

    const result = await importNrcWorkbooks({
      store: {
        getState: getNrcSourceState,
        saveState: saveNrcSourceState,
        upsert: (records) => upsertNrcReports(records, { onlyChanged: true }),
      },
    });
    if (!result.ok) return json(result, 502);
    if (result.upserted > 0) refreshPublicData();
    const { records: _records, ...body } = result;
    return json(body);
  });
}
