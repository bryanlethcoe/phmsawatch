import assert from "node:assert/strict";
import test from "node:test";
import { rowToRecord, writtenViolationCategories, type EntryRow } from "@/lib/db";
import { normalizeRecord } from "@/lib/records";
import { normalizeViolationCategories, normalizeViolationCategory } from "@/lib/violation-categories";

const CASE_42022017NOPV = [
  '"Integrity Management',
  "OME Procedural Manual",
  "Operation and/or Maintenance",
  "Public Awareness",
  'Reporting"',
];

test("outer straight quotes, extra spaces, and zero-width characters leave a category", () => {
  assert.equal(normalizeViolationCategory('"Integrity Management'), "Integrity Management");
  assert.equal(normalizeViolationCategory('Reporting"'), "Reporting");
  assert.equal(normalizeViolationCategory('Welding of Steel in Pipelines "'), "Welding of Steel in Pipelines");
  assert.equal(normalizeViolationCategory("  Operation  and/or   Maintenance  "), "Operation and/or Maintenance");
  assert.equal(normalizeViolationCategory("Public\u200b Awareness"), "Public Awareness");
  assert.equal(normalizeViolationCategory('JET "A" FUEL'), 'JET "A" FUEL');
});

test("42022017NOPV quoted categories normalize and deduplicate", () => {
  assert.deepEqual(normalizeViolationCategories(CASE_42022017NOPV), [
    "Integrity Management",
    "OME Procedural Manual",
    "Operation and/or Maintenance",
    "Public Awareness",
    "Reporting",
  ]);
  assert.deepEqual(
    normalizeViolationCategories(['"Integrity Management', "Integrity Management", 'Integrity Management"', "  "]),
    ["Integrity Management"],
  );
});

test("admin import stores the cleaned 42022017NOPV categories", () => {
  const record = normalizeRecord({
    case_or_report_id: "42022017NOPV",
    opid: "1",
    operator_name: "Example",
    record_type: "enforcement",
    violation_categories: CASE_42022017NOPV,
  });
  assert.deepEqual(record?.violation_categories, [
    "Integrity Management",
    "OME Procedural Manual",
    "Operation and/or Maintenance",
    "Public Awareness",
    "Reporting",
  ]);
});

test("historical operator spelling, including the okina backtick, is preserved", () => {
  const record = normalizeRecord({
    case_or_report_id: "GD-20130110",
    opid: "6243",
    operator_name: "HAWAI`IGAS",
    record_type: "incident",
    violation_categories: [],
  });
  assert.equal(record?.operator_name, "HAWAI`IGAS");
});

test("the read path and both upserts store the same cleaned categories", () => {
  const row = {
    case_or_report_id: "42022017NOPV",
    record_type: "enforcement",
    opid: "1",
    operator_name: "Example",
    system_type: null,
    pipeline_type_raw: null,
    state: null,
    region: null,
    case_type: null,
    how_discovered: null,
    event_date: null,
    closed_date: null,
    latest_order_type: null,
    latest_order_date: null,
    title: "Example",
    summary: "",
    violation_categories: CASE_42022017NOPV,
    cfr_sections: [],
    notice_actions: null,
    cause: null,
    subcause: null,
    commodity: null,
    city: null,
    facility_name: null,
    proposed_penalty: null,
    assessed_penalty: null,
    collected_penalty: null,
    status: null,
    source_url: null,
    source_page: null,
    data_as_of: null,
    fatalities: null,
    injuries: null,
    property_damage: null,
  } satisfies EntryRow;
  assert.deepEqual(rowToRecord(row)?.violation_categories, [
    "Integrity Management",
    "OME Procedural Manual",
    "Operation and/or Maintenance",
    "Public Awareness",
    "Reporting",
  ]);

  const base = normalizeRecord({
    case_or_report_id: "42022017NOPV",
    opid: "1",
    operator_name: "Example",
    record_type: "enforcement",
    violation_categories: [],
  });
  assert.ok(base);
  const written = writtenViolationCategories({ ...base, violation_categories: CASE_42022017NOPV });
  const cleaned = JSON.stringify([
    "Integrity Management",
    "OME Procedural Manual",
    "Operation and/or Maintenance",
    "Public Awareness",
    "Reporting",
  ]);
  assert.equal(written.singleRow, cleaned);
  assert.equal(written.batch, cleaned);
});
