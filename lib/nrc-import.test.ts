import assert from "node:assert/strict";
import test from "node:test";
import { strToU8, unzipSync, zipSync } from "fflate";
import {
  classifyNrcWorkbook,
  importNrcWorkbooks,
  nrcImportCalendarYear,
  nrcImportYears,
  type NrcImportStore,
} from "@/lib/nrc-import";
import type { NrcSourceState } from "@/lib/nrc-store";
import type { NrcReport } from "@/lib/types";

test("the NRC import year is the America/Chicago calendar year", () => {
  assert.equal(nrcImportCalendarYear(new Date("2027-01-01T05:59:59Z")), 2026);
  assert.equal(nrcImportCalendarYear(new Date("2027-01-01T06:00:00Z")), 2027);
  assert.equal(nrcImportCalendarYear(new Date("2027-01-01T12:00:00Z")), 2027);
  assert.deepEqual(nrcImportYears(new Date("2027-01-01T12:00:00Z")), [2027, 2026]);
  assert.deepEqual(nrcImportYears(new Date("2026-12-31T18:00:00Z")), [2026, 2025]);
});

test("a No Data placeholder workbook is classified as a skip", () => {
  assert.equal(classifyNrcWorkbook(placeholderWorkbook()), "placeholder");
  assert.equal(classifyNrcWorkbook(emptyNrcWorkbook()), "empty");
  assert.equal(classifyNrcWorkbook(dataWorkbook("1470001")), "data");
});

