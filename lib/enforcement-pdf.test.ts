import assert from "node:assert/strict";
import test from "node:test";
import { nopvDocumentLabel, parseCasePdfs, presentPdfDocumentLabel, standardizePdfDisplayLabel } from "@/lib/enforcement-pdf";

test("an NOPV notice is titled the way PHMSA titles the document", () => {
  assert.equal(
    nopvDocumentLabel("pcp pco"),
    "Notice of Probable Violation, Proposed Civil Penalty and Proposed Compliance Order",
  );
  assert.equal(
    nopvDocumentLabel("Proposed Civil Penalty and Compliance Order"),
    "Notice of Probable Violation, Proposed Civil Penalty and Proposed Compliance Order",
  );
  assert.equal(nopvDocumentLabel("pcp"), "Notice of Probable Violation and Proposed Civil Penalty");
  assert.equal(nopvDocumentLabel("Proposed Civil Penalty"), "Notice of Probable Violation and Proposed Civil Penalty");
  assert.equal(nopvDocumentLabel("pco"), "Notice of Probable Violation and Proposed Compliance Order");
  assert.equal(nopvDocumentLabel("Proposed Compliance Order"), "Notice of Probable Violation and Proposed Compliance Order");
  assert.equal(nopvDocumentLabel("nopv"), "Notice of Probable Violation");
  assert.equal(nopvDocumentLabel("Final Order"), null);
  assert.equal(nopvDocumentLabel("Operator Response to Notice"), null);
});

test("NOPV case files use the notice title and other case types keep theirs", () => {
  const nopv = parseCasePdfs(
    [
      pdf("32026022NOPV", "32026022NOPV_PCP_11022026_(26-363947).pdf"),
      pdf("52026013NOPV", "52026013NOPV_PCO_11182026_(26-365638).pdf"),
      pdf("12026023NOPV", "12026023NOPV_PCP PCO_10082026_(24-296055).pdf"),
      pdf("10000001NOPV", "10000001NOPV_NOPV_01012024_(24-1).pdf"),
      pdf("22026018NOPV", "22026018NOPV_Final Order_11202026_(26-370659).pdf"),
      pdf("32026025NOPV", "32026025NOPV_Operator Response to Notice_11252026_(26-362575).pdf"),
    ].join(" "),
    "32026022NOPV",
  );
  assert.equal(nopv.documents.find((document) => document.url.includes("32026022NOPV_PCP_"))?.label, "Notice of Probable Violation and Proposed Civil Penalty");

  assert.equal(
    parseCasePdfs(pdf("52026013NOPV", "52026013NOPV_PCO_11182026_(26-365638).pdf"), "52026013NOPV").documents[0]?.label,
    "Notice of Probable Violation and Proposed Compliance Order",
  );
  assert.equal(
    parseCasePdfs(pdf("12026023NOPV", "12026023NOPV_PCP PCO_10082026_(24-296055).pdf"), "12026023NOPV").documents[0]?.label,
    "Notice of Probable Violation, Proposed Civil Penalty and Proposed Compliance Order",
  );
  assert.equal(
    parseCasePdfs(pdf("10000001NOPV", "10000001NOPV_NOPV_01012024_(24-1).pdf"), "10000001NOPV").documents[0]?.label,
    "Notice of Probable Violation",
  );
  assert.equal(
    parseCasePdfs(pdf("22026018NOPV", "22026018NOPV_Final Order_11202026_(26-370659).pdf"), "22026018NOPV").documents[0]?.label,
    "Final Order",
  );
  assert.equal(
    parseCasePdfs(pdf("12023053NOPSO", "12023053NOPSO_NOPSO_08112023_(23-264189).pdf"), "12023053NOPSO").documents[0]?.label,
    "Notice of Proposed Safety Order",
  );
  assert.equal(
    parseCasePdfs(pdf("32022074CAO", "32022074CAO_CAO_12072022_(22-1).pdf"), "32022074CAO").documents[0]?.label,
    "Corrective Action Order",
  );
  assert.equal(
    parseCasePdfs(pdf("32026025NOPV", "32026025NOPV_Operator Response to Notice_11252026_(26-362575).pdf"), "32026025NOPV").documents[0]?.label,
    "Operator Response to Notice",
  );
});

test("PDF display labels collapse case, spacing, and punctuation variants", () => {
  assert.equal(standardizePdfDisplayLabel("FinalOrder"), "Final Order");
  assert.equal(standardizePdfDisplayLabel("final order"), "Final Order");
  assert.equal(standardizePdfDisplayLabel("Final Order"), "Final Order");
  assert.equal(standardizePdfDisplayLabel("WarningLetter"), "Warning Letter");
  assert.equal(standardizePdfDisplayLabel("warning letter"), "Warning Letter");
  assert.equal(standardizePdfDisplayLabel("NOPV-PCP-PCO"), "NOPV PCP PCO");
  assert.equal(standardizePdfDisplayLabel("Decision onPetitionforReconsideration"), "Decision on Petition for Reconsideration");
  assert.equal(standardizePdfDisplayLabel("Operator Responseto Notice"), "Operator Response to Notice");
  assert.equal(standardizePdfDisplayLabel("cpf120055002H"), "CPF 120055002H");
  assert.equal(standardizePdfDisplayLabel("Operator Response to Notice\u200b"), "Operator Response to Notice");
  assert.equal(
    presentPdfDocumentLabel("32023005NOPV", "Operator Response to Notice and RFH"),
    "Operator Response to Notice and RFH",
  );
  assert.equal(
    presentPdfDocumentLabel("32026022NOPV", "PCP"),
    "Notice of Probable Violation and Proposed Civil Penalty",
  );
});

test("standardized display labels leave PDF URLs and filenames unchanged", () => {
  const file = "120050004_FinalOrder_01012006_(06-1).pdf";
  const url = pdf("120050004", file);
  const parsed = parseCasePdfs(url, "120050004");
  assert.equal(parsed.documents[0]?.label, "Final Order");
  assert.equal(parsed.documents[0]?.url, url);
  assert.equal(parsed.pdfUrl, url);
  assert.match(parsed.documents[0]?.url ?? "", /FinalOrder/);

  const warningFile = "120091004W_WarningLetter_01012010_(10-1).pdf";
  const warningUrl = pdf("120091004W", warningFile);
  const warning = parseCasePdfs(warningUrl, "120091004W");
  assert.equal(warning.documents[0]?.label, "Warning Letter");
  assert.equal(warning.documents[0]?.url, warningUrl);
  assert.match(warning.documents[0]?.url ?? "", /WarningLetter/);

  const zwUrl = `https://primis.phmsa.dot.gov/enforcement-documents/32023005NOPV/${encodeURIComponent("32023005NOPV_\u200bOperator Response to Notice and RFH_01012023_(23-1).pdf")}`;
  const zw = parseCasePdfs(zwUrl, "32023005NOPV");
  assert.equal(zw.documents[0]?.label.includes("\u200b"), false);
  assert.equal(zw.documents[0]?.url, zwUrl);
  assert.match(zw.documents[0]?.url ?? "", /%E2%80%8B/i);
});

function pdf(cpf: string, file: string): string {
  return `https://primis.phmsa.dot.gov/enforcement-documents/${cpf}/${file.replace(/ /g, "%20")}`;
}
