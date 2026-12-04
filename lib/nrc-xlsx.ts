import { strFromU8, unzipSync } from "fflate";

const NEEDED = ["CALLS", "INCIDENT_COMMONS", "INCIDENT_DETAILS", "INCIDENTS", "MATERIAL_INVOLVED"] as const;

export type NrcSheetName = (typeof NEEDED)[number];

export interface NrcSheet {
  headers: string[];
  rows: string[][];
}

/**
 * Read the NRC sheets used to build an initial notification.
 * Other sheets (vessels, trains, mobiles, continuous-release bounds) are skipped.
 */
export function readNrcSheets(bytes: Uint8Array): Record<NrcSheetName, NrcSheet> {
  const book = openWorkbook(bytes);
  const sheets = {} as Record<NrcSheetName, NrcSheet>;
  for (const name of NEEDED) {
    const sheet = readNamedSheet(book, name);
    if (!sheet.headers.includes("SEQNOS")) throw new Error(`NRC sheet ${name} has no SEQNOS column.`);
    sheets[name] = sheet;
  }
  return sheets;
}

/** Read one named sheet from an xlsx workbook. Header row is the first row. */
export function readWorkbookSheet(bytes: Uint8Array, sheetName: string): NrcSheet {
  return readNamedSheet(openWorkbook(bytes), sheetName);
}

interface Workbook {
  files: Map<string, Uint8Array>;
  shared: string[];
  targets: Map<string, string>;
}

function openWorkbook(bytes: Uint8Array): Workbook {
  const extracted = unzipSync(bytes, {
    filter(file) {
      const name = file.name.replace(/\\/g, "/");
      return (
        name === "xl/workbook.xml" ||
        name === "xl/_rels/workbook.xml.rels" ||
        name === "xl/sharedStrings.xml" ||
        /^xl\/worksheets\/sheet\d+\.xml$/.test(name)
      );
    },
  });
  const files = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(extracted)) files.set(name.replace(/\\/g, "/"), data);
  const workbook = textFile(files, "xl/workbook.xml");
  const rels = textFile(files, "xl/_rels/workbook.xml.rels");
  const shared = files.has("xl/sharedStrings.xml") ? parseSharedStrings(textFile(files, "xl/sharedStrings.xml")) : [];
  return { files, shared, targets: sheetTargets(workbook, rels) };
}

function readNamedSheet(book: Workbook, sheetName: string): NrcSheet {
  const target = book.targets.get(sheetName.trim().toUpperCase());
  if (!target) throw new Error(`Workbook is missing the ${sheetName} sheet.`);
  const path = target.startsWith("xl/") ? target : `xl/${target.replace(/^\//, "")}`;
  const rows = parseSheet(textFile(book.files, path), book.shared);
  const headers = (rows.shift() ?? []).map((header) => header.trim());
  return { headers, rows };
}

function textFile(files: Map<string, Uint8Array>, path: string): string {
  const data = files.get(path);
  if (!data) throw new Error(`Workbook is missing ${path}.`);
  return strFromU8(data);
}

function sheetTargets(workbookXml: string, relsXml: string): Map<string, string> {
  const rels = new Map<string, string>();
  for (const match of relsXml.matchAll(/<Relationship\b([^>]*?)\/>/g)) {
    const id = attr(match[1] ?? "", "Id");
    const target = attr(match[1] ?? "", "Target");
    if (id && target) rels.set(id, target);
  }
  const targets = new Map<string, string>();
  for (const match of workbookXml.matchAll(/<sheet\b([^>]*?)\/>/g)) {
    const name = decodeXml(attr(match[1] ?? "", "name")).trim().toUpperCase();
    const id = attr(match[1] ?? "", "r:id") || attr(match[1] ?? "", "id");
    const target = id ? rels.get(id) : undefined;
    if (name && target) targets.set(name, target);
  }
  return targets;
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  let index = 0;
  while (index < xml.length) {
    const start = xml.indexOf("<si", index);
    if (start < 0) break;
    const end = xml.indexOf("</si>", start);
    if (end < 0) break;
    const inner = xml.slice(start, end).replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
    out.push(concatText(inner));
    index = end + 5;
  }
  return out;
}

function parseSheet(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  let index = 0;
  while (index < xml.length) {
    const start = xml.indexOf("<row", index);
    if (start < 0) break;
    const end = xml.indexOf("</row>", start);
    if (end < 0) break;
    rows.push(parseRow(xml.slice(start, end), shared));
    index = end + 6;
  }
  return rows;
}

function parseRow(chunk: string, shared: string[]): string[] {
  const cells: string[] = [];
  let index = 0;
  while (index < chunk.length) {
    const start = chunk.indexOf("<c", index);
    if (start < 0 || start + 2 >= chunk.length) break;
    const next = chunk[start + 2];
    if (next !== " " && next !== ">" && next !== "/") {
      index = start + 2;
      continue;
    }
    const gt = chunk.indexOf(">", start);
    if (gt < 0) break;
    const open = chunk.slice(start, gt + 1);
    const selfClosing = open.endsWith("/>");
    let value = "";
    let nextIndex = gt + 1;
    if (!selfClosing) {
      const close = chunk.indexOf("</c>", gt);
      if (close < 0) break;
      const inner = chunk.slice(gt + 1, close);
      nextIndex = close + 4;
      const kind = attr(open, "t");
      if (kind === "inlineStr" || kind === "str") value = concatText(inner);
      else {
        const raw = between(inner, "<v>", "</v>");
        value = kind === "s" ? (shared[Number(raw)] ?? "") : decodeXml(raw);
      }
    }
    const column = columnIndex(attr(open, "r"));
    if (column >= 0) {
      while (cells.length < column) cells.push("");
      cells[column] = value;
    }
    index = nextIndex;
  }
  return cells;
}

function concatText(xml: string): string {
  let out = "";
  let index = 0;
  while (index < xml.length) {
    const start = xml.indexOf("<t", index);
    if (start < 0) break;
    const gt = xml.indexOf(">", start);
    if (gt < 0) break;
    if (xml[start + 2] !== " " && xml[start + 2] !== ">" && xml[start + 2] !== "/") {
      index = start + 2;
      continue;
    }
    if (xml.slice(start, gt + 1).endsWith("/>")) {
      index = gt + 1;
      continue;
    }
    const end = xml.indexOf("</t>", gt);
    if (end < 0) break;
    out += decodeXml(xml.slice(gt + 1, end));
    index = end + 4;
  }
  return out;
}

function between(xml: string, open: string, close: string): string {
  const start = xml.indexOf(open);
  if (start < 0) return "";
  const end = xml.indexOf(close, start + open.length);
  if (end < 0) return "";
  return xml.slice(start + open.length, end);
}

function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match?.[1] ?? "";
}

function columnIndex(ref: string): number {
  let number = 0;
  for (const char of ref) {
    const code = char.charCodeAt(0);
    if (code < 65 || code > 90) break;
    number = number * 26 + (code - 64);
  }
  return number - 1;
}

function decodeXml(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, digits: string) => String.fromCodePoint(Number(digits)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}
