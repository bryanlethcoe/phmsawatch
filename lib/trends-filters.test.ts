import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalTrendsPath,
  isCompanyOnly,
  isUnfiltered,
  parseTrendsRequest,
  trendScope,
  type TrendsFacets,
} from "@/lib/trends-filters";

const facets: TrendsFacets = {
  states: ["TX", "LA"],
  causes: ["Corrosion", "Excavation Damage"],
  yearMin: 2002,
  yearMax: 2026,
  companySlugs: ["energy-transfer"],
};

test("trends keeps allowlisted filters and drops everything else", () => {
  const request = parseTrendsRequest(
    {
      company: "Energy-Transfer",
      state: "ZZ",
      from: "2020",
      to: "2010",
      cause: "Not a cause",
      opid: "12ab",
      q: "sunoco",
    },
    facets,
  );
  assert.equal(request.company, "energy-transfer");
  assert.equal(request.state, "");
  assert.equal(request.yearFrom, 2010);
  assert.equal(request.yearTo, 2020);
  assert.equal(request.cause, "");
  assert.equal(request.opid, "");
  assert.equal(isCompanyOnly(request), false);
  assert.equal(isUnfiltered(request), false);
  assert.equal(
    canonicalTrendsPath({ company: "Energy-Transfer", state: "ZZ", from: "2020", to: "2010", q: "sunoco" }, request),
    "/trends?company=energy-transfer&from=2010&to=2020",
  );
});

test("an unknown company slug redirects to the unfiltered trends page", () => {
  const request = parseTrendsRequest({ company: "not-a-company", opid: "nope" }, facets);
  assert.equal(isUnfiltered(request), true);
  assert.equal(canonicalTrendsPath({ company: "not-a-company", opid: "nope" }, request), "/trends");
  assert.equal(canonicalTrendsPath({}, request), null);
  assert.equal(canonicalTrendsPath({ company: "", opid: "" }, parseTrendsRequest({ company: "", opid: "" }, facets)), "/trends");
});

test("a company alone is cacheable, and an outside OpID matches nothing", () => {
  const only = parseTrendsRequest({ company: "energy-transfer" }, facets);
  assert.equal(isCompanyOnly(only), true);
  const family = {
    members: [
      { opid: "10", name: "Sunoco Pipeline" },
      { opid: "11", name: "Energy Transfer", excluded: true },
    ],
  };
  const scope = trendScope(only, family);
  assert.deepEqual(scope.opids, ["10"]);
  assert.equal(scope.companyChart, "members");
  const outside = trendScope(parseTrendsRequest({ company: "energy-transfer", opid: "999999" }, facets), family);
  assert.deepEqual(outside.opids, []);
  assert.equal(outside.companyChart, "operator");
  const unaffiliated = trendScope(parseTrendsRequest({ opid: "42", state: "TX", cause: "Corrosion" }, facets), null);
  assert.deepEqual(unaffiliated.opids, ["42"]);
  assert.equal(unaffiliated.state, "TX");
  assert.equal(unaffiliated.cause, "Corrosion");
  assert.equal(unaffiliated.companyChart, "operator");
  assert.equal(isCompanyOnly(parseTrendsRequest({ opid: "42" }, facets)), false);
});
