import assert from "node:assert/strict";
import test from "node:test";
import {
  isBotUserAgent,
  normalizeCity,
  normalizeCountry,
  normalizeReferrer,
  normalizeRegion,
  trimUserAgent,
} from "@/lib/pageview";

test("bot heuristic flags crawlers, headless browsers, monitors, and preview fetchers", () => {
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)"), true);
  assert.equal(isBotUserAgent("facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"), true);
  assert.equal(isBotUserAgent("Twitterbot/1.0"), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)"), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36"), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)"), true);
  assert.equal(isBotUserAgent("Pingdom.com_bot_version_1.4"), true);
  assert.equal(isBotUserAgent("curl/8.5.0"), true);
  assert.equal(isBotUserAgent("python-requests/2.31.0"), true);
  assert.equal(isBotUserAgent("Chrome-Lighthouse"), true);
  assert.equal(isBotUserAgent(""), true);
  assert.equal(isBotUserAgent(null), true);
});

test("bot heuristic leaves ordinary browsers as humans", () => {
  assert.equal(
    isBotUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    ),
    false,
  );
  assert.equal(
    isBotUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    ),
    false,
  );
  assert.equal(
    isBotUserAgent(
      "Mozilla/5.0 (Linux; Android 14; CUBOT X70) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36",
    ),
    false,
  );
  assert.equal(
    isBotUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/24.1.78",
    ),
    false,
  );
});

test("referrer normalization keeps external hosts and drops same-origin phmsawatch referrers", () => {
  assert.equal(normalizeReferrer("https://www.google.com/search?q=phmsa", null), "www.google.com");
  assert.equal(normalizeReferrer("https://news.ycombinator.com/item?id=1", null), "news.ycombinator.com");
  assert.equal(normalizeReferrer("  https://t.co/abc  ", null), "t.co");
  assert.equal(normalizeReferrer("https://phmsawatch.com/records/1", null), null);
  assert.equal(normalizeReferrer("https://www.phmsawatch.com/", null), null);
  assert.equal(normalizeReferrer("https://preview.phmsawatch.com/trends", null), null);
  assert.equal(normalizeReferrer("", "https://duckduckgo.com/"), "duckduckgo.com");
  assert.equal(normalizeReferrer("https://phmsawatch.com/", "https://www.bing.com/"), "www.bing.com");
  assert.equal(normalizeReferrer(null, "https://phmsawatch.com/operators"), null);
  assert.equal(
    normalizeReferrer("https://phmsawatch-git-preview.vercel.app/", null, "phmsawatch-git-preview.vercel.app"),
    null,
  );
  assert.equal(normalizeReferrer("javascript:alert(1)", null), null);
  assert.equal(normalizeReferrer("not a url", null), null);
});

test("geo headers and user agents are decoded, validated, and capped", () => {
  assert.equal(normalizeCountry("us"), "US");
  assert.equal(normalizeCountry("USA"), null);
  assert.equal(normalizeCountry(""), null);
  assert.equal(normalizeRegion("tx"), "tx");
  assert.equal(normalizeCity("S%C3%A3o%20Paulo"), "São Paulo");
  assert.equal(normalizeCity("New+York"), "New York");
  assert.equal(trimUserAgent("  Mozilla/5.0  "), "Mozilla/5.0");
  assert.equal(trimUserAgent("x".repeat(400))?.length, 300);
  assert.equal(trimUserAgent("   "), null);
});
