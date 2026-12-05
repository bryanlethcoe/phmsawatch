import assert from "node:assert/strict";
import test from "node:test";
import { cfrSectionSummary, cfrTrendLabel, ecfrLinkLabel, ecfrUrl } from "@/lib/ecfr";

test("eCFR links use the paragraph anchor eCFR publishes", () => {
  assert.equal(
    ecfrUrl("195.402(a)"),
    "https://www.ecfr.gov/current/title-49/section-195.402#p-195.402(a)",
  );
  assert.equal(
    ecfrUrl("195.402(c)(3)"),
    "https://www.ecfr.gov/current/title-49/section-195.402#p-195.402(c)(3)",
  );
  assert.equal(ecfrUrl("195.402"), "https://www.ecfr.gov/current/title-49/section-195.402");
  assert.equal(ecfrLinkLabel("195.402(a)"), "Read 49 CFR 195.402(a) on eCFR");
});

test("part-level citations link to the part page, including Part 40", () => {
  assert.equal(
    ecfrUrl("195"),
    "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-I/subchapter-D/part-195",
  );
  assert.equal(
    ecfrUrl("192"),
    "https://www.ecfr.gov/current/title-49/subtitle-B/chapter-I/subchapter-D/part-192",
  );
  assert.equal(ecfrUrl("Part 40"), "https://www.ecfr.gov/current/title-49/subtitle-A/part-40");
  assert.equal(ecfrLinkLabel('"193'), "Read 49 CFR Part 193 on eCFR");
});

test("a non-CFR token does not get an eCFR link", () => {
  assert.equal(ecfrUrl("49 U.S.C. 60108/60132"), null);
  assert.equal(ecfrLinkLabel("49 U.S.C. 60108/60132"), null);
  assert.equal(ecfrUrl("not a citation"), null);
});

test("trend labels are looked up from the normalized section", () => {
  assert.equal(cfrTrendLabel("195.402(a)"), "Procedure Manual - General");
  assert.equal(cfrSectionSummary("195.402(a)"), "Procedure Manual - General");
  assert.equal(cfrTrendLabel('"192.605(a)'), "O&M Manual - General");
  assert.equal(cfrTrendLabel("195.452(f)(3)"), "IM - Risk Analysis");
  assert.equal(cfrTrendLabel("195.402"), null);
  assert.equal(cfrTrendLabel("195"), null);
  assert.equal(cfrSectionSummary("195.402(a)", { "195.402(a)": "   " }), null);
  assert.equal(
    cfrSectionSummary("199.1(a)", { "199.1(a)": "Drug Testing - General" }),
    "Drug Testing - General",
  );
});
