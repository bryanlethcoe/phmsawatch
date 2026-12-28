"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { NewsletterForm } from "@/components/newsletter-form";
import {
  browserStore,
  fallbackFrequentSignupPages,
  isFrequentSignupPages,
  markPopupDismissed,
  nextVisibleElapsedMs,
  popupSuppressed,
  readCachedFrequentSignupPages,
  shouldShowTimedSignupPopup,
  timedSignupReady,
  TIMED_SIGNUP_DELAY_MS,
  writeCachedFrequentSignupPages,
  type FrequentSignupPages,
} from "@/lib/timed-signup";

const TICK_MS = 250;

function interactingWithInlineSignup(): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return false;
  return Boolean(active.closest(".newsletter-prompt, .newsletter-page-form"));
}

async function loadFrequentPages(): Promise<FrequentSignupPages> {
  const store = browserStore();
  const cached = readCachedFrequentSignupPages(store);
  if (cached) return cached;
  try {
    const response = await fetch("/api/frequent-signup-pages", { headers: { accept: "application/json" } });
    const body = (await response.json().catch(() => null)) as unknown;
    if (response.ok && isFrequentSignupPages(body)) {
      writeCachedFrequentSignupPages(store, body);
      return body;
    }
  } catch {
    /* use the high-intent fallback */
  }
  return fallbackFrequentSignupPages();
}

export function TimedSignupPopupGate() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [frequent, setFrequent] = useState<FrequentSignupPages | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadFrequentPages().then((pages) => {
      if (!cancelled) setFrequent(pages);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const searchSuffix = search ? `?${search}` : "";
  const showTimedSignupPopup = Boolean(frequent && shouldShowTimedSignupPopup(pathname, searchSuffix, frequent));
  return <TimedSignupPopup key={`${pathname}?${search}`} showTimedSignupPopup={showTimedSignupPopup} />;
}

export function TimedSignupPopup({ showTimedSignupPopup }: { showTimedSignupPopup: boolean }) {
  const titleId = useId();
  const copyId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!showTimedSignupPopup || gone) return;
    if (popupSuppressed(browserStore())) return;

    let elapsed = 0;
    let last = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const delta = now - last;
      last = now;
      elapsed = nextVisibleElapsedMs(elapsed, delta, document.visibilityState === "visible");
      if (!timedSignupReady(elapsed, TIMED_SIGNUP_DELAY_MS)) return;
      if (interactingWithInlineSignup()) return;
      if (popupSuppressed(browserStore())) {
        window.clearInterval(timer);
        return;
      }
      setOpen(true);
      window.clearInterval(timer);
    }, TICK_MS);

    return () => window.clearInterval(timer);
  }, [showTimedSignupPopup, gone]);

  useEffect(() => {
    if (!open) return;
    const email = cardRef.current?.querySelector<HTMLInputElement>('input[type="email"]');
    email?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      markPopupDismissed(browserStore());
      setOpen(false);
      setGone(true);
    }

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function dismiss() {
    markPopupDismissed(browserStore());
    setOpen(false);
    setGone(true);
  }

  function subscribed() {
    setOpen(false);
    setGone(true);
  }

  if (!showTimedSignupPopup || !open || popupSuppressed(browserStore())) return null;

  return (
    <div className="timed-signup" role="dialog" aria-labelledby={titleId} aria-describedby={copyId}>
      <div className="timed-signup-card" ref={cardRef}>
        <button
          type="button"
          className="timed-signup-close"
          aria-label="Close digest signup"
          onClick={dismiss}
        >
          ×
        </button>
        <p className="kicker">Newsletter</p>
        <h2 id={titleId} className="timed-signup-title">
          Tuesday & Friday digest
        </h2>
        <p id={copyId} className="timed-signup-copy">
          Five PHMSA enforcement and incident filings, twice a week. One line each.
        </p>
        <NewsletterForm compact inline onSuccess={subscribed} />
        <button type="button" className="timed-signup-decline" onClick={dismiss}>
          No thanks
        </button>
      </div>
    </div>
  );
}
