import { readFileSync } from "node:fs";
import path from "node:path";

export interface IncidentNrcMismatchNote {
  incident_id: string;
  listed_nrc: string;
  verified_nrc: string;
  note: string;
}

interface IncidentNrcMismatchFile {
  meta?: {
    note?: string;
    mismatches?: number;
    incidents?: number;
  };
  notes: IncidentNrcMismatchNote[];
}

let cached: IncidentNrcMismatchNote[] | null = null;

function loadNotes(): IncidentNrcMismatchNote[] {
  if (cached) return cached;
  const filePath = path.join(process.cwd(), "data", "incident-nrc-mismatch-notes.json");
  const parsed = JSON.parse(readFileSync(filePath, "utf8")) as IncidentNrcMismatchFile;
  cached = parsed.notes ?? [];
  return cached;
}

export function nrcMismatchNotesForIncident(incidentId: string): IncidentNrcMismatchNote[] {
  return loadNotes().filter((note) => note.incident_id === incidentId);
}

export function allNrcMismatchNotes(): IncidentNrcMismatchNote[] {
  return loadNotes();
}
