"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

export function PageviewBeacon() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const last = useRef<string | null>(null);
  const search = searchParams.toString();

  useEffect(() => {
    const path = search ? `${pathname}?${search}` : pathname;
    if (!path.startsWith("/") || path.startsWith("/api") || path.startsWith("/go/")) return;
    if (last.current === path) return;
    last.current = path;
    const body = JSON.stringify({
      path: path.slice(0, 500),
      referrer: document.referrer || null,
    });
    fetch("/api/pageview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  }, [pathname, search]);

  return null;
}
