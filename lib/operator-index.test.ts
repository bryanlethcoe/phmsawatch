import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOperatorIndex,
  operatorSuggestionLabel,
  searchOperatorIndex,
  type OperatorNameStat,
  type OperatorStateStat,
} from "@/lib/operator-index";

const names: OperatorNameStat[] = [
  { opid: "18718", name: "SUNOCO PIPELINE L.P.", filings: 332, latest: "2024-01-01" },
  { opid: "18718", name: "SUNOCO PIPELINE LP", filings: 4, latest: "2026-06-01" },
  { opid: "32099", name: "ENERGY TRANSFER COMPANY", filings: 177, latest: "2026-01-01" },
  { opid: "42", name: "PORT ARTHUR LNG, LLC", filings: 3, latest: "2026-12-01" },
  { opid: "42", name: "PORT ARTHUR LNG LLC", filings: 3, latest: "2025-01-01" },
];

const states: OperatorStateStat[] = [
  { opid: "18718", state: "TX", filings: 20 },
  { opid: "18718", state: "PA", filings: 4 },
  { opid: "42", state: "TX", filings: 2 },
];

const families = [
  {
    slug: "energy-transfer",
    display_name: "Energy Transfer",
    members: [
      { opid: "18718" },
      { opid: "32099" },
      { opid: "999", excluded: true },
    ],
  },
];

test("the display name is the most common filing, and a tie uses the latest", () => {
  const index = buildOperatorIndex(names, states, families);
  const sunoco = index.operators.find((operator) => operator.opid === "18718");
  const lng = index.operators.find((operator) => operator.opid === "42");
  assert.equal(sunoco?.name, "SUNOCO PIPELINE L.P.");
  assert.deepEqual(sunoco?.aliases, ["SUNOCO PIPELINE LP"]);
  assert.equal(sunoco?.state, "TX");
  assert.equal(sunoco?.family, "Energy Transfer");
  assert.equal(lng?.name, "PORT ARTHUR LNG, LLC");
  assert.equal(lng?.family, null);
  assert.equal(operatorSuggestionLabel(sunoco!), "SUNOCO PIPELINE L.P. - Energy Transfer family");
  assert.equal(operatorSuggestionLabel(lng!), "PORT ARTHUR LNG, LLC");
  assert.equal(index.operators.some((operator) => operator.opid === "999"), false);
});

test("Sunoco matches one operator and Energy Transfer offers the family", () => {
  const index = buildOperatorIndex(names, states, families);
  const sunoco = searchOperatorIndex(index, "Sunoco");
  assert.equal(sunoco.length, 1);
  assert.equal(sunoco[0]?.kind, "operator");
  assert.equal(sunoco[0]?.opid, "18718");
  assert.equal(sunoco[0]?.label, "SUNOCO PIPELINE L.P. - Energy Transfer family");
  assert.equal(sunoco[0]?.detail, "TX · OpID 18718");
  assert.equal(sunoco[0]?.label.includes("owned by"), false);

  const typed = searchOperatorIndex(index, "sunoco pipeline lp");
  assert.equal(typed[0]?.opid, "18718");

  const transfer = searchOperatorIndex(index, "Energy Transfer");
  assert.equal(transfer[0]?.kind, "family");
  assert.equal(transfer[0]?.company, "energy-transfer");
  assert.equal(transfer[0]?.detail, "Operators sharing PHMSA safety programs");
  assert.equal(transfer.some((item) => item.opid === "32099"), true);
  assert.equal(transfer.some((item) => item.opid === "18718"), false);

  const unaffiliated = searchOperatorIndex(index, "Port Arthur");
  assert.equal(unaffiliated.length, 1);
  assert.equal(unaffiliated[0]?.opid, "42");
  assert.equal(unaffiliated[0]?.company, "");
  assert.equal(unaffiliated[0]?.label, "PORT ARTHUR LNG, LLC");
  assert.equal(unaffiliated[0]?.detail, "TX · OpID 42");
});