test("an empty current-year placeholder plus a valid previous-year workbook succeeds", async () => {
  const store = memoryStore();
  const current = placeholderWorkbook();
  const previous = dataWorkbook("1482001", "2026 PIPELINE RELEASE");
  const result = await importNrcWorkbooks({
    now: new Date("2027-01-01T12:00:00Z"),
    fetchImpl: yearFetch({ 2027: current, 2026: previous }),
    store,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.skipped, false);
  assert.deepEqual(result.years, [2027, 2026]);
  assert.equal(result.results[0]?.status, "skipped");
  assert.equal(result.results[0] && "reason" in result.results[0] ? result.results[0].reason : "", "Workbook is a No Data placeholder");
  assert.equal(result.results[1]?.status, "imported");
  assert.equal(result.qualified, 1);
  assert.equal(result.records[0]?.seqnos, "1482001");
  assert.equal(store.upserts.length, 1);
  assert.equal(store.upserts[0]?.[0]?.seqnos, "1482001");
  assert.equal(store.deleted, false);
});

test("both empty or placeholder workbooks skip without error", async () => {
  const store = memoryStore();
  const result = await importNrcWorkbooks({
    now: new Date("2027-01-01T12:00:00Z"),
    fetchImpl: yearFetch({ 2027: placeholderWorkbook(), 2026: emptyNrcWorkbook() }),
    store,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.skipped, true);
  assert.equal(result.reason, "No NRC workbook with data for the current or previous year");
  assert.equal(result.qualified, 0);
  assert.equal(store.upserts.length, 0);
  assert.equal(result.results.every((row) => row.status === "skipped"), true);
});

test("both years failing to download is a failure", async () => {
  const store = memoryStore();
  const result = await importNrcWorkbooks({
    now: new Date("2027-01-01T12:00:00Z"),
    fetchImpl: async () => new Response("nope", { status: 503 }),
    store,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /download failed/);
});

test("a parse error on a workbook that has data fails the run", async () => {
  const store = memoryStore();
  const result = await importNrcWorkbooks({
    now: new Date("2027-06-01T12:00:00Z"),
    fetchImpl: yearFetch({ 2027: dataWorkbook("1482003"), 2026: brokenDataWorkbook() }),
    store,
  });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /SEQNOS|missing|parse/i);
  assert.equal(store.upserts.length, 0);
});

test("import keeps the Olympia manufactured-home address out of NRC 1481390", async () => {
  const store = memoryStore();
  const previous = dataWorkbook(
    "1481390",
    "THE UPDATE IS AS FOLLOWS:\r\n\r\nADDRESS LOCATION UPDATE: 9101 STEILACOOM RD SE UNIT 95.\r\n\r\nA MANUFACTURED HOME IN OLYMPIA.",
  );
  const result = await importNrcWorkbooks({
    now: new Date("2027-01-01T12:00:00Z"),
    fetchImpl: yearFetch({ 2027: placeholderWorkbook(), 2026: previous }),
    store,
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const description = result.records[0]?.description ?? "";
  assert.equal(description.includes("STEILACOOM"), false);
  assert.equal(description.includes("UNIT 95"), false);
  assert.equal(description.includes("9101"), false);
  assert.equal(store.upserts[0]?.[0]?.description?.includes("STEILACOOM"), false);
});

function memoryStore(): NrcImportStore & { upserts: NrcReport[][]; deleted: boolean } {
  const states = new Map<number, NrcSourceState>();
  const store = {
    upserts: [] as NrcReport[][],
    deleted: false,
    async getState(year: number) {
      return states.get(year) ?? null;
    },
    async saveState(state: NrcSourceState) {
      states.set(state.source_year, state);
    },
    async upsert(records: NrcReport[]) {
      store.upserts.push(records);
      return { upserted: records.length, unchanged: 0 };
    },
  };
  return store;
}

function yearFetch(files: Record<number, Uint8Array>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const year = url.includes("CY27") ? 2027 : url.includes("CY26") ? 2026 : url.includes("CY25") ? 2025 : null;
    if (year == null || !files[year]) return new Response("missing", { status: 404 });
    const bytes = files[year];
    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: {
        "last-modified": `Wed, 01 Jan ${year} 00:00:00 GMT`,
        etag: `"${year}"`,
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  }) as typeof fetch;
}

function placeholderWorkbook(): Uint8Array {
  return zipSync({
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/><sheet name="Sheet2" sheetId="2" r:id="rId2"/><sheet name="Sheet3" sheetId="3" r:id="rId3"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Target="worksheets/sheet3.xml"/></Relationships>`,
    ),
    "xl/sharedStrings.xml": strToU8(`<?xml version="1.0"?><sst><si><t>No Data</t></si></sst>`),
    "xl/worksheets/sheet1.xml": strToU8(
      `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
    ),
    "xl/worksheets/sheet2.xml": strToU8(`<?xml version="1.0"?><worksheet><sheetData/></worksheet>`),
    "xl/worksheets/sheet3.xml": strToU8(`<?xml version="1.0"?><worksheet><sheetData/></worksheet>`),
  });
}

function emptyNrcWorkbook(): Uint8Array {
  return nrcWorkbook([]);
}

function dataWorkbook(seqnos: string, description = "PIPELINE RELEASE OF NATURAL GAS"): Uint8Array {
  return nrcWorkbook([{ seqnos, description }]);
}

function brokenDataWorkbook(): Uint8Array {
  const bytes = dataWorkbook("1482002");
  const files = unzipSync(bytes);
  files["xl/worksheets/sheet2.xml"] = strToU8(
    `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>NOT_SEQNOS</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>1482002</t></is></c></row></sheetData></worksheet>`,
  );
  return zipSync(files);
}

function nrcWorkbook(rows: Array<{ seqnos: string; description: string }>): Uint8Array {
  const sheets = {
    CALLS: sheetXml(
      ["SEQNOS", "DATE_TIME_RECEIVED", "CALLTYPE", "RESPONSIBLE_COMPANY", "RESPONSIBLE_ORG_TYPE"],
      rows.map((row) => [row.seqnos, "2026-12-17T20:01:00", "INC", "PUGET SOUND ENERGY", "PRIVATE ENTERPRISE"]),
    ),
    INCIDENT_COMMONS: sheetXml(
      ["SEQNOS", "DESCRIPTION_OF_INCIDENT", "TYPE_OF_INCIDENT", "INCIDENT_CAUSE", "LOCATION_NEAREST_CITY", "LOCATION_STATE", "LOCATION_COUNTY"],
      rows.map((row) => [row.seqnos, row.description, "PIPELINE", "UNKNOWN", "OLYMPIA", "WA", "THURSTON"]),
    ),
    INCIDENT_DETAILS: sheetXml(["SEQNOS", "OFFSHORE", "ADDITIONAL_INFO"], rows.map((row) => [row.seqnos, "N", ""])),
    INCIDENTS: sheetXml(["SEQNOS", "PIPELINE_TYPE", "DOT_REGULATED"], rows.map((row) => [row.seqnos, "SERVICE", "Y"])),
    MATERIAL_INVOLVED: sheetXml(
      ["SEQNOS", "NAME_OF_MATERIAL", "CHRIS_CODE", "AMOUNT_OF_MATERIAL", "UNIT_OF_MEASURE"],
      rows.map((row) => [row.seqnos, "NATURAL GAS", "ONG", "1", "MCF"]),
    ),
  };
  const names = Object.keys(sheets);
  const files: Record<string, Uint8Array> = {
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
        .map((name, index) => `<sheet name="${name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
        .join("")}</sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0"?><Relationships>${names
        .map((_, index) => `<Relationship Id="rId${index + 1}" Target="worksheets/sheet${index + 1}.xml"/>`)
        .join("")}</Relationships>`,
    ),
  };
  names.forEach((name, index) => {
    files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(sheets[name as keyof typeof sheets]);
  });
  return zipSync(files);
}

function sheetXml(headers: string[], rows: string[][]): string {
  const header = `<row r="1">${headers.map((header, index) => cell(index, 1, header)).join("")}</row>`;
  const body = rows
    .map((row, rowIndex) => `<row r="${rowIndex + 2}">${row.map((value, index) => cell(index, rowIndex + 2, value)).join("")}</row>`)
    .join("");
  return `<?xml version="1.0"?><worksheet><sheetData>${header}${body}</sheetData></worksheet>`;
}

function cell(column: number, row: number, value: string): string {
  const ref = `${String.fromCharCode(65 + column)}${row}`;
  return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
