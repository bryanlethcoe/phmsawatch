import assert from "node:assert/strict";
import test from "node:test";
import { cfrLabelCount, cfrSectionSummary, cfrTrendLabel, ecfrLinkLabel, ecfrUrl } from "@/lib/ecfr";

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
  assert.equal(cfrTrendLabel("195.402"), "Procedure Manual");
  assert.equal(cfrTrendLabel("195"), "Part 195 - General");
  assert.equal(cfrSectionSummary("193"), "Part 193 - General");
  assert.equal(cfrSectionSummary("40.25(a)"), "DOT Testing - Prior Employer Check");
  assert.equal(cfrSectionSummary("60108(a)(1)"), "49 USC 60108 - Inspection Plan");
  assert.equal(cfrSectionSummary("60132"), "49 USC 60132 - National Pipeline Mapping");
  assert.equal(cfrLabelCount, 1880);
  assert.equal(cfrSectionSummary("195.402(a)", { "195.402(a)": "   " }), null);
  assert.equal(
    cfrSectionSummary("199.1(a)", { "199.1(a)": "Drug Testing - General" }),
    "Drug Testing - General",
  );
});
