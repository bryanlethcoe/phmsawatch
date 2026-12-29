import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  allFederalSettlements,
  allRelatedFederalActions,
  historicalFederalSettlements,
  incidentLinkedFederalSettlements,
  relatedFederalActionMatchesIncident,
  relatedFederalActionPenaltyLine,
  relatedFederalActionStatusLine,
  relatedFederalActionsForCase,
  relatedFederalActionsForIncident,
  relatedFederalSettlementsForOperator,
} from "@/lib/incident-related-federal-actions";
import { formatCompactMoney, formatMoney } from "@/lib/format";

const RECORD = readFileSync("app/records/[id]/page.tsx", "utf8");
const TIMELINE = readFileSync("app/timelines/[id]/page.tsx", "utf8");
const CHAIN = readFileSync("components/timeline-chain.tsx", "utf8");
const DOJ_PAGE = readFileSync("app/doj-cases/page.tsx", "utf8");
const OPERATOR_PAGE = readFileSync("app/operators/[opid]/[[...variant]]/page.tsx", "utf8");
const RELATED = readFileSync("components/related-federal-actions.tsx", "utf8");
const HEADER = readFileSync("components/site-header.tsx", "utf8");
const FOOTER = readFileSync("components/site-footer.tsx", "utf8");
const DATA = readFileSync("data/incident-related-federal-actions.json", "utf8");
const DOJ_CASES = JSON.parse(readFileSync("data/doj-cases.json", "utf8")) as {
  cases: Array<{ id: string; civil_penalty: number }>;
};
const LINKS = (
  JSON.parse(readFileSync("data/enforcement-incident-links.json", "utf8")) as {
    links: Record<string, Array<{ report_id: string }>>;
  }
).links;
const PENALTY = readFileSync("lib/penalty.ts", "utf8");
const PENALTY_STATS = readFileSync("lib/penalty-stats.ts", "utf8");

const HIGH_CONFIDENCE_IDS = [
  "marathon-2026",
  "south-bow-keystone-2026",
  "plains-refugio-2020",
  "sunoco-wellington-2017",
  "magellan-2017",
  "enbridge-2016",
  "exxonmobil-mayflower-2015",
];

const HIGH_CONFIDENCE_INCIDENTS = [
  "HL-20180111",
  "HL-20210007",
  "HL-20220077",
  "HL-20220239",
  "HL-20230004",
  "HL-20150224",
  "HL-20120041",
  "HL-20110105",
  "HL-20120008",
  "HL-20120009",
  "HL-20150200",
  "HL-20100181",
  "HL-20100221",
  "HL-20130151",
];

test("the Osage Skull Creek settlement is stored as a verified non-PHMSA action for HL-20220172", () => {
  const action = relatedFederalActionsForIncident("HL-20220172", "2022-07-08")[0];
  assert.equal(action?.incident_id, "HL-20220172");
  assert.equal(action?.incident_date, "2022-07-08");
  assert.deepEqual(action?.case_ids, ["42022055NOPSO", "42024010NOPV"]);
  assert.equal(action?.source_date, "2024-01-30");
  assert.equal(action?.lodged_date, "2024-01-30");
  assert.equal(action?.entered_date, "2024-03-26");
  assert.equal(action?.docket, "5:24-cv-00107-J");
  assert.equal(action?.civil_penalty_as_reported, "$7.4 million");
  assert.equal(action?.civil_penalty_statute, "Clean Water Act");
  assert.equal(
    action?.source_url,
    "https://www.justice.gov/archives/opa/pr/oil-companies-pay-74-million-civil-penalties-resolve-us-claims-pipeline-spill-allotted",
  );
  assert.equal(
    action?.entry_source_url,
    "https://www.courtlistener.com/docket/68203405/united-states-v-holly-energy-partners-operating-lp/",
  );
  assert.match(action?.title ?? "", /\$7\.4 Million in Civil Penalties/);
  assert.match(action?.label ?? "", /Separate EPA\/DOJ Clean Water Act action/);
  assert.match(action?.note ?? "", /not PHMSA enforcement/);
  assert.match(action?.note ?? "", /July 8, 2022/);
  assert.match(action?.note ?? "", /Skull Creek/);
  assert.match(action?.note ?? "", /7,110 barrels/);
  assert.match(action?.decree_terms ?? "", /cleanup and remediation/);
  assert.match(action?.decree_terms ?? "", /integrity management improvements/);
  assert.match(action?.decree_terms ?? "", /control room operator training/);
  assert.match(action?.decree_terms ?? "", /expanded tribal spill notification/);
  assert.equal(relatedFederalActionPenaltyLine(action!), "$7.4 million Clean Water Act civil penalty as DOJ reported it");
  assert.equal(relatedFederalActionStatusLine(action!), "Consent decree entered 2024-03-26");
  assert.equal(action?.civil_penalty_as_reported?.includes(".0"), false);
  assert.equal(formatMoney(7_400_000), "$7,400,000");
  assert.equal(formatCompactMoney(7_400_000), "$7.4M");
});

