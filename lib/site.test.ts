import assert from "node:assert/strict";
import test from "node:test";
import { buildWeeklyDigest } from "@/lib/newsletter-template";
import { contactEmail, sponsorEmail } from "@/lib/site";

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
