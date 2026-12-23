import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import guideJson from "@/data/rosap-guide.json";
import reportsJson from "@/data/rosap-reports.json";
import { buildSearchIndex, type IndexedPage } from "@/lib/rosap-search";
import type { RosapGuide, RosapReport } from "@/lib/rosap";

type PageRow = { rosap_id: string; page: number; text: string };

let cachedIndex: IndexedPage[] | null = null;

export const rosapGuide = guideJson as RosapGuide;
export const rosapReports = reportsJson as RosapReport[];

export function loadRosapSearchIndex(): IndexedPage[] {
  if (cachedIndex) return cachedIndex;
  const filePath = path.join(process.cwd(), "data", "rosap-pages.json.gz");
  const pages = JSON.parse(gunzipSync(readFileSync(filePath)).toString("utf8")) as PageRow[];
  cachedIndex = buildSearchIndex(rosapReports, pages);
  return cachedIndex;
}
