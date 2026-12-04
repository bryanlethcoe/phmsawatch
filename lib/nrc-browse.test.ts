import assert from "node:assert/strict";
import test from "node:test";
import { nrcBrowseEligible, nrcNumberQuery } from "@/lib/nrc-read";
import { emptyFilters } from "@/lib/records";

test("the default browse list does not include NRC", () => {
  assert.equal(nrcBrowseEligible(emptyFilters()), false);
  assert.equal(nrcBrowseEligible({ ...emptyFilters(), year: "2026" }), false);
  assert.equal(nrcBrowseEligible({ ...emptyFilters(), q: "Energy Transfer" }), false);
  assert.equal(nrcBrowseEligible({ ...emptyFilters(), company: "energy-transfer" }), false);
});

test("NRC is included for the NRC filter and for a report-number search", () => {
  assert.equal(nrcBrowseEligible({ ...emptyFilters(), recordType: "nrc" }), true);
  assert.equal(nrcBrowseEligible({ ...emptyFilters(), recordType: "nrc", year: "2024" }), true);
  assert.equal(nrcNumberQuery("1473931"), true);
  assert.equal(nrcBrowseEligible({ ...emptyFilters(), q: "1473931" }), true);
  assert.equal(nrcBrowseEligible({ ...emptyFilters(), recordType: "enforcement", q: "1473931" }), false);
  assert.equal(nrcNumberQuery("14739"), false);
  assert.equal(nrcNumberQuery("crude"), false);
});
