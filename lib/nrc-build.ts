import { companyKey } from "@/lib/company-name";
import { sealNrcReport } from "@/lib/nrc-hash";
import { evaluateNrcReport, isNrcDrill } from "@/lib/nrc-filter";
import { normalizeNrcMissingField, normalizeNrcStructuredField } from "@/lib/nrc-text";
import { readNrcSheets, type NrcSheet } from "@/lib/nrc-xlsx";
import type { NrcMaterial, NrcReport } from "@/lib/types";

export const NRC_HOME_URL = "https://nrc.uscg.mil/";

export interface NrcBuildResult {
  scanned: number;
  drills: number;
  qualified: number;
  records: NrcReport[];
}

export function nrcWorkbookUrl(year: number): string {
  const yy = String(year).slice(-2).padStart(2, "0");
  return `https://nrc.uscg.mil/FOIAFiles/CY${yy}.xlsx`;
}

export function yearFromWorkbookName(name: string): number | null {
  const match = name.match(/CY(\d{2})/i);
  if (!match) return null;
  const yy = Number(match[1]);
  if (!Number.isInteger(yy)) return null;
  return yy >= 90 ? 1900 + yy : 2000 + yy;
}

/** Turn one NRC FOIA workbook into the oil-and-gas initial notifications. */
export function buildNrcRecords(
  bytes: Uint8Array,
  options: { year?: number | null; sourceUrl?: string | null; dataAsOf?: string | null } = {},
): NrcBuildResult {
  const sheets = readNrcSheets(bytes);
  const calls = indexRows(sheets.CALLS);
  const commons = indexRows(sheets.INCIDENT_COMMONS);
  const details = indexRows(sheets.INCIDENT_DETAILS);
  const incidents = indexRows(sheets.INCIDENTS);
  const materials = indexRows(sheets.MATERIAL_INVOLVED);
  const year = options.year ?? null;
  const sourceUrl = options.sourceUrl ?? (year ? nrcWorkbookUrl(year) : NRC_HOME_URL);
  const records: NrcReport[] = [];
  let drills = 0;

  for (const [seqnos, callRows] of calls) {
    const call = callRows[0];
    if (!call) continue;
    const callType = cell(call, "CALLTYPE");
    if (isNrcDrill(callType)) {
      drills += 1;
      continue;
    }
    const common = preferRow(commons.get(seqnos) ?? [], "DESCRIPTION_OF_INCIDENT");
    const detail = mergeDetails(details.get(seqnos) ?? []);
    const incidentRows = incidents.get(seqnos) ?? [];
    const materialRows = materials.get(seqnos) ?? [];
    const fixedObjectTypes = uniqueTexts(incidentRows.map((row) => cell(row, "TYPE_OF_FIXED_OBJECT")));
    const materialList = materialRows.map(materialFromRow).filter((item) => item.name || item.chris_code || item.amount);
    const decision = evaluateNrcReport({
      callType: structuredField(callType),
      incidentType: structuredField(cell(common, "TYPE_OF_INCIDENT")),
      fixedObjectTypes,
      platformRigName: joinUnique(incidentRows.map((row) => missingField(cell(row, "PLATFORM_RIG_NAME")) ?? "")),
      ocsgNumber: joinUnique(incidentRows.map((row) => missingField(cell(row, "OCSG_NUMBER")) ?? "")),
      ocspNumber: joinUnique(incidentRows.map((row) => missingField(cell(row, "OCSP_NUMBER")) ?? "")),
      locationArea: joinUnique(incidentRows.map((row) => missingField(cell(row, "LOCATION_AREAID")) ?? "")),
      locationBlock: joinUnique(incidentRows.map((row) => missingField(cell(row, "LOCATION_BLOCKID")) ?? "")),
      materialNames: materialList.map((item) => item.name ?? ""),
    });
    if (!decision.qualifies) continue;
    const received = parseNrcClock(cell(call, "DATE_TIME_RECEIVED"));
    const description = narrativeText(cell(common, "DESCRIPTION_OF_INCIDENT"), cell(detail, "ADDITIONAL_INFO"));
    const company = structuredField(cell(call, "RESPONSIBLE_COMPANY"));
    const record: NrcReport = {
      seqnos,
      received_at: received.clock,
      received_on: received.date,
      call_type: structuredField(callType),
      responsible_company: company,
      responsible_org_type: structuredField(cell(call, "RESPONSIBLE_ORG_TYPE")),
      company_key: companyKey(company),
      incident_type: structuredField(cell(common, "TYPE_OF_INCIDENT")),
      incident_cause: structuredField(cell(common, "INCIDENT_CAUSE")),
      incident_datetime: structuredField(cell(common, "INCIDENT_DATE_TIME")),
      incident_dtg: structuredField(cell(common, "INCIDENT_DTG")),
      description,
      city: missingField(cell(common, "LOCATION_NEAREST_CITY")),
      state: missingField(cell(common, "LOCATION_STATE")),
      county: missingField(cell(common, "LOCATION_COUNTY")),
      latitude: decimalCoordinate(cell(common, "LAT_DEG"), cell(common, "LAT_MIN"), cell(common, "LAT_SEC"), cell(common, "LAT_QUAD"), "NS"),
      longitude: decimalCoordinate(cell(common, "LONG_DEG"), cell(common, "LONG_MIN"), cell(common, "LONG_SEC"), cell(common, "LONG_QUAD"), "EW"),
      potential: (cell(common, "POTENTIAL_FLAG") ?? "").trim().toUpperCase() === "Y",
      offshore: flag(cell(detail, "OFFSHORE")),
      fire_involved: flag(cell(detail, "FIRE_INVOLVED")),
      any_evacuations: flag(cell(detail, "ANY_EVACUATIONS")),
      number_evacuated: integer(cell(detail, "NUMBER_EVACUATED")),
      any_injuries: flag(cell(detail, "ANY_INJURIES")),
      number_injured: integer(cell(detail, "NUMBER_INJURED")),
      any_fatalities: flag(cell(detail, "ANY_FATALITIES")),
      number_fatalities: integer(cell(detail, "NUMBER_FATALITIES")),
      federal_agencies: structuredField(cell(detail, "FEDERAL_AGENCY_NOTIFIED")),
      pipeline_type: joinUnique(
        incidentRows
          .map((row) => cell(row, "PIPELINE_TYPE"))
          .filter((value) => value && !/^(UNKNOWN|UNK|U|N\/A|NA|NONE)$/i.test(value.trim())),
      ),
      dot_regulated: preferFlag(incidentRows.map((row) => cell(row, "DOT_REGULATED"))),
      fixed_object_types: fixedObjectTypes,
      platform_rig_name: joinUnique(incidentRows.map((row) => missingField(cell(row, "PLATFORM_RIG_NAME")) ?? "")),
      platform_letter: joinUnique(incidentRows.map((row) => missingField(cell(row, "PLATFORM_LETTER")) ?? "")),
      location_area: joinUnique(incidentRows.map((row) => missingField(cell(row, "LOCATION_AREAID")) ?? "")),
      location_block: joinUnique(incidentRows.map((row) => missingField(cell(row, "LOCATION_BLOCKID")) ?? "")),
      ocsg_number: joinUnique(incidentRows.map((row) => missingField(cell(row, "OCSG_NUMBER")) ?? "")),
      ocsp_number: joinUnique(incidentRows.map((row) => missingField(cell(row, "OCSP_NUMBER")) ?? "")),
      materials: materialList,
      match_reasons: decision.reasons,
      source_year: year,
      source_url: sourceUrl,
      data_as_of: options.dataAsOf ?? null,
      content_hash: "",
    };
    records.push(sealNrcReport(record));
  }

  records.sort((a, b) => {
    const date = (b.received_on ?? "").localeCompare(a.received_on ?? "");
    if (date !== 0) return date;
    return a.seqnos.localeCompare(b.seqnos);
  });
  return { scanned: calls.size, drills, qualified: records.length, records };
}

