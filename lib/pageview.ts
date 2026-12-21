/** Caps and privacy-friendly attribution for first-party pageviews. No IP addresses. */

export const USER_AGENT_MAX = 300;
export const REFERRER_MAX = 200;
export const GEO_MAX = 80;

const SITE_HOSTS = new Set(["phmsawatch.com", "www.phmsawatch.com"]);

/**
 * Crawlers, bots, headless browsers, uptime monitors, and link-preview fetchers.
 * Token `bot` is matched as a whole word or as a `bot/` `bot;` product suffix so
 * phone brands such as CUBOT stay classified as humans.
 */
const BOT_UA =
  /(?:googlebot|google-inspectiontool|adsbot-google|mediapartners-google|bingbot|bingpreview|msnbot|adidxbot|yandexbot|yandeximages|yandexmobilebot|baiduspider|duckduckbot|duckassistbot|applebot|petalbot|bytespider|semrushbot|ahrefs(?:bot|siteaudit)|mj12bot|dotbot|rogerbot|screaming frog|facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|slack-imgproxy|discordbot|telegrambot|skypeuripreview|redditbot|pinterestbot|embedly|iframely|vkshare|outbrain|quora link preview|w3c_validator|gptbot|chatgpt-user|claudebot|anthropic-ai|ccbot|perplexitybot|amazonbot|ia_archiver|archive\.org_bot|headlesschrome|phantomjs|puppeteer|playwright|selenium|webdriver|curl\/|wget\/|python-requests|python-urllib|go-http-client|java\/|apache-httpclient|libwww-perl|scrapy|okhttp|axios\/|node-fetch|undici|uptimerobot|pingdom|statuscake|betteruptime|better stack|site24x7|hetrixtools|freshping|uptime-kuma|checkly|datadog|newrelicpinger|lighthouse|pagespeed|chrome-lighthouse|gtmetrix|vercel-screenshot|vercelbot|crawler|spider|slurp|(?:^|[^a-z0-9])bot(?:[^a-z0-9]|$)|bot\/|bot;)/i;

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  const value = (userAgent ?? "").trim();
  if (!value) return true;
  return BOT_UA.test(value);
}

export function trimUserAgent(userAgent: string | null | undefined): string | null {
  const value = (userAgent ?? "").trim();
  if (!value) return null;
  return value.slice(0, USER_AGENT_MAX);
}

export function normalizeCountry(value: string | null | undefined): string | null {
  const code = (value ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

export function normalizeRegion(value: string | null | undefined): string | null {
  const region = decodeGeoHeader(value);
  if (!region) return null;
  return region.slice(0, 16);
}

export function normalizeCity(value: string | null | undefined): string | null {
  const city = decodeGeoHeader(value);
  if (!city) return null;
  return city.slice(0, GEO_MAX);
}

export function decodeGeoHeader(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  try {
    const decoded = decodeURIComponent(raw.replace(/\+/g, " ")).trim();
    return decoded || null;
  } catch {
    return raw;
  }
}

function hostnameOf(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = trimmed.includes("://") ? new URL(trimmed) : new URL(`https://${trimmed}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.trim().toLowerCase().replace(/\.$/, "");
    return host || null;
  } catch {
    return null;
  }
}

function requestHostname(requestHost: string | null | undefined): string | null {
  const raw = (requestHost ?? "").trim().toLowerCase();
  if (!raw) return null;
  try {
    return new URL(`https://${raw}`).hostname.replace(/\.$/, "") || null;
  } catch {
    return raw.split(":")[0] || null;
  }
}

export function isInternalReferrerHost(host: string, requestHost?: string | null): boolean {
  const hostname = host.trim().toLowerCase().replace(/\.$/, "");
  if (!hostname) return true;
  if (SITE_HOSTS.has(hostname) || hostname.endsWith(".phmsawatch.com")) return true;
  const current = requestHostname(requestHost);
  return Boolean(current && hostname === current);
}

/**
 * Keep an external referrer host. Same-origin phmsawatch.com (and the current
 * request host) are dropped. Prefer the client `document.referrer`, then the
 * `Referer` header.
 */
export function normalizeReferrer(
  clientReferrer: string | null | undefined,
  headerReferrer: string | null | undefined,
  requestHost?: string | null,
): string | null {
  for (const candidate of [clientReferrer, headerReferrer]) {
    if (typeof candidate !== "string") continue;
    const host = hostnameOf(candidate);
    if (!host || isInternalReferrerHost(host, requestHost)) continue;
    return host.slice(0, REFERRER_MAX);
  }
  return null;
}

export function pgErrorCode(error: unknown): string | null {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
  return null;
}

export function isUndefinedColumn(error: unknown): boolean {
  return pgErrorCode(error) === "42703";
}
