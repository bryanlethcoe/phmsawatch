import assert from "node:assert/strict";
import test from "node:test";
import { officialCaseReportPdfUrl } from "@/lib/case-incident-reports";
import { isOfficialIncidentPdf } from "@/lib/incident-links";

const GT_NUMERIC = "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_GasTransmission.pdf?RPTID=102645";
const GT_ENCODED =
  "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_GasTransmission.pdf?RPTID=twSkZBaoQgmUE%2BYDUhj9Qg%3D%3D";
const HL_NUMERIC = "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_HazLiquid.pdf?rptid=157007";
const HL_ENCODED =
  "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_HazLiquid.pdf?rptid=lBbZHWv%2FqSAE%2Fn8mT4A2Zg%3D%3D";
const GD_NUMERIC = "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_GasDistribution.pdf?RPTID=109926";
const GD_ENCODED =
  "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_GasDistribution.pdf?RPTID=qG3m13w4pXY1xaCv%2FoYKAw%3D%3D";
const LNG_NUMERIC = "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_LiquefiedNaturalGas.pdf?RPTID=150123";
const LNG_ENCODED =
  "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_LiquefiedNaturalGas.pdf?RPTID=o577zOh8YW%2FQ3SMdLEp%2B1Q%3D%3D";
const PDM_HL_NUMERIC = "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/PDM_HazLiquid?ReportID=20060137";
const PDM_HL_ENCODED =
  "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/PDM_HazLiquid?ReportID=Sc8iXaw8Vi2OouzcOq8flg%3D%3D";
const PDM_GT_NUMERIC = "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/PDM_GasTransmission.pdf?RPTID=20020039";
const PDM_GT_ENCODED =
  "https://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/PDM_GasTransmission.pdf?RPTID=zoGj0VGyBQq0%2BrFRoS4uaA%3D%3D";

test("encoded pdmLink is preferred over a numeric pdfLink", () => {
  assert.equal(officialCaseReportPdfUrl(GT_NUMERIC, GT_ENCODED), GT_ENCODED);
  assert.equal(officialCaseReportPdfUrl(HL_NUMERIC, HL_ENCODED), HL_ENCODED);
  assert.equal(officialCaseReportPdfUrl(GD_NUMERIC, GD_ENCODED), GD_ENCODED);
  assert.equal(officialCaseReportPdfUrl(LNG_NUMERIC, LNG_ENCODED), LNG_ENCODED);
  assert.equal(officialCaseReportPdfUrl(PDM_HL_NUMERIC, PDM_HL_ENCODED), PDM_HL_ENCODED);
  assert.equal(officialCaseReportPdfUrl(PDM_GT_NUMERIC, PDM_GT_ENCODED), PDM_GT_ENCODED);
});

test("pdfLink is used only when pdmLink is missing or not an official report URL", () => {
  assert.equal(officialCaseReportPdfUrl(GT_NUMERIC, null), GT_NUMERIC);
  assert.equal(officialCaseReportPdfUrl(GT_NUMERIC, ""), GT_NUMERIC);
  assert.equal(officialCaseReportPdfUrl(GT_NUMERIC, "https://example.com/report.pdf"), GT_NUMERIC);
  assert.equal(
    officialCaseReportPdfUrl(GT_NUMERIC, "http://portal.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_GasTransmission.pdf?RPTID=1"),
    GT_NUMERIC,
  );
});

test("unofficial hosts, schemes, and paths are rejected", () => {
  assert.equal(officialCaseReportPdfUrl("https://example.com/report.pdf", "https://evil.example/PDFGenerator/getPublicReport/x"), null);
  assert.equal(
    officialCaseReportPdfUrl(
      "https://portal.phmsa.dot.gov/other/ODES_GasTransmission.pdf?RPTID=102645",
      "https://primis.phmsa.dot.gov/PDFGenerator/getPublicReport/ODES_GasTransmission.pdf?RPTID=abc",
    ),
    null,
  );
  assert.equal(officialCaseReportPdfUrl(null, null), null);
  assert.equal(isOfficialIncidentPdf(GT_ENCODED), true);
  assert.equal(isOfficialIncidentPdf(PDM_HL_ENCODED), true);
  assert.equal(isOfficialIncidentPdf("https://portal.phmsa.dot.gov/PDFGenerator/other"), false);
});
