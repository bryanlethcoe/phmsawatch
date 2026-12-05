import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTrendsSnapshot,
  damageByYear,
  normalizeCaseType,
  penaltiesByYear,
  rollupCompanyPenalties,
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
  const causes = topCauses([
    { cause: "Corrosion", count: 4 },
    { cause: "Excavation Damage", count: 3 },
    { cause: "Equipment Failure", count: 2 },
    { cause: "Other Incident Cause", count: 1 },
  ]);
  assert.equal(causes?.length, 4);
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
      { cause: "Corrosion", count: 2 },
      { cause: "Excavation Damage", count: 1 },
      { cause: "Equipment Failure", count: 1 },
    ],
  });
  assert.equal(snapshot.penalties[0]?.assessed, 50);
  assert.equal(snapshot.propertyDamage[0]?.amount, 80);
  assert.equal(snapshot.propertyDamage[0]?.incidents, 3);
  assert.equal(snapshot.enforcement.keys[0], "NOPV");
  assert.equal(snapshot.companies[0]?.name, "Energy Transfer");
  assert.equal(snapshot.incidents.keys[0], "Hazardous Liquid");
  assert.equal(snapshot.causes?.[0]?.label, "Corrosion");
});
