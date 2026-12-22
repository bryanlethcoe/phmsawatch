import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOutcomesSnapshot,
  classifyOutcome,
  daysBetween,
  filterOutcomesByOpenedYear,
  median,
  outcomesYearFacets,
  outcomesYearLead,
  parseAsOfDate,
  parseOutcomesYearFilter,
  type OutcomeCase,
} from "@/lib/outcomes";
import { formatCompactMoney } from "@/lib/format";

function row(partial: Partial<OutcomeCase> & Pick<OutcomeCase, "case_or_report_id">): OutcomeCase {
  return {
    operator_name: "Example Operator",
    opid: "1",
    region: "Central",
    case_type: "Notice of Probable Violation",
    status: "Closed",
    date: "2024-01-01",
    closed_date: "2024-07-01",
    proposed_penalty: 100_000,
    assessed_penalty: 100_000,
    collected_penalty: 100_000,
    latest_order_type: "Final Order",
    latest_order_date: "2024-06-15",
    data_as_of: "12/02/2026 09AM",
    ...partial,
  };
}

test("classifies assessed, reduced, zero, withdrawn, and open cases from stored fields", () => {
  assert.equal(classifyOutcome(row({ case_or_report_id: "same" })), "assessed_same");
  assert.equal(classifyOutcome(row({ case_or_report_id: "reduced", assessed_penalty: 40_000 })), "assessed_reduced");
  assert.equal(classifyOutcome(row({ case_or_report_id: "zero", assessed_penalty: 0 })), "assessed_zero");
  assert.equal(
    classifyOutcome(
      row({
        case_or_report_id: "withdrawn-date",
        assessed_penalty: null,
        collected_penalty: null,
        penalty_withdrawn_date: "2024-06-01",
      }),
    ),
    "withdrawn",
  );
  assert.equal(
    classifyOutcome(
      row({
        case_or_report_id: "withdrawn-inferred",
        assessed_penalty: null,
        collected_penalty: null,
      }),
    ),
    "withdrawn",
  );
  assert.equal(
    classifyOutcome(
      row({
        case_or_report_id: "open",
        status: "Open",
        closed_date: null,
        assessed_penalty: null,
        collected_penalty: null,
      }),
    ),
    "not_yet_assessed",
  );
  assert.equal(
    classifyOutcome(
      row({
        case_or_report_id: "warning",
        case_type: "Warning Letter",
        proposed_penalty: null,
        assessed_penalty: null,
        collected_penalty: null,
      }),
    ),
    null,
  );
});

test("does not invent a reduction or a close date", () => {
  assert.equal(daysBetween("2024-01-01", "2024-01-11"), 10);
  assert.equal(daysBetween("2024-01-01", null), null);
  assert.equal(daysBetween(null, "2024-01-11"), null);
  assert.equal(median([10, 30, 20]), 20);
  assert.equal(median([10, 20]), 15);
  assert.equal(parseAsOfDate("12/02/2026 09AM"), "2026-12-02");
});

test("regional totals keep proposed and assessed separate and use stored region names", () => {
  const snapshot = buildOutcomesSnapshot(
    [
      row({ case_or_report_id: "c1", region: "Central", proposed_penalty: 100, assessed_penalty: 50 }),
      row({
        case_or_report_id: "w1",
        region: "Western",
        proposed_penalty: 200,
        assessed_penalty: null,
        collected_penalty: null,
        penalty_withdrawn_date: "2024-03-01",
      }),
      row({
        case_or_report_id: "open",
        region: "Western",
        status: "Open",
        closed_date: null,
        proposed_penalty: 300,
        assessed_penalty: null,
        collected_penalty: null,
      }),
      row({
        case_or_report_id: "wl",
        region: "Headquarters",
        case_type: "Warning Letter",
        proposed_penalty: null,
        assessed_penalty: null,
        collected_penalty: null,
      }),
      row({ case_or_report_id: "missing-region", region: null, proposed_penalty: 50, assessed_penalty: 50 }),
    ],
    "postgres",
  );

  assert.equal(snapshot.proposed, 650);
  assert.equal(snapshot.assessed, 100);
  assert.equal(snapshot.assessedCases, 2);
  assert.equal(snapshot.percent, "−84.6%");
  assert.equal(snapshot.proposedCases, 4);
  const western = snapshot.regions.find((item) => item.region === "Western");
  assert.equal(western?.proposed, 500);
  assert.equal(western?.assessed, 0);
  assert.equal(western?.withdrawn, 1);
  assert.equal(western?.notYetAssessed, 1);
  assert.equal(western?.pendingProposed, 300);
  assert.equal(snapshot.regions.find((item) => item.region === "Central")?.pendingProposed, 0);
  assert.equal(snapshot.regions.find((item) => item.region === "Headquarters")?.proposedCases, 0);
  assert.equal(snapshot.regions.find((item) => item.region === "Region not in the source")?.cases, 1);
  assert.equal(snapshot.coverage.withdrawnDatesStored, 1);
  assert.equal(snapshot.withdrawnCases[0]?.withdrawnDate, "2024-03-01");
});

