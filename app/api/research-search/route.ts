import { NextResponse } from "next/server";
import { loadRosapSearchIndex, rosapReports } from "@/lib/rosap-read";
import { searchRosapReports } from "@/lib/rosap-search";

export const runtime = "nodejs";

function numberParam(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
  if (!query) return NextResponse.json({ query: "", hits: [] });
  const hits = searchRosapReports(rosapReports, loadRosapSearchIndex(), query, {
    program: url.searchParams.get("program") ?? "",
    fromYear: numberParam(url.searchParams.get("from")),
    toYear: numberParam(url.searchParams.get("to")),
  });
  return NextResponse.json({
    query,
    total: hits.length,
    hits: hits.map((hit) => ({
      rosap_id: hit.report.rosap_id,
      title: hit.report.title,
      rosap_url: hit.report.rosap_url,
      item_type: hit.report.item_type,
      year: hit.report.year,
      program: hit.report.program,
      matchingPages: hit.matchingPages,
      metadataMatch: hit.metadataMatch,
      snippets: hit.snippets,
      pipeline_project: hit.report.pipeline_project,
    })),
  });
}
