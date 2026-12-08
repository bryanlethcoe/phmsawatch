import assert from "node:assert/strict";
import test from "node:test";
import { categoryBlock, hideRemoved, isPipelineListing, matchFoiaText, printablePdfText, shouldFollow } from "@/lib/foia-match";

test("a CPF, a WMS id, and a report number are high-confidence matches", () => {
  const links = matchFoiaText("CPF 1-2020-014-CAO and 4-2013-5006H Report 20180092 WMS 22-245663 NRC 1428025 HL-20200087");
  assert.equal(links.some((link) => link.targetId === "12020014CAO" && link.matchConfidence === "high"), true);
  assert.equal(links.some((link) => link.targetId === "420135006H"), true);
  assert.equal(links.some((link) => link.targetId === "20180092" && link.linkType === "incident"), true);
  assert.equal(links.some((link) => link.targetId === "wms:22-245663"), true);
  assert.equal(links.some((link) => link.linkType === "nrc" && link.targetId === "1428025"), true);
  assert.equal(links.some((link) => link.targetId === "HL-20200087"), true);
});

test("a name with no identifier is not auto-attached", () => {
  assert.deepEqual(matchFoiaText("ExxonMobil Pipeline failure investigation"), []);
});

test("a 404 is hidden only after it stays missing for 30 days", () => {
  const checked = new Date("2026-08-17T00:00:00Z");
  assert.equal(hideRemoved({ httpStatus: 404, missingSince: checked, checkedAt: checked }), false);
  assert.equal(hideRemoved({ httpStatus: 200, missingSince: null, checkedAt: checked }), false);
  const stale = new Date(checked.getTime() - 30 * 24 * 60 * 60 * 1000);
  assert.equal(hideRemoved({ httpStatus: 404, missingSince: stale, checkedAt: checked }), true);
});

test("the fingerprint is the Category 4 listing, including its links", () => {
  const html = `
    <p>Category 4 – Frequently Requested Records. See Category 1 - Final Opinions.</p>
    <h2>Category 4 - Frequently Requested Records Under FOIA</h2>
    <a href="/foia/denbury-report">Denbury</a>
    <a href="/news/phmsa-failure-investigation-report-denbury">Failure report</a>
    <footer>Last updated: Friday, July 17, 2026</footer>
  `;
  const block = categoryBlock(html);
  assert.match(block, /\/foia\/denbury-report/);
  assert.match(block, /\/news\/phmsa-failure-investigation-report-denbury/);
  assert.equal(block.includes("Final Opinions"), false);
  assert.equal(shouldFollow("Denbury FIR", "https://www.phmsa.dot.gov/news/phmsa-failure-investigation-report-denbury-gulf-coast-pipelines-llc"), true);
  assert.equal(shouldFollow("Incident page", "https://www.phmsa.dot.gov/incident-reporting/failure-investigation-report-example"), true);
});

test("pipeline listing links stay and logs, grants, hazmat, and CPUC drop", () => {
  assert.equal(isPipelineListing("Weymouth letter", "https://www.phmsa.dot.gov/foia/weymouth-letter"), true);
  assert.equal(isPipelineListing("FY 2016 FOIA log", "https://www.phmsa.dot.gov/foia/fy2016-foia-log"), false);
  assert.equal(
    isPipelineListing("FY 22 Bipartisan Infrastructure Law Grant Awards", "https://www.phmsa.dot.gov/foia/city-graysville-al"),
    false,
  );
  assert.equal(
    isPipelineListing("Reading room", "https://www.phmsa.dot.gov/foia/phmsa-electronic-reading-room"),
    false,
  );
});

test("printable PDF text keeps a CPF that is stored as text", () => {
  const bytes = Buffer.from("....CPF No. 4-2022-017-NOPV....", "utf8");
  assert.equal(matchFoiaText(printablePdfText(bytes)).some((link) => link.targetId === "42022017NOPV"), true);
});
