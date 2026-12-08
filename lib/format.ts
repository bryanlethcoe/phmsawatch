export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const iso = value.length >= 10 ? value.slice(0, 10) : value;
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatMoney(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCompactMoney(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const units: [number, string][] = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index]?.[0] ?? 1;
    const suffix = units[index]?.[1] ?? "";
    if (abs < unit) continue;
    const scaled = Math.round((abs / unit) * 10) / 10;
    if (scaled >= 1000 && index > 0) {
      const larger = units[index - 1]?.[0] ?? unit;
      const largerSuffix = units[index - 1]?.[1] ?? suffix;
      const rolled = Math.round((abs / larger) * 10) / 10;
      return `${sign}$${rolled.toFixed(1)}${largerSuffix}`;
    }
    return `${sign}$${scaled.toFixed(1)}${suffix}`;
  }
  return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function recordTypeLabel(recordType: string): string {
  if (recordType === "incident") return "PHMSA incident";
  if (recordType === "nrc") return "NRC initial notification";
  return "PHMSA enforcement";
}

export function isHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function clip(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? trimmed.slice(0, max) : trimmed;
}
