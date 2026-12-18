import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { advisoryBulletins } from "@/lib/advisory-bulletin-catalog";
import {
  ADVISORY_PAGE_SIZE,
  advisoryBulletinParts,
  advisoryBulletinYears,
  advisoryCfrHref,
  advisoryResultLabel,
  citedCfrLinks,
  filterAdvisoryBulletins,
  loadAdvisoryBulletins,
  paginateAdvisoryBulletins,
  type AdvisoryBulletin,
} from "@/lib/advisory-bulletins";
import { cfrHref } from "@/lib/records";

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE = /(?:\+?1[\s.-])?(?:\(\d{3}\)[\s.-]?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b/g;
const STAFF_CONTACT = /for further information contact/i;

const EXCLUDED = ["03-30280", "05-8008", "E8-6155", "2026-12505", "2013-25837", "2025-11180"];
const RELATED_BULLETINS = ["2022-11791", "05-15758", "05-15022", "02-14047", "01-12717", "01-5824", "99-22331", "99-18023", "99-6051", "99-6013", "98-31780"];

function byDocument(documentNumber: string): AdvisoryBulletin {
  const bulletin = advisoryBulletins.find((item) => item.documentNumber === documentNumber);
  assert.ok(bulletin, documentNumber);
  return bulletin;
}

function catalogStrings(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) {
    for (const item of value) catalogStrings(item, found);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) catalogStrings(item, found);
  }
  return found;
}

test("the catalog is the issued bulletins, with corrections attached to the parent", () => {
  assert.equal(advisoryBulletins.length, 113);
  const ids = advisoryBulletins.map((bulletin) => bulletin.documentNumber);
  assert.equal(new Set(ids).size, 113);
  for (const documentNumber of EXCLUDED) assert.equal(ids.includes(documentNumber), false);
  for (const documentNumber of RELATED_BULLETINS) assert.equal(ids.includes(documentNumber), true);
  assert.equal(advisoryBulletins[0]?.date, "2026-07-13");
  assert.equal(advisoryBulletins[advisoryBulletins.length - 1]?.date, "1998-11-12");

  const corrected = byDocument("2026-07752");
  assert.equal(corrected.adbNumber, "ADB-2026-05");
  assert.equal(corrected.status?.kind, "corrected");
  assert.equal(corrected.status?.documentNumber, "2026-12505");
  assert.equal(corrected.status?.date, "2026-06-22");
  assert.match(corrected.status?.note ?? "", /Common Ground Alliance/);

  const couplings = byDocument("E8-4155");
  assert.equal(couplings.status?.kind, "corrected");
  assert.equal(couplings.status?.documentNumber, "E8-6155");
  assert.equal(couplings.status?.date, "2008-03-26");

  const lpg = byDocument("2013-17229");
  assert.equal(lpg.status?.kind, "corrected");
  assert.equal(lpg.status?.documentNumber, "2013-25837");
  assert.equal(lpg.status?.date, "2013-10-31");

  const rescinded = byDocument("2021-12155");
  assert.equal(rescinded.adbNumber, "ADB-2021-01");
  assert.equal(rescinded.status?.kind, "rescinded");
  assert.equal(rescinded.status?.documentNumber, "2025-11180");
  assert.equal(rescinded.status?.date, "2025-06-18");
  assert.equal(rescinded.status?.frCitation, "90 FR 26085");
});

