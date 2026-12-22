import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { interpretationIndex } from "@/lib/interpretation-index";
import { interpretationBySlug, pipelineInterpretations } from "@/lib/interpretation-records";
import {
  INTERPRETATION_DISCLAIMER,
  INTERPRETATION_PAGE_SIZE,
  citedInterpretationCfrLinks,
  filterInterpretations,
  interpretationCfrSectionFromSlug,
  interpretationDecades,
  interpretationHref,
  interpretationIndexFromRecords,
  interpretationResultLabel,
  interpretationSlugFromUrl,
  interpretationStates,
  interpretationYears,
  interpretationsForCfrSection,
  loadInterpretationIndex,
  loadPipelineInterpretations,
  paginateInterpretations,
  type InterpretationIndexItem,
} from "@/lib/interpretations";
import { pendingInterpretationReview } from "@/lib/pending-interpretations";
import { cfrHref } from "@/lib/cfr";

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;

function bySlug(slug: string): InterpretationIndexItem {
  const item = interpretationIndex.find((row) => row.slug === slug);
  assert.ok(item, slug);
  return item;
}

test("the catalog keeps every issued letter and uses the PHMSA URL slug as the key", () => {
  assert.equal(pipelineInterpretations.length, 1166);
  assert.equal(interpretationIndex.length, 1166);
  const slugs = interpretationIndex.map((item) => item.slug);
  assert.equal(new Set(slugs).size, 1166);
  const refs = new Set(interpretationIndex.map((item) => item.ref_id));
  assert.equal(refs.size, 1165);
  assert.equal(interpretationIndex[0]?.slug, "pi-25-0009");
  assert.equal(interpretationIndex[0]?.date, "2026-11-17");
  assert.equal(interpretationIndex.at(-1)?.ref_id, "PI-70-010");
  assert.equal(interpretationIndex.at(-1)?.date, "1970-02-12");

  const first = bySlug("pi-73-012");
  const second = bySlug("pi-73-012-0");
  assert.equal(first.ref_id, "PI-73-012");
  assert.equal(second.ref_id, "PI-73-012");
  assert.equal(first.date, "1973-06-06");
  assert.equal(second.date, "1973-12-14");
  assert.equal(second.company, "West Virginia Public Service Commission");
  assert.equal(interpretationHref("pi-73-012"), "/interpretations/pi-73-012");
  assert.equal(interpretationHref("pi-73-012-0"), "/interpretations/pi-73-012-0");
  assert.equal(interpretationBySlug("pi-73-012")?.date, "1973-06-06");
  assert.equal(interpretationBySlug("pi-73-012-0")?.company, "West Virginia Public Service Commission");
});

test("withdrawn letters and the superseding letter stay marked", () => {
  const withdrawn = interpretationIndex.filter((item) => item.withdrawn);
  assert.equal(withdrawn.length, 6);
  assert.deepEqual(
    withdrawn.map((item) => item.ref_id).sort(),
    ["PI-17-0014", "PI-18-0010", "PI-20-0014", "PI-22-0014", "PI-23-0011", "PI-23-0014"],
  );
  assert.equal(bySlug("pi-23-0011").withdrawn, true);
  assert.equal(interpretationBySlug("pi-23-0011")?.withdrawn, true);
  const superseding = interpretationIndex.filter((item) => item.supersedes_prior_letter);
  assert.equal(superseding.length, 1);
  assert.equal(superseding[0]?.ref_id, "PI-20-0004");
  assert.equal(superseding[0]?.withdrawn, false);
});

test("the lightweight index matches the full catalog and omits letter text", () => {
  assert.deepEqual(interpretationIndex, interpretationIndexFromRecords(pipelineInterpretations));
  const rawIndex = JSON.parse(readFileSync("data/pipeline-interpretations-index.json", "utf8")) as unknown[];
  for (const row of rawIndex) {
    assert.equal(typeof row === "object" && row !== null && "response_text" in row, false);
  }
  const sample = interpretationBySlug("pi-25-0009");
  assert.ok(sample);
  assert.match(sample.response_text, /Rhode Island Energy/);
  assert.match(sample.response_text, /\[name redacted\]/);
  assert.equal(sample.response_text.includes("Lateef Olajide"), false);
  assert.equal(EMAIL.test(sample.response_text), false);
  assert.equal(interpretationSlugFromUrl(sample.url), "pi-25-0009");
});