function indexRows(sheet: NrcSheet): Map<string, Map<string, string>[]> {
  const columns = new Map<string, number>();
  sheet.headers.forEach((header, index) => {
    if (header) columns.set(header.trim().toUpperCase(), index);
  });
  const seqIndex = columns.get("SEQNOS");
  if (seqIndex == null) throw new Error("SEQNOS column disappeared while indexing a sheet.");
  const grouped = new Map<string, Map<string, string>[]>();
  for (const row of sheet.rows) {
    const seqnos = normalizeSeqnos(row[seqIndex] ?? "");
    if (!seqnos) continue;
    const record = new Map<string, string>();
    for (const [name, index] of columns) record.set(name, (row[index] ?? "").trim());
    const list = grouped.get(seqnos);
    if (list) list.push(record);
    else grouped.set(seqnos, [record]);
  }
  return grouped;
}

function cell(row: Map<string, string> | undefined, name: string): string {
  return row?.get(name) ?? "";
}

function preferRow(rows: Map<string, string>[], textColumn: string): Map<string, string> | undefined {
  return [...rows].sort((a, b) => cell(b, textColumn).length - cell(a, textColumn).length)[0];
}

function mergeDetails(rows: Map<string, string>[]): Map<string, string> | undefined {
  if (rows.length === 0) return undefined;
  if (rows.length === 1) return rows[0];
  const merged = new Map<string, string>();
  const keys = new Set<string>();
  for (const row of rows) for (const key of row.keys()) keys.add(key);
  for (const key of keys) {
    const values = rows.map((row) => cell(row, key)).filter(Boolean);
    if (values.length === 0) continue;
    if (isFlagColumn(key)) {
      merged.set(key, preferFlag(values) ?? values[0] ?? "");
      continue;
    }
    const numeric = values.map(integer).filter((value): value is number => value != null);
    if (numeric.length === values.length && numeric.length > 0) {
      merged.set(key, String(Math.max(...numeric)));
      continue;
    }
    merged.set(key, [...values].sort((a, b) => b.length - a.length)[0] ?? "");
  }
  return merged;
}

function isFlagColumn(name: string): boolean {
  return /FLAG|INVOLVED|EVACUATION|INJUR|FATAL|OFFSHORE|SECURED|REGULATED/.test(name);
}

