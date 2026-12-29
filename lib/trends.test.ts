import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTrendsSnapshot,
  damageByYear,
  normalizeCaseType,
  penaltiesByYear,
  reportedCostByCause,
  rollupCompanyPenalties,
  rollupMemberPenalties,
  topCauses,
  topSections,
} from "@/lib/trends";

test("case types fold into the short enforcement labels", () => {
  assert.equal(normalizeCaseType("Notice of Probable Violation"), "NOPV");
  assert.equal(normalizeCaseType("Corrective Action Order"), "CAO");
  assert.equal(normalizeCaseType("Warning Letter"), "Warning letter");
  assert.equal(normalizeCaseType("Notice of Amendment"), "NOA");
  assert.equal(normalizeCaseType(""), "Other");
  assert.equal(normalizeCaseType("Something unusual"), "Other");
});

test("penalty years sum proposed and assessed and skip a null assessment as zero dollars already aggregated", () => {
  const years = penaltiesByYear([
    { year: 2024, proposed: 100, assessed: 40 },
    { year: 2024, proposed: 50, assessed: 0 },
    { year: 2023, proposed: 10, assessed: 10 },
    { year: null, proposed: 999, assessed: 999 },
  ]);
  assert.deepEqual(years, [
    { year: 2023, proposed: 10, assessed: 10 },
    { year: 2024, proposed: 150, assessed: 40 },
  ]);
});

test("a shared OpID is counted in only the first company family", () => {
  const ranked = rollupCompanyPenalties(
    [
      { opid: "1", proposed: 100, assessed: 80 },
      { opid: "2", proposed: 50, assessed: 0 },
      { opid: "3", proposed: 5, assessed: 5 },
    ],
    [
      { slug: "alpha", display_name: "Alpha", members: [{ opid: "1" }, { opid: "2" }] },
      { slug: "beta", display_name: "Beta", members: [{ opid: "2" }, { opid: "3" }] },
    ],
  );
  assert.deepEqual(
    ranked.map((item) => [item.slug, item.proposed, item.assessed]),
    [
      ["alpha", 150, 80],
      ["beta", 5, 5],
    ],
  );
  assert.equal(ranked[0]?.href, "/companies/alpha");
});

test("an operator with one OpID is ranked beside multi-OPID company families", () => {
  const ranked = rollupCompanyPenalties(
    [
      { opid: "1", name: "ALPHA NORTH", proposed: 40, assessed: 20 },
      { opid: "2", name: "ALPHA SOUTH", proposed: 30, assessed: 10 },
      { opid: "32206", name: "FREEPORT LNG DEVELOPMENT, L.P.", proposed: 1_804_147, assessed: 1_804_147 },
      { opid: "9", name: "NO PENALTY LNG", proposed: 0, assessed: 0 },
    ],
    [{ slug: "alpha", display_name: "Alpha", members: [{ opid: "1" }, { opid: "2" }] }],
  );
  assert.deepEqual(
    ranked.map((item) => [item.slug, item.name, item.proposed, item.assessed, item.href]),
    [
      ["32206", "FREEPORT LNG DEVELOPMENT, L.P.", 1_804_147, 1_804_147, "/operators/32206"],
      ["alpha", "Alpha", 70, 30, "/companies/alpha"],
    ],
  );
});

test("a family member is not listed again as a single-OPID operator", () => {
  const ranked = rollupCompanyPenalties(
    [
      { opid: "10", name: "SUNOCO PIPELINE L.P.", proposed: 400, assessed: 100 },
      { opid: "11", name: "ENERGY TRANSFER COMPANY", proposed: 50, assessed: 0 },
    ],
    [{ slug: "energy-transfer", display_name: "Energy Transfer", members: [{ opid: "10" }, { opid: "11" }] }],
  );
  assert.deepEqual(
    ranked.map((item) => [item.slug, item.name, item.proposed, item.href]),
    [["energy-transfer", "Energy Transfer", 450, "/companies/energy-transfer"]],
  );
});

