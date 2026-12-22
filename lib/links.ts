const SITE_HOSTS = new Set(["phmsawatch.com", "www.phmsawatch.com"]);

export const EXTERNAL_LINK_REL = "noopener noreferrer";
export const EXTERNAL_LINK_TARGET = "_blank";

function hostnameOf(href: string): string | null {
  try {
    const url = new URL(href, "https://phmsawatch.com");
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.trim().toLowerCase().replace(/\.$/, "") || null;
  } catch {
    return null;
  }
}

/** True when the destination is another site, including files hosted off phmsawatch.com. */
export function isExternalHref(href: string | null | undefined): boolean {
  const value = (href ?? "").trim();
  if (!value) return false;
  if (value.startsWith("#") || value.startsWith("?") || value.startsWith("mailto:") || value.startsWith("tel:")) {
    return false;
  }
  const host = hostnameOf(value);
  if (!host) return false;
  return !(SITE_HOSTS.has(host) || host.endsWith(".phmsawatch.com"));
}

/**
 * Same-origin PDF lookup that immediately redirects to a PHMSA file.
 * Opening it in a new tab keeps the PHMSA Watch page in place.
 */
export function isOffsiteDownloadHref(href: string | null | undefined): boolean {
  const value = (href ?? "").trim();
  if (!value) return false;
  if (isExternalHref(value)) return true;
  return value.startsWith("/api/enforcement-pdf/");
}

export function outboundLinkProps(href: string | null | undefined): {
  target?: typeof EXTERNAL_LINK_TARGET;
  rel?: typeof EXTERNAL_LINK_REL;
} {
  if (!isOffsiteDownloadHref(href)) return {};
  return { target: EXTERNAL_LINK_TARGET, rel: EXTERNAL_LINK_REL };
}
