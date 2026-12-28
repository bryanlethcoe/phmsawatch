import assert from "node:assert/strict";
import test from "node:test";
import {
  assembleFrequentSignupPages,
  loadFrequentSignupPages,
  pathFromZeroResultSearch,
  type FrequentSignupQuery,
} from "@/lib/frequent-signup-pages";
import { shouldShowTimedSignupPopup } from "@/lib/timed-signup";

test("zero-result searches rebuild a home filter URL", () => {
  assert.equal(pathFromZeroResultSearch("Kinder Morgan", { q: "Kinder Morgan", recordType: "enforcement" }), "/?q=Kinder+Morgan&type=enforcement");
  assert.equal(pathFromZeroResultSearch("", { recordType: "all" }), null);
});

test("daily rollup keeps top human detail and search paths and drops one-off views", () => {
  const pages = assembleFrequentSignupPages({
    now: new Date("2026-12-28T00:00:00.000Z"),
    detailRows: [
      { path: "/records/42026025CAO", views: 18 },
      { path: "/operators/15105/y/2024", views: 9 },
      { path: "/operators/15105/p/2", views: 4 },
      { path: "/nrc/7654321?utm=1", views: 7 },
      { path: "/records/ONCE", views: 1 },
      { path: "/newsletter", views: 40 },
    ],
    searchRows: [
      { path: "/?q=energy+transfer", views: 11 },
      { path: "/?q=energy+transfer&page=2", views: 3 },
      { path: "/operators?q=williams", views: 6 },
      { path: "/?page=2", views: 20 },
      { path: "/companies?q=once", views: 1 },
    ],
    zeroRows: [{ query: "missing filing", filters: { q: "missing filing", recordType: "incident" }, hits: 5 }],
  });

  assert.equal(pages.source, "logs");
  assert.equal(pages.matchMode, "frequent");
  assert.deepEqual(pages.detailPaths, ["/records/42026025CAO", "/operators/15105", "/nrc/7654321"]);
  assert.equal(pages.searchPaths.includes("/?q=energy+transfer"), true);
  assert.equal(pages.searchPaths.includes("/operators?q=williams"), true);
  assert.equal(pages.searchPaths.includes("/?q=missing+filing&type=incident"), true);
  assert.equal(pages.detailPaths.includes("/records/ONCE"), false);
  assert.equal(shouldShowTimedSignupPopup("/records/42026025CAO", "", pages), true);
  assert.equal(shouldShowTimedSignupPopup("/records/ONCE", "", pages), false);
  assert.equal(shouldShowTimedSignupPopup("/", "?q=energy+transfer&page=2", pages), true);
});

test("an empty rollup uses the high-intent fallback", () => {
  const pages = assembleFrequentSignupPages({
    detailRows: [{ path: "/records/ONCE", views: 1 }],
    searchRows: [],
    zeroRows: [],
  });
  assert.equal(pages.source, "fallback");
  assert.equal(pages.matchMode, "high-intent");
});

test("loader falls back when DATABASE_URL is absent", async () => {
  const previous = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try {
    const pages = await loadFrequentSignupPages();
    assert.equal(pages.source, "fallback");
    assert.equal(pages.matchMode, "high-intent");
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});

test("loader falls back when the log query fails", async () => {
  const run: FrequentSignupQuery = async () => {
    throw new Error("neon unavailable");
  };
  const pages = await loadFrequentSignupPages(run);
  assert.equal(pages.source, "fallback");
});

test("loader reads pageviews and zero-result searches through the injected query", async () => {
  const run: FrequentSignupQuery = async (text) => {
    if (text.includes("zero_result_searches")) {
      return [{ query: "colonial", filters: { q: "colonial" }, hits: 4 }] as never;
    }
    if (text.includes("/?%")) {
      return [{ path: "/?q=colonial", views: 8 }] as never;
    }
    return [
      { path: "/records/42026025CAO", views: 12 },
      { path: "/nrc/111", views: 5 },
    ] as never;
  };
  const pages = await loadFrequentSignupPages(run, new Date("2026-12-28T00:00:00.000Z"));
  assert.equal(pages.source, "logs");
  assert.deepEqual(pages.detailPaths, ["/records/42026025CAO", "/nrc/111"]);
  assert.equal(pages.queries.includes("colonial"), true);
});
