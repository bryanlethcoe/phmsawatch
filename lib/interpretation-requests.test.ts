import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { interpretationIndex } from "@/lib/interpretation-index";
import {
  interpretationRequestBySlug,
  interpretationRequests,
  loadInterpretationRequests,
} from "@/lib/interpretation-requests";
import { pendingInterpretationReview } from "@/lib/pending-interpretations";

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;

test("every issued interpretation has a requester-letter record", () => {
  assert.equal(interpretationRequests.catalog_letters, 1166);
  assert.equal(Object.keys(interpretationRequests.letters).length, 1166);
  for (const item of interpretationIndex) {
    const request = interpretationRequestBySlug(item.slug);
    assert.ok(request, item.slug);
    assert.equal(request.ref_id, item.ref_id);
    assert.equal(request.pdf_url, item.pdf_url);
  }
  const counts = interpretationRequests.counts;
  assert.equal(counts.with_letter + counts.without_letter + counts.unchecked, 1166);
});

test("an issued PDF that appends the request shows redacted letter text", () => {
  const request = interpretationRequestBySlug("pi-24-0007");
  assert.ok(request);
  assert.equal(request.status, "extracted");
  assert.match(request.text ?? "", /Request for Interpretation of Vinyl Acetate Monomer/);
  assert.match(request.text ?? "", /\[name redacted\]/);
  assert.equal((request.text ?? "").includes("James D. Smith"), false);
  assert.equal(EMAIL.test(request.text ?? ""), false);
  assert.match(request.note, /official interpretation PDF includes the requester's letter/i);
});

test("a response-only PDF says the requester letter is not in the published file", () => {
  const request = interpretationRequestBySlug("pi-99-0107");
  assert.ok(request);
  assert.equal(request.status, "not_in_published_file");
  assert.equal(request.text, null);
  assert.equal(request.note, "PHMSA's published interpretation file does not include the requester's letter.");
});

test("a scanned appended request is shown from OCR or linked with a scan note", () => {
  const request = interpretationRequestBySlug("pi-25-0001");
  assert.ok(request);
  if (request.status === "extracted") {
    assert.match(request.text ?? "", /Interpretation Request/);
    assert.match(request.note, /scan/i);
    assert.equal(EMAIL.test(request.text ?? ""), false);
  } else {
    assert.equal(request.status, "scan");
    assert.match(request.note, /scan/i);
  }
});

test("PI-18-0010 links the separate PHMSA incoming-request page", () => {
  const request = interpretationRequestBySlug("pi-18-0010");
  assert.ok(request);
  assert.equal(request.status, "extracted");
  assert.equal(
    request.source_url,
    "https://www.phmsa.dot.gov/standards-rulemaking/pipeline/interpretations/pi-18-0010-r",
  );
  assert.match(request.text ?? "", /compressor station relief valves/);
  assert.match(request.text ?? "", /\[name redacted\]/);
  assert.equal((request.text ?? "").includes("David Chislea"), false);
});

test("unchecked letters link the official PDF without claiming the file was checked", () => {
  const unchecked = Object.values(interpretationRequests.letters).filter((item) => item.status === "unchecked");
  assert.ok(unchecked.length > 0);
  for (const request of unchecked) {
    assert.equal(
      request.note,
      "PHMSA's official interpretation PDF often includes the requester's letter after PHMSA's response.",
    );
    assert.equal(request.text, null);
    assert.equal(request.source_url, request.pdf_url);
    assert.equal(request.note.includes("could not be checked"), false);
    assert.equal(request.note.includes("does not include"), false);
  }
  const sample = interpretationRequestBySlug("pi-25-0009");
  assert.equal(sample?.status, "unchecked");
});

test("pending Ref ID links still open the PHMSA request pages", () => {
  assert.deepEqual(
    pendingInterpretationReview.comment_period_closed.map((item) => item.request_url),
    [
      "https://www.phmsa.dot.gov/standards-rulemaking/pipeline/interpretations/pi-26-0005-unisource-energy",
      "https://www.phmsa.dot.gov/standards-rulemaking/pipeline/interpretations/pi-26-0006-martin-operating-partnership-lp",
      "https://www.phmsa.dot.gov/standards-rulemaking/pipeline/interpretations/pi-26-0007-schoonover-executive-solutions",
    ],
  );
  const page = readFileSync("app/interpretations/page.tsx", "utf8");
  assert.equal(page.includes("item.request_url"), true);
  assert.match(page, /That page is the requester/);
});

test("the letter page shows the request section and keeps PHMSA links external", () => {
  const detail = readFileSync("app/interpretations/[slug]/page.tsx", "utf8");
  assert.match(detail, /interpretation-request/);
  assert.match(detail, /RequesterLetter/);
  assert.match(detail, /Requestor names and contact details are removed/);
  assert.match(detail, /often includes the requester's letter after PHMSA's response/);
  assert.equal(detail.includes("could not be checked"), false);
  assert.match(detail, /SiteLink className="pdf-link"/);
  assert.equal(detail.includes("interpretation-requests.json"), false);
  const index = JSON.parse(readFileSync("data/pipeline-interpretations-index.json", "utf8")) as unknown[];
  for (const row of index) {
    assert.equal(typeof row === "object" && row !== null && "request_text" in row, false);
  }
});

test("extracted requester letters redact remaining personal names and keep PHMSA staff names", () => {
  const known: Array<[string, string[]]> = [
    ["pi-17-0004", ["RICHARD S. NOVAK", "Richard S. Novak"]],
    ["pi-20-0014-0", ["Matthew Williamson", "William Johns"]],
    ["pi-22-0006", ["Juan Carlos Rivadeneira", "JUAN CARLOS RIVADENEIRA"]],
    ["pi-22-0004", ["Andrea I. Sarmentero Garzón", "Sarmentero"]],
    ["pi-20-0002", ["Philip L. Bartlett", "Harry Lanphear", "Randall D. Davis"]],
    ["pi-24-0002", ["SCOTT T. RUPP", "Scott T. Rupp", "MAIDA J. COLEMAN"]],
    ["pi-23-0008", ["John F. Coleman, Jr.", "John F. Coleman"]],
    ["pi-21-0007", ["Vidushi Raina"]],
    ["pi-81-0105", ["HASKELL D. WEISS", "Haskell D. Weiss"]],
  ];
  for (const [slug, names] of known) {
    const text = interpretationRequestBySlug(slug)?.text ?? "";
    assert.ok(text, slug);
    for (const name of names) assert.equal(text.includes(name), false, `${slug} still has ${name}`);
    assert.match(text, /\[name redacted\]/);
  }
  const staff = [
    interpretationRequestBySlug("pi-12-0005")?.text ?? "",
    interpretationRequestBySlug("pi-21-0007")?.text ?? "",
    interpretationRequestBySlug("pi-23-0017")?.text ?? "",
    interpretationRequestBySlug("pi-25-0013")?.text ?? "",
    interpretationRequestBySlug("pi-23-0002")?.text ?? "",
    interpretationRequestBySlug("pi-23-0011")?.text ?? "",
    interpretationRequestBySlug("pi-22-0007")?.text ?? "",
  ].join("\n");
  assert.match(staff, /John Gale/);
  assert.match(staff, /Alan K\. Mayberry/);
  assert.match(staff, /Benjamin Fred/);
  assert.match(staff, /Angela Pickett/);
  assert.match(staff, /Cameron Satterthwaite/);
  assert.match(staff, /Sayler Palabrica/);
  assert.match(staff, /Lane Miller/);
  assert.match(staff, /Director McDaniel/);
  assert.match(interpretationRequestBySlug("pi-12-0005")?.text ?? "", /1200 New Jersey Avenue, SE/);
  assert.equal((interpretationRequestBySlug("pi-12-0005")?.text ?? "").includes("[address redacted], SE"), false);
  assert.match(interpretationRequestBySlug("pi-25-0001")?.text ?? "", /1200 New Jersey Avenue, SE/);
  assert.equal((interpretationRequestBySlug("pi-25-0001")?.text ?? "").includes("[address redacted], SE"), false);
  const letters = JSON.parse(readFileSync("data/pipeline-interpretations.json", "utf8")) as Array<{
    ref_id: string;
    response_text: string;
  }>;
  const flange = letters.find((item) => item.ref_id === "PI-81-0105");
  assert.equal((flange?.response_text ?? "").includes("HASKELL D. WEISS"), false);
});

test("a request record cannot carry letter text unless it was extracted", () => {
  assert.throws(
    () =>
      loadInterpretationRequests({
        checked_as_of: "2026-12-22",
        catalog_letters: 1,
        counts: { with_letter: 0, without_letter: 1, unchecked: 0, scan_without_text: 0 },
        letters: {
          "pi-99-0107": {
            ref_id: "PI-99-0107",
            status: "not_in_published_file",
            text: "invented letter",
            note: "PHMSA's published interpretation file does not include the requester's letter.",
            source_url: "https://www.phmsa.dot.gov/example.pdf",
            source_label: "Official PHMSA PDF",
            pdf_url: "https://www.phmsa.dot.gov/example.pdf",
          },
        },
      }),
    /without an extracted status/,
  );
});
