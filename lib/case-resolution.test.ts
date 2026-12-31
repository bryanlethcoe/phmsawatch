import assert from "node:assert/strict";
import test from "node:test";
import {
  buildResolutionSnapshot,
  classifyCaseResolution,
  filterResolutionCases,
  formatOperatorResolutionLine,
  formatSharePercent,
  isConsentOrderName,
  namedResolutionOrder,
  operatorResolutionLines,
  parseResolutionKind,
  resolutionKindFromCaseType,
  resolutionPeriodId,
  type ResolutionCase,
} from "@/lib/case-resolution";

function row(partial: Partial<ResolutionCase> & Pick<ResolutionCase, "case_or_report_id">): ResolutionCase {
  return {
    operator_name: "Example Operator",
    opid: "1",
    region: "Central",
    case_type: "Notice of Probable Violation",
    status: "Closed",
    date: "2014-06-01",
    closed_date: "2015-01-01",
    latest_order_type: "Final Order",
    latest_order_date: "2014-12-01",
    ...partial,
  };
}

test("NOPV case type includes numeric IDs and combined PCO notices", () => {
  assert.equal(resolutionKindFromCaseType("Notice of Probable Violation"), "nopv");
  assert.equal(classifyCaseResolution(row({ case_or_report_id: "420135027" }))?.kind, "nopv");
  assert.equal(classifyCaseResolution(row({ case_or_report_id: "42022017NOPV" }))?.kind, "nopv");
  assert.equal(resolutionKindFromCaseType("Warning Letter"), null);
});

test("stored resolution type wins over latest order type, then latest order is the fallback", () => {
  assert.equal(namedResolutionOrder({ resolution_type: "Consent Order", latest_order_type: "Final Order" }), "Consent Order");
  assert.equal(namedResolutionOrder({ resolution_type: null, latest_order_type: "Final Order" }), "Final Order");
  assert.equal(
    classifyCaseResolution(row({ case_or_report_id: "stored-consent", resolution_type: "Consent Order", latest_order_type: "Final Order" }))
      ?.bucket,
    "consent",
  );
  assert.equal(
    classifyCaseResolution(row({ case_or_report_id: "fallback-final", resolution_type: null, latest_order_type: "Final Order" }))?.bucket,
    "final_order",
  );
});

test("an explicit withdrawal takes precedence over a stored Final Order", () => {
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "withdrawn-after-final",
        resolution_type: "Withdrawn",
        latest_order_type: "Final Order",
        penalty_withdrawn_date: "2015-02-01",
      }),
    )?.bucket,
    "other",
  );
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "withdrawn-date-only",
        resolution_type: "Final Order",
        latest_order_type: "Final Order",
        penalty_withdrawn_date: "2015-02-01",
      }),
    )?.bucket,
    "other",
  );
});

test("Decision on Petition for Reconsideration after a Final Order counts as Final Order", () => {
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "reconsider",
        resolution_type: "Decision for Reconsideration",
        latest_order_type: "Decision for Reconsideration",
      }),
    )?.bucket,
    "final_order",
  );
});

test("consent names include agreement, order, and compromise variants", () => {
  assert.equal(isConsentOrderName("Consent Agreement"), true);
  assert.equal(isConsentOrderName("Consent Order"), true);
  assert.equal(isConsentOrderName("Consent Agreement and Order"), true);
  assert.equal(isConsentOrderName("Compromise Agreement and Order"), true);
  assert.equal(isConsentOrderName("Final Order"), false);
  assert.equal(
    classifyCaseResolution(row({ case_or_report_id: "compromise", latest_order_type: "Compromise Agreement and Order" }))?.bucket,
    "consent",
  );
});

test("when a later consent order is stored, consent wins over an earlier Final Order name", () => {
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "later-consent",
        resolution_type: "Consent Order",
        latest_order_type: "Consent Order",
      }),
    )?.bucket,
    "consent",
  );
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "later-final",
        resolution_type: "Final Order",
        latest_order_type: "Final Order",
      }),
    )?.bucket,
    "final_order",
  );
});

test("an open NOPV with an issued resolving order counts as resolved", () => {
  const classified = classifyCaseResolution(
    row({
      case_or_report_id: "open-but-ordered",
      status: "Open",
      closed_date: null,
      latest_order_type: "Consent Order",
    }),
  );
  assert.equal(classified?.bucket, "consent");
  assert.equal(classified?.resolved, true);
});

test("an open NOPV with no resolving order stays open", () => {
  const classified = classifyCaseResolution(
    row({
      case_or_report_id: "still-open",
      status: "Open",
      closed_date: null,
      latest_order_type: null,
      resolution_type: null,
    }),
  );
  assert.equal(classified?.bucket, "open");
  assert.equal(classified?.resolved, false);
});

test("a closed NOPV with no order counts as Other", () => {
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "closed-none",
        latest_order_type: null,
        resolution_type: null,
      }),
    )?.bucket,
    "other",
  );
});

test("NOPV Other includes Other Order", () => {
  assert.equal(
    classifyCaseResolution(row({ case_or_report_id: "other-order", latest_order_type: "Other Order", resolution_type: "Other Order" }))
      ?.bucket,
    "other",
  );
});

