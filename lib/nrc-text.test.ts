import assert from "node:assert/strict";
import test from "node:test";
import { companyKey } from "@/lib/company-name";
import { normalizeNrcRecord } from "@/lib/nrc-record";
import { rowToNrc } from "@/lib/nrc-store";
import { normalizeNrcMissingField, normalizeNrcStructuredField } from "@/lib/nrc-text";

test("HTML entities decode before the NRC company key is built", () => {
  assert.equal(normalizeNrcStructuredField("MCMORAN OIL &AMP; GAS LLC"), "MCMORAN OIL & GAS LLC");
  assert.equal(companyKey("MCMORAN OIL &AMP; GAS LLC"), "MCMORAN OIL AND GAS");
  assert.equal(companyKey("MCMORAN OIL & GAS LLC"), "MCMORAN OIL AND GAS");

  const record = normalizeNrcRecord({
    seqnos: "954073",
    call_type: "INC",
    incident_type: "PIPELINE",
    responsible_company: "MCMORAN OIL &AMP; GAS LLC",
  });
  assert.equal(record?.responsible_company, "MCMORAN OIL & GAS LLC");
  assert.equal(record?.company_key, "MCMORAN OIL AND GAS");
});

test("NRC structured fields drop trailing backticks, backslashes, commas, and zero-width characters", () => {
  assert.equal(normalizeNrcStructuredField("FAJARDO`"), "FAJARDO");
  assert.equal(normalizeNrcStructuredField("CORPUS CHRISTI\\"), "CORPUS CHRISTI");
  assert.equal(normalizeNrcStructuredField("VICTORVILLE,"), "VICTORVILLE");
  assert.equal(normalizeNrcStructuredField("MOBIL  PIPE  LINE"), "MOBIL PIPE LINE");
  assert.equal(normalizeNrcStructuredField("HOUSTON\u200b"), "HOUSTON");
});

test("legitimate NRC values stay intact", () => {
  assert.equal(normalizeNrcStructuredField('JET "A" FUEL'), 'JET "A" FUEL');
  assert.equal(normalizeNrcStructuredField("UNKNOWN"), "UNKNOWN");
  assert.equal(normalizeNrcStructuredField("NONE"), "NONE");
  assert.equal(normalizeNrcStructuredField("NAN"), "NAN");
  assert.equal(companyKey("UNKNOWN"), null);

  const record = normalizeNrcRecord({
    seqnos: "954073",
    call_type: "INC",
    incident_type: "PIPELINE",
    responsible_company: "UNKNOWN",
    federal_agencies: "NONE",
    materials: [{ name: 'JET "A" FUEL', chris_code: "NAN" }],
  });
  assert.equal(record?.responsible_company, "UNKNOWN");
  assert.equal(record?.company_key, null);
  assert.equal(record?.federal_agencies, "NONE");
  assert.equal(record?.materials[0]?.name, 'JET "A" FUEL');
  assert.equal(record?.materials[0]?.chris_code, "NAN");
});

test("the NRC read path decodes a stored HTML entity and rebuilds the company key", () => {
  const record = rowToNrc({
    seqnos: "954073",
    responsible_company: "MCMORAN OIL &AMP; GAS LLC",
    company_key: "MCMORAN OIL AND AMP GAS",
    city: "FAJARDO`",
    federal_agencies: "NONE",
    materials: [{ name: 'JET "A" FUEL', chris_code: "NAN" }],
  });
  assert.equal(record?.responsible_company, "MCMORAN OIL & GAS LLC");
  assert.equal(record?.company_key, "MCMORAN OIL AND GAS");
  assert.equal(record?.city, "FAJARDO");
  assert.equal(record?.federal_agencies, "NONE");
  assert.equal(record?.materials[0]?.chris_code, "NAN");
});

test("location, platform, and material placeholders become null", () => {
  assert.equal(normalizeNrcMissingField("N/A"), null);
  assert.equal(normalizeNrcMissingField("NA"), null);
  assert.equal(normalizeNrcMissingField("NONE"), null);
  assert.equal(normalizeNrcMissingField("UNKNOWN"), "UNKNOWN");
  assert.equal(normalizeNrcStructuredField("NAN"), "NAN");
  assert.equal(normalizeNrcStructuredField("SODIUM HYPOCHLORITE (15% OR LESS"), "SODIUM HYPOCHLORITE (15% OR LESS");

  const record = normalizeNrcRecord({
    seqnos: "954073",
    call_type: "INC",
    incident_type: "PIPELINE",
    responsible_company: "UNKNOWN",
    federal_agencies: "NONE",
    city: "NONE",
    county: "N/A",
    platform_rig_name: "NA",
    location_block: "NONE",
    materials: [
      { name: "NONE", chris_code: "NAN" },
      { name: "SODIUM HYPOCHLORITE (15% OR LESS", chris_code: "NAN" },
    ],
  });
  assert.equal(record?.responsible_company, "UNKNOWN");
  assert.equal(record?.federal_agencies, "NONE");
  assert.equal(record?.city, null);
  assert.equal(record?.county, null);
  assert.equal(record?.platform_rig_name, null);
  assert.equal(record?.location_block, null);
  assert.equal(record?.materials[0]?.name, null);
  assert.equal(record?.materials[0]?.chris_code, "NAN");
  assert.equal(record?.materials[1]?.name, "SODIUM HYPOCHLORITE (15% OR LESS");
});
