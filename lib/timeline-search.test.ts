import assert from "node:assert/strict";
import test from "node:test";
import { PAGE_SIZE, parsePage, slicePage } from "@/lib/paging";
import { buildIncidentEvent } from "@/lib/timelines";
import {
  filterTimelineEvents,
  filterTimelineOperators,
  parseTimelineQuery,
  timelineDocMatches,
  timelineListHref,
  timelineSearchDoc,
} from "@/lib/timeline-search";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

function incident(partial: Partial<PhmsaRecord> & Pick<PhmsaRecord, "case_or_report_id">): PhmsaRecord {
  return {
    opid: "32099",
    operator_name: "ENERGY TRANSFER COMPANY",
    system_type: "Hazardous Liquid",
    pipeline_type_raw: "ABANDONED",
    state: "MI",
    region: "Central",
    record_type: "incident",
    case_type: null,
    how_discovered: null,
    date: "2026-09-18",
    closed_date: null,
    latest_order_type: null,
    latest_order_date: null,
    title: "Other Accident Cause",
    summary: "Crude oil released from a pump station header.",
    narrative: "The operator reported a leak at the Sterling Heights station after a gasket failed.",
    violation_categories: [],
    cfr_sections: [],
    notice_actions: null,
    cause: "Equipment Failure",
    subcause: null,
    commodity: "CRUDE OIL",
    city: "STERLING HEIGHTS",
    facility_name: "STERLING STATION",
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
    summary: "PHMSA issued a corrective action order after the release.",
    narrative: null,
    nrc_report_numbers: undefined,
    related_incident_reports: [{ report_id: "HL-20260243", system_label: "Hazardous Liquid", report_number: "20260243" }],
    property_damage: null,
    cfr_sections: ["195.402(a)", "195.452(i)"],
    violation_categories: ["OME Procedural Manual"],
    pipeline_type_raw: "INTERSTATE",
    ...partial,
  };
}