test("CAO initiating order stays open until the case is closed or a later order is stored", () => {
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "cao-open",
        case_type: "Corrective Action Order",
        status: "Open",
        closed_date: null,
        latest_order_type: "Corrective Action Order",
      }),
    )?.bucket,
    "open",
  );
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "cao-closed",
        case_type: "Corrective Action Order",
        latest_order_type: "Corrective Action Order",
      }),
    )?.bucket,
    "closed_or_lifted",
  );
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "cao-decision",
        case_type: "Corrective Action Order",
        status: "Open",
        closed_date: null,
        latest_order_type: "Decision on CAO",
      }),
    )?.bucket,
    "decision_on_cao",
  );
});

test("NOPSO cases stored as Safety Order classify consent, Safety Order, and withdrawal", () => {
  assert.equal(resolutionKindFromCaseType("Safety Order"), "nopso");
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "12023053NOPSO",
        case_type: "Safety Order",
        latest_order_type: "Consent Order",
      }),
    )?.bucket,
    "consent",
  );
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "420105016S",
        case_type: "Safety Order",
        latest_order_type: "Safety Order",
      }),
    )?.bucket,
    "safety_order",
  );
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "nopso-withdrawn",
        case_type: "Safety Order",
        resolution_type: "Withdrawn",
        latest_order_type: null,
      }),
    )?.bucket,
    "withdrawn",
  );
});

test("NOA closed with no order is distinct from Order Directing Amendment", () => {
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "noa-amended",
        case_type: "Notice of Amendment",
        latest_order_type: null,
      }),
    )?.bucket,
    "closed_no_order",
  );
  assert.equal(
    classifyCaseResolution(
      row({
        case_or_report_id: "noa-directing",
        case_type: "Notice of Amendment",
        latest_order_type: "Order Directing Amendment",
      }),
    )?.bucket,
    "directing_amendment",
  );
});

test("share percentages are of resolved cases and drop a trailing .0", () => {
  assert.equal(formatSharePercent(1431, 1588), "90.1%");
  assert.equal(formatSharePercent(115, 1588), "7.2%");
  assert.equal(formatSharePercent(42, 1588), "2.6%");
  assert.equal(formatSharePercent(1, 2), "50%");
  assert.equal(formatSharePercent(1, 0), null);
});

test("period buckets follow the opening year, including the 2002-2004 and 2025-2026 edges", () => {
  assert.equal(resolutionPeriodId("2002-01-01"), "2002-2004");
  assert.equal(resolutionPeriodId("2004-12-31"), "2002-2004");
  assert.equal(resolutionPeriodId("2005-01-01"), "2005-2009");
  assert.equal(resolutionPeriodId("2024-12-31"), "2020-2024");
  assert.equal(resolutionPeriodId("2025-01-01"), "2025-2026");
  assert.equal(resolutionPeriodId("2026-12-02"), "2025-2026");
  assert.equal(resolutionPeriodId(null), null);
});

test("snapshot percentages use resolved cases and keep open counts separate", () => {
  const snapshot = buildResolutionSnapshot(
    [
      row({ case_or_report_id: "a", latest_order_type: "Final Order" }),
      row({ case_or_report_id: "b", latest_order_type: "Consent Order" }),
      row({ case_or_report_id: "c", resolution_type: "Withdrawn", latest_order_type: null }),
      row({
        case_or_report_id: "d",
        status: "Open",
        closed_date: null,
        latest_order_type: null,
      }),
    ],
    "nopv",
  );
  assert.equal(snapshot.total, 4);
  assert.equal(snapshot.resolved, 3);
  assert.equal(snapshot.open, 1);
  assert.equal(snapshot.categories.find((item) => item.key === "final_order")?.percent, "33.3%");
  assert.equal(snapshot.otherDetail?.withdrawn, 1);
});

test("year filters drop undated cases and keep the selected opening years", () => {
  const kept = filterResolutionCases(
    [
      row({ case_or_report_id: "in", date: "2012-03-01" }),
      row({ case_or_report_id: "out", date: "2018-03-01" }),
      row({ case_or_report_id: "undated", date: null }),
    ],
    { yearFrom: 2010, yearTo: 2014 },
  );
  assert.deepEqual(
    kept.map((item) => item.case_or_report_id),
    ["in"],
  );
});

test("operator lines appear only for case types the operator has", () => {
  const lines = operatorResolutionLines(
    [
      row({ case_or_report_id: "n1", latest_order_type: "Final Order" }),
      row({
        case_or_report_id: "c1",
        case_type: "Corrective Action Order",
        status: "Open",
        closed_date: null,
        latest_order_type: "Corrective Action Order",
      }),
    ],
    (kind) => `/operators/1#${kind}`,
  );
  assert.deepEqual(
    lines.map((line) => line.kind),
    ["nopv", "cao"],
  );
  assert.equal(formatOperatorResolutionLine(lines[0]!), "NOPV 1 resolved: 1 Final Order · 0 still open");
  assert.equal(formatOperatorResolutionLine(lines[1]!), "CAO 0 resolved · 1 still open");
});

test("resolution kind query defaults to NOPV", () => {
  assert.equal(parseResolutionKind("cao"), "cao");
  assert.equal(parseResolutionKind("nope"), "nopv");
  assert.equal(parseResolutionKind(""), "nopv");
});
