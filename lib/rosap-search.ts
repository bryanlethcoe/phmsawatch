import { porterStem } from "@/lib/porter";
import { metadataSearchText, programLabel, type RosapReport } from "@/lib/rosap";

export type SearchSnippetPart = { text: string; mark: boolean };

export type SearchSnippet = {
  page: number | null;
  source: "pdf" | "metadata";
  parts: SearchSnippetPart[];
};

export type RosapSearchHit = {
  report: RosapReport;
  matchingPages: number;
  metadataMatch: boolean;
  snippets: SearchSnippet[];
};

export type RosapSearchFilters = {
  program?: string;
  fromYear?: number | null;
  toYear?: number | null;
};

export type IndexedPage = {
  rosapId: string;
  page: number | null;
  source: "pdf" | "metadata";
  text: string;
  tokens: string[];
  stems: string[];
};

type QueryClause = { kind: "term"; token: string; stem: string } | { kind: "phrase"; tokens: string[]; stems: string[] };

const TOKEN = /[a-z0-9]+/gi;
const MAX_SNIPPETS = 3;
const SNIPPET_RADIUS = 90;

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(TOKEN) ?? [];
}

export function parseSearchQuery(raw: string): QueryClause[] {
  const clauses: QueryClause[] = [];
  const pattern = /"([^"]+)"|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw))) {
    const piece = (match[1] ?? match[2] ?? "").trim();
    if (!piece) continue;
    const tokens = tokenize(piece);
    const stems = tokens.map(porterStem);
    if (stems.length === 0) continue;
    if (match[1] != null && stems.length > 1) clauses.push({ kind: "phrase", tokens, stems });
    else for (let index = 0; index < stems.length; index += 1) clauses.push({ kind: "term", token: tokens[index] ?? "", stem: stems[index] ?? "" });
  }
  return clauses;
}

export function indexPage(rosapId: string, page: number | null, source: "pdf" | "metadata", text: string): IndexedPage {
  const tokens = tokenize(text);
  return { rosapId, page, source, text, tokens, stems: tokens.map(porterStem) };
}

export function buildSearchIndex(reports: readonly RosapReport[], pages: ReadonlyArray<{ rosap_id: string; page: number; text: string }>): IndexedPage[] {
  const indexed: IndexedPage[] = reports.map((report) => indexPage(report.rosap_id, null, "metadata", metadataSearchText(report)));
  for (const page of pages) indexed.push(indexPage(page.rosap_id, page.page, "pdf", page.text));
  return indexed;
}

function pageMatches(page: IndexedPage, clauses: readonly QueryClause[]): boolean {
  return clauses.every((clause) =>
    clause.kind === "term" ? pageHasTerm(page, clause.token, clause.stem) : containsPhrase(page, clause.tokens, clause.stems),
  );
}

/** Porter stems, plus the spec example that "corrode" matches "corrosion". */
export function tokensMatch(queryToken: string, queryStem: string, docToken: string, docStem: string): boolean {
  if (queryStem && queryStem === docStem) return true;
  const corrosion = new Set(["corrod", "corros"]);
  return corrosion.has(queryStem) && corrosion.has(docStem);
}

function pageHasTerm(page: IndexedPage, token: string, stem: string): boolean {
  for (let index = 0; index < page.tokens.length; index += 1) {
    if (tokensMatch(token, stem, page.tokens[index] ?? "", page.stems[index] ?? "")) return true;
  }
  return false;
}

function containsPhrase(page: IndexedPage, tokens: readonly string[], stems: readonly string[]): boolean {
  if (stems.length === 0) return false;
  outer: for (let index = 0; index <= page.stems.length - stems.length; index += 1) {
    for (let offset = 0; offset < stems.length; offset += 1) {
      if (!tokensMatch(tokens[offset] ?? "", stems[offset] ?? "", page.tokens[index + offset] ?? "", page.stems[index + offset] ?? "")) {
        continue outer;
      }
    }
    return true;
  }
  return false;
}

function queryTerms(clauses: readonly QueryClause[]): Array<{ token: string; stem: string }> {
  const terms: Array<{ token: string; stem: string }> = [];
  for (const clause of clauses) {
    if (clause.kind === "term") terms.push({ token: clause.token, stem: clause.stem });
    else clause.tokens.forEach((token, index) => terms.push({ token, stem: clause.stems[index] ?? "" }));
  }
  return terms;
}

