import assert from "node:assert/strict";
import test from "node:test";
import {
  verifiedCasesForIncident,
  verifiedMissingCaseIds,
  verifiedMissingIncidentIds,
  verifiedMissingLinksForCase,
} from "@/lib/verified-missing-incident-links";

test("bundled verified missing links cover the five documented cases", () => {
  assert.deepEqual(verifiedMissingCaseIds().sort(), [
    "32024081NOPSO",
    "420131018",
    "42023056NOPSO",
    "42024016CAO",
    "520156007W",
  ]);
  assert.deepEqual(verifiedMissingLinksForCase("32024081NOPSO")?.incident_ids, ["HL-20240163"]);
  assert.deepEqual(verifiedMissingLinksForCase("32024081NOPSO")?.historical_incident_ids, ["HL-20130305"]);
  assert.deepEqual(verifiedMissingLinksForCase("42024016CAO")?.incident_ids, ["HL-20240200"]);
  assert.deepEqual(verifiedMissingLinksForCase("520156007W")?.incident_ids, ["HL-20150302"]);
  assert.equal(verifiedMissingLinksForCase("42023056NOPSO")?.incident_ids.length, 32);
  assert.deepEqual(verifiedMissingLinksForCase("420131018")?.incident_ids, ["GT-20110015"]);
});

test("verified links resolve back from the incident to the case", () => {
  assert.deepEqual(verifiedCasesForIncident("HL-20240163"), ["32024081NOPSO"]);
  assert.deepEqual(verifiedCasesForIncident("HL-20130305"), ["32024081NOPSO"]);
  assert.deepEqual(verifiedCasesForIncident("HL-20140099"), ["42023056NOPSO"]);
  assert.equal(verifiedMissingIncidentIds().includes("HL-20230185"), true);
  assert.deepEqual(verifiedCasesForIncident("HL-20260243"), []);
});
