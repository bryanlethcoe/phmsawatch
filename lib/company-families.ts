import { collapseNameSpaces } from "@/lib/text-normalize";

/**
 * Company families from PHMSA Safety Program Data.
 *
 * A family is the connected set of OPIDs that share a current primary OpID on
 * at least 3 of the 8 safety programs. The link is "operators sharing PHMSA
 * safety programs", not ownership. Overrides in data/company-overrides.json
 * are applied on every rebuild.
 */

export const SAFETY_PROGRAMS = ["D&A", "OME", "DP", "PA", "CRM", "OQ", "IM", "OPA"] as const;
export type SafetyProgram = (typeof SAFETY_PROGRAMS)[number];

export const MIN_SHARED_PROGRAMS = 3;

export interface SafetyProgramCell {
  primary_opid: string;
  primary_name: string | null;
  status: string | null;
  enter_date: string | null;
  exit_date: string | null;
}

/** One stored safety_program_link row, including superseded history. */
export interface StoredProgramLink {
  submitting_opid: string;
  system_type: string;
  program: string;
  primary_opid: string;
  primary_label: string | null;
  status: string;
  enter_date: string | null;
  exit_date: string | null;
  record_source: string | null;
  sp_data_as_of: string | null;
  submitting_name?: string | null;
  submitting_status?: string | null;
}

/** One published safety-program row, before it is unpivoted. */
export interface SafetyProgramRow {
  submitting_opid: string;
  submitting_name: string | null;
  submitting_status: string | null;
  system_type: string | null;
  record_source: string | null;
  record_created: string | null;
  data_as_of: string | null;
  programs: Partial<Record<SafetyProgram, SafetyProgramCell>>;
}

export interface CompanyOverrides {
  exclude_primary_opids?: string[];
  exclude_display_names?: string[];
  renames?: Record<string, string>;
  merges?: { into: string; names: string[] }[];
}

export interface FamilyMember {
  opid: string;
  name: string | null;
  link_strength: number;
  anchor_primary_opid: string;
  excluded: boolean;
}

export interface CompanyFamily {
  slug: string;
  display_name: string;
  method: "derived" | "curated";
  opid_count: number;
  anchor_primary_opid: string;
  members: FamilyMember[];
}

interface CurrentLink {
  submitting: string;
  primary: string;
  program: SafetyProgram;
  label: string | null;
}

export function deriveCompanyFamilies(rows: SafetyProgramRow[], overrides: CompanyOverrides = {}): CompanyFamily[] {
  const excludedPrimaries = new Set((overrides.exclude_primary_opids ?? []).map(normalizeOpid));
  const names = new Map<string, Map<string, number>>();
  const links: CurrentLink[] = [];
  for (const row of rows) {
    const submitting = normalizeOpid(row.submitting_opid);
    if (!submitting) continue;
    rememberName(names, submitting, row.submitting_name);
    for (const program of SAFETY_PROGRAMS) {
      const cell = row.programs[program];
      if (!cell || (cell.status ?? "").trim().toLowerCase() !== "current") continue;
      const primary = normalizeOpid(cell.primary_opid);
      if (!primary) continue;
      rememberName(names, primary, cell.primary_name);
      if (primary === submitting || excludedPrimaries.has(primary)) continue;
      links.push({ submitting, primary, program, label: cleanLabel(cell.primary_name) });
    }
  }

  const shared = new Map<string, Set<SafetyProgram>>();
  for (const link of links) {
    const key = `${link.submitting}\t${link.primary}`;
    const programs = shared.get(key) ?? new Set<SafetyProgram>();
    programs.add(link.program);
    shared.set(key, programs);
  }

  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let current = parent.get(id) ?? id;
    if (!parent.has(id)) parent.set(id, id);
    if (current !== id) {
      current = find(current);
      parent.set(id, current);
    }
    return parent.get(id) ?? id;
  };
  const union = (left: string, right: string) => {
    const a = find(left);
    const b = find(right);
    if (a !== b) parent.set(a, b);
  };
  for (const [key, programs] of shared) {
    if (programs.size < MIN_SHARED_PROGRAMS) continue;
    const [submitting, primary] = key.split("\t");
    if (!submitting || !primary) continue;
    union(submitting, primary);
  }

  const groups = new Map<string, Set<string>>();
  for (const id of parent.keys()) {
    const root = find(id);
    const group = groups.get(root) ?? new Set<string>();
    group.add(id);
    groups.set(root, group);
  }

  const excludedNames = new Set((overrides.exclude_display_names ?? []).map((name) => name.trim().toLowerCase()));
  const families: CompanyFamily[] = [];
  for (const members of groups.values()) {
    if (members.size < 2) continue;
    const anchor = chooseAnchor(members, shared);
    const display = displayName(members, links, names);
    if (excludedNames.has(display.toLowerCase())) continue;
    const renamed = overrides.renames?.[display] ?? overrides.renames?.[display.toLowerCase()];
    const name = renamed ?? display;
    families.push({
      slug: slugify(name),
      display_name: name,
      method: renamed ? "curated" : "derived",
      opid_count: members.size,
      anchor_primary_opid: anchor,
      members: [...members]
        .map((opid) => ({
          opid,
          name: preferredName(names.get(opid)),
          link_strength: strengthInFamily(opid, members, shared),
          anchor_primary_opid: anchor,
          excluded: false,
        }))
        .sort((a, b) => Number(a.opid) - Number(b.opid) || a.opid.localeCompare(b.opid)),
    });
  }

  return applyMerges(families, overrides).sort((a, b) => b.opid_count - a.opid_count || a.display_name.localeCompare(b.display_name));
}

