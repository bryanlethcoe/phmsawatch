import assert from "node:assert/strict";
import test from "node:test";
import { civilPenaltyView, cleanReductionBasis } from "@/lib/penalty";

const base = {
  record_type: "enforcement" as const,
  proposed_penalty: null,
  assessed_penalty: null,
  collected_penalty: null,
  latest_order_type: null,
  latest_order_date: null,
  closed_date: null,
  status: null,
};

test("consent order shows proposed, assessed, percent, and collected", () => {
  const view = civilPenaltyView({
    ...base,
    proposed_penalty: 3866734,
    assessed_penalty: 2868100,
    collected_penalty: 2868100,
    latest_order_type: "Consent Order",
    latest_order_date: "2023-03-24",
    penalty_reduction_basis: ["Additional evidence"],
  });
  assert.equal(
    view?.line,
    "Proposed $3,866,734 · Assessed $2,868,100 (−25.8%) · Consent Order, Mar 24, 2023 · Collected $2,868,100",
  );
  assert.equal(view?.basis, "Reduction basis: Additional evidence");
});

test("a closed case with no assessment is withdrawn, not hidden", () => {
  const view = civilPenaltyView({
    ...base,
    proposed_penalty: 90800,
    closed_date: "2025-05-21",
  });
  assert.equal(view?.line, "Proposed $90,800 · Withdrawn, no penalty");
});

test("an assessed zero stays visible", () => {
  const view = civilPenaltyView({
    ...base,
    proposed_penalty: 834400,
    assessed_penalty: 0,
    collected_penalty: 0,
    latest_order_type: "Other Order",
    latest_order_date: "2026-05-20",
  });
  assert.equal(view?.line, "Proposed $834,400 · Assessed $0 · Other Order, May 20, 2026 · Collected $0");
});

test("a corrective action order has no proposed civil penalty", () => {
  const view = civilPenaltyView({
    ...base,
    latest_order_type: "Corrective Action Order",
    latest_order_date: "2026-09-21",
  });
  assert.equal(view?.line, "No proposed civil penalty · Corrective Action Order, Sep 21, 2026");
});

test("Panhandle shows the PHMSA withdrawal and the DOJ civil penalty", () => {
  const view = civilPenaltyView(
    { ...base, proposed_penalty: 2473912, closed_date: "2025-04-22" },
    { civil_penalty: 1425000, case_numbers: ["3:25-cv-01001"], cpfs: ["42023011NOPV"] },
    "42023011NOPV",
  );
  assert.equal(
    view?.line,
    "Proposed $2,473,912 · Withdrawn by PHMSA · Resolved through DOJ for $1,425,000 (3:25-cv-01001)",
  );
});

test("messy reduction text is omitted", () => {
  assert.deepEqual(cleanReductionBasis("Additional evidenceNot enough evidence"), ["Additional evidence", "Not enough evidence"]);
  assert.deepEqual(cleanReductionBasis("see the order for a long narrative that is not a coded reason at all"), []);
});
