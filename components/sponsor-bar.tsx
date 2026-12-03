"use client";

import { useSyncExternalStore } from "react";
import { sponsorFallback } from "@/lib/site";
import type { SponsorWeek } from "@/lib/types";

const CHANGE = "phmsa-sponsor-change";

function subscribe(onStoreChange: () => void) {
  window.addEventListener(CHANGE, onStoreChange);
  return () => window.removeEventListener(CHANGE, onStoreChange);
}

function dismissed(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function SponsorBar({ sponsor }: { sponsor: SponsorWeek | null }) {
  const slug = sponsor?.sponsor_slug ?? "fallback";
  const storageKey = `phmsa-sponsor-dismissed:${slug}`;
  const hidden = useSyncExternalStore(subscribe, () => dismissed(storageKey), () => false);

  if (hidden) return null;

  const href = sponsor ? `/go/${encodeURIComponent(sponsor.sponsor_slug)}` : "/sponsor";
  const label = sponsor
    ? `Sponsored by ${sponsor.sponsor_name}${sponsor.tagline ? ` — ${sponsor.tagline}` : ""}`
    : sponsorFallback;

  return (
    <div className="sponsor-bar">
      <div className="wrap sponsor-bar-inner">
        <a href={href}>{label}</a>
        <button
          type="button"
          className="sponsor-dismiss"
          aria-label="Dismiss sponsor message"
          onClick={() => {
            try {
              sessionStorage.setItem(storageKey, "1");
            } catch {
              /* private mode */
            }
            window.dispatchEvent(new Event(CHANGE));
          }}
        >
          ×
        </button>
      </div>
    </div>
  );
}