function materialFromRow(row: Map<string, string>): NrcMaterial {
  return {
    name: missingField(cell(row, "NAME_OF_MATERIAL")),
    chris_code: structuredField(cell(row, "CHRIS_CODE")),
    amount: missingField(cell(row, "AMOUNT_OF_MATERIAL")),
    unit: missingField(cell(row, "UNIT_OF_MEASURE")),
    reached_water: missingField(cell(row, "IF_REACHED_WATER")),
    amount_in_water: missingField(cell(row, "AMOUNT_IN_WATER")),
    amount_in_water_unit: missingField(cell(row, "UNIT_OF_MEASURE_REACH_WATER")),
  };
}

function narrativeText(description: string, additional: string): string | null {
  const body = description.trim();
  const extra = additional.trim();
  if (!body && !extra) return null;
  if (!extra || extra.toUpperCase() === body.toUpperCase()) return body || extra;
  if (!body) return extra;
  return `${body}\n\n${extra}`;
}

function joinUnique(values: string[]): string | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const text = structuredField(value);
    if (!text) continue;
    const key = text.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.length ? out.join("; ") : null;
}

function uniqueTexts(values: string[]): string[] {
  const joined = joinUnique(values);
  return joined ? joined.split("; ") : [];
}

function structuredField(value: string | null | undefined): string | null {
  return normalizeNrcStructuredField(value);
}

function missingField(value: string | null | undefined): string | null {
  return normalizeNrcMissingField(value);
}

function flag(value: string): string | null {
  const text = value.trim().toUpperCase();
  if (text === "Y" || text === "YES") return "Y";
  if (text === "N" || text === "NO") return "N";
  if (text === "U" || text === "UNK" || text === "UNKNOWN") return "U";
  return null;
}

function preferFlag(values: string[]): string | null {
  const flags = values.map(flag).filter((value): value is string => value != null);
  if (flags.includes("Y")) return "Y";
  if (flags.includes("N")) return "N";
  if (flags.includes("U")) return "U";
  return null;
}

function integer(value: string): number | null {
  if (!value || !/^-?\d+$/.test(value.trim())) return null;
  const number = Number(value.trim());
  return Number.isInteger(number) ? number : null;
}

function normalizeSeqnos(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  if (/^\d+\.0+$/.test(text)) return text.replace(/\.0+$/, "");
  if (/^\d{5,8}$/.test(text)) return text;
  if (/^\d+(\.\d+)?$/.test(text)) {
    const whole = String(Math.trunc(Number(text)));
    return /^\d{5,8}$/.test(whole) ? whole : null;
  }
  return /^\d{5,8}$/.test(text) ? text : null;
}

/** NRC publishes a wall-clock time. Keep that clock; do not shift it to UTC. */
export function parseNrcClock(value: string): { clock: string | null; date: string | null } {
  const text = value.trim();
  if (!text) return { clock: null, date: null };
  if (/^\d+(\.\d+)?$/.test(text)) {
    const serial = Number(text);
    if (serial > 20000 && serial < 80000) {
      const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000));
      const date = utc.toISOString().slice(0, 10);
      const time = utc.toISOString().slice(11, 19);
      const fraction = serial % 1;
      return fraction > 0 ? { clock: `${date}T${time}`, date } : { clock: `${date}T00:00:00`, date };
    }
  }
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (iso) {
    const date = `${iso[1]}-${iso[2]}-${iso[3]}`;
    const clock = iso[4] ? `${date}T${iso[4]}:${iso[5]}:${iso[6] ?? "00"}` : `${date}T00:00:00`;
    return { clock, date };
  }
  const us = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i);
  if (us) {
    let hour = Number(us[4] ?? "0");
    const ampm = (us[7] ?? "").toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
    const date = `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
    const clock = `${date}T${String(hour).padStart(2, "0")}:${us[5] ?? "00"}:${us[6] ?? "00"}`;
    return { clock, date };
  }
  return { clock: null, date: null };
}

function decimalCoordinate(deg: string, min: string, sec: string, quad: string, axis: "NS" | "EW"): number | null {
  if (!deg.trim() && !min.trim() && !sec.trim()) return null;
  const degrees = numberOrZero(deg);
  const minutes = numberOrZero(min);
  const seconds = numberOrZero(sec);
  if (degrees == null || minutes == null || seconds == null) return null;
  if (degrees === 0 && minutes === 0 && seconds === 0) return null;
  let value = Math.abs(degrees) + Math.abs(minutes) / 60 + Math.abs(seconds) / 3600;
  const hemisphere = quad.trim().toUpperCase();
  if (axis === "NS") {
    if (hemisphere === "S") value = -value;
    else if (hemisphere === "N") value = Math.abs(value);
    else if (degrees < 0) value = -value;
    else return null;
  } else if (hemisphere === "W") value = -value;
  else if (hemisphere === "E") value = Math.abs(value);
  else if (degrees < 0) value = -value;
  else return null;
  return Math.round(value * 1e6) / 1e6;
}

function numberOrZero(value: string): number | null {
  if (!value.trim()) return 0;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
