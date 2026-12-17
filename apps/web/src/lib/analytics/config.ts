export const HIRE_SLUG = "hire";

export const HIRE_CONSENT_COOKIE = "hire_consent";
export const HIRE_VID_COOKIE = "hire_vid";
export const HIRE_SID_COOKIE = "hire_sid";

export const CONSENT_ALL_VALUE = "v1a1";
export const CONSENT_NECESSARY_VALUE = "v1a0";

export type HireConsentValue = typeof CONSENT_ALL_VALUE | typeof CONSENT_NECESSARY_VALUE;
export type HireConsentMode = "all" | "necessary";

export const CONSENT_MAX_AGE_SECONDS = 180 * 24 * 60 * 60; // 180 days
export const VID_MAX_AGE_SECONDS = 180 * 24 * 60 * 60; // 180 days
export const SID_MAX_AGE_SECONDS = 30 * 60; // 30 minutes

export const MAX_COLLECT_BODY_BYTES = 64 * 1024; // 64 KB
export const MAX_COLLECT_EVENTS_PER_BATCH = 50;
export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX_REQUESTS = 120;

export const ALLOWED_EVENT_TYPES = ["pageview", "click", "rage", "leave"] as const;
export type HireEventType = (typeof ALLOWED_EVENT_TYPES)[number];

export const ALLOWED_DEVICES = ["desktop", "tablet", "mobile"] as const;
export type HireDeviceType = (typeof ALLOWED_DEVICES)[number];

/**
 * Host-only cookie options: never sets `domain`, always `path: "/"`, `sameSite: "lax"`,
 * and `secure: true` on HTTPS requests.
 */
export function buildHostOnlyCookieOptions(
  req: Request,
  options: { httpOnly: boolean; maxAge: number },
) {
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const isHttps = proto === "https";

  return {
    path: "/",
    sameSite: "lax" as const,
    secure: isHttps,
    httpOnly: options.httpOnly,
    maxAge: options.maxAge,
  };
}
