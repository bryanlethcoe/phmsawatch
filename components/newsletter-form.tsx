"use client";

import { useId, useState, type FormEvent } from "react";
import { browserStore, markNewsletterSubscribed } from "@/lib/timed-signup";

export function NewsletterForm({
  compact = false,
  inline = false,
  onSuccess,
}: {
  compact?: boolean;
  inline?: boolean;
  onSuccess?: () => void;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (String(data.get("company_url") ?? "")) return;
    setStatus("loading");
    setMessage("");
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; already?: boolean } | null;
      if (!response.ok) {
        setStatus("error");
        setMessage(body?.error ?? "Could not save that signup.");
        return;
      }
      setStatus("success");
      setMessage(body?.already ? "You’re already on the Tuesday & Friday list." : "You’re on the Tuesday & Friday list.");
      setEmail("");
      markNewsletterSubscribed(browserStore());
      onSuccess?.();
    } catch {
      setStatus("error");
      setMessage("Could not reach the signup service.");
    }
  }

  return (
    <form className="stack" onSubmit={onSubmit} noValidate>
      <div className={compact || inline ? "search-primary" : "stack"}>
        {inline ? (
          <div>
            <label className="sr-only" htmlFor={`${id}-email`}>
              Email
            </label>
            <input
              id={`${id}-email`}
              className="field"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
            />
          </div>
        ) : (
          <label className="field-label" htmlFor={`${id}-email`}>
            Email
            <input
              id={`${id}-email`}
              className="field"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
            />
          </label>
        )}
        <button className="button" type="submit" disabled={status === "loading"}>
          {status === "loading" ? "Saving…" : "Get the Tue & Fri digest"}
        </button>
      </div>
      <p className="honeypot">
        <label>
          Company URL
          <input name="company_url" tabIndex={-1} autoComplete="off" />
        </label>
      </p>
      {status === "success" ? (
        <p className="success" role="status">
          {message}
        </p>
      ) : null}
      {status === "error" ? (
        <p className="error" role="alert">
          {message}
        </p>
      ) : null}
      {!compact ? (
        <p className="note">Two short emails a week, Tuesday and Friday. Five filings, one line each, plus a sponsored line. No account required.</p>
      ) : null}
    </form>
  );
}
