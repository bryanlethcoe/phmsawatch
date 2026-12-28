import assert from "node:assert/strict";
import test from "node:test";
import { parseNrcReportNumbers } from "@/lib/nrc-numbers";
import { normalizeRecord } from "@/lib/records";

test("thousands-grouped run-together numbers split into 6- and 7-digit report numbers", () => {
  assert.deepEqual(parseNrcReportNumbers("14,771,001,477,264"), ["1477100", "1477264"]);
  assert.deepEqual(parseNrcReportNumbers("14771001477264"), ["1477100", "1477264"]);
});

test("a single thousands-formatted report number stays one number", () => {
  assert.deepEqual(parseNrcReportNumbers("1,477,100"), ["1477100"]);
  assert.deepEqual(parseNrcReportNumbers("1,451,754"), ["1451754"]);
  assert.deepEqual(parseNrcReportNumbers("1473931"), ["1473931"]);
  assert.deepEqual(parseNrcReportNumbers(1473931), ["1473931"]);
});

test("comma-separated and comma-stripped pairs both split", () => {
  assert.deepEqual(parseNrcReportNumbers("1451754,1451800"), ["1451754", "1451800"]);
  assert.deepEqual(parseNrcReportNumbers("1451754, 1451800"), ["1451754", "1451800"]);
  assert.deepEqual(parseNrcReportNumbers("14517541451800"), ["1451754", "1451800"]);
});

test("placeholders and an 8-digit fragment are not report numbers", () => {
  assert.deepEqual(parseNrcReportNumbers("NRC NOTIFICATION NOT REQUIRED"), []);
  assert.deepEqual(parseNrcReportNumbers("14771001"), []);
  assert.deepEqual(parseNrcReportNumbers("477264"), ["477264"]);
});

test("an 8-digit token is not truncated to a 6- or 7-digit NRC number", () => {
  assert.deepEqual(parseNrcReportNumbers("14774171"), []);
  assert.equal(parseNrcReportNumbers("14774171").includes("1477417"), false);
  assert.deepEqual(parseNrcReportNumbers("14,774,171"), []);
  assert.deepEqual(parseNrcReportNumbers(14774171), []);
});

test("valid 6- and 7-digit NRC numbers still parse alone and in lists", () => {
  assert.deepEqual(parseNrcReportNumbers("477264"), ["477264"]);
  assert.deepEqual(parseNrcReportNumbers("1473950"), ["1473950"]);
  assert.deepEqual(parseNrcReportNumbers("1477417"), ["1477417"]);
  assert.deepEqual(parseNrcReportNumbers("1473950, 1477417"), ["1473950", "1477417"]);
  assert.deepEqual(parseNrcReportNumbers("1473950 | 1477417"), ["1473950", "1477417"]);
  assert.deepEqual(parseNrcReportNumbers("1473950 1477417"), ["1473950", "1477417"]);
});

test("a mixed list keeps valid NRC numbers and drops an 8-digit token", () => {
  assert.deepEqual(parseNrcReportNumbers("1473950 | 14774171"), ["1473950"]);
  assert.deepEqual(parseNrcReportNumbers("1473950, 14774171"), ["1473950"]);
  assert.deepEqual(parseNrcReportNumbers("1473950 14774171"), ["1473950"]);
  assert.equal(parseNrcReportNumbers("1473950 | 14774171").includes("1477417"), false);
});

test("incident import keeps the primary NRC number and does not store a truncated 8-digit additional number", () => {
  const record = normalizeRecord({
    case_or_report_id: "GD-20260071",
    record_type: "incident",
    opid: "2164",
    operator_name: "CEDAR FALLS MUNICIPAL UTILITY",
    nrc_rpt_num: "1473950",
    additional_nrc_report_numbers: "14774171",
  });
  assert.deepEqual(record?.nrc_report_numbers, ["1473950"]);
  assert.equal(record?.nrc_report_numbers?.includes("1477417"), false);
});

test("primary and additional fields combine without duplicating", () => {
  assert.deepEqual(parseNrcReportNumbers("1473931", "14,771,001,477,264", "1477100"), [
    "1473931",
    "1477100",
    "1477264",
  ]);
});