test("LNG ranking includes a Freeport-like single-OPID operator ahead of smaller company families", () => {
  const ranked = rollupCompanyPenalties(
    [
      { opid: "32206", name: "FREEPORT LNG DEVELOPMENT, L.P.", proposed: 1_804_147, assessed: 1_804_147 },
      { opid: "19570", name: "WILLIAMS GAS PIPELINE", proposed: 241_200, assessed: 188_300 },
      { opid: "40021", name: "VENTURE GLOBAL LNG", proposed: 198_700, assessed: 59_300 },
      { opid: "40053", name: "TRANSCAMERON PIPELINE, LLC", proposed: 0, assessed: 0 },
      { opid: "7351", name: "HOPKINTON LNG CO", proposed: 360_300, assessed: 250_000 },
    ],
    [
      { slug: "williams-pipeline", display_name: "Williams Pipeline", members: [{ opid: "19570" }, { opid: "12874" }] },
      { slug: "venture-global-lng", display_name: "VENTURE GLOBAL LNG", members: [{ opid: "40021" }, { opid: "40053" }] },
    ],
  );
  assert.deepEqual(
    ranked.map((item) => [item.name, item.proposed, item.href]),
    [
      ["FREEPORT LNG DEVELOPMENT, L.P.", 1_804_147, "/operators/32206"],
      ["HOPKINTON LNG CO", 360_300, "/operators/7351"],
      ["Williams Pipeline", 241_200, "/companies/williams-pipeline"],
      ["VENTURE GLOBAL LNG", 198_700, "/companies/venture-global-lng"],
    ],
  );
});

test("part-only tokens are left out of the most-cited ranking", () => {
  const sections = topSections(
    [
      { section: "195", count: 500 },
      { section: "192", count: 400 },
      { section: "Part 40", count: 50 },
      { section: '"193', count: 30 },
      { section: "192.605(a)", count: 10 },
      { section: "195.402(a)", count: 9 },
    ],
    2,
  );
  assert.deepEqual(sections, [
    { label: "192.605(a)", count: 10, href: "/cfr/192-605-a", summary: "O&M Manual - General" },
    { label: "195.402(a)", count: 9, href: "/cfr/195-402-a", summary: "Procedure Manual - General" },
  ]);
});

test("cited sections keep the top counts and link to the section page", () => {
  const sections = topSections(
    [
      { section: "192.605(a)", count: 4 },
      { section: "195.402", count: 9 },
      { section: " ", count: 100 },
    ],
    1,
  );
  assert.deepEqual(sections, [{ label: "195.402", count: 9, href: "/cfr/195-402", summary: "Procedure Manual" }]);
});

test("cause chart is omitted when the categories are too thin", () => {
  assert.equal(topCauses([{ cause: "Corrosion", count: 3 }, { cause: " ", count: 9 }]), null);
  assert.equal(reportedCostByCause([{ cause: "Corrosion", count: 3, amount: 99 }, { cause: " ", count: 9, amount: 1_000 }]), null);
  const causes = topCauses([
    { cause: "Corrosion", count: 4 },
    { cause: "Excavation Damage", count: 3 },
    { cause: "Equipment Failure", count: 2 },
    { cause: "Other Incident Cause", count: 1 },
  ]);
  assert.equal(causes?.length, 4);
});

test("reported cost keeps the filing categories and sorts by cost", () => {
  const rows = [
    { cause: "Equipment Failure", count: 10, amount: 100 },
    { cause: "Corrosion", count: 8, amount: 5_000_000 },
    { cause: "Excavation Damage", count: 7, amount: 900_000 },
    { cause: "Natural Force", count: 2, amount: 40 },
    { cause: "Pipe Failure", count: 1, amount: 10 },
    { cause: "  ", count: 9, amount: 9_000_000 },
  ];
  const filings = topCauses(rows, 3);
  const costs = reportedCostByCause(rows, 3);
  assert.deepEqual(
    filings?.map((row) => [row.label, row.count]),
    [
      ["Equipment Failure", 10],
      ["Corrosion", 8],
      ["Excavation Damage", 7],
      ["Other", 3],
    ],
  );
  assert.deepEqual(
    costs?.map((row) => [row.label, row.amount]),
    [
      ["Corrosion", 5_000_000],
      ["Excavation Damage", 900_000],
      ["Equipment Failure", 100],
      ["Other", 50],
    ],
  );
  assert.deepEqual(costs?.map((row) => row.label).sort(), filings?.map((row) => row.label).sort());
});

test("a cause with no reported cost stays in the category and contributes zero", () => {
  const costs = reportedCostByCause([
    { cause: "Corrosion", count: 4, amount: 100 },
    { cause: "Excavation Damage", count: 3 },
    { cause: "Equipment Failure", count: 2, amount: 50 },
  ]);
  assert.equal(costs?.find((row) => row.label === "Excavation Damage")?.amount, 0);
  assert.equal(costs?.[0]?.label, "Corrosion");
});

test("property damage years sum incident reports and skip a blank year", () => {
  const years = damageByYear([
    { year: 2010, amount: 1_000, incidents: 2 },
    { year: 2010, amount: 27_000_000, incidents: 1 },
    { year: 2011, amount: 0, incidents: 4 },
    { year: null, amount: 9_000_000, incidents: 1 },
  ]);
  assert.deepEqual(years, [
    { year: 2010, amount: 27_001_000, incidents: 3 },
    { year: 2011, amount: 0, incidents: 4 },
  ]);
});

