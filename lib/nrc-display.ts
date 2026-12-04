import type { NrcReport, PhmsaRecord } from "@/lib/types";

export const NRC_DISCLAIMER =
  "The National Response Center (NRC) is not a response agency. It serves as an emergency call center that fields INITIAL reports for pollution and railroad incidents and forwards that information to appropriate federal/state agencies for response. The spreadsheets posted to the NRC website contain INITIAL incident data that has not been validated or investigated by a federal/state response agency.";

export const NRC_SOURCE_URL = "https://nrc.uscg.mil/";

export function isNrcReport(record: PhmsaRecord | NrcReport): record is NrcReport {
  return "seqnos" in record && !("case_or_report_id" in record);
}

export function nrcHref(seqnos: string): string {
  return `/nrc/${encodeURIComponent(seqnos)}`;
}

export function nrcTitle(record: Pick<NrcReport, "potential" | "incident_type" | "responsible_company" | "city" | "state">): string {
  const kind = record.incident_type || "Incident";
  const who = record.responsible_company || "Company not named";
  const place = [record.city, record.state].filter(Boolean).join(", ");
  return `${record.potential ? "Potential " : ""}${kind} — ${who}${place ? ` (${place})` : ""}`;
}

export function nrcFlagLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value === "Y") return "Yes";
  if (value === "N") return "No";
  if (value === "U") return "Unknown";
  return value;
}

export function formatCoordinate(latitude: number | null, longitude: number | null): string | null {
  if (latitude == null || longitude == null) return null;
  const lat = `${Math.abs(latitude).toFixed(5)}° ${latitude >= 0 ? "N" : "S"}`;
  const lon = `${Math.abs(longitude).toFixed(5)}° ${longitude >= 0 ? "E" : "W"}`;
  return `${lat}, ${lon}`;
}

export function formatNrcClock(value: string | null | undefined): string {
  if (!value) return "—";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!match) return value;
  const date = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))));
  if (!match[4]) return date;
  const hour = Number(match[4]);
  const minute = match[5];
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${date}, ${hour12}:${minute} ${suffix}`;
}
