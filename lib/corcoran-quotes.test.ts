import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  CORCORAN_CITED_COUNT,
  CORCORAN_QUOTE_COUNT,
  CORCORAN_QUOTES_NAV_LABEL,
  CORCORAN_QUOTES_PATH,
  CORCORAN_THEME_COUNT,
  CORCORAN_TOP_PICK_COUNT,
  corcoranQuotes,
} from "@/lib/corcoran-quotes";
import {
  catalogStrings,
  parseCorcoranQuotesMarkdown,
} from "@/lib/corcoran-quotes-parse";

const PAGE = readFileSync("app/corcoran-quotes/page.tsx", "utf8");
const HEADER = readFileSync("components/site-header.tsx", "utf8");
const FOOTER = readFileSync("components/site-footer.tsx", "utf8");
const SITEMAP = readFileSync("app/sitemap.ts", "utf8");
const CATALOG = readFileSync("data/corcoran-quotes.json", "utf8");
const SOURCE = readFileSync("data/corcoran-quotes-source.md", "utf8");

const THEME_COUNTS: Record<string, number> = {
  "Leadership & Management Accountability": 17,
  "Safety Culture & Standards": 15,
  "Blame & Just Culture": 15,
  "Whistleblowing, Chilling Effects & Speaking Up": 8,
  "Root Cause Analysis & Causation": 16,
  "Investigation Craft & Rigor": 16,
  "Near Misses, Precursors & Missed Opportunities": 14,
  "Barriers, Luck & Latent Conditions": 19,
  "Oversight, Compliance & Intellectual Integrity": 19,
  "Procedures, Change & Human Factors": 13,
  "Corrective Action & Organizational Learning": 19,
  "The Inescapables & Signature Aphorisms": 9,
};

test("the Corcoran quotes catalog has 15 top picks, 180 Part I quotes, and 28 cited quotes", () => {
  assert.equal(CORCORAN_TOP_PICK_COUNT, 15);
  assert.equal(CORCORAN_THEME_COUNT, 12);
  assert.equal(CORCORAN_QUOTE_COUNT, 180);
  assert.equal(CORCORAN_CITED_COUNT, 28);
  assert.equal(corcoranQuotes.topPicks.length, 15);
  assert.equal(corcoranQuotes.themes.length, 12);
  assert.equal(
    corcoranQuotes.themes.reduce((sum, theme) => sum + theme.quotes.length, 0),
    180,
  );
  assert.equal(corcoranQuotes.cited.quotes.length, 28);
  for (const theme of corcoranQuotes.themes) {
    assert.equal(theme.quotes.length, THEME_COUNTS[theme.title], theme.title);
  }
  assert.deepEqual(
    corcoranQuotes.topPicks.map((pick) => pick.role),
    ["Opener", "Opener", "Opener", "Opener", "Opener", "Opener", "Opener", "Opener", "Closer", "Closer", "Closer", "Closer", "Closer", "Closer", "Closer"],
  );
});

test("parsed citations contain no raw Obsidian wikilinks", () => {
  const parsed = parseCorcoranQuotesMarkdown(SOURCE);
  for (const text of [...catalogStrings(parsed), ...catalogStrings(corcoranQuotes), CATALOG, PAGE]) {
    assert.equal(text.includes("[["), false, text.slice(0, 160));
    assert.equal(text.includes("]]"), false, text.slice(0, 160));
  }
  assert.equal(corcoranQuotes.info.includes("Up:"), false);
  assert.equal(corcoranQuotes.info.includes("Firebird Forum MOC"), false);
  assert.equal(corcoranQuotes.scope.includes("vault note"), false);
  assert.match(corcoranQuotes.topPicks[0]!.source, /^FF V15N02 - Problem Manifestation$/);
  assert.match(corcoranQuotes.cited.quotes[0]!.attribution, /Albert Einstein/);
  assert.match(corcoranQuotes.cited.quotes[0]!.attribution, /cited in TFF VxxNxx-Inescapables/);
});

test("the quotes page, header, footer, and sitemap publish the dedicated route", () => {
  assert.equal(CORCORAN_QUOTES_PATH, "/corcoran-quotes");
  assert.equal(CORCORAN_QUOTES_NAV_LABEL, "Corcoran Quotes");
  assert.match(PAGE, /canonical: CORCORAN_QUOTES_PATH/);
  assert.match(PAGE, /Top 15 Safety-Moment Openers & Closers/);
  assert.match(PAGE, /Part I —/);
  assert.match(PAGE, /Part II —/);
  assert.match(PAGE, /Do Not Attribute to Dr. Bill Corcoran/);
  assert.match(HEADER, /href: "\/corcoran-quotes", label: "Corcoran Quotes"/);
  assert.equal(HEADER.includes('target="_blank"'), false);
  assert.match(FOOTER, /href="\/corcoran-quotes"/);
  assert.equal(FOOTER.includes('href="/corcoran-quotes" target='), false);
  assert.match(SITEMAP, /\/corcoran-quotes/);
});
