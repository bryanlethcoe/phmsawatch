export const PAGE_SIZE = 50;

export function parsePage(params: URLSearchParams | Record<string, string | string[] | undefined>): number {
  let raw = "";
  if (params instanceof URLSearchParams) {
    raw = params.get("page") ?? "";
  } else {
    const value = params.page;
    raw = Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
  }
  const page = Number(String(raw).trim());
  if (!Number.isInteger(page) || page < 1) return 1;
  return Math.min(page, 100_000);
}

export function pageHref(pathname: string, query: Record<string, string | undefined>, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function slicePage<T>(items: T[], page: number, pageSize = PAGE_SIZE): { items: T[]; page: number; total: number } {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safe = total === 0 ? 1 : Math.min(Math.max(1, page), pageCount);
  const start = (safe - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page: safe, total };
}
