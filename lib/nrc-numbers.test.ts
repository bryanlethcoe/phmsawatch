import assert from "node:assert/strict";
import test from "node:test";
import { parseNrcReportNumbers } from "@/lib/nrc-numbers";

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

test("primary and additional fields combine without duplicating", () => {
  assert.deepEqual(parseNrcReportNumbers("1473931", "14,771,001,477,264", "1477100"), [
    "1473931",
    "1477100",
    "1477264",
  ]);
});
