import { createHash } from "node:crypto";
import { strFromU8, unzipSync } from "fflate";
import { buildNrcRecords, nrcWorkbookUrl } from "@/lib/nrc-build";
import { readNrcSheets } from "@/lib/nrc-xlsx";
import type { NrcSourceState } from "@/lib/nrc-store";
import type { NrcReport } from "@/lib/types";

export const NRC_IMPORT_TIME_ZONE = "America/Chicago";
export const NRC_WORKBOOK_MAX_BYTES = 40 * 1024 * 1024;

const REQUIRED_SHEETS = ["CALLS", "INCIDENT_COMMONS", "INCIDENT_DETAILS", "INCIDENTS", "MATERIAL_INVOLVED"] as const;

export type NrcWorkbookKind = "placeholder" | "empty" | "data";

export interface NrcYearSkip {
  year: number;
  status: "skipped";
  reason: string;
  url: string;
  lastModified?: string | null;
}

export interface NrcYearFailure {
  year: number;
  status: "failed";
  reason: string;
  url: string;
  hard: boolean;
}

export interface NrcYearImported {
  year: number;
  status: "imported";
  url: string;
  lastModified: string | null;
  scanned: number;
  drills: number;
  qualified: number;
  records: NrcReport[];
  contentSha256: string;
  etag: string | null;
}

export type NrcYearResult = NrcYearSkip | NrcYearFailure | NrcYearImported;

export interface NrcImportSuccess {
  ok: true;
  skipped: boolean;
  reason?: string;
  year: number;
  years: number[];
  results: Array<Omit<NrcYearImported, "records" | "contentSha256" | "etag"> | NrcYearSkip | Omit<NrcYearFailure, "hard">>;
  scanned: number;
  drills: number;
  qualified: number;
  upserted: number;
  unchanged: number;
  records: NrcReport[];
}

export interface NrcImportFailure {
  ok: false;
  error: string;
  year: number;
  years: number[];
  results: Array<Omit<NrcYearImported, "records" | "contentSha256" | "etag"> | NrcYearSkip | Omit<NrcYearFailure, "hard">>;
}

export type NrcImportResult = NrcImportSuccess | NrcImportFailure;

export interface NrcWorkbookResponse {
  ok: boolean;
  status: number;
  lastModified: string | null;
  etag: string | null;
  bytes?: Uint8Array;
}

export interface NrcImportStore {
  getState(year: number): Promise<NrcSourceState | null>;
  saveState(state: NrcSourceState): Promise<void>;
  upsert(records: NrcReport[]): Promise<{ upserted: number; unchanged: number }>;
}

/** Calendar year in America/Chicago, matching the weekday 6:00 AM CT cron. */
export function nrcImportCalendarYear(now: Date = new Date()): number {
  const year = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: NRC_IMPORT_TIME_ZONE, year: "numeric" }).format(now),
  );
  if (!Number.isInteger(year)) throw new Error("Could not compute the NRC import year in America/Chicago.");
  return year;
}

/** Current Chicago year and the previous year, so late prior-year updates still import after January 1. */
export function nrcImportYears(now: Date = new Date()): number[] {
  const current = nrcImportCalendarYear(now);
  return [current, current - 1];
}

export function isZipWorkbook(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

/**
 * Classify an NRC FOIA workbook. A "No Data" placeholder or a workbook with
 * zero CALLS rows is a skip. A workbook that has data rows is parsed.
 */
export function classifyNrcWorkbook(bytes: Uint8Array): NrcWorkbookKind {
  if (!isZipWorkbook(bytes)) throw new Error("NRC workbook download was not a spreadsheet.");
  const files = unzipWorkbook(bytes);
  const workbookXml = textFile(files, "xl/workbook.xml");
  const sheetNames = [...workbookXml.matchAll(/<sheet\b([^>]*?)\/>/g)].map((match) =>
    decodeXml(attr(match[1] ?? "", "name")).trim().toUpperCase(),
  );
  const missingRequired = REQUIRED_SHEETS.filter((name) => !sheetNames.includes(name));
  if (missingRequired.length > 0) {
    if (workbookLooksLikePlaceholder(files) || sheetNames.length === 0) return "placeholder";
    throw new Error(`Workbook is missing the ${missingRequired[0]} sheet.`);
  }
  const sheets = readNrcSheets(bytes);
  if (sheets.CALLS.rows.length === 0) return workbookLooksLikePlaceholder(files) ? "placeholder" : "empty";
  return "data";
}

export async function downloadNrcWorkbook(
  year: number,
  fetchImpl: typeof fetch = fetch,
): Promise<
  | { kind: "missing"; status: number; url: string }
  | { kind: "failed"; status: number; url: string; error: string }
  | { kind: "ok"; url: string; bytes: Uint8Array; lastModified: string | null; etag: string | null; headLastModified: string | null }
> {
  const url = nrcWorkbookUrl(year);
  const head = await fetchImpl(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(20_000) }).catch(
    () => null,
  );
  if (head && (head.status === 404 || head.status === 410)) return { kind: "missing", status: head.status, url };
  const headLastModified = head?.ok ? head.headers.get("last-modified") : null;
  const response = await fetchImpl(url, { redirect: "follow", signal: AbortSignal.timeout(60_000) }).catch(() => null);
  if (!response) return { kind: "failed", status: 0, url, error: `NRC workbook download failed for ${year}.` };
  if (response.status === 404 || response.status === 410) return { kind: "missing", status: response.status, url };
  if (!response.ok) {
    return { kind: "failed", status: response.status, url, error: `NRC workbook download failed (${response.status}).` };
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > NRC_WORKBOOK_MAX_BYTES) {
    return { kind: "failed", status: response.status, url, error: "NRC workbook is larger than the cron size cap." };
  }
  if (!isZipWorkbook(bytes)) {
    return { kind: "failed", status: response.status, url, error: "NRC workbook download was not a spreadsheet." };
  }
  return {
    kind: "ok",
    url,
    bytes,
    lastModified: response.headers.get("last-modified") ?? headLastModified,
    etag: response.headers.get("etag"),
    headLastModified,
  };
}

