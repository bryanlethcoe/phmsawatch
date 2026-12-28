import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { failureReportIncidentNotes, failureReports } from "@/lib/failure-report-catalog";
import { incidentNoteForCase } from "@/lib/failure-report-incident-notes";
import {
  FAILURE_REPORT_LISTING_URL,
  FAILURE_REPORT_PAGE_SIZE,
  FAILURE_REPORTS_PATH,
  failureReportsForRecord,
  filterFailureReports,
  loadFailureReports,
  paginateFailureReports,
} from "@/lib/failure-reports";

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE = /(?:\+?1[\s.-])?(?:\(\d{3}\)[\s.-]?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b/;
const HELD_IDS = ["fir-013", "fir-014", "fir-015", "fir-017", "fir-049", "fir-051", "fir-063", "fir-097", "fir-100", "fir-103"];
const PAGE = readFileSync("app/failure-reports/page.tsx", "utf8");
const BROWSER = readFileSync("components/failure-report-browser.tsx", "utf8");
const LIST = readFileSync("components/failure-report-list.tsx", "utf8");
const RECORD = readFileSync("app/records/[id]/page.tsx", "utf8");
const SOURCE = readFileSync("app/source-data/page.tsx", "utf8");
const FOOTER = readFileSync("components/site-footer.tsx", "utf8");
const SITEMAP = readFileSync("app/sitemap.ts", "utf8");
const CATALOG = readFileSync("data/failure-reports.json", "utf8");

function catalogStrings(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) {
    for (const item of value) catalogStrings(item, found);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) catalogStrings(item, found);
  }
  return found;
}

test("the catalog keeps verified listing reports and omits held source links", () => {
  assert.equal(failureReports.length, 103);
  assert.equal(new Set(failureReports.map((report) => report.id)).size, 103);
  assert.equal(new Set(failureReports.map((report) => report.pdfUrl)).size, 103);
  assert.equal(failureReports.filter((report) => report.enforcementIds.length > 0).length, 37);
  assert.equal(new Set(failureReports.flatMap((report) => report.enforcementIds)).size, 44);
  assert.equal(failureReports.filter((report) => report.incidentIds.length > 0).length, 70);
  assert.equal(new Set(failureReports.flatMap((report) => report.incidentIds)).size, 71);
  assert.equal(
    failureReports.filter((report) => report.enforcementIds.length === 0 && report.incidentIds.length === 0).length,
    26,
  );
  for (const id of HELD_IDS) {
    assert.equal(
      failureReports.some((report) => report.id === id),
      false,
      id,
    );
  }
  const columbia = failureReports.find((report) => report.id === "fir-035");
  assert.deepEqual(columbia?.enforcementIds, ["120111013S"]);
  assert.equal(failureReports.some((report) => report.id === "fir-036"), false);
});

test("FOIA reading-room copies stay identified and are not attached as review candidates", () => {
  const foia = failureReports
    .filter((report) => report.foiaDocumentId)
    .map((report) => [report.id, report.foiaDocumentId] as const)
    .sort((left, right) => left[0].localeCompare(right[0]));
  assert.deepEqual(foia, [
    ["fir-004", "c4-14"],
    ["fir-082", "c4-17"],
    ["fir-087", "c4-53"],
  ]);
  assert.equal(CATALOG.includes("review_candidates"), false);
  assert.equal(CATALOG.includes("reviewCandidates"), false);
  const denbury = failureReports.find((report) => report.id === "fir-004");
  assert.ok(denbury);
  assert.deepEqual(
    failureReportsForRecord(failureReports, "42022017NOPV").map((report) => report.id),
    ["fir-004"],
  );
  assert.deepEqual(failureReportsForRecord(failureReports, "42022017NOPV", ["c4-14"]), []);
  assert.deepEqual(
    failureReportsForRecord(failureReports, "HL-20200087", ["c4-14"]),
    [],
  );
  assert.deepEqual(
    failureReportsForRecord(failureReports, "32022074CAO").map((report) => report.id),
    ["fir-001"],
  );
  assert.deepEqual(
    failureReportsForRecord(failureReports, "HL-20230004").map((report) => report.id),
    ["fir-001"],
  );
  assert.deepEqual(failureReportsForRecord(failureReports, "HL-20110390"), []);
});

