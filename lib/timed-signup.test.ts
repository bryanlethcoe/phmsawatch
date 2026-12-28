import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalDetailPath,
  fallbackFrequentSignupPages,
  hasSearchIntent,
  markNewsletterSubscribed,
  markPopupDismissed,
  nextVisibleElapsedMs,
  normalizeSearchPath,
  popupDismissed,
  popupSuppressed,
  shouldShowTimedSignupPopup,
  timedSignupReady,
  TIMED_SIGNUP_DELAY_MS,
  TIMED_SIGNUP_DISMISS_MS,
  type FrequentSignupPages,
  type StorageLike,
} from "@/lib/timed-signup";

function memoryStore(initial: Record<string, string> = {}): StorageLike {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = value;
    },
  };
}

const frequentLogs: FrequentSignupPages = {
  source: "logs",
  matchMode: "frequent",
  generatedAt: "2026-12-28T00:00:00.000Z",
  windowDays: 30,
  detailPaths: ["/records/42026025CAO", "/nrc/1234567", "/operators/15105", "/interpretations/pi-24-0001"],
  searchPaths: ["/?q=energy+transfer", "/operators?q=williams"],
  queries: ["energy transfer", "williams"],
};

test("visible view time pauses while the document is hidden and opens after 12 seconds", () => {
  let elapsed = 0;
  elapsed = nextVisibleElapsedMs(elapsed, 5_000, true);
  elapsed = nextVisibleElapsedMs(elapsed, 8_000, false);
  elapsed = nextVisibleElapsedMs(elapsed, 6_000, true);
  assert.equal(elapsed, 11_000);
  assert.equal(timedSignupReady(elapsed), false);
  elapsed = nextVisibleElapsedMs(elapsed, 1_000, true);
  assert.equal(elapsed, TIMED_SIGNUP_DELAY_MS);
  assert.equal(timedSignupReady(elapsed), true);
  assert.equal(nextVisibleElapsedMs(elapsed, -10, true), elapsed);
});

test("subscribe lasts forever and a dismiss lasts 30 days", () => {
  const store = memoryStore();
  const now = Date.parse("2026-12-28T12:00:00.000Z");
  assert.equal(popupSuppressed(store, now), false);

  markPopupDismissed(store, now);
  assert.equal(popupDismissed(store, now + TIMED_SIGNUP_DISMISS_MS - 1), true);
  assert.equal(popupSuppressed(store, now + TIMED_SIGNUP_DISMISS_MS - 1), true);
  assert.equal(popupDismissed(store, now + TIMED_SIGNUP_DISMISS_MS), false);

  markNewsletterSubscribed(store);
  assert.equal(popupSuppressed(store, now + TIMED_SIGNUP_DISMISS_MS * 4), true);
});

test("canonical detail paths drop year and page variants", () => {
  assert.equal(canonicalDetailPath("/records/42026025CAO"), "/records/42026025CAO");
  assert.equal(canonicalDetailPath("/operators/15105/y/2024/p/2"), "/operators/15105");
  assert.equal(canonicalDetailPath("/nrc/1234567"), "/nrc/1234567");
  assert.equal(canonicalDetailPath("/cfr/192.614/y/2023"), "/cfr/192.614");
  assert.equal(canonicalDetailPath("/operators"), null);
  assert.equal(canonicalDetailPath("/newsletter"), null);
});

test("search intent covers home filters and directory queries", () => {
  assert.equal(hasSearchIntent("/", ""), false);
  assert.equal(hasSearchIntent("/", "?q=energy"), true);
  assert.equal(hasSearchIntent("/", "?type=incident"), true);
  assert.equal(hasSearchIntent("/operators", "?q=williams"), true);
  assert.equal(hasSearchIntent("/operators", ""), false);
  assert.equal(hasSearchIntent("/companies", "?q=enbridge"), true);
  assert.equal(normalizeSearchPath("/?q=Energy&page=2"), "/?q=Energy");
  assert.equal(normalizeSearchPath("/?page=2"), null);
});

test("daily frequent set targets logged pages and skips excluded routes", () => {
  assert.equal(shouldShowTimedSignupPopup("/records/42026025CAO", "", frequentLogs), true);
  assert.equal(shouldShowTimedSignupPopup("/records/OTHER", "", frequentLogs), false);
  assert.equal(shouldShowTimedSignupPopup("/operators/15105/y/2024", "", frequentLogs), true);
  assert.equal(shouldShowTimedSignupPopup("/", "?q=energy+transfer", frequentLogs), true);
  assert.equal(shouldShowTimedSignupPopup("/", "?q=energy+transfer&page=3", frequentLogs), true);
  assert.equal(shouldShowTimedSignupPopup("/", "?q=unrelated", frequentLogs), false);
  assert.equal(shouldShowTimedSignupPopup("/operators", "?q=williams", frequentLogs), true);
  assert.equal(shouldShowTimedSignupPopup("/", "", frequentLogs), false);
  assert.equal(shouldShowTimedSignupPopup("/newsletter", "", frequentLogs), false);
  assert.equal(shouldShowTimedSignupPopup("/submit", "", frequentLogs), false);
  assert.equal(shouldShowTimedSignupPopup("/sponsor", "", frequentLogs), false);
});

test("empty or failed logs fall back to high-intent detail and search pages", () => {
  const fallback = fallbackFrequentSignupPages(new Date("2026-12-28T00:00:00.000Z"));
  assert.equal(fallback.matchMode, "high-intent");
  assert.equal(shouldShowTimedSignupPopup("/records/ANY-ID", "", fallback), true);
  assert.equal(shouldShowTimedSignupPopup("/nrc/999", "", fallback), true);
  assert.equal(shouldShowTimedSignupPopup("/operators/320", "", fallback), true);
  assert.equal(shouldShowTimedSignupPopup("/interpretations/pi-20-0001", "", fallback), true);
  assert.equal(shouldShowTimedSignupPopup("/", "?q=colonial", fallback), true);
  assert.equal(shouldShowTimedSignupPopup("/", "", fallback), false);
  assert.equal(shouldShowTimedSignupPopup("/operators", "", fallback), false);
  assert.equal(shouldShowTimedSignupPopup("/newsletter", "", fallback), false);
  assert.equal(shouldShowTimedSignupPopup("/trends", "?year=2024", fallback), false);
});