/**
 * Fold stored links back into wide rows for family derivation.
 * Several source rows can share an OpID and system type. A superseded cell must
 * not replace a Current one, and the choice does not depend on row order.
 * Superseded links stay in the table; derivation only keeps a Current cell when
 * one exists for that OpID, system type, and program.
 */
export function rowsFromStoredLinks(links: StoredProgramLink[]): SafetyProgramRow[] {
  const chosen = new Map<string, StoredProgramLink>();
  for (const link of links) {
    const program = link.program as SafetyProgram;
    if (!(SAFETY_PROGRAMS as readonly string[]).includes(program)) continue;
    const key = `${normalizeOpid(link.submitting_opid)}\t${link.system_type}\t${program}`;
    const existing = chosen.get(key);
    if (!existing || preferStoredLink(link, existing)) chosen.set(key, link);
  }
  const rows = new Map<string, SafetyProgramRow>();
  for (const link of chosen.values()) {
    const submitting = normalizeOpid(link.submitting_opid);
    const rowKey = `${submitting}\t${link.system_type}`;
    const row = rows.get(rowKey) ?? {
      submitting_opid: submitting,
      submitting_name: cleanLabel(link.submitting_name),
      submitting_status: link.submitting_status ?? null,
      system_type: link.system_type,
      record_source: link.record_source,
      record_created: null,
      data_as_of: link.sp_data_as_of,
      programs: {},
    };
    if (!row.submitting_name && link.submitting_name) row.submitting_name = cleanLabel(link.submitting_name);
    row.programs[link.program as SafetyProgram] = {
      primary_opid: link.primary_opid,
      primary_name: cleanLabel(link.primary_label),
      status: link.status,
      enter_date: link.enter_date,
      exit_date: link.exit_date,
    };
    rows.set(rowKey, row);
  }
  return [...rows.values()];
}

/** True when candidate should replace the link already chosen for the same key. */
function preferStoredLink(candidate: StoredProgramLink, existing: StoredProgramLink): boolean {
  const candidateCurrent = isCurrentStatus(candidate.status);
  const existingCurrent = isCurrentStatus(existing.status);
  if (candidateCurrent !== existingCurrent) return candidateCurrent;
  const entered = (candidate.enter_date ?? "").localeCompare(existing.enter_date ?? "");
  if (entered !== 0) return entered > 0;
  return normalizeOpid(candidate.primary_opid).localeCompare(normalizeOpid(existing.primary_opid)) < 0;
}

function isCurrentStatus(status: string | null | undefined): boolean {
  return (status ?? "").trim().toLowerCase() === "current";
}

