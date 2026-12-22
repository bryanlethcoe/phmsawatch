import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCaseOnlyEvent,
  buildIncidentEvent,
  buildNrcOnlyEvent,
  classifyEnforcementChain,
  coverageFromEvents,
  operatorStats,
  timelineHref,
} from "@/lib/timelines";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

function incident(partial: Partial<PhmsaRecord> & Pick<PhmsaRecord, "case_or_report_id">): PhmsaRecord {
  return {
    opid: "32099",
    operator_name: "ENERGY TRANSFER COMPANY",
    system_type: "Hazardous Liquid",
    pipeline_type_raw: null,
    state: "MI",
    region: null,
    record_type: "incident",
    case_type: null,
    how_discovered: null,
    date: "2026-09-18",
    closed_date: null,
    latest_order_type: null,
    latest_order_date: null,
    title: "Other Accident Cause",
    summary: "",
    violation_categories: [],
    cfr_sections: [],
    notice_actions: null,
    cause: null,
    subcause: null,
    commodity: null,
    city: "STERLING HEIGHTS",
    facility_name: null,
    proposed_penalty: null,
    assessed_penalty: null,
    collected_penalty: null,
    status: null,
    source_url: null,
    source_page: null,
    data_as_of: null,
    fatalities: 0,
    injuries: 0,
    property_damage: 780784,
    nrc_report_numbers: ["1473931"],
    ...partial,
  };
}

function enforcement(partial: Partial<PhmsaRecord> & Pick<PhmsaRecord, "case_or_report_id">): PhmsaRecord {
  return {
    ...incident({ case_or_report_id: partial.case_or_report_id }),
    record_type: "enforcement",
    case_type: "Corrective Action Order",
    date: "2026-09-21",
    title: "Corrective Action Order issued",
    nrc_report_numbers: undefined,
    related_incident_reports: [{ report_id: "HL-20260243", system_label: "Hazardous Liquid", report_number: "20260243" }],
    property_damage: null,
    ...partial,
  };
}

function nrc(seqnos: string, received: string): NrcReport {
  return {
    seqnos,
    received_at: `${received}T13:52:00`,
    received_on: received,
    call_type: null,
    responsible_company: "ENERGY TRANSFER",
    responsible_org_type: null,
    company_key: null,
    incident_type: "PIPELINE",
    incident_cause: null,
    incident_datetime: null,
    incident_dtg: null,
    description: null,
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
    content_hash: "x",
  };
}

test("a complete chain needs a loaded incident, a stored NRC number, a loaded NRC report, and a citing case", () => {
  assert.equal(classifyEnforcementChain({ incidentLoaded: true, nrcNumbers: ["1473931"], loadedNrcCount: 1 }), "complete");
  assert.equal(classifyEnforcementChain({ incidentLoaded: false, nrcNumbers: ["1473931"], loadedNrcCount: 1 }), "incident_missing");
  assert.equal(classifyEnforcementChain({ incidentLoaded: true, nrcNumbers: [], loadedNrcCount: 0 }), "nrc_number_missing");
  assert.equal(classifyEnforcementChain({ incidentLoaded: true, nrcNumbers: ["1000001"], loadedNrcCount: 0 }), "nrc_report_missing");
});

test("event steps stay on stored links and show each gap", () => {
  const event = buildIncidentEvent({
    reportId: "HL-20260243",
    incident: incident({ case_or_report_id: "HL-20260243", nrc_report_numbers: ["1473931", "1474066"] }),
    nrcNumbers: ["1473931", "1474066"],
    nrcReports: new Map([["1473931", nrc("1473931", "2026-09-18")]]),
    cases: [enforcement({ case_or_report_id: "42026025CAO" })],
    dojByCpf: new Map(),
  });
  assert.equal(event.status, "complete");
  assert.equal(event.complete, true);
  assert.equal(event.gaps.some((gap) => gap.includes("1474066")), true);
  assert.equal(event.steps.some((step) => step.kind === "nrc" && step.href === "/nrc/1473931"), true);
  assert.equal(event.steps.some((step) => step.kind === "incident" && step.href === "/records/HL-20260243"), true);
  assert.equal(event.steps.some((step) => step.kind === "enforcement" && step.href === "/records/42026025CAO"), true);
  assert.equal(event.steps.filter((step) => step.date).map((step) => step.date).join(","), "2026-09-18,2026-09-18,2026-09-21,2026-09-21");
});

test("missing incident filings and missing NRC numbers stay visible as gaps", () => {
  const missingIncident = buildIncidentEvent({
    reportId: "HL-20010094",
    incident: null,
    cited: { report_id: "HL-20010094", system_label: "Hazardous Liquid", report_number: "20010094" },
    nrcNumbers: [],
    nrcReports: new Map(),
    cases: [enforcement({ case_or_report_id: "120025004", related_incident_reports: [{ report_id: "HL-20010094", system_label: "Hazardous Liquid", report_number: "20010094" }] })],
    dojByCpf: new Map(),
  });
  assert.equal(missingIncident.status, "incident_missing");
  assert.match(missingIncident.gaps.join(" "), /not in the loaded incident archive/);
  assert.equal(missingIncident.steps[0]?.label, "PHMSA incident report");

  const noNrc = buildIncidentEvent({
    reportId: "HL-20100001",
    incident: incident({ case_or_report_id: "HL-20100001", nrc_report_numbers: [] }),
    nrcNumbers: [],
    nrcReports: new Map(),
    cases: [enforcement({ case_or_report_id: "120105001" })],
    dojByCpf: new Map(),
  });
  assert.equal(noNrc.status, "nrc_number_missing");
  assert.match(noNrc.gaps.join(" "), /does not store an NRC report number/);
});

