import assert from "node:assert/strict";
import test from "node:test";
import {
  cfrRedirectTarget,
  cfrSectionAliases,
  displayCfrSection,
  normalizeCfrSection,
  normalizeCfrSections,
  planCfrRewrite,
  sectionSlugFromCfr,
} from "@/lib/cfr";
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
    { label: "192.605(a)", count: 13, href: "/cfr/192-605-a" },
    { label: "195.402", count: 4, href: "/cfr/195-402" },
  ]);
});
