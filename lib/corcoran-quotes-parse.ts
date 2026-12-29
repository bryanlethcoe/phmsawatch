/**
 * Parse Bill Corcoran's Quotes markdown into a publication-ready catalog.
 * Wikilinks become Firebird Forum citations; vault-only navigation is dropped.
 */

export type CorcoranQuoteRole = "Opener" | "Closer";

export type CorcoranTopPick = {
  num: number;
  role: CorcoranQuoteRole;
  quote: string;
  source: string;
};

export type CorcoranQuoteEntry = {
  quote: string;
  attribution: string;
  cueLabel: "Safety Moment:" | "Note:";
  cueText: string;
};

export type CorcoranThemeSection = {
  id: string;
  title: string;
  intro: string;
  quotes: CorcoranQuoteEntry[];
};

export type CorcoranQuotesCatalog = {
  title: string;
  author: string;
  collection: string;
  updated: string;
  info: string;
  scope: string;
  tipTitle: string;
  tipBody: string;
  citedIntro: string;
  topPicks: CorcoranTopPick[];
  themes: CorcoranThemeSection[];
  cited: CorcoranThemeSection;
};

const VAULT_NOTE_SENTENCE =
  "Each source link opens the vault note for the document where the quote appears.";

export function cleanWikilinks(text: string): string {
  return text.replace(/\[\[([^\]]+)\]\]/g, (_match, inner: string) => {
    if (inner.includes("|")) return inner.split("|", 2)[1]!.trim();
    return inner.replace(/^#/, "").trim();
  });
}

