"use client";

import { useState } from "react";
import { scrollCatalogCount } from "@/lib/catalog-scroll";

/**
 * Keep client catalog pagination on page 1 whenever the active filter values change,
 * and scroll the result count into view when stepping pages.
 */
export function useCatalogPage(
  filterValues: readonly string[],
  countId: string,
): {
  page: number;
  resetPage: () => void;
  showPage: (next: number) => void;
} {
  const filterKey = filterValues.join("\0");
  const [page, setPage] = useState(1);
  const [pageFilterKey, setPageFilterKey] = useState(filterKey);
  if (pageFilterKey !== filterKey) {
    setPageFilterKey(filterKey);
    setPage(1);
  }
  const requestedPage = pageFilterKey === filterKey ? page : 1;

  function resetPage() {
    setPage(1);
  }

  function showPage(next: number) {
    setPage(next);
    scrollCatalogCount(countId);
  }

  return { page: requestedPage, resetPage, showPage };
}
