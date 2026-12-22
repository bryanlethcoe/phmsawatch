import assert from "node:assert/strict";
import test from "node:test";
import { isExternalHref, isOffsiteDownloadHref, outboundLinkProps } from "@/lib/links";

test("off-site pages and files open as external links", () => {
  assert.equal(isExternalHref("https://www.phmsa.dot.gov/regulations/title49/interp/pi-25-0009"), true);
  assert.equal(isExternalHref("https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/example.pdf"), true);
  assert.equal(isExternalHref("https://primis.phmsa.dot.gov/enforcement-data/case/42026025CAO"), true);
  assert.equal(isExternalHref("https://www.ecfr.gov/current/title-49/section-192.3"), true);
  assert.equal(isExternalHref("https://nrc.uscg.mil/FOIAFiles/CY26.xlsx"), true);
  assert.equal(isExternalHref("https://www.federalregister.gov/"), true);
  assert.equal(isExternalHref("//www.phmsa.dot.gov/foia"), true);
});

test("phmsawatch.com pages, hashes, and mailto stay in the same tab", () => {
  assert.equal(isExternalHref("/interpretations"), false);
  assert.equal(isExternalHref("/interpretations/pi-25-0009"), false);
  assert.equal(isExternalHref("https://phmsawatch.com/records/1"), false);
  assert.equal(isExternalHref("https://www.phmsawatch.com/"), false);
  assert.equal(isExternalHref("https://preview.phmsawatch.com/trends"), false);
  assert.equal(isExternalHref("#main"), false);
  assert.equal(isExternalHref("mailto:info@phmsawatch.com"), false);
  assert.equal(isExternalHref(""), false);
  assert.equal(isExternalHref(null), false);
});

test("same-origin enforcement PDF redirects count as off-site downloads", () => {
  assert.equal(isOffsiteDownloadHref("/api/enforcement-pdf/42026025CAO?redirect=1"), true);
  assert.equal(isOffsiteDownloadHref("/records/42026025CAO"), false);
  assert.deepEqual(outboundLinkProps("https://www.phmsa.dot.gov/"), {
    target: "_blank",
    rel: "noopener noreferrer",
  });
  assert.deepEqual(outboundLinkProps("/interpretations"), {});
  assert.deepEqual(outboundLinkProps("mailto:info@phmsawatch.com"), {});
});
