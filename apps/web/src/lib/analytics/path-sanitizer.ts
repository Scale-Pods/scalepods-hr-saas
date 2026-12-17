const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_ID_RE = /^\d{2,}$/;
const EMAIL_SEGMENT_RE = /^[^/\s@]+@[^/\s@]+\.[^/\s@]+$/;
const LONG_TOKEN_RE = /^[A-Za-z0-9_-]{20,}$/;
const HEX_ID_RE = /^[0-9a-f]{16,}$/i;

/**
 * Normalizes a URL path for analytics storage:
 * - strips query strings and fragments
 * - replaces IDs, UUIDs, tokens, and email addresses in segments with ":id"
 */
export function sanitizePath(rawPath: string): string {
  const clean = (rawPath || "/").split("?")[0]?.split("#")[0]?.trim() || "/";
  const normalized = clean.startsWith("/") ? clean : `/${clean}`;
  if (normalized === "/") return "/";

  const segments = normalized
    .split("/")
    .filter((seg, idx) => !(idx > 0 && seg === ""))
    .map((seg) => {
      if (!seg) return "";
      const decoded = safeDecode(seg);
      if (
        UUID_RE.test(decoded) ||
        NUMERIC_ID_RE.test(decoded) ||
        EMAIL_SEGMENT_RE.test(decoded) ||
        HEX_ID_RE.test(decoded) ||
        LONG_TOKEN_RE.test(decoded)
      ) {
        return ":id";
      }
      return decoded.slice(0, 64);
    });

  const result = segments.join("/");
  return result.startsWith("/") ? result : `/${result}`;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const INLINE_EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LONG_NUMBER_RE = /\b\d{5,}\b/g;

/**
 * Strips emails and long numbers from click labels and enforces a 32-character cap.
 */
export function sanitizeClickLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(INLINE_EMAIL_RE, "[email]")
    .replace(LONG_NUMBER_RE, "[num]")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 32);
}

/**
 * Extracts only the hostname from an external referrer URL.
 */
export function sanitizeReferrerHost(rawReferrer: unknown, currentHost: string): string | null {
  if (typeof rawReferrer !== "string" || !rawReferrer.trim()) return null;
  try {
    const parsed = new URL(rawReferrer);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === currentHost.toLowerCase()) return null;
    return host.slice(0, 120);
  } catch {
    return null;
  }
}