test("search and filters stay on the static index", () => {
  const rhode = filterInterpretations(interpretationIndex, { q: "PI-25-0009" });
  assert.deepEqual(
    rhode.map((item) => item.slug),
    ["pi-25-0009"],
  );
  assert.equal(
    filterInterpretations(interpretationIndex, { q: "Rhode Island Energy" }).some((item) => item.slug === "pi-25-0009"),
    true,
  );
  const section = filterInterpretations(interpretationIndex, { cfr: "192.3" });
  assert.equal(section.length, 88);
  assert.equal(
    section.every((item) => item.cfr_sections.includes("192.3")),
    true,
  );
  assert.equal(filterInterpretations(interpretationIndex, { cfr: "§192.753" })[0]?.slug, "pi-25-0009");
  assert.ok(filterInterpretations(interpretationIndex, { cfr: "192" }).length > 88);

  const seventies = filterInterpretations(interpretationIndex, { decade: "1970s" });
  assert.equal(seventies.length, 531);
  assert.equal(
    seventies.every((item) => item.date >= "1970-01-01" && item.date < "1980-01-01"),
    true,
  );
  assert.equal(filterInterpretations(interpretationIndex, { year: 1970 }).every((item) => item.date.startsWith("1970")), true);

  const texas = filterInterpretations(interpretationIndex, { state: "TX" });
  assert.ok(texas.length > 0);
  assert.equal(
    texas.every((item) => item.state === "TX"),
    true,
  );

  const withdrawn = filterInterpretations(interpretationIndex, { withdrawn: "withdrawn" });
  assert.equal(withdrawn.length, 6);
  assert.equal(filterInterpretations(interpretationIndex, { withdrawn: "current" }).length, 1160);

  const oldest = filterInterpretations(interpretationIndex, { sort: "oldest" });
  assert.equal(oldest[0]?.ref_id, "PI-70-010");
  assert.equal(filterInterpretations(interpretationIndex, { q: "   " }).length, 1166);
});

test("CFR section pages match letters tagged to that section", () => {
  const definitions = interpretationsForCfrSection(interpretationIndex, "192.3");
  assert.equal(definitions.length, 88);
  const gathering = interpretationsForCfrSection(interpretationIndex, "192.9");
  assert.equal(gathering.length, 1);
  assert.equal(gathering[0]?.slug, "pi-23-0011");
  assert.equal(gathering[0]?.withdrawn, true);

  const paragraph = interpretationsForCfrSection(interpretationIndex, "192.605(a)");
  assert.ok(paragraph.length > 0);
  assert.equal(
    paragraph.every((item) => item.cfr_sections.some((section) => section === "192.605" || section.startsWith("192.605"))),
    true,
  );

  const part = interpretationsForCfrSection(interpretationIndex, "192");
  assert.ok(part.length > definitions.length);
  assert.equal(
    interpretationsForCfrSection(interpretationIndex, "199.3").some((item) => item.cfr_sections.includes("199") && !item.cfr_sections.includes("199.3")),
    false,
  );

  const links = citedInterpretationCfrLinks(["192.753", "195"]);
  assert.equal(links[0]?.href, "/cfr/192-753");
  assert.equal(links[0]?.href, cfrHref("192.753"));
  assert.equal(links[0]?.label, "§192.753");
  assert.equal(links[1]?.label, "Part 195 (general)");
  assert.equal(interpretationCfrSectionFromSlug("192-3"), "192.3");
  assert.equal(interpretationCfrSectionFromSlug("192-9"), "192.9");
  assert.equal(interpretationCfrSectionFromSlug("192-753"), "192.753");
  assert.equal(interpretationCfrSectionFromSlug("192"), "192");
  assert.equal(interpretationCfrSectionFromSlug("192-605-a"), null);
});

test("year, decade, and state lists and the result label come from the catalog", () => {
  assert.equal(interpretationYears(interpretationIndex)[0], 2026);
  assert.equal(interpretationYears(interpretationIndex).at(-1), 1970);
  assert.deepEqual(interpretationDecades(interpretationIndex), ["2020s", "2010s", "2000s", "1990s", "1980s", "1970s"]);
  assert.equal(interpretationStates(interpretationIndex).includes("RI"), true);
  assert.equal(interpretationStates(interpretationIndex).includes("TX"), true);
  assert.equal(interpretationResultLabel(1, 20, 1166, 1166), "Showing 1–20 of 1,166 letters");
  assert.equal(interpretationResultLabel(0, 0, 0, 1166), "Showing 0 of 1,166 letters");
  assert.equal(interpretationResultLabel(1, 1, 1, 1), "Showing 1–1 of 1 letter");
});