export function slugifyHeading(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stripVaultChrome(text: string): string {
  return text
    .replace(/\s*Up:\s*.*$/u, "")
    .replaceAll(VAULT_NOTE_SENTENCE, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function parseFrontmatter(raw: string): { body: string; fields: Record<string, string> } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error("Expected YAML frontmatter");
  const fields: Record<string, string> = {};
  for (const line of match[1]!.split("\n")) {
    const kv = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    fields[kv[1]!] = kv[2]!.replace(/^["']|["']$/g, "").trim();
  }
  return { body: match[2]!.trim(), fields };
}

function parseHeader(headerBlock: string): {
  info: string;
  scope: string;
  tipTitle: string;
  tipBody: string;
} {
  let info = "";
  let scope = "";
  let tipTitle = "";
  let tipBody = "";
  const lines = headerBlock.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trim();
    if (line.startsWith("> [!info]")) {
      info = stripVaultChrome(cleanWikilinks(line.slice("> [!info]".length).trim()));
    } else if (line.startsWith("> [!tip]")) {
      tipTitle = line.slice("> [!tip]".length).trim();
      const tipParts: string[] = [];
      i += 1;
      while (i < lines.length && lines[i]!.startsWith(">")) {
        tipParts.push(lines[i]!.slice(1).trim());
        i += 1;
      }
      i -= 1;
      tipBody = cleanWikilinks(tipParts.join(" "));
    } else if (line && !line.startsWith("#") && !line.startsWith(">")) {
      scope = stripVaultChrome(cleanWikilinks(line));
    }
  }
  return { info, scope, tipTitle, tipBody };
}

function parseTopPicks(sectionBody: string): CorcoranTopPick[] {
  const picks: CorcoranTopPick[] = [];
  for (const raw of sectionBody.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith(">") || !/^>\s*\d+\./.test(line)) continue;
    const content = line.slice(1).trim();
    const match = content.match(/^(\d+)\.\s+\*\*(Opener|Closer):\*\*\s+(.+?)\s+—\s+(.+)$/);
    if (!match) throw new Error(`Could not parse Top 15 line: ${content}`);
    picks.push({
      num: Number(match[1]),
      role: match[2] as CorcoranQuoteRole,
      quote: match[3]!.trim(),
      source: cleanWikilinks(match[4]!.trim()),
    });
  }
  return picks;
}

function parseQuoteSection(title: string, sectionBody: string): CorcoranThemeSection {
  const introLines: string[] = [];
  const quotes: CorcoranQuoteEntry[] = [];
  const lines = sectionBody.split("\n");
  let idx = 0;
  while (idx < lines.length) {
    const cur = lines[idx]!.trim();
    if (!cur) {
      idx += 1;
      continue;
    }
    if (cur.startsWith(">")) {
      const block: string[] = [];
      while (idx < lines.length && lines[idx]!.trim().startsWith(">")) {
        block.push(lines[idx]!.trim().slice(1).trim());
        idx += 1;
      }
      const quoteParts: string[] = [];
      let attribution = "";
      for (const part of block) {
        if (part.startsWith("—")) attribution = part;
        else if (part) quoteParts.push(part);
      }
      const quote = quoteParts.join(" ");
      if (!quote || !attribution) {
        throw new Error(`Malformed quote in ${title}: ${block.join(" | ")}`);
      }
      while (idx < lines.length && !lines[idx]!.trim()) idx += 1;
      const cueLine = idx < lines.length ? lines[idx]!.trim() : "";
      const cue = cueLine.match(/^\*(Safety Moment:|Note:)\*\s*(.*)$/);
      if (!cue) throw new Error(`Expected cue line after quote in ${title}, got: ${cueLine}`);
      idx += 1;
      quotes.push({
        quote,
        attribution: cleanWikilinks(attribution),
        cueLabel: cue[1] as CorcoranQuoteEntry["cueLabel"],
        cueText: cleanWikilinks(cue[2]!.trim()),
      });
    } else {
      introLines.push(cur);
      idx += 1;
    }
  }
  return {
    id: slugifyHeading(title),
    title,
    intro: cleanWikilinks(introLines.join(" ")),
    quotes,
  };
}

export function parseCorcoranQuotesMarkdown(raw: string): CorcoranQuotesCatalog {
  const { body, fields } = parseFrontmatter(raw);
  const sections = body.split(/^## /m);
  const header = parseHeader(sections[0]!.trim());

  const topPicks: CorcoranTopPick[] = [];
  const themes: CorcoranThemeSection[] = [];
  let cited: CorcoranThemeSection | null = null;

  for (const section of sections.slice(1)) {
    const lines = section.split("\n");
    const title = lines[0]!.trim();
    const sectionBody = lines.slice(1).join("\n").trim();
    if (title === "Top 15 Safety-Moment Openers & Closers") {
      topPicks.push(...parseTopPicks(sectionBody));
    } else if (title === "Contents") {
      continue;
    } else {
      const parsed = parseQuoteSection(title, sectionBody);
      if (title === "Notable Quotes Bill Cited from Others") cited = parsed;
      else themes.push(parsed);
    }
  }

  if (topPicks.length !== 15) throw new Error(`Expected 15 top picks, got ${topPicks.length}`);
  if (themes.length !== 12) throw new Error(`Expected 12 themes, got ${themes.length}`);
  const corcoranCount = themes.reduce((sum, theme) => sum + theme.quotes.length, 0);
  if (corcoranCount !== 180) throw new Error(`Expected 180 Corcoran quotes, got ${corcoranCount}`);
  if (!cited || cited.quotes.length !== 28) {
    throw new Error(`Expected 28 cited quotes, got ${cited ? cited.quotes.length : 0}`);
  }

  const catalog: CorcoranQuotesCatalog = {
    title: "Dr. Bill Corcoran — Verbatim Quotes & Safety Moments Compendium",
    author: fields.author || 'Dr. William R. (Bill) Corcoran',
    collection: fields.collection || "Firebird Forum",
    updated: fields.updated || "2026-12-25",
    info: header.info,
    scope: header.scope,
    tipTitle: header.tipTitle,
    tipBody: header.tipBody,
    citedIntro: cited.intro,
    topPicks,
    themes,
    cited,
  };

  assertNoWikilinks(catalog);
  return catalog;
}

export function catalogStrings(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) {
    for (const item of value) catalogStrings(item, found);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) catalogStrings(item, found);
  }
  return found;
}

export function assertNoWikilinks(catalog: CorcoranQuotesCatalog): void {
  for (const text of catalogStrings(catalog)) {
    if (text.includes("[[") || text.includes("]]")) {
      throw new Error(`Raw wikilink leftover: ${text.slice(0, 120)}`);
    }
  }
}
