import { escapeHtml, formatDate, recordTypeLabel } from "@/lib/format";
import { NRC_DISCLAIMER, nrcHref, nrcTitle } from "@/lib/nrc-display";
import { recordHref } from "@/lib/records";
import { absoluteUrl, contactEmail, sponsorEmail } from "@/lib/site";
import type { NrcReport, PhmsaRecord } from "@/lib/types";

export interface DigestPick {
  title: string;
  href: string;
  kicker?: string;
}

export interface DigestSponsor {
  name: string;
  slug: string;
}

export interface WeeklyDigestInput {
  picks: DigestPick[];
  nrcPicks?: DigestPick[];
  sponsor?: DigestSponsor | null;
  issueDate?: string;
  siteUrl?: string;
}

export interface WeeklyDigest {
  subject: string;
  html: string;
  text: string;
}

function issueLabel(issueDate?: string): string {
  if (!issueDate) {
    return new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date());
  }
  return formatDate(issueDate);
}

/**
 * Five-pick Tuesday and Friday digest, ready to send as a Resend broadcast.
 * Each pick is a single linked line back to phmsawatch.com, followed by a Sponsored by line.
 */
export function buildWeeklyDigest(input: WeeklyDigestInput): WeeklyDigest {
  const picks = input.picks.slice(0, 5);
  const nrcPicks = (input.nrcPicks ?? []).slice(0, 5);
  const dateLabel = issueLabel(input.issueDate);
  const subject = `PHMSA Watch — Tuesday & Friday digest · ${dateLabel}`;
  const home = input.siteUrl ? input.siteUrl.replace(/\/$/, "") : absoluteUrl("/");
  const titleHref = "https://phmsawatch.com";
  const sponsorHref = input.sponsor
    ? `${home}/go/${encodeURIComponent(input.sponsor.slug)}`
    : `${home}/sponsor`;
  const sponsorName = input.sponsor?.name ?? "open — sponsor the next digest";

  const textLines = [
    `PHMSA Watch ${titleHref}`,
    dateLabel,
    ``,
    `Five filings worth a look.`,
    ``,
    ...picks.map((pick, index) => {
      const kicker = pick.kicker ? `${pick.kicker} — ` : "";
      return `${index + 1}. ${kicker}${pick.title}\n   ${pick.href}`;
    }),
    ``,
    `Unverified NRC initial notifications`,
    NRC_DISCLAIMER,
    ``,
    ...(nrcPicks.length > 0
      ? nrcPicks.map((pick, index) => `${index + 1}. ${pick.kicker ? `${pick.kicker} — ` : ""}${pick.title}\n   ${pick.href}`)
      : [`No new NRC oil and gas notifications in the past week.`]),
    ``,
    `Sponsored by ${input.sponsor?.name ?? "—"}: ${sponsorHref}`,
    `Sponsor the digest: ${sponsorEmail}`,
    `Questions: ${contactEmail}`,
    ``,
    `All filings: ${home}`,
    `Independent public-data tracker — not affiliated with PHMSA or the U.S. Department of Transportation.`,
    `Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}`,
  ];

  const pickRows = picks
    .map((pick) => {
      const kicker = pick.kicker
        ? `<span style="color:#5c564c;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">${escapeHtml(pick.kicker)}</span><br/>`
        : "";
      return `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #e4dccf;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.4;color:#1a1714;">
          ${kicker}
          <a href="${escapeHtml(pick.href)}" style="color:#123f48;text-decoration:underline;">${escapeHtml(pick.title)}</a>
        </td>
      </tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f3eee4;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3eee4;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#faf7f1;border:1px solid #d9d0c3;">
            <tr>
              <td style="background:#13241c;color:#f6f1e7;padding:18px 24px;font-family:Georgia,'Times New Roman',serif;">
                <div style="font-size:12px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.8;">Tuesday &amp; Friday digest</div>
                <div style="font-size:28px;line-height:1.1;margin-top:4px;"><a href="${titleHref}" style="color:#f6f1e7;text-decoration:none;font-size:28px;line-height:1.1;">PHMSA Watch</a></div>
                <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;margin-top:6px;">${escapeHtml(dateLabel)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 24px 4px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#3d3832;">
                Five filings worth a look — enforcement orders and incident reports, one line each.
              </td>
            </tr>
            <tr>
              <td style="padding:4px 24px 8px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${pickRows}</table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px 4px;font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#6d5428;">
                Unverified NRC initial notifications
              </td>
            </tr>
            <tr>
              <td style="padding:4px 24px 8px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.45;color:#3d3832;">
                ${escapeHtml(NRC_DISCLAIMER)}
              </td>
            </tr>
            <tr>
              <td style="padding:0 24px 8px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${nrcRows(nrcPicks)}</table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px 8px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1a1714;">
                Sponsored by <a href="${escapeHtml(sponsorHref)}" style="color:#7a3016;font-weight:700;text-decoration:underline;">${escapeHtml(sponsorName)}</a><br/>
                <a href="mailto:${escapeHtml(sponsorEmail)}" style="color:#7a3016;">${escapeHtml(sponsorEmail)}</a>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 24px 22px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#5c564c;">
                <a href="${escapeHtml(home)}" style="color:#123f48;">Browse every filing</a><br/>
                Questions: <a href="mailto:${escapeHtml(contactEmail)}" style="color:#123f48;">${escapeHtml(contactEmail)}</a><br/>
                Independent public-data tracker — not affiliated with PHMSA or the U.S. Department of Transportation.<br/>
                <a href="{{{RESEND_UNSUBSCRIBE_URL}}}" style="color:#5c564c;text-decoration:underline;">Unsubscribe</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text: textLines.join("\n") };
}

function nrcRows(picks: DigestPick[]): string {
  if (picks.length === 0) {
    return `<tr><td style="padding:8px 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.4;color:#3d3832;">No new NRC oil and gas notifications in the past week.</td></tr>`;
  }
  return picks
    .map((pick) => {
      const kicker = pick.kicker
        ? `<span style="color:#5c564c;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">${escapeHtml(pick.kicker)}</span><br/>`
        : "";
      return `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #e4dccf;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.4;color:#1a1714;">
          ${kicker}
          <a href="${escapeHtml(pick.href)}" style="color:#123f48;text-decoration:underline;">${escapeHtml(pick.title)}</a>
        </td>
      </tr>`;
    })
    .join("");
}

/** Prefer a mix of recent enforcement orders and incident filings, capped at five. */
export function selectDigestPicks(records: PhmsaRecord[], origin?: string): DigestPick[] {
  const sorted = [...records].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const chosen: PhmsaRecord[] = [];
  const take = (type: PhmsaRecord["record_type"], limit: number) => {
    for (const record of sorted) {
      if (chosen.filter((item) => item.record_type === type).length >= limit) break;
      if (record.record_type === type && !chosen.includes(record)) chosen.push(record);
    }
  };
  take("enforcement", 3);
  take("incident", 2);
  for (const record of sorted) {
    if (chosen.length >= 5) break;
    if (!chosen.includes(record)) chosen.push(record);
  }
  chosen.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const base = origin ? origin.replace(/\/$/, "") : absoluteUrl("/").replace(/\/$/, "");
  return chosen.slice(0, 5).map((record) => ({
    title: record.title,
    href: `${base}${recordHref(record)}`,
    kicker: recordTypeLabel(record.record_type),
  }));
}

/** Newest oil-and-gas NRC notifications from the past week, labeled as unverified initial reports. */
export function selectNrcDigestPicks(records: NrcReport[], origin?: string): DigestPick[] {
  const base = origin ? origin.replace(/\/$/, "") : absoluteUrl("/").replace(/\/$/, "");
  return records.slice(0, 5).map((record) => ({
    title: nrcTitle(record),
    href: `${base}${nrcHref(record.seqnos)}`,
    kicker: record.potential ? "Potential release" : "Unverified initial report",
  }));
}