test("says resolution fields are not loaded when the import omitted them", () => {
  const snapshot = buildOutcomesSnapshot(
    [
      row({
        case_or_report_id: "seed-closed",
        assessed_penalty: null,
        collected_penalty: null,
      }),
    ],
    "seed",
  );
  assert.equal(snapshot.coverage.resolutionFieldsLoaded, false);
  assert.equal(snapshot.outcomes[0]?.key, "withdrawn");
  assert.equal(snapshot.withdrawnCases[0]?.withdrawnDateMissing, true);
  assert.equal(snapshot.reductionBasis.length, 0);
});

test("counts stored reduction bases and leaves a blank basis unstated", () => {
  const snapshot = buildOutcomesSnapshot(
    [
      row({
        case_or_report_id: "basis",
        assessed_penalty: 40_000,
        resolution_type: "Consent Order",
        penalty_reduction_basis: ["Additional evidence"],
      }),
      row({
        case_or_report_id: "no-basis",
        assessed_penalty: 10_000,
        resolution_type: "Consent Order",
        penalty_reduction_basis: [],
      }),
    ],
    "postgres",
  );
  assert.deepEqual(snapshot.reductionBasis, [{ label: "Additional evidence", cases: 1 }]);
  assert.equal(snapshot.reducedWithoutBasis, 1);
  assert.equal(snapshot.coverage.resolutionFieldsLoaded, true);
});

test("flags an assessed amount stored without a proposed penalty", () => {
  const snapshot = buildOutcomesSnapshot(
    [
      row({
        case_or_report_id: "odd",
        proposed_penalty: 0,
        assessed_penalty: 46_600,
        collected_penalty: null,
        status: "Open",
        closed_date: null,
      }),
    ],
    "postgres",
  );
  assert.equal(snapshot.outcomes[0]?.key, "incomplete");
  assert.equal(snapshot.outcomes[0]?.label, "Assessed amount stored without a proposed penalty");
  assert.equal(snapshot.coverage.assessedWithoutProposed, 1);
  assert.equal(snapshot.coverage.positiveAssessedWithoutProposed, 1);
  assert.equal(snapshot.coverage.assessedZeroWithoutProposed, 0);
  assert.equal(snapshot.proposed, 0);
  assert.equal(snapshot.assessed, 46_600);
});

test("a year opened filter keeps one year when from and through match, and drops undated cases", () => {
  const records = [
    row({ case_or_report_id: "y2023", date: "2023-06-15", proposed_penalty: 200 }),
    row({ case_or_report_id: "y2024", date: "2024-01-01", proposed_penalty: 100 }),
    row({ case_or_report_id: "undated", date: null, proposed_penalty: 50 }),
  ];
  const facets = outcomesYearFacets(records);
  const sameYear = parseOutcomesYearFilter({ from: "2024", to: "2024" }, facets);
  assert.deepEqual(sameYear, { yearFrom: 2024, yearTo: 2024 });
  const filtered = filterOutcomesByOpenedYear(records, sameYear);
  assert.deepEqual(
    filtered.records.map((record) => record.case_or_report_id),
    ["y2024"],
  );
  assert.equal(filtered.omittedUndated, 1);
  assert.equal(outcomesYearLead(sameYear), "Showing cases opened in 2024.");
  const unfiltered = filterOutcomesByOpenedYear(records, { yearFrom: null, yearTo: null });
  assert.equal(unfiltered.records.length, 3);
  assert.equal(unfiltered.omittedUndated, 0);
  const swapped = parseOutcomesYearFilter({ from: "2024", to: "2023" }, facets);
  assert.deepEqual(swapped, { yearFrom: 2023, yearTo: 2024 });
  const emptyYear = parseOutcomesYearFilter({ from: "2022", to: "2022" }, facets);
  assert.deepEqual(emptyYear, { yearFrom: 2022, yearTo: 2022 });
  assert.equal(filterOutcomesByOpenedYear(records, emptyYear).records.length, 0);
  const snapshot = buildOutcomesSnapshot(filtered.records, "postgres");
  assert.equal(snapshot.enforcementCases, 1);
  assert.equal(snapshot.proposed, 100);
});

