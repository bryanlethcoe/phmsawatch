import assert from "node:assert/strict";
import test from "node:test";
import { crawlerDisallow } from "@/lib/crawler-policy";
import { ENTRY_DETAIL_SELECT_LIST, ENTRY_SELECT_LIST } from "@/lib/db";
import { filterCacheKey } from "@/lib/public-cache";
import { emptyFilters } from "@/lib/records";

test("list queries leave narrative and summary text on the detail select", () => {
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("narrative"), false);
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("summary"), false);
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("pdf_documents"), false);
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("property_damage_current"), false);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("property_damage_current"), false);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("narrative"), true);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("summary"), true);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("nrc_report_numbers"), true);
});

test("filter cache keys change when a browse filter changes and ignore page", () => {
  const base = filterCacheKey(emptyFilters());
  const year = filterCacheKey({ ...emptyFilters(), year: "2024" });
  const search = filterCacheKey({ ...emptyFilters(), q: "energy" });
  assert.notEqual(base, year);
  assert.notEqual(base, search);
  assert.equal(filterCacheKey(emptyFilters()), base);
});

test("robots still allows the canonical pages and blocks filter combinations", () => {
  const rules = crawlerDisallow();
  assert.equal(rules.includes("/api/"), true);
  assert.equal(rules.includes("/*?year="), true);
  assert.equal(rules.includes("/*&q="), true);
  assert.equal(rules.some((rule) => rule.includes("page")), false);
  assert.equal(rules.includes("/"), false);
  assert.equal(rules.includes("/cfr"), false);
});
