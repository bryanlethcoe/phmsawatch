/** PHMSA enforcement-export names for the WMS activity id. Absent means this import omitted it. */
const WMS_KEYS = ["wms_activity_id", "WMS_Activity_ID", "WMS_ACTIVITY_ID", "Activity_ID", "activity_id"] as const;

const WMS_PATTERN = /^\d{2}-\d{5,6}$/;

export function wmsActivityId(input: object): string | null | undefined {
  const record = input as Record<string, unknown>;
  const key = WMS_KEYS.find((name) => name in record);
  if (!key) return undefined;
  const raw = record[key];
  if (raw == null || raw === "") return null;
  const text = String(raw).trim();
  return WMS_PATTERN.test(text) ? text : null;
}

/** Activity ids printed in a FOIA file name, such as 22-245663. */
export function wmsIdsInText(value: string): string[] {
  return [...new Set(value.match(/\b\d{2}-\d{5,6}\b/g) ?? [])];
}