test("the letter list shows 20 at a time and clamps the page", () => {
  assert.equal(INTERPRETATION_PAGE_SIZE, 20);
  const first = paginateInterpretations(interpretationIndex, 1);
  assert.equal(first.items.length, 20);
  assert.equal(first.from, 1);
  assert.equal(first.to, 20);
  const last = paginateInterpretations(interpretationIndex, 99);
  assert.equal(last.page, 59);
  assert.equal(last.items.length, 6);
  assert.equal(paginateInterpretations([], 3).page, 1);
});

test("pending review lists the closed requests and none open for comment", () => {
  assert.equal(pendingInterpretationReview.open_for_public_comment.length, 0);
  assert.deepEqual(
    pendingInterpretationReview.comment_period_closed.map((item) => item.ref_id),
    ["PI-26-0005", "PI-26-0006", "PI-26-0007"],
  );
  assert.equal(pendingInterpretationReview.source_page_last_updated, "Monday, December 14, 2026");
  assert.equal(pendingInterpretationReview.comment_period_closed[0]?.company, "UniSource Energy");
});

test("a catalog row without a Ref ID is rejected, and letter text cannot enter the index", () => {
  assert.throws(() => loadPipelineInterpretations([{ url: "https://www.phmsa.dot.gov/regulations/title49/interp/pi-25-0009" }]), /missing ref_id/);
  assert.throws(
    () =>
      loadInterpretationIndex([
        {
          ref_id: "PI-25-0009",
          date: "2026-11-17",
          company: "Rhode Island Energy",
          state: "RI",
          cfr_sections: ["192.753"],
          withdrawn: false,
          summary: "Summary",
          url: "https://www.phmsa.dot.gov/regulations/title49/interp/pi-25-0009",
          pdf_url: "https://www.phmsa.dot.gov/sites/phmsa.dot.gov/files/example.pdf",
          response_text: "Dear reader",
        },
      ]),
    /includes letter text/,
  );
});

test("the pages, nav, sitemap, and source note ship the catalog without a database read", () => {
  const page = readFileSync("app/interpretations/page.tsx", "utf8");
  const browser = readFileSync("components/interpretation-browser.tsx", "utf8");
  const detail = readFileSync("app/interpretations/[slug]/page.tsx", "utf8");
  const cfr = readFileSync("app/cfr/[section]/[[...variant]]/page.tsx", "utf8");
  const cfrList = readFileSync("components/cfr-interpretations.tsx", "utf8");
  for (const source of [page, browser, detail, cfrList]) {
    assert.equal(source.includes("@/lib/db"), false);
    assert.equal(source.includes("@/lib/data"), false);
    assert.equal(source.includes("@/lib/public-cache"), false);
    assert.equal(source.includes("pipeline-interpretations.json"), false);
  }
  assert.equal(page.includes("interpretation-index"), true);
  assert.equal(page.includes("pendingInterpretationReview"), true);
  assert.equal(page.includes("No interpretation requests are currently open for public comment."), true);
  assert.equal(page.includes("Comment period closed, awaiting final PHMSA response"), true);
  assert.match(page, /INTERPRETATION_DISCLAIMER|InterpretationDisclaimer/);
  assert.equal(page.includes(INTERPRETATION_DISCLAIMER), false);
  assert.match(readFileSync("components/interpretation-disclaimer.tsx", "utf8"), /INTERPRETATION_DISCLAIMER/);
  assert.match(detail, /interpretation-records/);
  assert.match(detail, /interpretation-requests/);
  assert.match(detail, /unredacted/);
  assert.match(detail, /Original PDF/);
  assert.match(detail, /interpretation-request/);
  assert.equal(browser.includes("interpretation-records"), false);
  assert.equal(browser.includes("response_text"), false);
  assert.match(browser, /INTERPRETATION_PAGE_SIZE/);
  assert.match(cfr, /CfrInterpretations/);
  assert.match(cfr, /interpretationSectionPage/);
  assert.equal(cfr.includes("cfrSectionSummary"), false);
  assert.equal(cfrList.includes("cfrSectionSummary"), false);
  assert.match(cfrList, /Pipeline Letters of Interpretation/);
  assert.match(readFileSync("components/site-header.tsx", "utf8"), /href: "\/interpretations", label: "Interpretations"/);
  assert.match(readFileSync("components/site-footer.tsx", "utf8"), /href="\/interpretations"/);
  assert.match(readFileSync("app/sitemap.ts", "utf8"), /\/interpretations/);
  const sources = readFileSync("app/source-data/page.tsx", "utf8");
  assert.match(sources, /PHMSA Office of Pipeline Safety Letters of Interpretation/);
  assert.match(sources, /1,166 letters, February 12, 1970/);
  assert.match(sources, /OPS Interpretation Review/);
});
