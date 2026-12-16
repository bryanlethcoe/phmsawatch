import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { wmsIdsInText } from "@/lib/wms-activity";

export const FOIA_SOURCE = "PHMSA FOIA Electronic Reading Room";

export type FoiaConfidence = "high" | "medium" | "low";
export type FoiaLinkType = "case" | "incident" | "operator" | "nrc";

export interface FoiaLinkSeed {
  link_type: FoiaLinkType;
  target_id: string;
  match_method: string;
  match_confidence: FoiaConfidence;
}

export interface FoiaDocumentSeed {
  id: string;
  page_url: string;
  file_url: string;
  file_name: string;
  file_type: string;
  title: string;
  source: typeof FOIA_SOURCE;
  document_date: string | null;
  size_bytes: number | null;
  page_count: number | null;
  sha256: string | null;
  is_scanned: boolean;
  is_compilation: boolean;
  operator_redacted: boolean;
  duplicate_of: string | null;
  classification: string;
  match_method: string;
  match_confidence: FoiaConfidence | null;
  wms_activity_id: string | null;
  notes: string;
  operator_heading: string;
  section: string;
  parent_url: string | null;
  links: FoiaLinkSeed[];
}

export interface FoiaPageSeed {
  url: string;
  title: string;
  operator_heading: string;
  section: string;
  parent_url: string | null;
}

const HIDDEN_DUPLICATE = new Set([
  "duplicate_exact",
  "duplicate_same_content",
  "duplicate_probable",
  "duplicate_reading_room",
]);

export function foiaShownOnRecord(document: { classification: string; hidden_at?: string | null }): boolean {
  if (document.hidden_at) return false;
  return !HIDDEN_DUPLICATE.has(document.classification);
}

export function foiaRecordNote(document: { classification: string }): string | null {
  if (document.classification === "partial_overlap") {
    return "This reading-room copy includes more than the document already posted on the PHMSA case page.";
  }
  return null;
}

export function loadFoiaInventory(csvPath = path.join(process.cwd(), "data", "category4-inventory.csv")): FoiaDocumentSeed[] {
  return parseFoiaInventory(readFileSync(csvPath, "utf8"));
}

/** Stable identity of the bundled inventory. A matching stored hash means a read must not write. */
export function foiaInventoryHash(documents: readonly FoiaDocumentSeed[]): string {
  return createHash("sha256").update(JSON.stringify(documents)).digest("hex");
}

/** Pipeline Category 4 files. FOIA logs, BIL grants, hazmat, and the CPUC evaluation stay out. */
export function parseFoiaInventory(csv: string): FoiaDocumentSeed[] {
  const rows = parseCsv(csv);
  const header = rows[0];
  if (!header) return [];
  const index = new Map(header.map((name, position) => [name, position]));
  const documents: FoiaDocumentSeed[] = [];
  for (const row of rows.slice(1)) {
    if (row.every((cell) => cell === "")) continue;
    const cell = (name: string) => (row[index.get(name) ?? -1] ?? "").trim();
    if (cell("classification") === "out_of_scope") continue;
    const fileId = cell("file_id");
    const confidence = confidenceOf(cell("match_confidence"));
    const basis = cell("match_basis");
    const fileName = cell("file_name");
    const title = cell("listing_title_on_page");
    const notes = cell("notes");
    const wms = wmsIdsInText(`${fileName} ${title}`)[0] ?? null;
    documents.push({
      id: `c4-${fileId}`,
      page_url: foiaPageUrl(cell("page_url"), cell("file_url")),
      file_url: cell("file_url"),
      file_name: fileName,
      file_type: cell("file_type"),
      title,
      source: FOIA_SOURCE,
      document_date: cell("document_date") || null,
      size_bytes: integerOrNull(cell("size_bytes")),
      page_count: integerOrNull(cell("pages")),
      sha256: cell("sha256") || null,
      is_scanned: /scanned/i.test(cell("text_layer")),
      is_compilation: /compendium|compilation/i.test(`${notes} ${title}`),
      operator_redacted: operatorRedacted(fileName, title, notes, cell("classification")),
      duplicate_of: cell("duplicate_of_url") || null,
      classification: cell("classification"),
      match_method: basis,
      match_confidence: confidence,
      wms_activity_id: wms,
      notes,
      operator_heading: cell("operator_group_on_page"),
      section: cell("section"),
      parent_url: cell("parent_page_url") || null,
      links: documentLinks(
        cell("matched_case_ids"),
        cell("matched_incident_or_nrc"),
        basis,
        confidence,
        cell("classification"),
      ),
    });
  }
  return dedupeReadingRoom(documents);
}