test("an NRC notification is not joined to a PHMSA filing unless the incident stores that number", () => {
  const event = buildNrcOnlyEvent("1473931", nrc("1473931", "2026-09-18"));
  assert.equal(event.status, "nrc_only");
  assert.equal(event.incident, null);
  assert.match(event.gaps.join(" "), /No matching PHMSA incident filing/);
});

test("coverage counts complete and partial cited incidents, and unique linked cases", () => {
  const complete = buildIncidentEvent({
    reportId: "HL-20260243",
    incident: incident({ case_or_report_id: "HL-20260243" }),
    nrcNumbers: ["1473931"],
    nrcReports: new Map([["1473931", nrc("1473931", "2026-09-18")]]),
    cases: [
      enforcement({ case_or_report_id: "42026025CAO" }),
      enforcement({ case_or_report_id: "42026025M", case_type: "Notice of Proposed Safety Order" }),
    ],
    dojByCpf: new Map(),
  });
  const partial = buildIncidentEvent({
    reportId: "HL-20010094",
    incident: null,
    nrcNumbers: [],
    nrcReports: new Map(),
    cases: [enforcement({ case_or_report_id: "120025004" })],
    dojByCpf: new Map(),
  });
  const coverage = coverageFromEvents([complete, partial], { enforcementCases: 10, nrcIncidentWithoutEnforcement: 4 });
  assert.equal(coverage.completeChains, 1);
  assert.equal(coverage.partialChains, 1);
  assert.equal(coverage.citedIncidents, 2);
  assert.equal(coverage.linkedCases, 3);
  assert.equal(coverage.nrcIncidentWithoutEnforcement, 4);
});

test("operator comparison keeps assessed penalties and incident property damage apart", () => {
  const event = buildIncidentEvent({
    reportId: "HL-20260243",
    incident: incident({ case_or_report_id: "HL-20260243", property_damage: 780784 }),
    nrcNumbers: ["1473931"],
    nrcReports: new Map([["1473931", nrc("1473931", "2026-09-18")]]),
    cases: [enforcement({ case_or_report_id: "32026011NOPV", assessed_penalty: 532030, proposed_penalty: 532030, case_type: "Notice of Probable Violation" })],
    dojByCpf: new Map(),
  });
  const stats = operatorStats("32099", "ENERGY TRANSFER COMPANY", [event], []);
  assert.equal(stats.assessed, 532030);
  assert.equal(stats.propertyDamage, 780784);
  assert.equal(stats.completeChains, 1);
  assert.equal(stats.medianDaysNrcToIncident, 0);
  assert.equal(stats.medianDaysIncidentToCase, 3);
});

test("a verified incident link is labeled separately from a Report_Number citation", () => {
  const event = buildIncidentEvent({
    reportId: "HL-20240163",
    incident: incident({ case_or_report_id: "HL-20240163", nrc_report_numbers: [] }),
    nrcNumbers: [],
    nrcReports: new Map(),
    cases: [enforcement({ case_or_report_id: "32024081NOPSO", related_incident_reports: [] })],
    verifiedCaseIds: ["32024081NOPSO"],
    dojByCpf: new Map(),
  });
  assert.equal(event.cases[0]?.link_source, "verified");
  assert.match(event.steps.find((step) => step.kind === "enforcement")?.label ?? "", /verified incident link/);
});

test("a mismatched listed NRC stays visible and the verified NRC is named", () => {
  const event = buildIncidentEvent({
    reportId: "GD-20110065",
    incident: incident({ case_or_report_id: "GD-20110065", nrc_report_numbers: ["974055"] }),
    nrcNumbers: ["974055"],
    nrcReports: new Map([
      ["974055", nrc("974055", "2011-04-26")],
      ["971055", nrc("971055", "2011-03-24")],
    ]),
    cases: [enforcement({ case_or_report_id: "12011001", related_incident_reports: [{ report_id: "GD-20110065", system_label: "Gas Distribution", report_number: "20110065" }] })],
    mismatchNotes: [
      {
        listed_nrc: "974055",
        verified_nrc: "971055",
        note: "PHMSA lists NRC 974055, an unrelated release. The verified NRC report for this incident is",
      },
    ],
    dojByCpf: new Map(),
  });
  assert.equal(event.status, "complete");
  assert.equal(event.steps.some((step) => step.label === "Listed NRC notification" && (step.detail ?? "").includes("974055")), true);
  assert.equal(event.steps.some((step) => step.label === "Verified NRC notification" && (step.detail ?? "").includes("971055")), true);
  assert.match(event.gaps.join(" "), /verified NRC report/);
});

test("withdrawn cases keep PHMSA wording and a case with no Report_Number stays unlinked", () => {
  const withdrawn = enforcement({
    case_or_report_id: "42023011NOPV",
    assessed_penalty: null,
    proposed_penalty: 1000,
    status: "Closed",
    closed_date: "2025-04-22",
    related_incident_reports: [],
  });
  const event = buildCaseOnlyEvent(withdrawn, null);
  assert.equal(event.status, "case_only");
  assert.match(event.cases[0]?.penalty_line ?? "", /Withdrawn, no penalty/);
  assert.equal(timelineHref("HL-20260243"), "/timelines/HL-20260243");
});