test("rechecked enforcement documents add two case links and leave leak-history mentions unlinked", () => {
  const shell = failureReports.find((report) => report.id === "fir-089");
  const tennessee = failureReports.find((report) => report.id === "fir-102");
  const magellan = failureReports.find((report) => report.id === "fir-075");
  assert.deepEqual(shell?.enforcementIds, ["420105017H"]);
  assert.deepEqual(shell?.incidentIds, ["HL-20100287"]);
  assert.deepEqual(tennessee?.enforcementIds, ["420121005"]);
  assert.deepEqual(tennessee?.incidentIds, ["GT-20110002"]);
  assert.deepEqual(magellan?.enforcementIds, []);
  assert.deepEqual(magellan?.incidentIds, ["HL-20110412"]);
  assert.deepEqual(
    failureReportsForRecord(failureReports, "420105017H").map((report) => report.id),
    ["fir-089"],
  );
  assert.deepEqual(
    failureReportsForRecord(failureReports, "420121005").map((report) => report.id),
    ["fir-102"],
  );
  assert.deepEqual(failureReportsForRecord(failureReports, "320155003H"), []);
  assert.equal(CATALOG.includes("320155003H"), false);
});

test("verified wrong links and omitted incidents keep PHMSA's listed incident and only link records that exist", () => {
  const notes = readFileSync("data/failure-report-incident-notes.json", "utf8");
  const mismatches = failureReportIncidentNotes.filter((item) => item.kind === "mismatch");
  const omitted = failureReportIncidentNotes.filter((item) => item.kind === "omitted");
  assert.equal(failureReportIncidentNotes.length, 19);
  assert.equal(mismatches.length, 14);
  assert.equal(omitted.length, 5);
  assert.deepEqual(
    mismatches.map((item) => item.caseId).sort(),
    [
      "120081008W",
      "120105001",
      "120105002M",
      "220030001",
      "320035019H",
      "320115010H",
      "320125018",
      "420091001",
      "420105017H",
      "420125035M",
      "420175011",
      "420185021S",
      "520055020H",
      "520070014W",
    ],
  );
  assert.deepEqual(
    omitted.map((item) => [item.caseId, item.verifiedIncidentIds]),
    [
      ["320115006H", ["HL-20110208"]],
      ["420115012", ["HL-20100103", "HL-20100278"]],
      ["420121005", ["GT-20110002"]],
      ["42026010CAO", ["HL-20260213", "HL-20260229"]],
      ["42026027NOPV", ["HL-20230037"]],
    ],
  );
  assert.deepEqual(incidentNoteForCase(failureReportIncidentNotes, "420105017H")?.verifiedIncidentIds, ["HL-20100287"]);
  assert.deepEqual(incidentNoteForCase(failureReportIncidentNotes, "320115010H")?.verifiedIncidentIds, ["HL-20110335"]);
  assert.deepEqual(incidentNoteForCase(failureReportIncidentNotes, "420175011")?.verifiedIncidentIds, ["HL-20170302"]);
  assert.deepEqual(incidentNoteForCase(failureReportIncidentNotes, "420185021S")?.verifiedIncidentIds, ["HL-20170302"]);
  assert.deepEqual(incidentNoteForCase(failureReportIncidentNotes, "420091001")?.verifiedIncidentIds, []);
  assert.match(incidentNoteForCase(failureReportIncidentNotes, "420091001")?.note ?? "", /20080008/);
  assert.deepEqual(incidentNoteForCase(failureReportIncidentNotes, "420125035M")?.verifiedIncidentIds, []);
  const tennessee = incidentNoteForCase(failureReportIncidentNotes, "420121005");
  assert.equal(tennessee?.kind, "omitted");
  assert.match(tennessee?.note ?? "", /listed incident is cited/);
  assert.match(tennessee?.note ?? "", /East Bernard, Texas/);
  assert.equal(tennessee?.note.includes("mismatch"), false);
  for (const caseId of [
    "120020001M",
    "120020005",
    "120040005M",
    "120091007",
    "320031012",
    "320041010W",
    "320205019",
    "420045005W",
    "420175018M",
    "420185001",
    "42022042WL",
    "520025019W",
    "520055022W",
    "520145003S",
  ]) {
    assert.equal(incidentNoteForCase(failureReportIncidentNotes, caseId), null, caseId);
  }
  assert.equal(incidentNoteForCase(failureReportIncidentNotes, "32022074CAO"), null);
  assert.match(RECORD, /incidentNoteForCase/);
  assert.match(RECORD, /incidentNote\.verifiedIncidentIds\.map/);
  assert.match(RECORD, /<Link href=\{`\/records\/\$\{encodeURIComponent\(id\)\}`\}>\{id\}<\/Link>/);
  assert.equal(RECORD.includes("enforcement-incident-links"), false);
  assert.equal(/preview/i.test(notes), false);
  assert.equal(notes.includes("GT-20080008"), false);
});

