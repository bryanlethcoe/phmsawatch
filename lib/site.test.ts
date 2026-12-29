import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { buildWeeklyDigest } from "@/lib/newsletter-template";
import {
  contactEmail,
  regulatorySafetyMomentsName,
  regulatorySafetyMomentsUrl,
  sponsorEmail,
} from "@/lib/site";

test("public contact and sponsor addresses are the Workspace inboxes", () => {
  assert.equal(contactEmail, "info@phmsawatch.com");
  assert.equal(sponsorEmail, "sponsors@phmsawatch.com");
  const digest = buildWeeklyDigest({ picks: [] });
  assert.match(digest.subject, /Tuesday & Friday digest/);
  assert.match(digest.html, /Tuesday &amp; Friday digest/);
  assert.match(digest.text, /Questions: info@phmsawatch.com/);
  assert.match(digest.text, /Sponsor the digest: sponsors@phmsawatch.com/);
  assert.match(digest.html, /mailto:info@phmsawatch.com/);
  assert.match(digest.html, /mailto:sponsors@phmsawatch.com/);
  assert.match(digest.html, /RESEND_UNSUBSCRIBE_URL/);
});

test("Regulatory Safety Moments YouTube channel uses the canonical handle URL", () => {
  assert.equal(regulatorySafetyMomentsName, "Regulatory Safety Moments");
  assert.equal(regulatorySafetyMomentsUrl, "https://www.youtube.com/@regulatorysafetymoments");
  assert.equal(regulatorySafetyMomentsUrl.includes("?"), false);
  const footer = readFileSync("components/site-footer.tsx", "utf8");
  const header = readFileSync("components/site-header.tsx", "utf8");
  assert.match(footer, /SiteLink href=\{regulatorySafetyMomentsUrl\}/);
  assert.match(footer, /regulatorySafetyMomentsName/);
  assert.equal(footer.includes("?si="), false);
  assert.equal(/preview/i.test(footer), false);
  assert.equal(header.includes("youtube.com"), false);
  assert.equal(header.includes("regulatorySafetyMoments"), false);
});

test("digest header title links to the public site", () => {
  const digest = buildWeeklyDigest({ picks: [] });
  assert.match(
    digest.html,
    /<a href="https:\/\/phmsawatch.com" style="color:#f6f1e7;text-decoration:none;font-size:28px;line-height:1.1;">PHMSA Watch<\/a>/,
  );
  assert.match(digest.html, /Browse every filing/);
  assert.match(digest.text, /^PHMSA Watch https:\/\/phmsawatch.com$/m);
});
