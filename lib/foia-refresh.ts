import { applyFoiaRefresh, type FoiaRefreshFile, type FoiaRefreshResult } from "@/lib/foia-apply";
import { FOIA_BROWSER_HEADERS, foiaHtmlSha, isPipelineListing, matchFoiaText, printablePdfText, readingRoomUrl, shouldDownload } from "@/lib/foia-match";

const FILE_EXT = /\.(pdf|xlsx|zip)(?:$|\?)/i;

export async function runFoiaCrawl(): Promise<FoiaRefreshResult> {
  const page = await fetchPage(readingRoomUrl());
  if (page.status === 404) {
    return applyFoiaRefresh({ htmlSha: "missing", files: [], notFound: [readingRoomUrl()] });
  }
  const files = await collectFiles(page.html, readingRoomUrl(), 0, new Set());
  return applyFoiaRefresh({ htmlSha: foiaHtmlSha(page.html), files, notFound: [] });
}

async function collectFiles(html: string, pageUrl: string, depth: number, seen: Set<string>): Promise<FoiaRefreshFile[]> {
  const found: FoiaRefreshFile[] = [];
  const pages: string[] = [];
  for (const link of linksFrom(html, pageUrl)) {
    if (FILE_EXT.test(link.url)) {
      const title = link.label || fileNameOf(link.url);
      let bytes = await fileSize(link.url);
      let extra = "";
      if (matchFoiaText(`${title} ${fileNameOf(link.url)}`).length === 0 && shouldDownload(bytes, "pdf") && link.url.toLowerCase().includes(".pdf")) {
        const body = await fetchBytes(link.url);
        bytes = body?.length ?? bytes;
        if (body) extra = printablePdfText(body);
      }
      found.push({
        pageUrl,
        pageTitle: title,
        fileUrl: link.url,
        fileName: fileNameOf(link.url),
        sizeBytes: bytes,
        text: `${title} ${fileNameOf(link.url)} ${extra}`,
      });
      continue;
    }
    if (depth < 3 && isPipelineListing(link.label, link.url) && !seen.has(link.url)) pages.push(link.url);
  }
  for (const next of pages) {
    seen.add(next);
    const child = await fetchPage(next);
    if (child.status === 404) {
      found.push({ pageUrl: next, pageTitle: next, fileUrl: "", fileName: "", sizeBytes: null, text: "", missing: true });
      continue;
    }
    found.push(...(await collectFiles(child.html, next, depth + 1, seen)));
  }
  return found;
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
  const path = url.split("?")[0] ?? url;
  return decodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
}

async function fetchPage(url: string): Promise<{ status: number; html: string }> {
  const response = await fetch(url, { headers: FOIA_BROWSER_HEADERS, redirect: "follow" });
  return { status: response.status, html: response.ok ? await response.text() : "" };
}

async function fileSize(url: string): Promise<number | null> {
  const response = await fetch(url, { headers: { ...FOIA_BROWSER_HEADERS, range: "bytes=0-0" }, redirect: "follow" });
  const total = (response.headers.get("content-range") ?? "").match(/\/(\d+)\s*$/);
  if (total?.[1]) return Number(total[1]);
  const length = response.headers.get("content-length");
  return length ? Number(length) : null;
}

async function fetchBytes(url: string): Promise<Buffer | null> {
  const response = await fetch(url, { headers: FOIA_BROWSER_HEADERS, redirect: "follow" });
  if (!response.ok) return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  return bytes.byteLength <= 120 * 1000 * 1000 ? bytes : null;
}
