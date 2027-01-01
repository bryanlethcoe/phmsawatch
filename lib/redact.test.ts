import assert from "node:assert/strict";
import test from "node:test";
import { nrcContentHash, sealNrcReport } from "@/lib/nrc-hash";
import { normalizeNrcRecord } from "@/lib/nrc-record";
import { nrcRowsForWrite } from "@/lib/nrc-store";
import { redactNarrative, redactNrcDescription } from "@/lib/redact";
import type { NrcReport } from "@/lib/types";

const NAMES = [
  "REPORTED BY LYNN FURGESON",
  "CONTACTED LESTER E. GORDON",
  "SPOKE WITH ORLANDO MITCHELL",
  "CALLER IDENTIFIED AS FRANK WARE",
  "POC: MAKENZIE MILLER",
  "MR MORGAN BOSCH",
  "JEFF RANKIN OF ENTERPRISE CRUDE PIPELINE",
  "ERIC BOZMAN WITH ENERGY TRANSFER",
];

test("cued personal names are redacted", () => {
  for (const line of NAMES) {
    const redacted = redactNarrative(line);
    assert.equal(redacted?.includes("[name redacted]"), true, line);
    assert.equal(/LYNN|FURGESON|LESTER|GORDON|ORLANDO|MITCHELL|FRANK WARE|MAKENZIE|MILLER|MORGAN BOSCH|JEFF RANKIN|ERIC BOZMAN/.test(redacted ?? ""), false, redacted);
  }
  assert.equal(redactNarrative("MR LESTER E. GORDON"), "MR [name redacted]");
  assert.equal(redactNarrative("DR. GEORGE SALEM & ASSOCIATES"), "DR. [name redacted] & ASSOCIATES");
  assert.equal(redactNarrative("REPORTED BY LYNN FURGESON"), "REPORTED BY [name redacted]");
  assert.equal(redactNarrative("JEFF RANKIN OF ENTERPRISE CRUDE PIPELINE"), "[name redacted] OF ENTERPRISE CRUDE PIPELINE");
});

test("place and material phrases without a person cue stay intact", () => {
  const lines = [
    "SHEEN EXTENDED INTO THE ARTHUR KILL.",
    "THE CLAY LAYER WAS EXPOSED DURING EXCAVATION.",
    "A BROWN SLICK WAS OBSERVED ON THE WATER.",
    "BROWN SLICK FROM THE OUTFALL.",
    "MS DEQ, EMA, MS OIL & GAS BOARD",
    "KEURIG DR PEPPER",
    "132 MR MAC DR",
    "SUBDIVISION - MRS SPRINGFIELD LINE",
    "REPORTED BY THE REPORTING PARTY",
    "SPOKE WITH AN UNKNOWN PARTY",
    "CONTACTED THE COAST GUARD",
    "CONTACTED OKLAHOMA CITY FIRE DEPT",
    "REPORTED BY NOAA NESDIS",
    "MS BELMAR PRINCESS",
    "1124 NORTH DR MARTIN LUTHER KING JR BLVD",
    "19480 DR JOHN LAMBERT DR",
    "DEPOT ST AND LAKE DR CLOSEST INTERSECTION",
    "100 WATERS DR SOUTHERN PINES, NC 28387",
    "1200 LAKE CHIPICAN DR. CANTARA PARK",
  ];
  for (const line of lines) {
    assert.equal(redactNarrative(line), line, line);
  }
});

test("emails and bare 10-digit phone numbers are redacted, including NOAA boilerplate", () => {
  const boilerplate =
    "CONTACT THE OPERATIONAL ANALYST AT (301) 683-1403 OR SEND TO OCEANMAP@NOAA.GOV.";
  const redacted = redactNarrative(boilerplate);
  assert.equal(redacted?.includes("OCEANMAP@NOAA.GOV"), false);
  assert.equal(redacted?.includes("683-1403"), false);
  assert.match(redacted ?? "", /\[redacted\]/);
  assert.equal(redactNarrative("CALL 5552014567 FOR THE CALLER"), "CALL [redacted] FOR THE CALLER");
  assert.equal(redactNarrative("UPRMCC@UP.COM"), "[redacted]");
});

test("redaction is stable, so a cron hash compare cannot restore the raw name", () => {
  const raw = "REPORTED BY LYNN FURGESON AT 5552014567. SHEEN IN THE ARTHUR KILL.";
  const once = redactNarrative(raw);
  const twice = redactNarrative(once);
  assert.equal(twice, once);
  assert.equal(once?.includes("LYNN"), false);
  assert.equal(once?.includes("5552014567"), false);
  assert.equal(once?.includes("ARTHUR KILL"), true);

  const base = {
    seqnos: "1473931",
    received_at: null,
    received_on: "2026-09-18",
    call_type: "INC",
    responsible_company: "ENERGY TRANSFER",
    responsible_org_type: null,
    company_key: null,
    incident_type: "PIPELINE",
    incident_cause: null,
    incident_datetime: null,
    incident_dtg: null,
    description: once,
    city: "STERLING HEIGHTS",
    state: "MI",
    county: null,
    latitude: null,
    longitude: null,
    potential: false,
    offshore: null,
    fire_involved: null,
    any_evacuations: null,
    number_evacuated: null,
    any_injuries: null,
    number_injured: null,
    any_fatalities: null,
    number_fatalities: null,
    federal_agencies: null,
    pipeline_type: null,
    dot_regulated: null,
    fixed_object_types: [],
    platform_rig_name: null,
    platform_letter: null,
    location_area: null,
    location_block: null,
    ocsg_number: null,
    ocsp_number: null,
    materials: [],
    match_reasons: [],
    source_year: 2026,
    source_url: null,
    data_as_of: null,
    content_hash: "",
  } satisfies NrcReport;
  const redactedHash = nrcContentHash({ ...base, description: once });
  const repeatedHash = nrcContentHash({ ...base, description: redactNarrative(once) });
  const rawHash = nrcContentHash({ ...base, description: raw });
  assert.equal(repeatedHash, redactedHash);
  assert.notEqual(rawHash, redactedHash);
});

