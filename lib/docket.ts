import { PAGE_SIZE, slicePage } from "@/lib/paging";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

export type DocketRecord = PhmsaRecord | NrcReport;

export interface DatedDocketItem {
  date: string;
  id: string;
  record: DocketRecord;
}

/** Newest date first. A missing date sorts last. Same date breaks ties by id. */
export function compareDated(a: DatedDocketItem, b: DatedDocketItem): number {
  if (a.date !== b.date) {
    if (!a.date) return 1;
    if (!b.date) return -1;
    return a.date < b.date ? 1 : -1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Page through two date-sorted sources.
 * Each list must already be that source's newest `offset + limit` rows.
 */
export function mergeDocketPage(
  phmsa: DatedDocketItem[],
  nrc: DatedDocketItem[],
  offset: number,
  limit: number,
): DatedDocketItem[] {
  return [...phmsa, ...nrc].sort(compareDated).slice(offset, offset + limit);
}

export function pageDated(items: DatedDocketItem[], page: number): { items: DatedDocketItem[]; page: number; total: number } {
  const sorted = [...items].sort(compareDated);
  return slicePage(sorted, page, PAGE_SIZE);
}