test("the snapshot keeps Department of Justice amounts out of the assessed series", () => {
  const snapshot = buildTrendsSnapshot({
    dataAsOf: "12/02/2026",
    penalties: [{ year: 2024, proposed: 200, assessed: 50 }],
    propertyDamage: [{ year: 2024, amount: 80, incidents: 3 }],
    caseTypes: [{ year: 2024, label: "Notice of Probable Violation", count: 2 }],
    sections: [{ section: "192.614", count: 2 }],
    incidents: [{ year: 2024, label: "Hazardous Liquid", count: 3 }],
    opidPenalties: [{ opid: "10", proposed: 200, assessed: 50 }],
    families: [{ slug: "energy-transfer", display_name: "Energy Transfer", members: [{ opid: "10" }] }],
    causes: [
      { cause: "Corrosion", count: 2, amount: 10 },
      { cause: "Excavation Damage", count: 1, amount: 500 },
      { cause: "Equipment Failure", count: 1, amount: 40 },
    ],
  });
  assert.equal(snapshot.penalties[0]?.assessed, 50);
  assert.equal(snapshot.propertyDamage[0]?.amount, 80);
  assert.equal(snapshot.propertyDamage[0]?.incidents, 3);
  assert.equal(snapshot.enforcement.keys[0], "NOPV");
  assert.equal(snapshot.companies[0]?.name, "Energy Transfer");
  assert.equal(snapshot.incidents.keys[0], "Hazardous Liquid");
  assert.equal(snapshot.causes?.[0]?.label, "Corrosion");
  assert.equal(snapshot.causeCosts?.[0]?.label, "Excavation Damage");
  assert.equal(snapshot.causeCosts?.[0]?.amount, 500);
  assert.equal(
    snapshot.causeCosts?.reduce((sum, row) => sum + row.amount, 0),
    550,
  );
  assert.equal(snapshot.companyChart, "families");
});

test("the families snapshot ranks a single-OPID operator that is not in a company family", () => {
  const snapshot = buildTrendsSnapshot({
    dataAsOf: "12/02/2026",
    penalties: [{ year: 2024, proposed: 1_804_147, assessed: 1_804_147 }],
    propertyDamage: [],
    caseTypes: [{ year: 2024, label: "Notice of Probable Violation", count: 1 }],
    sections: [],
    incidents: [],
    opidPenalties: [
      { opid: "32206", name: "FREEPORT LNG DEVELOPMENT, L.P.", proposed: 1_804_147, assessed: 1_804_147 },
      { opid: "40021", name: "VENTURE GLOBAL LNG", proposed: 198_700, assessed: 59_300 },
    ],
    families: [{ slug: "venture-global-lng", display_name: "VENTURE GLOBAL LNG", members: [{ opid: "40021" }, { opid: "40053" }] }],
    causes: [],
  });
  assert.deepEqual(
    snapshot.companies.map((row) => [row.name, row.proposed, row.href]),
    [
      ["FREEPORT LNG DEVELOPMENT, L.P.", 1_804_147, "/operators/32206"],
      ["VENTURE GLOBAL LNG", 198_700, "/companies/venture-global-lng"],
    ],
  );
  assert.equal(snapshot.companyChart, "families");
});

test("a company filter ranks member operators and a single cause still charts", () => {
  const members = rollupMemberPenalties(
    [
      { opid: "10", name: "SUNOCO PIPELINE L.P.", proposed: 400, assessed: 100 },
      { opid: "11", name: "ENERGY TRANSFER COMPANY", proposed: 50, assessed: 0 },
      { opid: "99", name: "SOMEONE ELSE", proposed: 900, assessed: 1 },
    ],
    [
      { opid: "10", name: "Sunoco Pipeline" },
      { opid: "11", name: null },
    ],
  );
  assert.deepEqual(
    members.map((row) => [row.slug, row.name, row.proposed, row.href]),
    [
      ["10", "Sunoco Pipeline", 400, "/operators/10"],
      ["11", "ENERGY TRANSFER COMPANY", 50, "/operators/11"],
    ],
  );
  const one = topCauses([{ cause: "Corrosion", count: 4 }], 8, 1);
  const cost = reportedCostByCause([{ cause: "Corrosion", count: 4, amount: 1_250_000 }], 8, 1);
  assert.equal(one?.[0]?.label, "Corrosion");
  assert.equal(cost?.[0]?.amount, 1_250_000);
  assert.equal(topCauses([{ cause: "Corrosion", count: 4 }]), null);
});
