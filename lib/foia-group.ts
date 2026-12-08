import { familySearchNames } from "@/lib/company-read";
import type { FoiaRecordDocument } from "@/lib/foia-read";
import { anyNameQueryHit } from "@/lib/name-search";

export interface FoiaCatalogLink {
  linkType: "case" | "incident" | "operator" | "nrc";
  targetId: string;
  opid: string | null;
  operatorName: string | null;
  recordTitle: string | null;
}

export interface FoiaCatalogItem extends FoiaRecordDocument {
  operatorHeading: string;
  classification: string;
  links: FoiaCatalogLink[];
}

export interface FoiaGroup {
  key: string;
  kind: "case" | "incident" | "operator";
  label: string;
  href: string | null;
  documents: FoiaRecordDocument[];
}

export interface FoiaFamily {
  slug: string;
  display_name: string;
  members: Array<{ opid: string; name: string | null; excluded?: boolean }>;
}

export interface FoiaIndexSection {
  slug: string | null;
  operatorOpid: string | null;
  title: string;
  documents: Array<FoiaCatalogItem & { caseIds: string[]; subheading: string | null }>;
}

const UNMATCHED = "Not matched to a safety-program family";

/**
 * Reading-room headings that do not share a name key with the operator on file.
 * Equitrans Midstream (31604) has no company family. Mountain Valley is operated by that affiliate.
 * Pegasus and Laurel files are filed under MOBIL PIPE LINE COMPANY (12628).
 */
export const FOIA_HEADING_OPIDS: Record<string, string> = {
  "Equitrans, L.P.": "31604",
  "Mountain Valley Pipeline": "31604",
  "ExxonMobil Pipeline": "12628",
  "Colonial Pipeline": "2552",
  "Enbridge Pipeline": "11169",
  "Algonquin Gas Transmission, LLC": "288",
  "Olympic Pipeline": "30781",
  "Plains Pipeline": "300",
  "Sunoco Pipeline": "18718",
  "Sunoco Pipeline L.P. Twin Oaks Pipeline": "18718",
  "Denbury Gulf Coast Pipeline, LLC": "32545",
  "Cheniere Energy, LLC": "39429",
  "TC Energy Corporation": "405",
  "TC Energy Keystone Pipeline Failure – December 7, 2022": "32334",
  "South Bow Keystone Pipeline Incident Records (NPS-30 MP-17)": "32334",
};

export function headingMatchesNames(heading: string, names: Array<string | null | undefined>): boolean {
  if (anyNameQueryHit(names, heading)) return true;
  return names.some((name) => {
    if (!name) return false;
    return anyNameQueryHit([heading], name);
  });
}

export function groupsForOperator(items: FoiaCatalogItem[], opid: string, operatorName: string): FoiaGroup[] {
  return groupsForScope(items, new Set([opid]), [operatorName]);
}

export function groupsForCompany(items: FoiaCatalogItem[], family: FoiaFamily): FoiaGroup[] {
  const opids = new Set(activeOpids(family));
  return groupsForScope(items, opids, familySearchNames(family));
}

export function indexByCompany(
  items: FoiaCatalogItem[],
  families: FoiaFamily[],
  operatorNames: Record<string, string> = {},
): FoiaIndexSection[] {
  const names = { ...namesFromLinks(items), ...operatorNames };
  const buckets = new Map<string, FoiaIndexSection>();
  const unmatched: FoiaIndexSection = { slug: null, operatorOpid: null, title: UNMATCHED, documents: [] };
  for (const item of items) {
    const family = familyForItem(item, families);
    const listed = { ...item, caseIds: caseIds(item), subheading: mvpSubheading(item) };
    if (family) {
      const section = buckets.get(family.slug) ?? { slug: family.slug, operatorOpid: null, title: family.display_name, documents: [] };
      section.documents.push(listed);
      buckets.set(family.slug, section);
      continue;
    }
    const opid = resolvedOpid(item);
    if (opid) {
      const key = `operator:${opid}`;
      const section = buckets.get(key) ?? {
        slug: null,
        operatorOpid: opid,
        title: names[opid] ?? item.operatorHeading,
        documents: [],
      };
      if (names[opid]) section.title = names[opid];
      section.documents.push(listed);
      buckets.set(key, section);
      continue;
    }
    unmatched.documents.push(listed);
  }
  const sections = [...buckets.values()].sort((a, b) => a.title.localeCompare(b.title));
  if (unmatched.documents.length > 0) sections.push(unmatched);
  return sections;
}

