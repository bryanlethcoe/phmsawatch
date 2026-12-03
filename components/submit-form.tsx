"use client";

import { useState, type FormEvent } from "react";
import { SYSTEM_TYPES } from "@/lib/types";

const KINDS = [
  { value: "missed_filing", label: "Missed filing" },
  { value: "correction", label: "Correction" },
  { value: "context", label: "Public context note" },
] as const;

export function SubmitForm() {
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (String(data.get("fax") ?? "")) return;
    const payload = Object.fromEntries(data.entries());
    delete payload.fax;
    setStatus("loading");
    setMessage("");
    try {
      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setStatus("error");
        setMessage(body?.error ?? "Could not save that submission.");
        return;
      }
      setStatus("success");
      setMessage("Received. It sits in the review queue until an editor approves it.");
      form.reset();
    } catch {
      setStatus("error");
      setMessage("Could not reach the submission service.");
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
      <label className="field-label">
        What are you sending?
        <select className="select" name="kind" defaultValue="missed_filing" required>
          {KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
      </label>
      <div className="form-grid two">
        <label className="field-label">
          Your name
          <input className="field" name="submitter_name" autoComplete="name" maxLength={200} />
        </label>
        <label className="field-label">
          Email
          <input className="field" name="submitter_email" type="email" autoComplete="email" maxLength={254} />
        </label>
        <label className="field-label">
          Operator
          <input className="field" name="operator_name" maxLength={300} />
        </label>
        <label className="field-label">
          OpID
          <input className="field" name="opid" inputMode="numeric" maxLength={20} />
        </label>
        <label className="field-label">
          Case or report number
          <input className="field" name="case_or_report_id" maxLength={80} />
        </label>
        <label className="field-label">
          Record type
          <select className="select" name="record_type" defaultValue="">
            <option value="">Not specified</option>
            <option value="enforcement">Enforcement</option>
            <option value="incident">Incident</option>
          </select>
        </label>
        <label className="field-label">
          System type
          <select className="select" name="system_type" defaultValue="">
            <option value="">Not specified</option>
            {SYSTEM_TYPES.map((system) => (
              <option key={system} value={system}>
                {system}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          State
          <input className="field" name="state" maxLength={40} />
        </label>
        <label className="field-label">
          Date
          <input className="field" name="event_date" type="date" />
        </label>
        <label className="field-label">
          Official source URL
          <input className="field" name="source_url" type="url" inputMode="url" maxLength={500} />
        </label>
      </div>
      <label className="field-label">
        Title
        <input className="field" name="title" maxLength={300} />
      </label>
      <label className="field-label">
        Note
        <textarea className="textarea" name="note" required minLength={10} maxLength={8000} />
      </label>
      <p className="honeypot">
        <label>
          Fax
          <input name="fax" tabIndex={-1} autoComplete="off" />
        </label>
      </p>
      <button className="button" type="submit" disabled={status === "loading"}>
        {status === "loading" ? "Sending…" : "Submit for review"}
      </button>
      {status === "error" ? (
        <p className="error" role="alert">
          {message}
        </p>
      ) : null}
    </form>
  );
}