test("published catalog text has no contact details or blocked PHMSA paths", () => {
  for (const value of catalogStrings(JSON.parse(CATALOG))) {
    assert.equal(EMAIL.test(value), false, value);
    assert.equal(PHONE.test(value), false, value);
    assert.equal(/primis\.phmsa\.dot\.gov\/(?:rd|sdp|tag|matrix)\//i.test(value), false, value);
    assert.equal(value.includes("web.archive.org"), false, value);
  }
  for (const report of failureReports) {
    assert.match(report.pdfUrl, /^https:\/\/www\.phmsa\.dot\.gov\//);
    assert.match(report.reportPageUrl, /^https:\/\/www\.phmsa\.dot\.gov\//);
  }
});

test("filters, sorting, and paging cover the catalog", () => {
  const newest = filterFailureReports(failureReports, { sort: "newest" });
  const oldest = filterFailureReports(failureReports, { sort: "oldest" });
  assert.equal(newest[0]?.failureDate, "2023-02-12");
  assert.equal(oldest[0]?.failureDate, "2003-11-04");
  assert.equal(filterFailureReports(failureReports, { match: "enforcement" }).length, 37);
  assert.equal(filterFailureReports(failureReports, { match: "incident" }).length, 70);
  assert.equal(filterFailureReports(failureReports, { match: "unmatched" }).length, 26);
  assert.equal(filterFailureReports(failureReports, { q: "32022074CAO" })[0]?.id, "fir-001");
  assert.equal(filterFailureReports(failureReports, { state: "KS" }).every((report) => report.state === "KS"), true);
  const page = paginateFailureReports(newest, 1);
  assert.equal(page.items.length, FAILURE_REPORT_PAGE_SIZE);
  assert.equal(page.total, 103);
});

test("a catalog row without a PHMSA PDF is rejected", () => {
  assert.throws(() => loadFailureReports([{ id: "fir-x", operator: "Example Pipeline" }]), /missing pdfUrl/);
});

test("the index, record pages, and source note ship the catalog without a database read", () => {
  const catalog = readFileSync("lib/failure-report-catalog.ts", "utf8");
  const loader = readFileSync("lib/failure-reports.ts", "utf8");
  for (const source of [PAGE, BROWSER, LIST, catalog, loader]) {
    assert.equal(source.includes("@/lib/db"), false);
    assert.equal(source.includes("@/lib/data"), false);
    assert.equal(source.includes("@/lib/public-cache"), false);
  }
  assert.match(PAGE, /does not host the files/);
  assert.match(PAGE, /103 reports|failureReports.length/);
  assert.equal(/preview/i.test(PAGE), false);
  assert.equal(/preview/i.test(LIST), false);
  assert.match(PAGE, /<SiteLink href=\{FAILURE_REPORT_LISTING_URL\}>/);
  assert.match(BROWSER, /<SiteLink className="pdf-link" href=\{report.pdfUrl\}>/);
  assert.match(BROWSER, /<Link href=\{`\/records\/\$\{encodeURIComponent\(id\)\}`\}>/);
  assert.match(LIST, /<SiteLink href=\{report.pdfUrl\}>/);
  assert.match(LIST, /<Link href=\{FAILURE_REPORTS_PATH\}>/);
  assert.match(RECORD, /FailureReportList/);
  assert.match(RECORD, /failureReportsForRecord/);
  assert.match(RECORD, /foia.map\(\(document\) => document.id\)/);
  assert.equal(RECORD.indexOf("<FailureReportList") < RECORD.indexOf("<FoiaReadingRoom"), true);
  assert.match(SOURCE, /href: "\/failure-reports"/);
  assert.match(SOURCE, /103 reports, failures from November 4, 2003/);
  assert.match(SOURCE, /not loaded from the database/);
  assert.match(readFileSync("components/site-header.tsx", "utf8"), /href: "\/failure-reports", label: "Failure Reports"/);
  assert.match(FOOTER, /href="\/failure-reports"/);
  assert.match(SITEMAP, /\/failure-reports/);
  assert.equal(FAILURE_REPORTS_PATH, "/failure-reports");
  assert.equal(FAILURE_REPORT_LISTING_URL, "https://www.phmsa.dot.gov/safety-reports/pipeline-failure-investigation-reports");
});