test("the settlement is withheld when the incident date is not July 8, 2022", () => {
  assert.deepEqual(relatedFederalActionsForIncident("HL-20220172", "2022-07-09"), []);
  const osage = relatedFederalActionsForIncident("HL-20220172", "2022-07-08")[0];
  assert.equal(relatedFederalActionMatchesIncident(osage!, "2022-07-08"), true);
  assert.equal(relatedFederalActionsForIncident("HL-20260243", "2022-07-08").length, 0);
});

test("the two Osage PHMSA cases cite HL-20220172 and receive the related federal action", () => {
  assert.deepEqual(
    (LINKS["42022055NOPSO"] ?? []).map((item) => item.report_id),
    ["HL-20220172"],
  );
  assert.deepEqual(
    (LINKS["42024010NOPV"] ?? []).map((item) => item.report_id),
    ["HL-20220172"],
  );
  assert.equal(relatedFederalActionsForCase("42022055NOPSO", ["HL-20220172"]).length, 1);
  assert.equal(relatedFederalActionsForCase("42024010NOPV", ["HL-20220172"]).length, 1);
  assert.equal(relatedFederalActionsForCase("42022055NOPSO", []).length, 0);
  assert.equal(relatedFederalActionsForCase("42022055NOPSO", ["HL-20220171"]).length, 0);
  assert.equal(relatedFederalActionsForCase("42023011NOPV", ["HL-20220172"]).length, 0);
});

test("verified EPA pipeline-release settlements cover the seven high-confidence matches and historical cases", () => {
  const settlements = allFederalSettlements();
  const incidentLinked = incidentLinkedFederalSettlements();
  const historical = historicalFederalSettlements();
  assert.equal(settlements.length, 23);
  assert.equal(incidentLinked.length, 9);
  assert.equal(historical.length, 14);
  for (const id of HIGH_CONFIDENCE_IDS) {
    assert.equal(settlements.some((item) => item.id === id), true, id);
  }
  assert.equal(settlements.some((item) => item.id === "osage-holly-2024"), true);
  assert.equal(settlements.some((item) => item.id === "enbridge-kalamazoo-cleanup-2013"), true);
  assert.equal(settlements.some((item) => item.id === "sunoco-2016"), true);
  assert.equal(settlements.some((item) => item.id === "bp-north-slope-2011"), true);
  assert.equal(
    settlements.some((item) => /clean air act|mplx|transcontinental|transco/i.test(`${item.title} ${item.source_url}`)),
    false,
  );
  const highIncidents = new Set(
    incidentLinked.filter((item) => HIGH_CONFIDENCE_IDS.includes(item.id)).flatMap((item) => item.incidents.map((row) => row.incident_id)),
  );
  assert.deepEqual([...highIncidents].sort(), [...HIGH_CONFIDENCE_INCIDENTS].sort());
  assert.equal(highIncidents.size, 14);
});

