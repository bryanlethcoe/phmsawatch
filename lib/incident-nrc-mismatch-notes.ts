import { cachedDataJson } from "@/lib/data-json";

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

const loadNotes = cachedDataJson<IncidentNrcMismatchFile, IncidentNrcMismatchNote[]>(
  "incident-nrc-mismatch-notes.json",
  (parsed) => parsed.notes ?? [],
);

export function nrcMismatchNotesForIncident(incidentId: string): IncidentNrcMismatchNote[] {
  return loadNotes().filter((note) => note.incident_id === incidentId);
}

export function allNrcMismatchNotes(): IncidentNrcMismatchNote[] {
  return loadNotes();
}
