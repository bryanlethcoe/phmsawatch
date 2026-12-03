"use client";

import { useEffect } from "react";
import { hasActiveFilters } from "@/lib/records";
import type { SearchFilters } from "@/lib/types";

export function SearchMissLogger({ filters, resultCount }: { filters: SearchFilters; resultCount: number }) {
  const serialized = JSON.stringify(filters);

  useEffect(() => {
    if (resultCount !== 0 || !hasActiveFilters(filters)) return;
    const key = `phmsa-miss:${serialized}`;
    let already = false;
    try {
      already = sessionStorage.getItem(key) === "1";
    } catch {
      already = false;
    }
    if (already) return;

    const handle = window.setTimeout(() => {
      try {
        sessionStorage.setItem(key, "1");
      } catch {
        /* ignore */
      }
      fetch("/api/search-miss", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: filters.q, filters }),
      }).catch(() => {});
    }, 600);

    return () => window.clearTimeout(handle);
  }, [filters, resultCount, serialized]);

  return null;
}