test("pending proposed follows the year opened filter and stays with not-yet-assessed cases", () => {
  const records = [
    row({
      case_or_report_id: "open-2023",
      region: "Eastern",
      date: "2023-06-15",
      status: "Open",
      closed_date: null,
      proposed_penalty: 933_200,
      assessed_penalty: null,
      collected_penalty: null,
    }),
    row({
      case_or_report_id: "open-2024",
      region: "Eastern",
      date: "2024-02-01",
      status: "Open",
      closed_date: null,
      proposed_penalty: 100_000,
      assessed_penalty: null,
      collected_penalty: null,
    }),
    row({
      case_or_report_id: "withdrawn-open-amount",
      region: "Eastern",
      date: "2024-03-01",
      proposed_penalty: 50_000,
      assessed_penalty: null,
      collected_penalty: null,
      penalty_withdrawn_date: "2024-08-01",
    }),
  ];
  const all = buildOutcomesSnapshot(records, "postgres");
  assert.equal(all.regions.find((item) => item.region === "Eastern")?.notYetAssessed, 2);
  assert.equal(all.regions.find((item) => item.region === "Eastern")?.pendingProposed, 1_033_200);
  const filtered = filterOutcomesByOpenedYear(records, { yearFrom: 2024, yearTo: 2024 });
  const year = buildOutcomesSnapshot(filtered.records, "postgres");
  assert.equal(year.regions.find((item) => item.region === "Eastern")?.notYetAssessed, 1);
  assert.equal(year.regions.find((item) => item.region === "Eastern")?.pendingProposed, 100_000);
});

test("a withdrawn case named on the DOJ listing keeps the withdrawn group and does not change assessed totals", () => {
  const snapshot = buildOutcomesSnapshot(
    [
      row({
        case_or_report_id: "42023011NOPV",
        region: "Southwest",
        proposed_penalty: 2_473_912,
        assessed_penalty: null,
        collected_penalty: null,
        penalty_withdrawn_date: "2025-04-22",
      }),
      row({
        case_or_report_id: "other-withdrawn",
        region: "Southwest",
        proposed_penalty: 10_000,
        assessed_penalty: null,
        collected_penalty: null,
        penalty_withdrawn_date: "2024-01-01",
      }),
    ],
    "postgres",
    [
      {
        cpfs: ["42023011NOPV"],
        civil_penalty: 1_425_000,
        case_numbers: ["3:25-cv-01001"],
      },
    ],
  );
  assert.equal(snapshot.assessed, 0);
  assert.equal(snapshot.outcomes.find((item) => item.key === "withdrawn")?.cases, 2);
  assert.equal(snapshot.withdrawnCases[0]?.case_or_report_id, "42023011NOPV");
  assert.equal(snapshot.withdrawnCases[0]?.outcome, "withdrawn");
  assert.equal(snapshot.withdrawnCases[0]?.dojListed, true);
  assert.equal(snapshot.withdrawnCases[0]?.dojCivilPenalty, 1_425_000);
  assert.deepEqual(snapshot.withdrawnCases[0]?.dojCaseNumbers, ["3:25-cv-01001"]);
  assert.equal(snapshot.withdrawnCases[1]?.dojListed, false);
});

test("compact money on this page still drops a trailing .0", () => {
  assert.equal(formatCompactMoney(900_000), "$900K");
  assert.equal(formatCompactMoney(7_500_000), "$7.5M");
  assert.equal(formatCompactMoney(2_000_000), "$2M");
});
