import { companyKey } from "@/lib/company-name";
import { collapseWhitespace, decodeHtmlEntities, stripZeroWidth } from "@/lib/text-normalize";
import type { NrcMaterial, NrcReport } from "@/lib/types";

/**
 * Clean one NRC structured field. Decodes HTML entities, strips zero-width
 * characters, collapses repeated spaces, and drops trailing backticks or
 * backslashes plus stray leading or trailing commas and semicolons.
 * Internal quotes and the CHRIS code `NAN` stay. Narratives are not passed here.
 */
export function normalizeNrcStructuredField(value: string | null | undefined): string | null {
  if (value == null) return null;
  let text = collapseWhitespace(stripZeroWidth(decodeHtmlEntities(value)));
  let previous = "";
  while (text !== previous) {
    previous = text;
    text = text.replace(/[`\\]+$/g, "");
    text = text.replace(/^[,;]+/, "").replace(/[,;]+$/, "");
    text = collapseWhitespace(text);
  }
  return text.length ? text : null;
}

const NRC_MISSING_PLACEHOLDER = /^(N\/A|NA|NONE)$/i;

/**
 * Location, platform, and material placeholders become null.
 * `UNKNOWN` stays. CHRIS `NAN` is not a placeholder.
 */
export function normalizeNrcMissingField(value: string | null | undefined): string | null {
  const clean = normalizeNrcStructuredField(value);
  if (!clean || NRC_MISSING_PLACEHOLDER.test(clean)) return null;
  return clean;
}

export function normalizeNrcMaterial(material: NrcMaterial): NrcMaterial {
  return {
    name: normalizeNrcMissingField(material.name),
    chris_code: normalizeNrcStructuredField(material.chris_code),
    amount: normalizeNrcMissingField(material.amount),
    unit: normalizeNrcMissingField(material.unit),
    reached_water: normalizeNrcMissingField(material.reached_water),
    amount_in_water: normalizeNrcMissingField(material.amount_in_water),
    amount_in_water_unit: normalizeNrcMissingField(material.amount_in_water_unit),
  };
}

/** Clean structured NRC fields and rebuild `company_key` from the cleaned company name. */
export function normalizeNrcStructuredRecord(record: NrcReport): NrcReport {
  const company = normalizeNrcStructuredField(record.responsible_company);
  return {
    ...record,
    call_type: normalizeNrcStructuredField(record.call_type),
    responsible_company: company,
    responsible_org_type: normalizeNrcStructuredField(record.responsible_org_type),
    company_key: companyKey(company),
    incident_type: normalizeNrcStructuredField(record.incident_type),
    incident_cause: normalizeNrcStructuredField(record.incident_cause),
    incident_datetime: normalizeNrcStructuredField(record.incident_datetime),
    incident_dtg: normalizeNrcStructuredField(record.incident_dtg),
    city: normalizeNrcMissingField(record.city),
    state: normalizeNrcMissingField(record.state),
    county: normalizeNrcMissingField(record.county),
    federal_agencies: normalizeNrcStructuredField(record.federal_agencies),
    pipeline_type: normalizeNrcStructuredField(record.pipeline_type),
    offshore: normalizeNrcStructuredField(record.offshore),
    fire_involved: normalizeNrcStructuredField(record.fire_involved),
    any_evacuations: normalizeNrcStructuredField(record.any_evacuations),
    any_injuries: normalizeNrcStructuredField(record.any_injuries),
    any_fatalities: normalizeNrcStructuredField(record.any_fatalities),
    dot_regulated: normalizeNrcStructuredField(record.dot_regulated),
    fixed_object_types: record.fixed_object_types
      .map((item) => normalizeNrcStructuredField(item))
      .filter((item): item is string => Boolean(item)),
    platform_rig_name: normalizeNrcMissingField(record.platform_rig_name),
    platform_letter: normalizeNrcMissingField(record.platform_letter),
    location_area: normalizeNrcMissingField(record.location_area),
    location_block: normalizeNrcMissingField(record.location_block),
    ocsg_number: normalizeNrcMissingField(record.ocsg_number),
    ocsp_number: normalizeNrcMissingField(record.ocsp_number),
    materials: record.materials.map(normalizeNrcMaterial),
  };
}
