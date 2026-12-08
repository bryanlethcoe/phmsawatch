import assert from "node:assert/strict";
import test from "node:test";
import { hideRemoved, isPipelineListing, matchFoiaText, printablePdfText } from "@/lib/foia-match";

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

test("a 404 is hidden immediately and a missing file waits 30 days", () => {
  const checked = new Date("2026-08-17T00:00:00Z");
  assert.equal(hideRemoved({ httpStatus: 404, lastSeenAt: checked, checkedAt: checked }), true);
  const recent = new Date(checked.getTime() - 29 * 24 * 60 * 60 * 1000);
  assert.equal(hideRemoved({ httpStatus: 200, lastSeenAt: recent, checkedAt: checked }), false);
  const stale = new Date(checked.getTime() - 30 * 24 * 60 * 60 * 1000);
  assert.equal(hideRemoved({ httpStatus: 200, lastSeenAt: stale, checkedAt: checked }), true);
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