export function foiaPageUrl(pageUrl: string, fileUrl: string): string {
  if (/^https?:\/\//i.test(pageUrl)) return pageUrl;
  return fileUrl;
}

export function foiaPages(documents: FoiaDocumentSeed[]): FoiaPageSeed[] {
  const pages = new Map<string, FoiaPageSeed>();
  for (const document of documents) {
    if (!document.page_url || pages.has(document.page_url)) continue;
    pages.set(document.page_url, {
      url: document.page_url,
      title: document.title,
      operator_heading: document.operator_heading,
      section: document.section,
      parent_url: document.parent_url,
    });
  }
  return [...pages.values()];
}

function documentLinks(
  cases: string,
  other: string,
  basis: string,
  confidence: FoiaConfidence | null,
  classification: string,
): FoiaLinkSeed[] {
  // Operator-level and low-confidence rows stay off case pages. A case id in the inventory is not enough.
  if (!confidence || confidence === "low" || classification === "operator_level_only") return [];
  const links: FoiaLinkSeed[] = [];
  for (const target of splitIds(cases)) {
    links.push({ link_type: "case", target_id: target, match_method: basis, match_confidence: confidence });
  }
  for (const target of splitIds(other)) {
    const nrc = target.match(/^NRC\s+(\d+)$/i);
    links.push(
      nrc
        ? { link_type: "nrc", target_id: nrc[1] ?? target, match_method: basis, match_confidence: confidence }
        : { link_type: "incident", target_id: target, match_method: basis, match_confidence: confidence },
    );
  }
  return links;
}

function operatorRedacted(fileName: string, title: string, notes: string, classification: string): boolean {
  const blob = `${fileName} ${title} ${notes}`;
  if (/redacted by/i.test(blob) || /\[REDACTED\]/i.test(blob)) return true;
  if (classification.startsWith("duplicate")) return false;
  return /\bredacted\b/i.test(`${fileName} ${title}`);
}

function confidenceOf(value: string): FoiaConfidence | null {
  if (value === "high" || value === "medium" || value === "low") return value;
  return null;
}

function integerOrNull(value: string): number | null {
  if (!value) return null;
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

function readingRoomContentKey(document: FoiaDocumentSeed): string {
  if (document.sha256) return `sha:${document.sha256}`;
  if (/mvp-interim-release|2024-00093-construction-daily-reports/i.test(document.file_name)) return "bundle:mvp-inspection-reports";
  if (/identical \(crc\)|duplicate within phmsa reading room/i.test(document.notes)) return "bundle:mvp-inspection-reports";
  if (/identical bytes/i.test(document.notes)) {
    const stem = document.file_name.toLowerCase().replace(/_0+(?=\.[a-z0-9]+$)/, "").replace(/[^a-z0-9]+/g, "");
    return `bytes:${document.size_bytes ?? ""}:${stem}`;
  }
  return `url:${document.file_url}`;
}

function dedupeReadingRoom(documents: FoiaDocumentSeed[]): FoiaDocumentSeed[] {
  const groups = new Map<string, FoiaDocumentSeed[]>();
  for (const document of documents) {
    const key = readingRoomContentKey(document);
    const group = groups.get(key) ?? [];
    group.push(document);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => Number(a.id.slice(3)) - Number(b.id.slice(3)));
    const keep = group[0];
    if (!keep) continue;
    for (const extra of group.slice(1)) {
      extra.classification = "duplicate_reading_room";
      extra.duplicate_of = keep.file_url;
      extra.links = [];
    }
  }
  return documents;
}

function splitIds(value: string): string[] {
  return value
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < csv.length; index += 1) {
    const char = csv[index];
    if (quoted) {
      if (char === '"') {
        if (csv[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    if (char !== "\r") cell += char;
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
