import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { entryConflictSql, ENTRY_DETAIL_SELECT_LIST, ENTRY_SELECT_LIST } from "@/lib/db";
import { foiaInventoryHash, foiaRecordNote, foiaShownOnRecord, loadFoiaInventory } from "@/lib/foia-inventory";
import { wmsActivityId } from "@/lib/wms-activity";

const documents = loadFoiaInventory();

test("the inventory hash changes when a bundled file changes", () => {
  const hash = foiaInventoryHash(documents);
  assert.equal(foiaInventoryHash(documents), hash);
  assert.equal(hash.length, 64);
  const edited = documents.map((document, index) => (index === 0 ? { ...document, title: `${document.title} changed` } : document));
  assert.notEqual(foiaInventoryHash(edited), hash);
});

test("the pipeline inventory keeps 115 files and drops logs, grants, hazmat, and CPUC", () => {
  assert.equal(documents.length, 115);
  assert.equal(documents.some((document) => document.classification === "out_of_scope"), false);
  assert.equal(documents.some((document) => document.section === "Office of Hazardous Materials Safety"), false);
  assert.equal(documents.every((document) => document.source === "PHMSA FOIA Electronic Reading Room"), true);
});

test("Pegasus cases link by CPF, not by the ExxonMobil heading", () => {
  const fir = documents.find((document) => document.id === "c4-17");
  assert.ok(fir);
  assert.equal(fir.operator_heading, "ExxonMobil Pipeline");
  assert.equal(fir.links.some((link) => link.link_type === "case" && link.target_id === "420135006H"), true);
  assert.equal(fir.links.some((link) => link.link_type === "case" && link.target_id === "420135027"), true);
  assert.equal(fir.links.some((link) => link.link_type === "incident" && link.target_id === "HL-20130151"), true);
  assert.equal(fir.links.some((link) => link.link_type === "operator"), false);
});

test("exact duplicates stay off the record page and a partial overlap stays, with a note", () => {
  const exact = documents.find((document) => document.id === "c4-64");
  const same = documents.find((document) => document.id === "c4-7");
  const partial = documents.find((document) => document.id === "c4-147");
  assert.ok(exact && same && partial);
  assert.equal(foiaShownOnRecord(exact), false);
  assert.equal(exact.duplicate_of?.includes("primis.phmsa.dot.gov"), true);
  assert.equal(foiaShownOnRecord(same), false);
  assert.equal(foiaShownOnRecord(partial), true);
  assert.match(foiaRecordNote(partial) ?? "", /includes more than the document already posted/);
  const visible = documents.filter((document) => document.links.some((link) => link.target_id === "420135006H") && foiaShownOnRecord(document));
  assert.equal(visible.some((document) => document.id === "c4-17"), true);
  assert.equal(visible.some((document) => document.classification.startsWith("duplicate")), false);
});

test("scanned, operator-redacted, and compilation flags come from the inventory", () => {
  const scanned = documents.find((document) => document.id === "c4-7");
  const redacted = documents.find((document) => document.id === "c4-56");
  const compilation = documents.find((document) => document.id === "c4-10");
  assert.equal(scanned?.is_scanned, true);
  assert.equal(redacted?.operator_redacted, true);
  assert.equal(compilation?.is_compilation, true);
  assert.equal(documents.find((document) => document.id === "c4-28")?.wms_activity_id, "22-245663");
});

test("direct file links and reading-room duplicates are cleaned up", () => {
  const zip = documents.find((document) => document.id === "c4-155");
  const copy = documents.find((document) => document.id === "c4-156");
  const msds = documents.find((document) => document.id === "c4-97");
  const msdsCopy = documents.find((document) => document.id === "c4-153");
  assert.ok(zip && copy && msds && msdsCopy);
  assert.equal(zip.page_url, zip.file_url);
  assert.equal(copy.page_url.startsWith("https://"), true);
  assert.equal(copy.classification, "duplicate_reading_room");
  assert.equal(foiaShownOnRecord(copy), false);
  assert.equal(msdsCopy.classification, "duplicate_reading_room");
  assert.equal(foiaShownOnRecord(msds), true);
  const pegasus = documents.filter(
    (document) => document.links.some((link) => link.target_id === "420135006H") && foiaShownOnRecord(document),
  );
  assert.equal(pegasus.filter((document) => document.title.includes("MSDS") || document.file_name.includes("MSDS")).length, 1);
});

test("a low-confidence operator-level file is not attached to a case", () => {
  const enbridge = documents.find((document) => document.id === "c4-79");
  assert.ok(enbridge);
  assert.equal(enbridge.links.some((link) => link.link_type === "case"), false);
  assert.equal(foiaShownOnRecord(enbridge), true);
});

test("an NRC number in the inventory becomes an NRC link", () => {
  const report = documents.find((document) => document.id === "c4-61");
  assert.ok(report);
  assert.equal(report.links.some((link) => link.link_type === "nrc" && link.target_id === "1428025"), true);
  assert.equal(report.links.some((link) => link.link_type === "incident" && link.target_id === "HL-20250112"), true);
});

test("the WMS activity id is stored on entries and left out of list queries", () => {
  assert.equal(wmsActivityId({ WMS_Activity_ID: "23-264189" }), "23-264189");
  assert.equal(wmsActivityId({ wms_activity_id: "" }), null);
  assert.equal(wmsActivityId({ operator_name: "Mobil" }), undefined);
  assert.match(entryConflictSql(), /wms_activity_id = COALESCE\(EXCLUDED\.wms_activity_id, entries\.wms_activity_id\)/);
  assert.equal(entryConflictSql().includes("pdf_documents"), false);
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("wms_activity_id"), false);
  assert.equal(ENTRY_DETAIL_SELECT_LIST.split(", ").includes("wms_activity_id"), true);
  assert.equal(ENTRY_SELECT_LIST.split(", ").includes("pdf_documents"), false);
  assert.equal(readFileSync("lib/foia-read.ts", "utf8").includes("pdf_documents"), false);
});
