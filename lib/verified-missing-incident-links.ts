import { readFileSync } from "node:fs";
import path from "node:path";

export interface VerifiedMissingIncidentLink {
  operator: string;
  note: string;
  incident_ids: string[];
  incident_summaries?: Record<string, string>;
  historical_incident_ids?: string[];
  historical_note?: string;
}

interface VerifiedMissingIncidentLinkFile {
  meta?: {
    note?: string;
    cases?: number;
  };
  cases: Record<string, VerifiedMissingIncidentLink>;
}

let cached: Record<string, VerifiedMissingIncidentLink> | null = null;

function loadCases(): Record<string, VerifiedMissingIncidentLink> {
  if (cached) return cached;
  const filePath = path.join(process.cwd(), "data", "verified-missing-incident-links.json");
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as VerifiedMissingIncidentLinkFile;
  cached = parsed.cases ?? {};
  return cached;
}

export function verifiedMissingLinksForCase(cpf: string): VerifiedMissingIncidentLink | null {
  return loadCases()[cpf] ?? null;
}

export function verifiedMissingCaseIds(): string[] {
  return Object.keys(loadCases());
}

export function verifiedMissingIncidentIds(): string[] {
  const ids = new Set<string>();
  for (const entry of Object.values(loadCases())) {
    for (const id of entry.incident_ids) ids.add(id);
    for (const id of entry.historical_incident_ids ?? []) ids.add(id);
  }
  return [...ids];
}

export function verifiedCasesForIncident(reportId: string): string[] {
  const ids: string[] = [];
  for (const [cpf, entry] of Object.entries(loadCases())) {
    if (entry.incident_ids.includes(reportId) || (entry.historical_incident_ids ?? []).includes(reportId)) {
      ids.push(cpf);
    }
  }
  return ids;
}

export function verifiedIncidentIdsForCase(cpf: string): string[] {
  const entry = verifiedMissingLinksForCase(cpf);
  if (!entry) return [];
  return [...entry.incident_ids, ...(entry.historical_incident_ids ?? [])];
}
