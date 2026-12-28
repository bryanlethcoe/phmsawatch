import { catalogRecord, catalogRequireString, catalogStringList } from "@/lib/catalog";

export type FailureReportIncidentNoteKind = "mismatch" | "omitted";

export type FailureReportIncidentNote = {
  caseId: string;
  listedIncidentId: string;
  kind: FailureReportIncidentNoteKind;
  /** Verified incidents that exist in PHMSA Watch. Empty when no record page is available. */
  verifiedIncidentIds: string[];
  note: string;
};

const LABEL = "Failure report incident note";

export function loadFailureReportIncidentNotes(value: unknown): FailureReportIncidentNote[] {
  if (!Array.isArray(value)) throw new Error("Failure report incident notes are not a list.");
  const seen = new Set<string>();
  return value.map((item, index) => {
    const row = catalogRecord(item, LABEL, index);
    const caseId = catalogRequireString(row, "caseId", LABEL, index);
    if (seen.has(caseId)) throw new Error(`Duplicate failure report incident note ${caseId}.`);
    seen.add(caseId);
    const kind = catalogRequireString(row, "kind", LABEL, index);
    if (kind !== "mismatch" && kind !== "omitted") {
      throw new Error(`${LABEL} ${index} has an unknown kind.`);
    }
    return {
      caseId,
      listedIncidentId: catalogRequireString(row, "listedIncidentId", LABEL, index),
      kind,
      verifiedIncidentIds: catalogStringList(row, "verifiedIncidentIds", LABEL, index),
      note: catalogRequireString(row, "note", LABEL, index),
    };
  });
}

export function incidentNoteForCase(
  notes: readonly FailureReportIncidentNote[],
  caseId: string,
): FailureReportIncidentNote | null {
  return notes.find((item) => item.caseId === caseId) ?? null;
}
