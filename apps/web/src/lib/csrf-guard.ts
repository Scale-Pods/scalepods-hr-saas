import type { NextRequest } from "next/server";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const EXEMPT_WEBHOOK_EXACT = new Set(["/api/razorpay/webhook", "/api/voice-screen/webhook"]);

const EXEMPT_WEBHOOK_PREFIXES = ["/api/webhooks/", "/api/cron/"];

/** Returns true for external webhook and cron routes exempt from browser CSRF checks. */
export function isCsrfExemptApiPath(pathname: string): boolean {
  if (EXEMPT_WEBHOOK_EXACT.has(pathname)) {
    return true;
  }
  return EXEMPT_WEBHOOK_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Validates same-origin CSRF headers for mutating `/api/*` requests.
 * Rejects cross-subdomain (`same-site`) and third-party (`cross-site`) browser
 * requests as well as any `Origin` mismatch against `canonicalOrigin`.
 */
export function shouldBlockCsrfRequest(
  request: NextRequest,
  canonicalOrigin: string,
): { blocked: boolean; reason?: string } {
  const { pathname } = request.nextUrl;
  if (!pathname.startsWith("/api/") || !MUTATING_METHODS.has(request.method.toUpperCase())) {
    return { blocked: false };
  }

  if (isCsrfExemptApiPath(pathname)) {
    return { blocked: false };
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase().trim();
  if (secFetchSite === "same-site" || secFetchSite === "cross-site") {
    return { blocked: true, reason: `Blocked Sec-Fetch-Site: ${secFetchSite}` };
  }

  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    if (origin !== canonicalOrigin) {
      return { blocked: true, reason: `Blocked mismatched Origin: ${origin}` };
    }
    return { blocked: false };
  }

  // Require Origin on cookie-authenticated browser requests
  const hasAuthCookie = request.cookies.getAll().some((c) => c.name.startsWith("sb-"));
  if (hasAuthCookie) {
    return { blocked: true, reason: "Missing Origin header on authenticated request" };
  }

  return { blocked: false };
}
