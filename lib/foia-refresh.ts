import { applyFoiaRefresh, type FoiaRefreshFile, type FoiaRefreshResult } from "@/lib/foia-apply";
import { foiaFileName, isDirectFoiaFile } from "@/lib/foia-link";
import {
  FOIA_BROWSER_HEADERS,
  foiaHtmlSha,
  isOutOfScope,
  matchFoiaText,
  printablePdfText,
  readingRoomAnchors,
  readingRoomUrl,
  shouldDownload,
  shouldFollow,
} from "@/lib/foia-match";

const REQUEST_GAP_MS = 1000;

export interface FoiaCrawlResume {
  htmlSha: string;
  pending: string[];
  seen: string[];
  files: FoiaRefreshFile[];
}

export interface FoiaCrawlOutcome extends FoiaRefreshResult {
  done: boolean;
  resume: FoiaCrawlResume | null;
}

export async function runFoiaCrawl(options: { maxRequests?: number; resume?: FoiaCrawlResume | null } = {}): Promise<FoiaCrawlOutcome> {
  const maxRequests = options.maxRequests ?? Number.POSITIVE_INFINITY;
  let requests = 0;
  const wait = async () => {
    if (requests > 0) await new Promise((resolve) => setTimeout(resolve, REQUEST_GAP_MS));
    requests += 1;
  };

  let resume = options.resume ?? null;
  if (!resume) {
    await wait();
    const page = await fetchPage(readingRoomUrl());
    if (page.status === 404) {
      const applied = await applyFoiaRefresh({ htmlSha: "missing", files: [], notFound: [readingRoomUrl()] });
      return { ...applied, done: true, resume: null };
    }
    const htmlSha = foiaHtmlSha(page.html);
    const previous = await currentSha();
    if (previous === htmlSha) return { unchanged: true, added: 0, linked: 0, queued: 0, hidden: 0, done: true, resume: null };
    const discovered = discover(page.html, readingRoomUrl(), true);
    resume = { htmlSha, pending: discovered.pages, seen: [readingRoomUrl()], files: discovered.files };
  }

  while (resume.pending.length > 0 && requests < maxRequests) {
    const next = resume.pending.shift();
    if (!next || resume.seen.includes(next)) continue;
    resume.seen.push(next);
    await wait();
    const child = await fetchPage(next);
    if (child.status === 404) {
      resume.files.push({ pageUrl: next, pageTitle: next, fileUrl: "", fileName: "", sizeBytes: null, text: "", missing: true });
      continue;
    }
    const nested = discover(child.html, next, !/\/(?:news|incident-reporting)\//i.test(next));
    resume.files.push(...nested.files);
    for (const page of nested.pages) {
      if (!resume.seen.includes(page) && !resume.pending.includes(page)) resume.pending.push(page);
    }
  }

  if (resume.pending.length > 0) {
    return { unchanged: false, added: 0, linked: 0, queued: 0, hidden: 0, done: false, resume };
  }
  const applied = await applyFoiaRefresh({ htmlSha: resume.htmlSha, files: resume.files, notFound: [] });
  return { ...applied, done: true, resume: null };
}

export function discoverFoiaFiles(html: string, pageUrl: string): FoiaRefreshFile[] {
  return discover(html, pageUrl, false).files;
}

function discover(html: string, pageUrl: string, followPages: boolean): { files: FoiaRefreshFile[]; pages: string[] } {
  const files: FoiaRefreshFile[] = [];
  const pages: string[] = [];
  const links =
    pageUrl === readingRoomUrl()
      ? readingRoomAnchors(html, pageUrl)
      : linksFrom(html, pageUrl).map((link) => ({ ...link, inScope: !isOutOfScope(link.label, link.url) }));
  for (const link of links) {
    if (!link.inScope) continue;
    if (isDirectFoiaFile(link.url)) {
      files.push({
        pageUrl,
        pageTitle: link.label || fileNameOf(link.url),
        fileUrl: link.url,
        fileName: fileNameOf(link.url),
        sizeBytes: null,
        text: `${link.label} ${fileNameOf(link.url)}`,
      });
      continue;
    }
    if (followPages && shouldFollow(link.label, link.url)) pages.push(link.url);
  }
  return { files, pages };
}

async function currentSha(): Promise<string | null> {
  try {
    const { query, canQueryDatabase } = await import("@/lib/db");
    if (!canQueryDatabase()) return null;
    const rows = await query<{ main_html_sha256: string | null }>(`SELECT main_html_sha256 FROM foia_crawl_state WHERE id = 'reading-room'`);
    return rows[0]?.main_html_sha256 ?? null;
  } catch {
    return null;
  }
}

function linksFrom(html: string, base: string): { url: string; label: string }[] {
  const links: { url: string; label: string }[] = [];
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const url = new URL(match[1] ?? "", base).toString().split("#")[0] ?? "";
      if (!url.startsWith("https://www.phmsa.dot.gov/")) continue;
      const label = (match[2] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      links.push({ url, label });
    } catch {
      /* skip a malformed href */
    }
  }
  return links;
}

function fileNameOf(url: string): string {
  return foiaFileName("", url);
}

async function fetchPage(url: string): Promise<{ status: number; html: string }> {
  const response = await fetch(url, { headers: FOIA_BROWSER_HEADERS, redirect: "follow" });
  return { status: response.status, html: response.ok ? await response.text() : "" };
}

export async function enrichFile(file: FoiaRefreshFile): Promise<FoiaRefreshFile> {
  if (matchFoiaText(file.text).length > 0 || !file.fileUrl.toLowerCase().includes(".pdf")) return file;
  const response = await fetch(file.fileUrl, { headers: { ...FOIA_BROWSER_HEADERS, range: "bytes=0-0" }, redirect: "follow" });
  const total = Number((response.headers.get("content-range") ?? "").match(/\/(\d+)\s*$/)?.[1] ?? response.headers.get("content-length") ?? 0);
  if (!shouldDownload(total, "pdf")) return { ...file, sizeBytes: total || null };
  const body = await fetch(file.fileUrl, { headers: FOIA_BROWSER_HEADERS, redirect: "follow" });
  if (!body.ok) return file;
  const bytes = Buffer.from(await body.arrayBuffer());
  return { ...file, sizeBytes: bytes.byteLength, text: `${file.text} ${printablePdfText(bytes)}` };
}