test("each high-confidence incident and the Kalamazoo cleanup order resolve on the incident date", () => {
  for (const incidentId of HIGH_CONFIDENCE_INCIDENTS) {
    const actions = relatedFederalActionsForIncident(incidentId);
    assert.equal(actions.length > 0, true, incidentId);
    for (const action of actions) {
      assert.equal(relatedFederalActionsForIncident(incidentId, action.incident_date).some((item) => item.settlement_id === action.settlement_id), true);
      assert.match(action.label, /Separate EPA/);
      assert.match(action.note, /not PHMSA enforcement/);
    }
  }
  const marshall = relatedFederalActionsForIncident("HL-20100181", "2010-07-25");
  assert.equal(marshall.some((item) => item.settlement_id === "enbridge-2016"), true);
  assert.equal(marshall.some((item) => item.kind === "epa_cwa_cleanup_order"), true);
  assert.equal(relatedFederalActionsForIncident("HL-20100181", "2010-07-26").length, 0);
  const marathon = relatedFederalActionsForIncident("HL-20220077", "2022-03-11")[0];
  assert.equal(marathon?.proposed, true);
  assert.equal(marathon?.civil_penalty_as_reported, "more than $7 million");
  assert.equal(relatedFederalActionStatusLine(marathon!), "Proposed settlement announced 2026-12-17");
  assert.equal(relatedFederalActionsForIncident("HL-20180111", "2018-03-20").length, 1);
  assert.equal(relatedFederalActionsForIncident("HL-20210007", "2020-12-09").length, 1);
  assert.equal(relatedFederalActionsForIncident("HL-20220239", "2022-09-25").length, 1);
  assert.equal(relatedFederalActionsForIncident("HL-20120008", "2011-12-10")[0]?.settlement_id, "magellan-2017");
  assert.equal(relatedFederalActionsForIncident("HL-20120009", "2011-12-10")[0]?.settlement_id, "magellan-2017");
  assert.equal(relatedFederalActionsForIncident("HL-20100221", "2010-09-09")[0]?.settlement_id, "enbridge-2016");
});

test("related PHMSA enforcement cases receive the matching EPA action", () => {
  assert.equal(relatedFederalActionsForCase("32022074CAO", ["HL-20230004"]).some((item) => item.settlement_id === "south-bow-keystone-2026"), true);
  assert.equal(relatedFederalActionsForCase("520155011H", ["HL-20150224"]).some((item) => item.settlement_id === "plains-refugio-2020"), true);
  assert.equal(relatedFederalActionsForCase("320125002H", ["HL-20120041"]).some((item) => item.settlement_id === "sunoco-wellington-2017"), true);
  assert.equal(relatedFederalActionsForCase("420115006H", ["HL-20110105"]).some((item) => item.settlement_id === "magellan-2017"), true);
  assert.equal(relatedFederalActionsForCase("320155003H", ["HL-20150200"]).some((item) => item.settlement_id === "magellan-2017"), true);
  assert.equal(relatedFederalActionsForCase("320105008H", ["HL-20100181"]).length, 2);
  assert.equal(relatedFederalActionsForCase("320125013", ["HL-20100181"]).length, 2);
  assert.equal(relatedFederalActionsForCase("420135006H", ["HL-20130151"]).some((item) => item.settlement_id === "exxonmobil-mayflower-2015"), true);
  assert.equal(relatedFederalActionsForCase("420135027", ["HL-20130151"]).some((item) => item.settlement_id === "exxonmobil-mayflower-2015"), true);
  assert.equal(relatedFederalActionsForCase("520065015H", []).some((item) => item.settlement_id === "bp-north-slope-2011"), true);
  assert.equal(relatedFederalActionsForCase("520065015H", ["HL-20100181"]).some((item) => item.settlement_id === "bp-north-slope-2011"), true);
  assert.equal(relatedFederalActionsForCase("420115006H", ["HL-20150200"]).length, 0);
});

test("operator pages can list historical and incident-linked EPA settlements without CAA cases", () => {
  assert.equal(relatedFederalSettlementsForOperator("32147").some((item) => item.id === "marathon-2026"), true);
  assert.equal(relatedFederalSettlementsForOperator("32334").some((item) => item.id === "south-bow-keystone-2026"), true);
  assert.equal(relatedFederalSettlementsForOperator("1541").some((item) => item.id === "bp-north-slope-2011"), true);
  assert.equal(relatedFederalSettlementsForOperator("18718").some((item) => item.id === "sunoco-2016"), true);
  assert.equal(relatedFederalSettlementsForOperator("22610").some((item) => item.id === "magellan-2008"), true);
  assert.equal(relatedFederalSettlementsForOperator("300").some((item) => item.id === "plains-2010"), true);
  assert.equal(relatedFederalSettlementsForOperator("2552").some((item) => item.id === "colonial-2003"), true);
  assert.equal(relatedFederalSettlementsForOperator("30781").some((item) => item.id === "olympic-shell-2003"), true);
  assert.equal(relatedFederalSettlementsForOperator("18273").some((item) => item.id === "olympic-shell-2003"), true);
  assert.equal(relatedFederalSettlementsForOperator("14391").some((item) => item.id === "osage-holly-2024"), true);
  assert.equal(relatedFederalSettlementsForOperator("99999").length, 0);
  assert.match(OPERATOR_PAGE, /relatedFederalSettlementsForOperator/);
  assert.match(OPERATOR_PAGE, /<RelatedFederalActions actions=\{relatedFederalSettlements\} \/>/);
});

