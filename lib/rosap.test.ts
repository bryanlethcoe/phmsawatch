import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { porterStem } from "@/lib/porter";
import {
  filterRosapReports,
  paginateRosapReports,
  programLabel,
  ROSAP_PAGE_SIZE,
  type RosapReport,
} from "@/lib/rosap";
import { loadRosapSearchIndex, rosapGuide, rosapReports } from "@/lib/rosap-read";
import { parseSearchQuery, searchRosapReports, tokensMatch } from "@/lib/rosap-search";

const PAGE = readFileSync("app/research-and-development/page.tsx", "utf8");
const BROWSER = readFileSync("components/rosap-browser.tsx", "utf8");
const SEARCH = readFileSync("components/rosap-search.tsx", "utf8");
const HEADER = readFileSync("components/site-header.tsx", "utf8");
const FOOTER = readFileSync("components/site-footer.tsx", "utf8");
const SITEMAP = readFileSync("app/sitemap.ts", "utf8");
const ROBOTS = readFileSync("app/robots.ts", "utf8");

test("the ROSA P catalog has 150 records, 124 reports, and 26 videos", () => {
  assert.equal(rosapReports.length, 150);
  assert.equal(rosapReports.filter((report) => report.has_full_text).length, 124);
  assert.equal(rosapReports.filter((report) => report.item_type === "Video").length, 26);
  assert.equal(rosapReports.filter((report) => report.match_status === "matched").length, 100);
  assert.equal(new Set(rosapReports.map((report) => report.rosap_id)).size, 150);
  for (const report of rosapReports) {
    assert.match(report.rosap_url, /^https:\/\/rosap\.ntl\.bts\.gov\/view\/dot\/\d+$/);
    if (report.pipeline_project) {
      assert.match(report.pipeline_project.phmsa_project_url, /^https:\/\/primis\.phmsa\.dot\.gov\/rd\/projects\/\d+\/$/);
    }
  }
});