export async function importNrcWorkbooks(options: {
  now?: Date;
  fetchImpl?: typeof fetch;
  store: NrcImportStore;
  dryRun?: boolean;
  ignoreLastModified?: boolean;
}): Promise<NrcImportResult> {
  const now = options.now ?? new Date();
  const years = nrcImportYears(now);
  const currentYear = years[0] ?? nrcImportCalendarYear(now);
  const fetchImpl = options.fetchImpl ?? fetch;
  const yearResults: NrcYearResult[] = [];

  for (const year of years) {
    yearResults.push(
      await importOneYear(year, {
        fetchImpl,
        store: options.store,
        dryRun: options.dryRun === true,
        ignoreLastModified: options.ignoreLastModified === true,
      }),
    );
  }

  const publicResults = yearResults.map(publicYearResult);
  const dataFailures = yearResults.filter((result): result is NrcYearFailure => result.status === "failed" && result.hard);
  const downloadOrParseFailures = yearResults.filter((result) => result.status === "failed");
  if (dataFailures.length > 0) {
    return {
      ok: false,
      error: dataFailures[0]?.reason ?? "NRC workbook parse failed.",
      year: currentYear,
      years,
      results: publicResults,
    };
  }
  if (downloadOrParseFailures.length === yearResults.length) {
    return {
      ok: false,
      error: downloadOrParseFailures[0]?.reason ?? "NRC workbook download failed.",
      year: currentYear,
      years,
      results: publicResults,
    };
  }

  const imported = yearResults.filter((result): result is NrcYearImported => result.status === "imported");
  const records = dedupeBySeqnos(
    [...imported].reverse().flatMap((result) => result.records),
  );
  let upserted = 0;
  let unchanged = 0;
  if (!options.dryRun && records.length > 0) {
    const written = await options.store.upsert(records);
    upserted = written.upserted;
    unchanged = written.unchanged;
  }

  if (!options.dryRun) {
    for (const result of imported) {
      await options.store.saveState({
        source_year: result.year,
        source_url: result.url,
        last_modified: result.lastModified,
        etag: result.etag,
        content_sha256: result.contentSha256,
        qualified_count: result.qualified,
      });
    }
    for (const result of yearResults) {
      if (result.status !== "skipped") continue;
      if (result.reason === "Last-Modified unchanged" || result.reason === "Workbook bytes unchanged") continue;
      await options.store.saveState({
        source_year: result.year,
        source_url: result.url,
        last_modified: result.lastModified ?? null,
        etag: null,
        content_sha256: null,
        qualified_count: 0,
      });
    }
  }

  const scanned = imported.reduce((sum, result) => sum + result.scanned, 0);
  const drills = imported.reduce((sum, result) => sum + result.drills, 0);
  const qualified = records.length;
  const allSkipped = imported.length === 0;
  const unchangedSkip = yearResults.every(
    (result) => result.status === "skipped" && (result.reason === "Last-Modified unchanged" || result.reason === "Workbook bytes unchanged"),
  );
  return {
    ok: true,
    skipped: allSkipped,
    reason: allSkipped
      ? unchangedSkip
        ? "Last-Modified unchanged"
        : "No NRC workbook with data for the current or previous year"
      : undefined,
    year: currentYear,
    years,
    results: publicResults,
    scanned,
    drills,
    qualified,
    upserted,
    unchanged,
    records,
  };
}

