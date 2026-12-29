import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  allRelatedFederalActions,
  relatedFederalActionMatchesIncident,
  relatedFederalActionPenaltyLine,
  relatedFederalActionStatusLine,
  relatedFederalActionsForCase,
  relatedFederalActionsForIncident,
} from "@/lib/incident-related-federal-actions";
import { formatCompactMoney, formatMoney } from "@/lib/format";

const RECORD = readFileSync("app/records/[id]/page.tsx", "utf8");
const TIMELINE = readFileSync("app/timelines/[id]/page.tsx", "utf8");
const CHAIN = readFileSync("components/timeline-chain.tsx", "utf8");
const DOJ_PAGE = readFileSync("app/doj-cases/page.tsx", "utf8");
const DATA = readFileSync("data/incident-related-federal-actions.json", "utf8");
const LINKS = (
  JSON.parse(readFileSync("data/enforcement-incident-links.json", "utf8")) as {
    links: Record<string, Array<{ report_id: string }>>;
  }
).links;

test("the Osage Skull Creek settlement is stored as a verified non-PHMSA action for HL-20220172", () => {
  const actions = allRelatedFederalActions();
  assert.equal(actions.length, 1);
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
  assert.equal(action?.civil_penalty_as_reported.includes(".0"), false);
  assert.equal(formatMoney(7_400_000), "$7,400,000");
  assert.equal(formatCompactMoney(7_400_000), "$7.4M");
});

test("the settlement is withheld when the incident date is not July 8, 2022", () => {
  assert.deepEqual(relatedFederalActionsForIncident("HL-20220172", "2022-07-09"), []);
  assert.equal(relatedFederalActionMatchesIncident(allRelatedFederalActions()[0]!, "2022-07-08"), true);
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

test("record, timeline, and DOJ pages show the curated action with an outbound DOJ link", () => {
  assert.match(RECORD, /relatedFederalActionsForIncident/);
  assert.match(RECORD, /relatedFederalActionsForCase/);
  assert.match(RECORD, /Related federal action/);
  assert.match(RECORD, /Separate EPA\/DOJ Clean Water Act action, not PHMSA enforcement/);
  assert.match(RECORD, /Non-PHMSA source/);
  assert.match(RECORD, /<SiteLink href=\{action\.source_url\}>/);
  assert.match(RECORD, /<RelatedFederalActions actions=\{relatedFederalActions\} \/>/);
  assert.match(CHAIN, /SiteLink/);
  assert.match(CHAIN, /isExternalHref/);
  assert.match(DOJ_PAGE, /allRelatedFederalActions/);
  assert.match(DOJ_PAGE, /not added to PHMSA penalty totals/);
  assert.match(DOJ_PAGE, /separate EPA\/DOJ Clean Water Act actions, not PHMSA enforcement/);
  assert.match(DOJ_PAGE, /<SiteLink href=\{action\.source_url\}>/);
  assert.equal(/preview/i.test(DATA), false);
  assert.equal(/preview-only|preview only/i.test(RECORD), false);
  assert.equal(/preview-only|preview only/i.test(TIMELINE), false);
  assert.equal(/preview-only|preview only/i.test(DOJ_PAGE), false);
});