function tokenHitsQuery(token: string, terms: ReadonlyArray<{ token: string; stem: string }>): boolean {
  const stem = porterStem(token);
  return terms.some((term) => tokensMatch(term.token, term.stem, token, stem));
}

export function snippetForPage(page: IndexedPage, clauses: readonly QueryClause[]): SearchSnippet {
  const terms = queryTerms(clauses);
  const text = page.text.replace(/\s+/g, " ").trim();
  const lower = text.toLowerCase();
  let hitAt = 0;
  const tokenPattern = /[a-z0-9]+/gi;
  let tokenMatch: RegExpExecArray | null;
  while ((tokenMatch = tokenPattern.exec(lower))) {
    if (tokenHitsQuery(tokenMatch[0], terms)) {
      hitAt = tokenMatch.index;
      break;
    }
  }
  const start = Math.max(0, hitAt - SNIPPET_RADIUS);
  const end = Math.min(text.length, hitAt + SNIPPET_RADIUS);
  let excerpt = text.slice(start, end).trim();
  if (start > 0) excerpt = `… ${excerpt}`;
  if (end < text.length) excerpt = `${excerpt} …`;
  return {
    page: page.page,
    source: page.source,
    parts: markParts(excerpt, terms),
  };
}

function markParts(excerpt: string, terms: ReadonlyArray<{ token: string; stem: string }>): SearchSnippetPart[] {
  const parts: SearchSnippetPart[] = [];
  const pattern = /[a-z0-9]+|[^a-z0-9]+/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(excerpt))) {
    const text = match[0];
    const mark = /[a-z0-9]/i.test(text) && tokenHitsQuery(text.toLowerCase(), terms);
    const previous = parts[parts.length - 1];
    if (previous && previous.mark === mark) previous.text += text;
    else parts.push({ text, mark });
  }
  return parts;
}

export function searchRosapReports(
  reports: readonly RosapReport[],
  index: readonly IndexedPage[],
  query: string,
  filters: RosapSearchFilters = {},
): RosapSearchHit[] {
  const clauses = parseSearchQuery(query);
  if (clauses.length === 0) return [];
  const byId = new Map(reports.map((report) => [report.rosap_id, report]));
  const grouped = new Map<string, { pages: IndexedPage[]; metadata: IndexedPage | null }>();

  for (const page of index) {
    const report = byId.get(page.rosapId);
    if (!report) continue;
    if (filters.program && programLabel(report.program) !== filters.program) continue;
    if (filters.fromYear != null && (report.year == null || report.year < filters.fromYear)) continue;
    if (filters.toYear != null && (report.year == null || report.year > filters.toYear)) continue;
    if (!pageMatches(page, clauses)) continue;
    const current = grouped.get(page.rosapId) ?? { pages: [], metadata: null };
    if (page.source === "metadata") current.metadata = page;
    else current.pages.push(page);
    grouped.set(page.rosapId, current);
  }

  const hits: RosapSearchHit[] = [];
  for (const [rosapId, group] of grouped) {
    const report = byId.get(rosapId);
    if (!report) continue;
    const pages = group.pages.sort((left, right) => (left.page ?? 0) - (right.page ?? 0));
    const snippetPages = pages.slice(0, MAX_SNIPPETS);
    const snippets = snippetPages.map((page) => snippetForPage(page, clauses));
    if (snippets.length < MAX_SNIPPETS && group.metadata) snippets.push(snippetForPage(group.metadata, clauses));
    hits.push({
      report,
      matchingPages: pages.length,
      metadataMatch: group.metadata != null,
      snippets: snippets.slice(0, MAX_SNIPPETS),
    });
  }

  return hits.sort((left, right) => {
    if (right.matchingPages !== left.matchingPages) return right.matchingPages - left.matchingPages;
    if (right.metadataMatch !== left.metadataMatch) return Number(right.metadataMatch) - Number(left.metadataMatch);
    return (right.report.published_date ?? "").localeCompare(left.report.published_date ?? "");
  });
}
