import { createHash } from "node:crypto";
import { wmsIdsInText } from "@/lib/wms-activity";
import type { FoiaConfidence, FoiaLinkType } from "@/lib/foia-inventory";

export const FOIA_BROWSER_HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9",
  "accept-encoding": "gzip, deflate, br",
} as const;

const READING_ROOM = "https://www.phmsa.dot.gov/foia/phmsa-electronic-reading-room";
const HIDE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_DOWNLOAD_BYTES = 120 * 1000 * 1000;

export interface FoiaMatchLink {
  linkType: Extract<FoiaLinkType, "case" | "incident" | "nrc">;
  targetId: string;
  matchMethod: string;
  matchConfidence: FoiaConfidence;
}

export function foiaHtmlSha(html: string): string {
  return createHash("sha256").update(categoryBlock(html)).digest("hex");
}

export function categoryBlock(html: string): string {
  const markers = [...html.matchAll(/category\s*4/gi)];
  const start = markers.length > 0 ? (markers[markers.length - 1]?.index ?? 0) : 0;
  const rest = html.slice(start);
  const end = rest.search(/<footer|id=["']footer["']|last updated:/i);
  return end > 0 ? rest.slice(0, end) : rest;
}

export function matchFoiaText(text: string): FoiaMatchLink[] {
  const links: FoiaMatchLink[] = [];
  const seen = new Set<string>();
  const add = (link: FoiaMatchLink) => {
    const key = `${link.linkType}:${link.targetId}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push(link);
  };
  for (const match of text.matchAll(/\b(\d)-(\d{4})-(\d{3,4})(-?[A-Za-z]{1,8})?\b/g)) {
    const suffix = (match[4] ?? "").replace(/-/g, "");
    add({
      linkType: "case",
      targetId: `${match[1]}${match[2]}${match[3]}${suffix}`.toUpperCase(),
      matchMethod: "CPF in title, filename, or PDF text",
      matchConfidence: "high",
    });
  }
  for (const match of text.matchAll(/\b((?:HL|GD|GT|LNG)-\d{8})\b/gi)) {
    add({
      linkType: "incident",
      targetId: (match[1] ?? "").toUpperCase(),
      matchMethod: "incident report number",
      matchConfidence: "high",
    });
  }
  for (const match of text.matchAll(/\b(?:No\.|Report)\s*#?\s*(\d{8})\b/gi)) {
    add({
      linkType: "incident",
      targetId: match[1] ?? "",
      matchMethod: "incident report number",
      matchConfidence: "high",
    });
  }
  for (const match of text.matchAll(/\bNRC\s*#?\s*(\d{6,7})\b/gi)) {
    add({
      linkType: "nrc",
      targetId: match[1] ?? "",
      matchMethod: "NRC report number",
      matchConfidence: "high",
    });
  }
  for (const wms of wmsIdsInText(text)) {
    add({
      linkType: "case",
      targetId: `wms:${wms}`,
      matchMethod: "WMS activity id",
      matchConfidence: "high",
    });
  }
  return links.filter((link) => link.targetId.length > 0);
}

export function printablePdfText(bytes: Buffer): string {
  const runs: string[] = [];
  let current = "";
  for (const byte of bytes) {
    if (byte >= 32 && byte <= 126) {
      current += String.fromCharCode(byte);
    } else if (current.length >= 6) {
      runs.push(current);
      current = "";
    } else {
      current = "";
    }
  }
  if (current.length >= 6) runs.push(current);
  return runs.join(" ");
}

export function shouldDownload(bytes: number | null, fileType: string): boolean {
  if (fileType !== "pdf") return false;
  if (bytes == null) return false;
  return bytes > 0 && bytes <= MAX_DOWNLOAD_BYTES;
}

export function hideRemoved(input: { httpStatus: number | null; missingSince: Date | null; checkedAt: Date }): boolean {
  if (input.httpStatus !== 404 || input.missingSince == null) return false;
  return input.checkedAt.getTime() - input.missingSince.getTime() >= HIDE_AFTER_MS;
}

export function readingRoomUrl(): string {
  return READING_ROOM;
}

const OUT_OF_SCOPE = /foia[- ]log|congressional correspondent|bipartisan infrastructure|hazardous materials|cpuc|public utilities commission/i;

export function isOutOfScope(label: string, url: string): boolean {
  return OUT_OF_SCOPE.test(`${label} ${url}`);
}

export function shouldFollow(label: string, url: string): boolean {
  if (isOutOfScope(label, url)) return false;
  if (/phmsa\.dot\.gov\/(?:news|incident-reporting)\//i.test(url)) return true;
  return /phmsa\.dot\.gov\/foia\//i.test(url) && !/electronic-reading-room/i.test(url);
}

export function isPipelineListing(label: string, url: string): boolean {
  return shouldFollow(label, url) && /phmsa\.dot\.gov\/foia\//i.test(url);
}

export interface ScopedAnchor {
  url: string;
  label: string;
  inScope: boolean;
}

const EXCLUDED_HEADING = /bipartisan infrastructure|\bgrant awards?\b|hazardous materials|foia[- ]log|congressional|public utilities|\bcpuc\b|^\s*other\s*$/i;

/** Links under Office of Pipeline Safety operator headings. BIL, CPUC, hazmat, FOIA logs, and Other stay out, including their files. */
export function readingRoomAnchors(html: string, base = READING_ROOM): ScopedAnchor[] {
  const token = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>|<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let region: "none" | "ops" | "skip" = "none";
  let skipHeading = true;
  const anchors: ScopedAnchor[] = [];
  for (const match of html.matchAll(token)) {
    if (match[1]) {
      const text = (match[2] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (/office of pipeline safety/i.test(text)) {
        region = "ops";
        skipHeading = false;
      } else if (/office of|^\s*other\s*$/i.test(text)) {
        region = "skip";
        skipHeading = true;
      } else if (region === "ops") {
        skipHeading = EXCLUDED_HEADING.test(text);
      } else {
        skipHeading = true;
      }
      continue;
    }
    try {
      const url = new URL(match[3] ?? "", base).toString().split("#")[0] ?? "";
      if (!url.startsWith("https://www.phmsa.dot.gov/")) continue;
      const label = (match[4] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      anchors.push({ url, label, inScope: region === "ops" && !skipHeading && !isOutOfScope(label, url) });
    } catch {
      /* skip a malformed href */
    }
  }
  return anchors;
}