async function importOneYear(
  year: number,
  options: { fetchImpl: typeof fetch; store: NrcImportStore; dryRun: boolean; ignoreLastModified: boolean },
): Promise<NrcYearResult> {
  const url = nrcWorkbookUrl(year);
  const state = options.dryRun ? null : await options.store.getState(year);
  if (!options.ignoreLastModified && !options.dryRun) {
    const head = await options
      .fetchImpl(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(20_000) })
      .catch(() => null);
    if (head && (head.status === 404 || head.status === 410)) {
      console.info(`[nrc-import] skip ${year}: workbook missing (${head.status})`);
      return { year, status: "skipped", reason: "Workbook missing", url };
    }
    const lastModified = head?.ok ? head.headers.get("last-modified") : null;
    if (lastModified && state?.last_modified === lastModified) {
      console.info(`[nrc-import] skip ${year}: Last-Modified unchanged`);
      return { year, status: "skipped", reason: "Last-Modified unchanged", url, lastModified };
    }
  }

  const downloaded = await downloadNrcWorkbook(year, options.fetchImpl);
  if (downloaded.kind === "missing") {
    console.info(`[nrc-import] skip ${year}: workbook missing (${downloaded.status})`);
    return { year, status: "skipped", reason: "Workbook missing", url };
  }
  if (downloaded.kind === "failed") {
    console.error(`[nrc-import] ${year}: ${downloaded.error}`);
    return { year, status: "failed", reason: downloaded.error, url, hard: false };
  }

  const sha = createHash("sha256").update(downloaded.bytes).digest("hex");
  if (
    !options.ignoreLastModified &&
    !options.dryRun &&
    !downloaded.lastModified &&
    state?.content_sha256 === sha
  ) {
    console.info(`[nrc-import] skip ${year}: workbook bytes unchanged`);
    return { year, status: "skipped", reason: "Workbook bytes unchanged", url, lastModified: downloaded.lastModified };
  }

  let kind: NrcWorkbookKind;
  try {
    kind = classifyNrcWorkbook(downloaded.bytes);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "NRC workbook parse failed.";
    console.error(`[nrc-import] ${year}: ${reason}`);
    return { year, status: "failed", reason, url, hard: true };
  }
  if (kind === "placeholder" || kind === "empty") {
    const reason = kind === "placeholder" ? "Workbook is a No Data placeholder" : "Workbook has zero data rows";
    console.info(`[nrc-import] skip ${year}: ${reason}`);
    return { year, status: "skipped", reason, url, lastModified: downloaded.lastModified };
  }

  try {
    const built = buildNrcRecords(downloaded.bytes, { year, sourceUrl: url, dataAsOf: downloaded.lastModified });
    if (built.scanned === 0) {
      console.info(`[nrc-import] skip ${year}: workbook has zero data rows`);
      return { year, status: "skipped", reason: "Workbook has zero data rows", url, lastModified: downloaded.lastModified };
    }
    return {
      year,
      status: "imported",
      url,
      lastModified: downloaded.lastModified,
      scanned: built.scanned,
      drills: built.drills,
      qualified: built.qualified,
      records: built.records,
      contentSha256: sha,
      etag: downloaded.etag,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "NRC workbook parse failed.";
    console.error(`[nrc-import] ${year}: ${reason}`);
    return { year, status: "failed", reason, url, hard: true };
  }
}

function publicYearResult(
  result: NrcYearResult,
): Omit<NrcYearImported, "records" | "contentSha256" | "etag"> | NrcYearSkip | Omit<NrcYearFailure, "hard"> {
  if (result.status === "imported") {
    const { records: _records, contentSha256: _sha, etag: _etag, ...rest } = result;
    return rest;
  }
  if (result.status === "failed") {
    const { hard: _hard, ...rest } = result;
    return rest;
  }
  return result;
}

function dedupeBySeqnos(records: NrcReport[]): NrcReport[] {
  const byId = new Map<string, NrcReport>();
  for (const record of records) byId.set(record.seqnos, record);
  return [...byId.values()];
}

function unzipWorkbook(bytes: Uint8Array): Map<string, Uint8Array> {
  const extracted = unzipSync(bytes, {
    filter(file) {
      const name = file.name.replace(/\\/g, "/");
      return (
        name === "xl/workbook.xml" ||
        name === "xl/sharedStrings.xml" ||
        /^xl\/worksheets\/sheet\d+\.xml$/.test(name)
      );
    },
  });
  const files = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(extracted)) files.set(name.replace(/\\/g, "/"), data);
  return files;
}

function workbookLooksLikePlaceholder(files: Map<string, Uint8Array>): boolean {
  const chunks: string[] = [];
  for (const [name, data] of files) {
    if (name.endsWith(".xml")) chunks.push(strFromU8(data));
  }
  const blob = chunks.join("\n");
  if (/\bNo Data\b/i.test(blob)) return true;
  const sheets = [...files.keys()].filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name));
  return sheets.every((name) => {
    const xml = strFromU8(files.get(name) ?? new Uint8Array());
    return !/<row\b/.test(xml) || (/<row\b/.test(xml) && !/<c\b/.test(xml));
  });
}

function textFile(files: Map<string, Uint8Array>, path: string): string {
  const data = files.get(path);
  if (!data) throw new Error(`Workbook is missing ${path}.`);
  return strFromU8(data);
}

function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match?.[1] ?? "";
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