function nrc(seqnos: string): NrcReport {
  return {
    seqnos,
    received_at: "2026-09-18T13:52:00",
    received_on: "2026-09-18",
    call_type: null,
    responsible_company: "ENERGY TRANSFER",
    responsible_org_type: null,
    company_key: null,
    incident_type: "PIPELINE",
    incident_cause: "EQUIPMENT FAILURE",
    incident_datetime: null,
    incident_dtg: null,
    description: "Caller reported a crude oil sheen near the station fence.",
    city: "STERLING HEIGHTS",
    state: "MI",
    county: "MACOMB",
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
    pipeline_type: "TRANSMISSION",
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

function sampleEvent() {
  const incidentRecord = incident({ case_or_report_id: "HL-20260243" });
  const caseRecord = enforcement({ case_or_report_id: "42026025CAO" });
  const nrcRecord = nrc("1473931");
  const event = buildIncidentEvent({
    reportId: "HL-20260243",
    incident: incidentRecord,
    nrcNumbers: ["1473931"],
    nrcReports: new Map([["1473931", nrcRecord]]),
    cases: [caseRecord],
    dojByCpf: new Map(),
  });
  const doc = timelineSearchDoc({
    event,
    incident: incidentRecord,
    cases: [caseRecord],
    nrcReports: [nrcRecord],
    aliases: ["SUNOCO PIPELINE LP"],
    companyNames: ["Energy Transfer", "energy-transfer", "MID - VALLEY PIPELINE CO"],
  });
  return { event, doc, incidentRecord, caseRecord };
}

test("timeline search reads q and ignores compare-page operator params", () => {
  assert.equal(parseTimelineQuery({ q: "  Energy Transfer  ", left: "32099", right: "1845", page: "2" }), "Energy Transfer");
  assert.equal(parseTimelineQuery({ q: ["HL-20260243", "ignored"], left: "1" }), "HL-20260243");
  assert.equal(parseTimelineQuery({ left: "32099", right: "1845" }), "");
  assert.equal(parseTimelineQuery(new URLSearchParams("q=195.402&page=3&left=9")), "195.402");
  assert.equal(parseTimelineQuery({ q: "x".repeat(250) }).length, 200);
});

test("timeline list links keep the search query and drop page 1", () => {
  assert.equal(timelineListHref(""), "/timelines");
  assert.equal(timelineListHref("Energy Transfer"), "/timelines?q=Energy+Transfer");
  assert.equal(timelineListHref("Energy Transfer", 2), "/timelines?q=Energy+Transfer&page=2");
  assert.equal(timelineListHref("", 2), "/timelines?page=2");
});

test("search matches operator, alias, safety-program company, and report identifiers", () => {
  const { doc } = sampleEvent();
  assert.equal(timelineDocMatches(doc, "energy transfer"), true);
  assert.equal(timelineDocMatches(doc, "Sunoco Pipeline"), true);
  assert.equal(timelineDocMatches(doc, "Mid-Valley"), true);
  assert.equal(timelineDocMatches(doc, "energy-transfer"), true);
  assert.equal(timelineDocMatches(doc, "32099"), true);
  assert.equal(timelineDocMatches(doc, "HL-20260243"), true);
  assert.equal(timelineDocMatches(doc, "20260243"), true);
  assert.equal(timelineDocMatches(doc, "42026025CAO"), true);
  assert.equal(timelineDocMatches(doc, "1473931"), true);
});

test("search matches titles, summaries, narratives, locations, pipeline type, CFR, and violation categories", () => {
  const { doc } = sampleEvent();
  assert.equal(timelineDocMatches(doc, "Other Accident Cause"), true);
  assert.equal(timelineDocMatches(doc, "pump station header"), true);
  assert.equal(timelineDocMatches(doc, "gasket failed"), true);
  assert.equal(timelineDocMatches(doc, "Corrective Action Order issued"), true);
  assert.equal(timelineDocMatches(doc, "Sterling Heights"), true);
  assert.equal(timelineDocMatches(doc, "MI"), true);
  assert.equal(timelineDocMatches(doc, "Hazardous Liquid"), true);
  assert.equal(timelineDocMatches(doc, "INTERSTATE"), true);
  assert.equal(timelineDocMatches(doc, "195.402"), true);
  assert.equal(timelineDocMatches(doc, "OME Procedural Manual"), true);
  assert.equal(timelineDocMatches(doc, "crude oil sheen"), true);
  assert.equal(timelineDocMatches(doc, "no-such-timeline-token"), false);
});

test("an empty query keeps every event, and a miss returns none", () => {
  const { event, doc } = sampleEvent();
  const other = buildIncidentEvent({
    reportId: "GT-20260090",
    incident: incident({
      case_or_report_id: "GT-20260090",
      operator_name: "TEXAS GAS TRANSMISSION, LLC",
      opid: "12345",
      title: "Gas transmission leak",
      city: "OWENSBORO",
      state: "KY",
      nrc_report_numbers: [],
    }),
    nrcNumbers: [],
    nrcReports: new Map(),
    cases: [
      enforcement({
        case_or_report_id: "32026032CAO",
        operator_name: "TEXAS GAS TRANSMISSION, LLC",
        opid: "12345",
        related_incident_reports: [{ report_id: "GT-20260090", system_label: "Gas Transmission and Gathering", report_number: "20260090" }],
      }),
    ],
    dojByCpf: new Map(),
  });
  const docs = new Map([
    [event.id, doc],
    [other.id, timelineSearchDoc({ event: other })],
  ]);
  assert.deepEqual(
    filterTimelineEvents([event, other], docs, "").map((item) => item.id),
    [event.id, other.id],
  );
  assert.deepEqual(
    filterTimelineEvents([event, other], docs, "texas gas").map((item) => item.id),
    [other.id],
  );
  assert.deepEqual(filterTimelineEvents([event, other], docs, "no-such-timeline-token"), []);
});

test("search, paging, and compare params stay independent", () => {
  const events = Array.from({ length: PAGE_SIZE + 3 }, (_, index) => {
    const id = `HL-2026${String(index).padStart(4, "0")}`;
    return buildIncidentEvent({
      reportId: id,
      incident: incident({
        case_or_report_id: id,
        operator_name: index < PAGE_SIZE + 1 ? "ENERGY TRANSFER COMPANY" : "OTHER OPERATOR",
        title: index < PAGE_SIZE + 1 ? "Energy Transfer filing" : "Other filing",
      }),
      nrcNumbers: [],
      nrcReports: new Map(),
      cases: [
        enforcement({
          case_or_report_id: `CASE${index}`,
          operator_name: index < PAGE_SIZE + 1 ? "ENERGY TRANSFER COMPANY" : "OTHER OPERATOR",
          opid: index < PAGE_SIZE + 1 ? "32099" : "99999",
          related_incident_reports: [{ report_id: id, system_label: "Hazardous Liquid", report_number: id.slice(3) }],
        }),
      ],
      dojByCpf: new Map(),
    });
  });
  const docs = new Map(events.map((event) => [event.id, timelineSearchDoc({ event })]));
  const query = parseTimelineQuery({ q: "Energy Transfer", page: "2", left: "32099", right: "11111" });
  const matched = filterTimelineEvents(events, docs, query);
  const paged = slicePage(matched, parsePage({ page: "2", q: query, left: "32099" }));
  assert.equal(query, "Energy Transfer");
  assert.equal(matched.length, PAGE_SIZE + 1);
  assert.equal(paged.page, 2);
  assert.equal(paged.items.length, 1);
  assert.equal(timelineListHref(query, paged.page), "/timelines?q=Energy+Transfer&page=2");
  assert.equal(timelineListHref(query, 1).includes("left="), false);
  assert.equal(timelineListHref(query, 1).includes("right="), false);
});

test("operator timeline search uses matching events, aliases, and company names", () => {
  const { event } = sampleEvent();
  const operators = [
    { opid: "32099", operator_name: "ENERGY TRANSFER COMPANY", linkedCases: 2 },
    { opid: "12345", operator_name: "TEXAS GAS TRANSMISSION, LLC", linkedCases: 1 },
  ];
  const extras = {
    aliasesByOpid: new Map([["32099", ["SUNOCO PIPELINE LP"]]]),
    companyNamesByOpid: new Map([["32099", ["Energy Transfer", "energy-transfer"]]]),
  };
  assert.deepEqual(
    filterTimelineOperators(operators, [event], "gasket failed", extras).map((item) => item.opid),
    ["32099"],
  );
  assert.deepEqual(
    filterTimelineOperators(operators, [], "Sunoco", extras).map((item) => item.opid),
    ["32099"],
  );
  assert.deepEqual(
    filterTimelineOperators(operators, [], "energy-transfer", extras).map((item) => item.opid),
    ["32099"],
  );
  assert.deepEqual(filterTimelineOperators(operators, [], "", extras).map((item) => item.opid), ["32099", "12345"]);
  assert.deepEqual(filterTimelineOperators(operators, [], "no-such-operator", extras), []);
});
