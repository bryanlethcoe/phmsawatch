import assert from "node:assert/strict";
import test from "node:test";
import {
  cfrCitationLabel,
  cfrCitationText,
  cfrRedirectTarget,
  cfrSectionAliases,
  displayCfrSection,
  displayCfrSections,
  hasSpecificCfrCitation,
  isPartOnlyCitation,
  normalizeCfrSection,
  normalizeCfrSections,
  partitionCfrCitations,
  planCfrRewrite,
  sectionSlugFromCfr,
} from "@/lib/cfr";
import { writtenCfrSections } from "@/lib/db";
import { normalizeRecord, sectionSlug } from "@/lib/records";
import { topSections } from "@/lib/trends";

test("citation normalizer strips quotes, trailing punctuation, and extra spaces", () => {
  assert.equal(normalizeCfrSection('"195.492'), "195.492");
  assert.equal(normalizeCfrSection('"195'), "195");
  assert.equal(normalizeCfrSection('195.589(c)"'), "195.589(c)");
  assert.equal(normalizeCfrSection('"192.605(a)'), "192.605(a)");
  assert.equal(normalizeCfrSection("“195.402(a)”"), "195.402(a)");
  assert.equal(normalizeCfrSection("‘195.402’"), "195.402");
  assert.equal(normalizeCfrSection("195.402(c) ,"), "195.402(c)");
  assert.equal(normalizeCfrSection("195.402(c);"), "195.402(c)");
  assert.equal(normalizeCfrSection("  195.  402(a) , ; "), "195. 402(a)");
  assert.equal(normalizeCfrSection(' " " '), "");
});

test("a citation list drops blanks and keeps one copy of each section", () => {
  assert.deepEqual(
    normalizeCfrSections(['"195.492', '"195', '195.589(c)"', '"192.605(a)', '"192.605(a)', "  ", 12]),
    ["195.492", "195", "195.589(c)", "192.605(a)"],
  );
});

test("the single-row upsert and the batch upsert store the same cleaned citations", () => {
  const base = normalizeRecord({
    case_or_report_id: "1",
    opid: "1",
    operator_name: "Example",
    record_type: "enforcement",
    cfr_sections: [],
  });
  assert.ok(base);
  const record = { ...base, cfr_sections: ['"195.492', '195.589(c)"', '"195.589(c)"'] };
  const written = writtenCfrSections(record);
  const cleaned = JSON.stringify(["195.492", "195.589(c)"]);
  assert.equal(written.singleRow, cleaned);
  assert.equal(written.batch, cleaned);
});

test("admin import and seed parsing store the cleaned citations", () => {
  const record = normalizeRecord({
    case_or_report_id: "1",
    opid: "1",
    operator_name: "Example",
    record_type: "enforcement",
    cfr_sections: ['"195.492', '"195', '195.589(c)"', '"192.605(a)', '"192.605(a)'],
  });
  assert.deepEqual(record?.cfr_sections, ["195.492", "195", "195.589(c)", "192.605(a)"]);
});

test("quoted slugs redirect to the clean section slug", () => {
  assert.equal(sectionSlug('"192.605(a)'), "192-605-a");
  assert.equal(sectionSlugFromCfr('195.589(c)"'), "195-589-c");
  assert.equal(sectionSlug('"195'), "195");
  assert.equal(cfrRedirectTarget('"192-605-a'), "/cfr/192-605-a");
  assert.equal(cfrRedirectTarget("%22195-492"), "/cfr/195-492");
  assert.equal(cfrRedirectTarget("“192-605-a"), "/cfr/192-605-a");
  assert.equal(cfrRedirectTarget("195-589-c\""), "/cfr/195-589-c");
  assert.equal(cfrRedirectTarget("192-605-a,"), "/cfr/192-605-a");
  assert.equal(cfrRedirectTarget("192-605-a"), null);
  assert.equal(cfrRedirectTarget("192.605(a)"), "/cfr/192-605-a");
});

test("a clean slug still matches a quoted stored citation", () => {
  const aliases = cfrSectionAliases(['"192.605(a)', "192.605(a)", "192.605.a", "195.402"], "192-605-a");
  assert.deepEqual(aliases, ['"192.605(a)', "192.605(a)"]);
  assert.equal(displayCfrSection(aliases), "192.605(a)");
});

test("the same-case rewrite merges duplicates and is idempotent", () => {
  const first = planCfrRewrite(['"195', "195", '195.589(c)"', " ", '"']);
  assert.deepEqual(first.next, ["195", "195.589(c)"]);
  assert.equal(first.changed, true);
  assert.equal(first.duplicatesMerged, 1);
  assert.equal(first.blanksDropped, 2);
  const second = planCfrRewrite(first.next);
  assert.equal(second.changed, false);
  assert.equal(second.duplicatesMerged, 0);
  assert.deepEqual(second.next, first.next);
});

test("a bare part is labeled Part N (general) and a section keeps the section sign", () => {
  assert.equal(isPartOnlyCitation("195"), true);
  assert.equal(isPartOnlyCitation('"195'), true);
  assert.equal(isPartOnlyCitation("192"), true);
  assert.equal(isPartOnlyCitation("193"), true);
  assert.equal(isPartOnlyCitation("190"), true);
  assert.equal(isPartOnlyCitation("199"), true);
  assert.equal(isPartOnlyCitation("Part 40"), true);
  assert.equal(isPartOnlyCitation("40"), true);
  assert.equal(isPartOnlyCitation("189"), false);
  assert.equal(isPartOnlyCitation("200"), false);
  assert.equal(isPartOnlyCitation("195.402(a)"), false);
  assert.equal(cfrCitationLabel("195"), "Part 195 (general)");
  assert.equal(cfrCitationLabel("Part 40"), "Part 40 (general)");
  assert.equal(cfrCitationText("195"), "Part 195 (general)");
  assert.equal(cfrCitationText('"192'), "Part 192 (general)");
  assert.equal(cfrCitationText("195.402(a)"), "§195.402(a)");
  assert.equal(cfrCitationText("193"), "Part 193 (general)");
});

test("part-only tokens stay out of a section ranking and sort after real sections", () => {
  const split = partitionCfrCitations([
    { section: "195.402(a)", count: 10 },
    { section: "195", count: 500 },
    { section: "192.605(a)", count: 4 },
    { section: "Part 40", count: 3 },
  ]);
  assert.deepEqual(
    split.sections.map((row) => row.section),
    ["195.402(a)", "192.605(a)"],
  );
  assert.deepEqual(
    split.parts.map((row) => row.section),
    ["195", "Part 40"],
  );
  assert.deepEqual(displayCfrSections(["195.402(a)", "195", "192.605(b)"]), ["192.605(b)", "195.402(a)", "195"]);
  assert.equal(hasSpecificCfrCitation(["195", "195.402(a)"]), true);
  assert.equal(hasSpecificCfrCitation(["195", "192"]), false);
});

test("the top-cited chart adds counts that normalize to the same section", () => {
  const sections = topSections(
    [
      { section: '"192.605(a)', count: 10 },
      { section: "192.605(a)", count: 3 },
      { section: "195.402", count: 4 },
    ],
    2,
  );
  assert.deepEqual(sections, [
    { label: "192.605(a)", count: 13, href: "/cfr/192-605-a", summary: "O&M Manual - General" },
    { label: "195.402", count: 4, href: "/cfr/195-402", summary: "Procedure Manual" },
  ]);
});
