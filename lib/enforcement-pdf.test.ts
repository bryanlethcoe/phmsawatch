import assert from "node:assert/strict";
import test from "node:test";
import { nopvDocumentLabel, parseCasePdfs } from "@/lib/enforcement-pdf";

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

function pdf(cpf: string, file: string): string {
  return `https://primis.phmsa.dot.gov/enforcement-documents/${cpf}/${file.replace(/ /g, "%20")}`;
}
