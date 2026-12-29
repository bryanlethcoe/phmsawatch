export const siteName = "PHMSA Watch";

/** Reader-facing addresses. Sending From and inquiry inboxes stay in env. */
export const contactEmail = "info@phmsawatch.com";
export const sponsorEmail = "sponsors@phmsawatch.com";

export const disclaimer =
  "Independent public-data tracker — not affiliated with PHMSA or the U.S. Department of Transportation.";

/** Related YouTube channel. Canonical handle URL, without share-tracking parameters. */
export const regulatorySafetyMomentsName = "Regulatory Safety Moments";
export const regulatorySafetyMomentsNavLabel = "Safety Moments";
export const regulatorySafetyMomentsUrl = "https://www.youtube.com/@regulatorysafetymoments";

export const sponsorFallback =
  "Sponsor PHMSA Watch — reach pipeline & LNG compliance teams";

function resolveSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || "https://phmsawatch.com";
  try {
    return new URL(raw).origin;
  } catch {
    return "https://phmsawatch.com";
  }
}

export const siteUrl = resolveSiteUrl();

export function absoluteUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${siteUrl}${path.startsWith("/") ? path : `/${path}`}`;
}