test("NRC 1481390 keeps the Olympia manufactured-home street address and unit out of the description", () => {
  const raw =
    "///THIS IS A PHMSA UPDATE TO NRC ORIGINAL REPORT 1481200///\r\n\r\nTHE UPDATE IS AS FOLLOWS:\r\n\r\nADDRESS LOCATION UPDATE: 9101 STEILACOOM RD SE UNIT 95.\r\n\r\nAPPROXIMATELY 1000 STANDARD CUBIC FEET RELEASED OF NATURAL GAS INTO THE ATMOSPHERE, FROM A NATURAL GAS FUEL LINE.";
  const redacted = redactNrcDescription(raw, "1481390");
  assert.equal(redacted?.includes("STEILACOOM"), false);
  assert.equal(redacted?.includes("UNIT 95"), false);
  assert.equal(redacted?.includes("9101"), false);
  assert.equal(redacted?.includes("ADDRESS LOCATION UPDATE"), false);
  assert.equal(redacted?.includes("MANUFACTURED HOME") ?? false, false);
  assert.match(redacted ?? "", /PHMSA UPDATE TO NRC ORIGINAL REPORT 1481200/);
  const sealed = sealNrcReport({
    seqnos: "1481390",
    received_at: "2026-12-17T20:01:00",
    received_on: "2026-12-17",
    call_type: "INC",
    responsible_company: "PUGET SOUND ENERGY",
    responsible_org_type: "PRIVATE ENTERPRISE",
    company_key: "PUGET SOUND ENERGY",
    incident_type: "PIPELINE",
    incident_cause: "EXPLOSION",
    incident_datetime: "12/15/2026 17:05",
    incident_dtg: "DISCOVERED",
    description: raw,
    city: "OLYMPIA",
    state: "WA",
    county: "THURSTON",
    latitude: null,
    longitude: null,
    potential: false,
    offshore: "N",
    fire_involved: "Y",
    any_evacuations: "N",
    number_evacuated: null,
    any_injuries: "Y",
    number_injured: 1,
    any_fatalities: "Y",
    number_fatalities: 2,
    federal_agencies: null,
    pipeline_type: "SERVICE",
    dot_regulated: "Y",
    fixed_object_types: [],
    platform_rig_name: null,
    platform_letter: null,
    location_area: null,
    location_block: null,
    ocsg_number: null,
    ocsp_number: null,
    materials: [],
    match_reasons: [],
    source_year: 2026,
    source_url: null,
    data_as_of: null,
    content_hash: "",
  });
  assert.equal(sealed.description?.includes("STEILACOOM"), false);
  assert.equal(sealed.city, "OLYMPIA");
});

test("NRC sealing redacts personal information and keeps place fields verbatim", () => {
  const description =
    "REPORTED BY LYNN FURGESON AT OCEANMAP@NOAA.GOV. SHEEN IN THE ARTHUR KILL. CALL 5552014567. 1124 NORTH DR MARTIN LUTHER KING JR BLVD. CALLER'S HOME AT 15 OAK STREET.";
  const city = "STERLING HEIGHTS";
  const county = "MACOMB";
  const federalAgencies = "USCG AND THE NATIONAL RESPONSE CENTER";
  const locationArea = "1124 NORTH DR MARTIN LUTHER KING JR BLVD";
  const record = normalizeNrcRecord({
    seqnos: "1473931",
    call_type: "INC",
    incident_type: "PIPELINE",
    description,
    additional_info: "SPOKE WITH ORLANDO MITCHELL",
    city,
    county,
    federal_agencies: federalAgencies,
    location_area: locationArea,
    data_as_of: "Monday",
  });
  assert.ok(record);
  assert.equal(record.description?.includes("LYNN"), false);
  assert.equal(record.description?.includes("FURGESON"), false);
  assert.equal(record.description?.includes("ORLANDO"), false);
  assert.equal(record.description?.includes("MITCHELL"), false);
  assert.equal(record.description?.includes("[name redacted]"), true);
  assert.equal(record.description?.includes("OCEANMAP@NOAA.GOV"), false);
  assert.equal(record.description?.includes("5552014567"), false);
  assert.equal(record.description?.includes("[redacted]"), true);
  assert.equal(record.description?.includes("ARTHUR KILL"), true);
  assert.equal(record.description?.includes("1124 NORTH DR MARTIN LUTHER KING JR BLVD"), true);
  assert.equal(record.description?.includes("15 OAK STREET"), false);
  assert.equal(record.description?.includes("CALLER'S HOME AT [address redacted]"), true);
  assert.equal(record.city, city);
  assert.equal(record.county, county);
  assert.equal(record.federal_agencies, federalAgencies);
  assert.equal(record.location_area, locationArea);
  assert.notEqual(record.content_hash, nrcContentHash({ ...record, description, content_hash: "" }));

  const written = nrcRowsForWrite([{ ...record, city, content_hash: "stale" }]);
  assert.equal(written[0]?.city, city);
  assert.equal(written[0]?.county, county);
  assert.equal(written[0]?.federal_agencies, federalAgencies);
  assert.equal(written[0]?.location_area, locationArea);
  assert.equal(written[0]?.content_hash, sealNrcReport(record).content_hash);

  const later = sealNrcReport({ ...record, data_as_of: "Tuesday" });
  assert.equal(later.content_hash, record.content_hash);
  assert.equal(sealNrcReport(record).content_hash, record.content_hash);
});
