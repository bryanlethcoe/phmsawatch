import { companyKey } from "@/lib/company-name";
import { evaluateNrcReport } from "@/lib/nrc-filter";
import { nrcContentHash } from "@/lib/nrc-hash";
import { redactNarrative } from "@/lib/redact";
import type { NrcMaterial, NrcReport } from "@/lib/types";

const SEQNOS = /^\d{5,8}$/;

/** Accept a flattened NRC JSON object and keep it only when it is in the oil-and-gas subset. */
export function normalizeNrcRecord(input: unknown): NrcReport | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const seqnos = text(raw.seqnos);
  if (!seqnos || !SEQNOS.test(seqnos)) return null;
  const materials = materialsFrom(raw.materials);
  const fixed = stringList(raw.fixed_object_types);
  const decision = evaluateNrcReport({
    callType: text(raw.call_type),
    incidentType: text(raw.incident_type),
    fixedObjectTypes: fixed,
    platformRigName: text(raw.platform_rig_name),
    ocsgNumber: text(raw.ocsg_number),
    ocspNumber: text(raw.ocsp_number),
    locationArea: text(raw.location_area),
    locationBlock: text(raw.location_block),
    materialNames: materials.map((item) => item.name ?? ""),
  });
  if (!decision.qualifies) return null;
  const company = clip(text(raw.responsible_company), 300);
  const receivedOn = dateOnly(text(raw.received_on)) ?? dateOnly(text(raw.received_at));
  const description = redactNarrative(combineNarrative(text(raw.description), text(raw.additional_info) ?? text(raw.ADDITIONAL_INFO)));
  const record: NrcReport = {
    seqnos,
    received_at: clip(text(raw.received_at), 40),
    received_on: receivedOn,
    call_type: clip(text(raw.call_type), 20),
    responsible_company: company,
    responsible_org_type: clip(text(raw.responsible_org_type), 80),
    company_key: companyKey(company),
    incident_type: clip(text(raw.incident_type), 80),
    incident_cause: clip(text(raw.incident_cause), 80),
    incident_datetime: clip(text(raw.incident_datetime), 80),
    incident_dtg: clip(text(raw.incident_dtg), 40),
    description,
    city: clip(redactNarrative(text(raw.city)), 120),
    state: clip(text(raw.state), 40),
    county: clip(redactNarrative(text(raw.county)), 80),
    latitude: coordinate(raw.latitude),
    longitude: coordinate(raw.longitude),
    potential: raw.potential === true || text(raw.potential)?.toUpperCase() === "Y" || text(raw.potential) === "true",
    offshore: flag(raw.offshore),
    fire_involved: flag(raw.fire_involved),
    any_evacuations: flag(raw.any_evacuations),
    number_evacuated: integer(raw.number_evacuated),
    any_injuries: flag(raw.any_injuries),
    number_injured: integer(raw.number_injured),
    any_fatalities: flag(raw.any_fatalities),
    number_fatalities: integer(raw.number_fatalities),
    federal_agencies: redactNarrative(text(raw.federal_agencies)),
    pipeline_type: clip(text(raw.pipeline_type), 200),
    dot_regulated: flag(raw.dot_regulated),
    fixed_object_types: fixed.slice(0, 20),
    platform_rig_name: clip(text(raw.platform_rig_name), 300),
    platform_letter: clip(text(raw.platform_letter), 40),
    location_area: clip(redactNarrative(text(raw.location_area)), 200),
    location_block: clip(text(raw.location_block), 80),
    ocsg_number: clip(text(raw.ocsg_number), 80),
    ocsp_number: clip(text(raw.ocsp_number), 80),
    materials: materials.slice(0, 40),
    match_reasons: decision.reasons,
    source_year: year(raw.source_year),
    source_url: clip(text(raw.source_url), 300),
    data_as_of: clip(text(raw.data_as_of), 120),
    content_hash: "",
  };
  record.content_hash = nrcContentHash(record);
  return record;
}

function combineNarrative(description: string | null, additional: string | null): string | null {
  const body = description?.trim() ?? "";
  const extra = additional?.trim() ?? "";
  if (!body && !extra) return null;
  if (!extra || extra.toUpperCase() === body.toUpperCase()) return body || extra;
  if (!body) return extra;
  return `${body}\n\n${extra}`;
}

function text(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function clip(value: string | null, max: number): string | null {
  if (!value) return null;
  return value.length > max ? value.slice(0, max) : value;
}

function dateOnly(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

function coordinate(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : null;
  if (number == null || !Number.isFinite(number) || Math.abs(number) > 180) return null;
  return number;
}

function integer(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

function year(value: unknown): number | null {
  const number = integer(value);
  if (number == null || number < 1990 || number > 2100) return null;
  return number;
}

function flag(value: unknown): string | null {
  const textValue = text(value)?.toUpperCase();
  if (!textValue) return null;
  if (textValue === "Y" || textValue === "YES" || textValue === "TRUE") return "Y";
  if (textValue === "N" || textValue === "NO" || textValue === "FALSE") return "N";
  if (textValue === "U" || textValue === "UNK" || textValue === "UNKNOWN") return "U";
  return null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const entry = text(item);
    if (entry) out.push(entry);
  }
  return out;
}

function materialsFrom(value: unknown): NrcMaterial[] {
  if (!Array.isArray(value)) return [];
  const materials: NrcMaterial[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    const material: NrcMaterial = {
      name: clip(text(row.name), 300),
      chris_code: clip(text(row.chris_code), 20),
      amount: clip(text(row.amount), 40),
      unit: clip(text(row.unit), 40),
      reached_water: clip(text(row.reached_water), 20),
      amount_in_water: clip(text(row.amount_in_water), 40),
      amount_in_water_unit: clip(text(row.amount_in_water_unit), 40),
    };
    if (material.name || material.chris_code || material.amount) materials.push(material);
  }
  return materials;
}