test("PHMSA page links are limited to pages that load", () => {
  const withPhmsa = advisoryBulletins.filter((bulletin) => bulletin.phmsaUrl);
  assert.equal(withPhmsa.length, 33);
  assert.equal(byDocument("2022-11791").phmsaUrl?.includes("/2022-11791"), true);
  assert.equal(byDocument("05-15758").phmsaUrl?.includes("/05-15758"), true);
  assert.equal(byDocument("05-15022").phmsaUrl, undefined);
  assert.equal(byDocument("2026-14071").phmsaUrl, undefined);
  assert.equal(byDocument("2021-12155").phmsaUrl, undefined);
  for (const bulletin of advisoryBulletins) {
    assert.match(bulletin.pdfUrl, /^https:\/\/www\.govinfo\.gov\//);
    assert.match(bulletin.federalRegisterUrl, /^https:\/\/www\.federalregister\.gov\//);
    if (bulletin.phmsaUrl) assert.match(bulletin.phmsaUrl, /^https:\/\/www\.phmsa\.dot\.gov\//);
  }
});

test("rendered catalog text has no staff emails or personal phone numbers", () => {
  const phones: string[] = [];
  for (const text of catalogStrings(advisoryBulletins)) {
    assert.equal(EMAIL.test(text), false, text);
    assert.equal(STAFF_CONTACT.test(text), false, text);
    phones.push(...text.match(PHONE) ?? []);
  }
  assert.deepEqual(phones, ["888-770-7085"]);
  assert.match(byDocument("2013-20910").summary, /888-770-7085/);
});

test("search and filters stay on the static list", () => {
  const earth = filterAdvisoryBulletins(advisoryBulletins, { q: "ADB-2022-01" });
  assert.equal(earth.some((bulletin) => bulletin.documentNumber === "2022-11791"), true);
  assert.equal(
    filterAdvisoryBulletins(advisoryBulletins, { q: "earth movement" }).some((bulletin) => bulletin.adbNumber === "ADB-2022-01"),
    true,
  );

  const rescission = filterAdvisoryBulletins(advisoryBulletins, { q: "90 FR 26085" });
  assert.deepEqual(
    rescission.map((bulletin) => bulletin.documentNumber),
    ["2021-12155"],
  );
  assert.equal(filterAdvisoryBulletins(advisoryBulletins, { q: "PHMSA-2026-2443" })[0]?.documentNumber, "2026-14071");
  assert.equal(
    filterAdvisoryBulletins(advisoryBulletins, { q: "§192.1007" }).some((bulletin) => bulletin.documentNumber === "2026-14071"),
    true,
  );

  const part199 = filterAdvisoryBulletins(advisoryBulletins, { part: 199 });
  assert.ok(part199.length > 0);
  assert.equal(
    part199.every((bulletin) => bulletin.cfrParts.includes(199)),
    true,
  );
  assert.equal(part199.some((bulletin) => bulletin.documentNumber === "2026-14071"), false);

  const ranged = filterAdvisoryBulletins(advisoryBulletins, { fromYear: 2026, toYear: 2024 });
  assert.ok(ranged.length > 0);
  assert.equal(
    ranged.every((bulletin) => bulletin.date >= "2024-01-01" && bulletin.date < "2027-01-01"),
    true,
  );
  assert.equal(filterAdvisoryBulletins(advisoryBulletins, { fromYear: 1998, toYear: 1998 }).length, 2);

  const oldest = filterAdvisoryBulletins(advisoryBulletins, { sort: "oldest" });
  assert.equal(oldest[0]?.documentNumber, "98-30279");
  assert.equal(oldest[1]?.adbNumber, "ADB-98-04");
  assert.equal(filterAdvisoryBulletins(advisoryBulletins, { q: "   " }).length, 113);

  const shared = filterAdvisoryBulletins(advisoryBulletins, { q: "ADB-07-01" });
  assert.deepEqual(
    shared.map((bulletin) => bulletin.documentNumber).sort(),
    ["07-4309", "E7-7602"],
  );
});

test("section chips use the site CFR route and citation text", () => {
  const dimp = byDocument("2026-14071");
  const section = citedCfrLinks(dimp).find((link) => link.section === "192.1007");
  assert.ok(section);
  assert.equal(section.href, "/cfr/192-1007");
  assert.equal(section.href, cfrHref("192.1007"));
  assert.equal(section.href, advisoryCfrHref("192.1007"));
  assert.equal(section.label, "§192.1007");
  assert.equal(
    citedCfrLinks(dimp).some((link) => link.label.startsWith("Part ")),
    false,
  );

  const partOnly = citedCfrLinks(byDocument("2016-02228"));
  assert.deepEqual(
    partOnly.map((link) => link.label),
    ["Part 192 (general)"],
  );
  assert.equal(partOnly[0]?.href, cfrHref("192"));

  const parenthetical = citedCfrLinks({ cfrParts: [195], cfrSections: ["195.402(a)"] })[0];
  assert.equal(parenthetical?.href, "/cfr/195-402-a");
  assert.equal(parenthetical?.label, "§195.402(a)");
});

test("year and part lists and the result label come from the catalog", () => {
  assert.deepEqual(advisoryBulletinParts(advisoryBulletins), [190, 191, 192, 193, 194, 195, 199]);
  assert.equal(advisoryBulletinYears(advisoryBulletins)[0], 2026);
  assert.equal(advisoryBulletinYears(advisoryBulletins).at(-1), 1998);
  assert.equal(advisoryBulletinYears(advisoryBulletins).includes(2018), false);
  assert.equal(advisoryResultLabel(1, 10, 113, 113), "Showing 1–10 of 113 bulletins");
  assert.equal(advisoryResultLabel(11, 20, 113, 113), "Showing 11–20 of 113 bulletins");
  assert.equal(advisoryResultLabel(1, 4, 4, 113), "Showing 1–4 of 4 bulletins");
  assert.equal(advisoryResultLabel(0, 0, 0, 113), "Showing 0 of 113 bulletins");
  assert.equal(advisoryResultLabel(1, 1, 1, 1), "Showing 1–1 of 1 bulletin");
});

test("the bulletin list shows 10 at a time and clamps the page", () => {
  assert.equal(ADVISORY_PAGE_SIZE, 10);
  const first = paginateAdvisoryBulletins(advisoryBulletins, 1);
  assert.equal(first.items.length, 10);
  assert.equal(first.page, 1);
  assert.equal(first.from, 1);
  assert.equal(first.to, 10);
  assert.equal(first.total, 113);
  assert.equal(first.items[0]?.documentNumber, advisoryBulletins[0]?.documentNumber);
  assert.equal(first.items[9]?.documentNumber, advisoryBulletins[9]?.documentNumber);

  const second = paginateAdvisoryBulletins(advisoryBulletins, 2);
  assert.equal(second.from, 11);
  assert.equal(second.to, 20);
  assert.equal(second.items[0]?.documentNumber, advisoryBulletins[10]?.documentNumber);
  assert.equal(first.items.some((item) => second.items.includes(item)), false);

  const last = paginateAdvisoryBulletins(advisoryBulletins, 99);
  assert.equal(last.page, 12);
  assert.equal(last.items.length, 3);
  assert.equal(last.from, 111);
  assert.equal(last.to, 113);
  assert.equal(last.items.at(-1)?.documentNumber, advisoryBulletins.at(-1)?.documentNumber);

  const matches = filterAdvisoryBulletins(advisoryBulletins, { q: "ADB-2022-01" });
  const narrowed = paginateAdvisoryBulletins(matches, 5);
  assert.equal(narrowed.total, matches.length);
  assert.equal(narrowed.page, 1);
  assert.deepEqual(
    narrowed.items.map((item) => item.documentNumber),
    matches.map((item) => item.documentNumber),
  );
  assert.equal(paginateAdvisoryBulletins([], 3).page, 1);
  assert.deepEqual(paginateAdvisoryBulletins([], 3).items, []);
});

test("a catalog row without an ADB number is rejected", () => {
  assert.throws(() => loadAdvisoryBulletins([{ documentNumber: "2020-1" }]), /missing adbNumber/);
});

test("the page, nav, sitemap, and source note ship the catalog without a database read", () => {
  const page = readFileSync("app/advisory-bulletins/page.tsx", "utf8");
  const browser = readFileSync("components/advisory-bulletin-browser.tsx", "utf8");
  for (const source of [page, browser]) {
    assert.equal(source.includes("@/lib/db"), false);
    assert.equal(source.includes("@/lib/data"), false);
    assert.equal(source.includes("@/lib/public-cache"), false);
    assert.equal(source.includes("searchParams"), false);
  }
  assert.equal(page.includes("advisory-bulletin-catalog"), true);
  assert.match(browser, /ADVISORY_PAGE_SIZE/);
  assert.match(browser, /paginateAdvisoryBulletins/);
  assert.match(browser, /setPage\(1\)/);
  assert.match(browser, /<Pager/);
  assert.match(readFileSync("components/site-header.tsx", "utf8"), /href: "\/advisory-bulletins", label: "Bulletins"/);
  assert.match(readFileSync("components/site-footer.tsx", "utf8"), /href="\/advisory-bulletins"/);
  assert.match(readFileSync("app/sitemap.ts", "utf8"), /\/advisory-bulletins/);
  const sources = readFileSync("app/source-data/page.tsx", "utf8");
  assert.match(sources, /PHMSA Advisory Bulletins \(Pipeline\)/);
  assert.match(sources, /113 bulletins, November 12, 1998/);
  assert.match(sources, /FederalRegister\.gov API/);
});