function groupsForScope(items: FoiaCatalogItem[], opids: Set<string>, names: Array<string | null>): FoiaGroup[] {
  const groups = new Map<string, FoiaGroup>();
  for (const item of items) {
    const attached = item.links.filter(
      (link) => (link.linkType === "case" || link.linkType === "incident") && link.opid != null && opids.has(link.opid),
    );
    if (attached.length > 0) {
      for (const link of attached) addToGroup(groups, item, link);
      continue;
    }
    if (operatorLevel(item) && headingInScope(item.operatorHeading, opids, names)) {
      addToGroup(groups, item, null);
    }
  }
  return [...groups.values()].sort((a, b) => groupRank(a.kind) - groupRank(b.kind) || a.label.localeCompare(b.label));
}

function familyForItem(item: FoiaCatalogItem, families: FoiaFamily[]): FoiaFamily | null {
  const opids = new Set(item.links.map((link) => link.opid).filter((opid): opid is string => Boolean(opid)));
  if (operatorLevel(item)) {
    const curated = FOIA_HEADING_OPIDS[item.operatorHeading];
    if (curated) opids.add(curated);
  }
  const byOpid = families.find((family) => activeOpids(family).some((opid) => opids.has(opid)));
  if (byOpid) return byOpid;
  return families.find((family) => headingMatchesNames(item.operatorHeading, familySearchNames(family))) ?? null;
}

function headingInScope(heading: string, opids: Set<string>, names: Array<string | null>): boolean {
  const curated = FOIA_HEADING_OPIDS[heading];
  if (curated && opids.has(curated)) return true;
  return headingMatchesNames(heading, names);
}

function resolvedOpid(item: FoiaCatalogItem): string | null {
  const fromLink = item.links.find((link) => link.opid)?.opid;
  if (fromLink) return fromLink;
  return FOIA_HEADING_OPIDS[item.operatorHeading] ?? null;
}

function mvpSubheading(item: FoiaCatalogItem): string | null {
  return item.operatorHeading === "Mountain Valley Pipeline" ? "Mountain Valley Pipeline" : null;
}

function namesFromLinks(items: FoiaCatalogItem[]): Record<string, string> {
  const names: Record<string, string> = {};
  for (const item of items) {
    for (const link of item.links) {
      if (link.opid && link.operatorName) names[link.opid] = link.operatorName;
    }
  }
  return names;
}

function operatorLevel(item: FoiaCatalogItem): boolean {
  return !item.links.some((link) => link.linkType === "case" || link.linkType === "incident");
}

function activeOpids(family: FoiaFamily): string[] {
  return family.members.filter((member) => !member.excluded).map((member) => member.opid);
}

function caseIds(item: FoiaCatalogItem): string[] {
  return item.links.filter((link) => link.linkType === "case" || link.linkType === "incident").map((link) => link.targetId);
}

function addToGroup(groups: Map<string, FoiaGroup>, item: FoiaCatalogItem, link: FoiaCatalogLink | null) {
  const kind = link?.linkType === "incident" ? "incident" : link?.linkType === "case" ? "case" : "operator";
  const key = link ? `${kind}:${link.targetId}` : "operator";
  const group = groups.get(key) ?? {
    key,
    kind,
    label: link ? link.recordTitle || link.targetId : "Operator-level records",
    href: link ? `/records/${encodeURIComponent(link.targetId)}` : null,
    documents: [],
  };
  if (!group.documents.some((document) => document.id === item.id)) group.documents.push(item);
  groups.set(key, group);
}

function groupRank(kind: FoiaGroup["kind"]): number {
  if (kind === "case") return 0;
  if (kind === "incident") return 1;
  return 2;
}