test("guide links point at PHMSA and ROSA P and the page copy stays original", () => {
  assert.equal(rosapGuide.phmsa_links.length, 16);
  assert.equal(rosapGuide.rosap_collection.url, "https://rosap.ntl.bts.gov/collection_phmsa");
  for (const link of rosapGuide.phmsa_links) {
    assert.match(link.url, /^https:\/\/primis\.phmsa\.dot\.gov\/rd\//);
  }
  assert.match(PAGE, /does not copy PHMSA/);
  assert.match(PAGE, /does not host the ROSA P PDFs or videos/);
  assert.equal(PAGE.includes("primis.phmsa.dot.gov/rd/"), false);
  assert.equal(BROWSER.includes(".pdf"), false);
  assert.equal(SEARCH.includes(".pdf"), false);
  assert.equal(PAGE.includes(".pdf"), false);
});

test("the published page is in the site navigation and sitemap, and is indexable", () => {
  assert.match(HEADER, /href: "\/research-and-development", label: "R&D"/);
  assert.match(SITEMAP, /\/research-and-development/);
  assert.equal(PAGE.includes("index: false"), false);
  assert.equal(PAGE.includes("follow: false"), false);
  assert.equal(/preview/i.test(PAGE), false);
  assert.equal(ROBOTS.includes("research-and-development"), false);
  assert.equal(FOOTER.includes("/research-and-development"), false);
});

test("list filters, sorting, and paging cover the catalog", () => {
  const newest = filterRosapReports(rosapReports, { sort: "newest" });
  const oldest = filterRosapReports(rosapReports, { sort: "oldest" });
  const byTitle = filterRosapReports(rosapReports, { sort: "title" });
  assert.equal(newest[0]?.published_date, "2026-05-29");
  assert.equal(oldest[0]?.year, 2003);
  assert.equal(byTitle[0]?.title.localeCompare(byTitle[1]?.title ?? "") <= 0, true);
  assert.equal(filterRosapReports(rosapReports, { itemType: "Video" }).length, 26);
  assert.equal(filterRosapReports(rosapReports, { match: "matched" }).length, 100);
  assert.equal(filterRosapReports(rosapReports, { program: "Other" }).length, 1);
  assert.equal(filterRosapReports(rosapReports, { fromYear: 2024, toYear: 2026 }).every((report) => (report.year ?? 0) >= 2024), true);
  const page = paginateRosapReports(newest, 1);
  assert.equal(page.items.length, ROSAP_PAGE_SIZE);
  assert.equal(page.total, 150);
});

test("Porter stemming treats corrode and corrosion as the same term", () => {
  assert.equal(porterStem("protecting"), porterStem("protection"));
  assert.equal(porterStem("emissions"), porterStem("emission"));
  assert.equal(tokensMatch("corrode", porterStem("corrode"), "corrosion", porterStem("corrosion")), true);
  const clauses = parseSearchQuery('"cathodic protection" coating');
  assert.equal(clauses[0]?.kind, "phrase");
  assert.equal(clauses[1]?.kind, "term");
});

test("full-text search finds report pages and video metadata", { skip: !existsSync("data/rosap-pages.json.gz") }, () => {
  const index = loadRosapSearchIndex();
  const smoke = {
    "cathodic protection": { reports: 37, top: "34493" },
    "stress corrosion cracking ethanol": { reports: 10, top: "34631" },
    thermite: { reports: 29, top: "74246" },
    "soil survey map unit": { reports: 3, top: "36459" },
    "methane emissions": { reports: 7, top: "56220" },
    "landfill gas component analysis": { reports: 2, top: "34636" },
    encroachment: { reports: 6, top: "34632" },
    "commodity flow": { reports: 5, top: "85043" },
  } as const;
  for (const [query, expected] of Object.entries(smoke)) {
    const hits = searchRosapReports(rosapReports, index, query);
    assert.equal(hits.length, expected.reports, query);
    assert.equal(hits[0]?.report.rosap_id, expected.top, query);
    assert.ok(hits[0]?.snippets.length, query);
    assert.ok(hits[0]?.snippets[0]?.page, query);
    assert.ok(hits.every((hit) => hit.report.rosap_url.startsWith("https://rosap.ntl.bts.gov/view/dot/")));
  }
  const guidebook = searchRosapReports(rosapReports, index, "emergency response guidebook");
  assert.ok(guidebook.length >= 5);
  assert.equal(guidebook[0]?.report.rosap_id, "74116");
  assert.equal(guidebook[1]?.report.rosap_id, "74109");
  const thermite = searchRosapReports(rosapReports, index, "thermite");
  assert.equal(thermite.some((hit) => hit.report.item_type === "Video" && hit.metadataMatch), true);
  const stemmed = searchRosapReports(rosapReports, index, "corrode");
  const corrosion = searchRosapReports(rosapReports, index, "corrosion");
  assert.ok(stemmed.length > 0);
  assert.equal(stemmed.length, corrosion.length);
  const phrase = searchRosapReports(rosapReports, index, '"cathodic protection"');
  const loose = searchRosapReports(rosapReports, index, "cathodic protection");
  assert.ok(phrase.length > 0);
  assert.ok(phrase.length <= loose.length);
});

test("the repository does not host ROSAP PDFs or videos", () => {
  const hosted = hostedMedia(".");
  assert.deepEqual(hosted, []);
});

function hostedMedia(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...hostedMedia(full));
      continue;
    }
    if (/\.(pdf|mp4|mov|webm)$/i.test(entry.name)) found.push(full);
  }
  return found;
}

test("matched pipeline rows keep a PHMSA project link", () => {
  const matched = rosapReports.find((report: RosapReport) => report.pipeline_project);
  assert.ok(matched?.pipeline_project);
  assert.match(BROWSER, /pipeline_project/);
  assert.equal(programLabel("Other PHMSA R&D (hazmat R&D office, LNG transportation study)"), "Other");
});
