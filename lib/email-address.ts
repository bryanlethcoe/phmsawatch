const BLOCKED_DOMAINS = new Set([
  "example.com",
  "test.com",
  "mailinator.com",
  "tempmail.com",
  "guerrillamail.com",
  "10minutemail.com",
  "yopmail.com",
]);

const BLOCKED_LOCAL_PARTS = new Set(["test", "asdf", "fake"]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Returns an error message when the address cannot be subscribed, or null when it is acceptable.
 * Blocks obvious test, junk, and disposable domains plus test@*, asdf@*, and fake@*.
 */
export function subscriberEmailError(value: string): string | null {
  const email = normalizeEmail(value);
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return "Enter a valid email address.";
  }

  const [local, domain] = email.split("@");
  if (!local || !domain) return "Enter a valid email address.";

  const baseDomain = domain.startsWith("www.") ? domain.slice(4) : domain;
  if (BLOCKED_DOMAINS.has(baseDomain) || [...BLOCKED_DOMAINS].some((blocked) => baseDomain.endsWith(`.${blocked}`))) {
    return "That email domain is not accepted.";
  }

  const localBase = local.split("+")[0] ?? local;
  if (BLOCKED_LOCAL_PARTS.has(local) || BLOCKED_LOCAL_PARTS.has(localBase)) {
    return "That email address is not accepted.";
  }

  return null;
}

export function basicEmailError(value: string): string | null {
  const email = normalizeEmail(value);
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return "Enter a valid email address.";
  }
  return null;
}