export function unpivotSafetyProgramRow(row: SafetyProgramRow): StoredProgramLink[] {
  const submitting = normalizeOpid(row.submitting_opid);
  const asOf = row.data_as_of ?? null;
  const system = row.system_type?.trim() || "UNKNOWN";
  const links: StoredProgramLink[] = [];
  for (const program of SAFETY_PROGRAMS) {
    const cell = row.programs[program];
    if (!cell?.primary_opid || !cell.status) continue;
    links.push({
      submitting_opid: submitting,
      system_type: system,
      program,
      primary_opid: normalizeOpid(cell.primary_opid),
      primary_label: cleanLabel(cell.primary_name),
      status: cell.status,
      enter_date: cell.enter_date,
      exit_date: cell.exit_date,
      record_source: row.record_source,
      sp_data_as_of: asOf,
      submitting_name: cleanLabel(row.submitting_name),
      submitting_status: row.submitting_status,
    });
  }
  return links;
}

export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "company";
}

export function normalizeOpid(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  if (!text || !/^\d+(\.0+)?$/.test(text)) return text.replace(/\.0+$/, "");
  return String(Number(text));
}

function rememberName(names: Map<string, Map<string, number>>, opid: string, raw: string | null | undefined) {
  const name = cleanLabel(raw);
  if (!name) return;
  const counts = names.get(opid) ?? new Map<string, number>();
  counts.set(name, (counts.get(name) ?? 0) + 1);
  names.set(opid, counts);
}

function cleanLabel(value: string | null | undefined): string | null {
  return collapseNameSpaces(value);
}

function chooseAnchor(members: Set<string>, shared: Map<string, Set<SafetyProgram>>): string {
  const votes = new Map<string, number>();
  for (const [key, programs] of shared) {
    if (programs.size < MIN_SHARED_PROGRAMS) continue;
    const [submitting, primary] = key.split("\t");
    if (!submitting || !primary || !members.has(submitting) || !members.has(primary)) continue;
    votes.set(primary, (votes.get(primary) ?? 0) + programs.size);
  }
  const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
  return ranked[0]?.[0] ?? [...members].sort((a, b) => Number(a) - Number(b))[0] ?? "";
}

function strengthInFamily(opid: string, members: Set<string>, shared: Map<string, Set<SafetyProgram>>): number {
  let best = 0;
  for (const [key, programs] of shared) {
    if (programs.size < MIN_SHARED_PROGRAMS) continue;
    const [submitting, primary] = key.split("\t");
    if (!submitting || !primary || !members.has(submitting) || !members.has(primary)) continue;
    if (submitting === opid || primary === opid) best = Math.max(best, programs.size);
  }
  return best;
}

function displayName(members: Set<string>, links: CurrentLink[], names: Map<string, Map<string, number>>): string {
  const counts = new Map<string, { label: string; count: number }>();
  for (const link of links) {
    if (!members.has(link.submitting) || !members.has(link.primary) || !link.label) continue;
    const key = link.label.toUpperCase();
    const current = counts.get(key);
    if (current) current.count += 1;
    else counts.set(key, { label: link.label, count: 1 });
  }
  const ranked = [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const chosen = ranked[0]?.label ?? preferredName(names.get([...members][0] ?? "")) ?? "Company";
  return chosen;
}

function preferredName(counts: Map<string, number> | undefined): string | null {
  if (!counts || counts.size === 0) return null;
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

function applyMerges(families: CompanyFamily[], overrides: CompanyOverrides): CompanyFamily[] {
  const merges = overrides.merges ?? [];
  if (merges.length === 0) return uniqueSlugs(families);
  const byName = new Map(families.map((family) => [family.display_name.toLowerCase(), family]));
  const consumed = new Set<string>();
  for (const merge of merges) {
    const target = byName.get(merge.into.trim().toLowerCase());
    if (!target) continue;
    for (const name of merge.names) {
      const source = byName.get(name.trim().toLowerCase());
      if (!source || source === target) continue;
      const seen = new Set(target.members.map((member) => member.opid));
      for (const member of source.members) {
        if (seen.has(member.opid)) continue;
        target.members.push({ ...member, anchor_primary_opid: target.anchor_primary_opid });
        seen.add(member.opid);
      }
      target.opid_count = target.members.length;
      target.method = "curated";
      consumed.add(source.display_name.toLowerCase());
    }
  }
  return uniqueSlugs(families.filter((family) => !consumed.has(family.display_name.toLowerCase())));
}

function uniqueSlugs(families: CompanyFamily[]): CompanyFamily[] {
  const used = new Map<string, number>();
  return families.map((family) => {
    const seen = used.get(family.slug) ?? 0;
    used.set(family.slug, seen + 1);
    if (seen === 0) return family;
    return { ...family, slug: `${family.slug}-${seen + 1}` };
  });
}
