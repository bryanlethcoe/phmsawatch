"use client";

import { useState, type FormEvent } from "react";

export function SponsorForm() {
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (String(data.get("fax") ?? "")) return;
    setStatus("loading");
    setMessage("");
    try {
      const response = await fetch("/api/sponsor-inquiry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          company: data.get("company"),
          website: data.get("website"),
          message: data.get("message"),
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string; emailed?: boolean } | null;
      if (!response.ok) {
        setStatus("error");
        setMessage(body?.error ?? "Could not save that inquiry.");
        return;
      }
      setStatus("success");
      setMessage(
        body?.emailed
          ? "Inquiry received. A note is on its way to the publisher."
          : "Inquiry received. The publisher will follow up from the saved note.",
      );
      form.reset();
    } catch {
      setStatus("error");
      setMessage("Could not reach the inquiry service.");
    }
  }

  if (status === "success") {
    return (
      <p className="success" role="status">
        {message}
      </p>
    );
  }

  return (
    <form className="stack" onSubmit={onSubmit}>
      <div className="form-grid two">
        <label className="field-label">
          Name
          <input className="field" name="name" required autoComplete="name" maxLength={200} />
        </label>
        <label className="field-label">
          Email
          <input className="field" name="email" type="email" required autoComplete="email" maxLength={254} />
        </label>
        <label className="field-label">
          Company
          <input className="field" name="company" autoComplete="organization" maxLength={200} />
        </label>
        <label className="field-label">
          Website
          <input className="field" name="website" type="url" inputMode="url" maxLength={500} />
        </label>
      </div>
      <label className="field-label">
        Message
        <textarea className="textarea" name="message" required minLength={10} maxLength={5000} />
      </label>
      <p className="honeypot">
        <label>
          Fax
          <input name="fax" tabIndex={-1} autoComplete="off" />
        </label>
      </p>
      <button className="button" type="submit" disabled={status === "loading"}>
        {status === "loading" ? "Sending…" : "Get in touch"}
      </button>
      {status === "error" ? (
        <p className="error" role="alert">
          {message}
        </p>
      ) : null}
    </form>
  );
}