test("EPA penalties stay quoted as reported and out of PHMSA penalty totals", () => {
  const plainsEpa = allFederalSettlements().find((item) => item.id === "plains-refugio-2020");
  const plainsDoj = DOJ_CASES.cases.find((item) => item.id === "520155011H");
  const bpEpa = allFederalSettlements().find((item) => item.id === "bp-north-slope-2011");
  const bpDoj = DOJ_CASES.cases.find((item) => item.id === "520065015H");
  const marathon = allFederalSettlements().find((item) => item.id === "marathon-2026");
  const southBow = allFederalSettlements().find((item) => item.id === "south-bow-keystone-2026");
  const plains2010 = allFederalSettlements().find((item) => item.id === "plains-2010");
  assert.equal(plainsEpa?.civil_penalty_as_reported, "$24 million total ($9.45 million Clean Water Act)");
  assert.equal(plainsDoj?.civil_penalty, 14_500_000);
  assert.equal(bpEpa?.civil_penalty_as_reported, "$25 million");
  assert.equal(bpDoj?.civil_penalty, 4_500_000);
  assert.equal(marathon?.civil_penalty_as_reported, "more than $7 million");
  assert.equal(marathon?.proposed, true);
  assert.equal(southBow?.civil_penalty_as_reported, "more than $26.8 million");
  assert.equal(plains2010?.civil_penalty_as_reported, "$3.25 million");
  assert.equal(relatedFederalActionPenaltyLine(plainsEpa!), "$24 million total ($9.45 million Clean Water Act) as EPA reported it");
  for (const settlement of allFederalSettlements()) {
    if (settlement.civil_penalty_as_reported) {
      assert.equal(settlement.civil_penalty_as_reported.includes(".0"), false, settlement.id);
    }
    assert.equal(typeof settlement.civil_penalty_as_reported === "number", false);
  }
  assert.equal(PENALTY.includes("incident-related-federal-actions"), false);
  assert.equal(PENALTY_STATS.includes("incident-related-federal-actions"), false);
  assert.equal(PENALTY.includes("civil_penalty_as_reported"), false);
  assert.equal(
    DOJ_CASES.cases.reduce((sum, item) => sum + item.civil_penalty, 0),
    14_500_000 + 4_500_000 + 15_500_000 + 2_700_000 + 1_425_000,
  );
});

test("record, timeline, operator, and DOJ / EPA pages show the curated actions with outbound EPA or DOJ links", () => {
  assert.match(RECORD, /relatedFederalActionsForIncident/);
  assert.match(RECORD, /relatedFederalActionsForCase/);
  assert.match(RECORD, /<RelatedFederalActions actions=\{relatedFederalActions\} \/>/);
  assert.match(RELATED, /Related federal action/);
  assert.match(RELATED, /Separate EPA\/DOJ action, not PHMSA enforcement/);
  assert.match(RELATED, /not included in PHMSA penalty totals or incident cost totals/);
  assert.match(RELATED, /<SiteLink href=\{action\.source_url\}>/);
  assert.match(CHAIN, /SiteLink/);
  assert.match(CHAIN, /isExternalHref/);
  assert.match(DOJ_PAGE, /DOJ \/ EPA Cases/);
  assert.match(DOJ_PAGE, /incidentLinkedFederalSettlements/);
  assert.match(DOJ_PAGE, /historicalFederalSettlements/);
  assert.match(DOJ_PAGE, /not added to PHMSA penalty totals/);
  assert.match(DOJ_PAGE, /separate EPA\/DOJ/);
  assert.match(DOJ_PAGE, /<SiteLink href=\{settlement\.source_url\}>/);
  assert.match(DOJ_PAGE, /Proposed settlement/);
  assert.match(DOJ_PAGE, /table-scroll/);
  assert.match(HEADER, /DOJ \/ EPA/);
  assert.match(FOOTER, /DOJ \/ EPA Cases/);
  assert.equal(/preview/i.test(DATA), false);
  assert.equal(/preview-only|preview only/i.test(RECORD), false);
  assert.equal(/preview-only|preview only/i.test(TIMELINE), false);
  assert.equal(/preview-only|preview only/i.test(DOJ_PAGE), false);
  assert.equal(allRelatedFederalActions().some((item) => item.incident_id === "HL-20220172"), true);
});
