import { NextResponse } from "next/server";
import { getEnv } from "@/env";
import { getAnalyticsServiceClient, isInsightsAdminEmail } from "@/lib/analytics/admin";
import {
  ALLOWED_DEVICES,
  ALLOWED_EVENT_TYPES,
  buildHostOnlyCookieOptions,
  CONSENT_ALL_VALUE,
  CONSENT_NECESSARY_VALUE,
  HIRE_CONSENT_COOKIE,
  HIRE_SID_COOKIE,
  HIRE_VID_COOKIE,
  MAX_COLLECT_BODY_BYTES,
  MAX_COLLECT_EVENTS_PER_BATCH,
  SID_MAX_AGE_SECONDS,
  VID_MAX_AGE_SECONDS,
} from "@/lib/analytics/config";
import {
  sanitizeClickLabel,
  sanitizePath,
  sanitizeReferrerHost,
} from "@/lib/analytics/path-sanitizer";
import { isRateLimited } from "@/lib/analytics/rate-limit";
import { supabaseServer } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function noContent(): NextResponse {
  return new NextResponse(null, { status: 204 });
}

function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function isSameOriginCollectorRequest(req: Request): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site")?.toLowerCase().trim();
  if (secFetchSite === "cross-site" || secFetchSite === "same-site") {
    return false;
  }

  const origin = req.headers.get("origin")?.trim();
  if (origin) {
    const reqOrigin = new URL(req.url).origin;
    let canonicalOrigin = reqOrigin;
    try {
      canonicalOrigin = new URL(getEnv().NEXT_PUBLIC_FRONTEND_URL).origin;
    } catch {
      canonicalOrigin = reqOrigin;
    }
    if (origin !== reqOrigin && origin !== canonicalOrigin) {
      return false;
    }
  }

  return true;
}

interface IncomingEvent {
  type?: unknown;
  path?: unknown;
  referrer?: unknown;
  device?: unknown;
  x?: unknown;
  y?: unknown;
  pageHeight?: unknown;
  clickLabel?: unknown;
  isDeadClick?: unknown;
  visibleMs?: unknown;
  maxScrollPct?: unknown;
}

export async function POST(req: Request) {
  try {
    if (!isSameOriginCollectorRequest(req)) {
      return noContent();
    }

    if (isRateLimited(req)) {
      return noContent();
    }

    // Re-read consent cookie on the server; never trust the client
    const consent = readCookie(req, HIRE_CONSENT_COOKIE);
    if (consent !== CONSENT_ALL_VALUE && consent !== CONSENT_NECESSARY_VALUE) {
      return noContent();
    }

    const contentLength = Number(req.headers.get("content-length") || "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_COLLECT_BODY_BYTES) {
      return noContent();
    }

    const rawText = await req.text();
    if (!rawText || rawText.length > MAX_COLLECT_BODY_BYTES) {
      return noContent();
    }

    const payload = JSON.parse(rawText) as {
      visitId?: unknown;
      events?: unknown;
    };

    const visitId =
      typeof payload.visitId === "string" && UUID_RE.test(payload.visitId) ? payload.visitId : null;
    if (!visitId || !Array.isArray(payload.events) || payload.events.length === 0) {
      return noContent();
    }

    const batch = payload.events.slice(0, MAX_COLLECT_EVENTS_PER_BATCH) as IncomingEvent[];
    const consentMode = consent === CONSENT_ALL_VALUE ? "all" : "necessary";

    let visitorId: string | null = null;
    let sessionId: string | null = null;
    let userId: string | null = null;
    let accountId: string | null = null;

    if (consentMode === "all") {
      const existingVid = readCookie(req, HIRE_VID_COOKIE);
      visitorId = existingVid && UUID_RE.test(existingVid) ? existingVid : crypto.randomUUID();

      const existingSid = readCookie(req, HIRE_SID_COOKIE);
      sessionId = existingSid && UUID_RE.test(existingSid) ? existingSid : crypto.randomUUID();

      try {
        const supabase = await supabaseServer();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          // Exclude internal team members listed in INSIGHTS_ADMIN_EMAILS
          if (isInsightsAdminEmail(user.email)) {
            return noContent();
          }
          userId = user.id;
          accountId = user.id;
        }
      } catch {
        // Anonymous or unauthenticated
      }
    }

    const currentHost = new URL(req.url).hostname;
    const rows = [];

    for (const ev of batch) {
      if (
        typeof ev.type !== "string" ||
        !(ALLOWED_EVENT_TYPES as readonly string[]).includes(ev.type)
      ) {
        continue;
      }

      const device =
        typeof ev.device === "string" && (ALLOWED_DEVICES as readonly string[]).includes(ev.device)
          ? ev.device
          : "desktop";

      const path = sanitizePath(typeof ev.path === "string" ? ev.path : "/");

      const x =
        typeof ev.x === "number" && Number.isFinite(ev.x)
          ? Math.max(0, Math.min(1000, Math.round(ev.x)))
          : null;
      const y =
        typeof ev.y === "number" && Number.isFinite(ev.y) ? Math.max(0, Math.round(ev.y)) : null;
      const pageHeight =
        typeof ev.pageHeight === "number" && Number.isFinite(ev.pageHeight)
          ? Math.max(0, Math.round(ev.pageHeight))
          : null;
      const visibleMs =
        typeof ev.visibleMs === "number" && Number.isFinite(ev.visibleMs)
          ? Math.max(0, Math.round(ev.visibleMs))
          : null;
      const maxScrollPct =
        typeof ev.maxScrollPct === "number" && Number.isFinite(ev.maxScrollPct)
          ? Math.max(0, Math.min(100, Math.round(ev.maxScrollPct)))
          : null;

      rows.push({
        consent_mode: consentMode,
        event_type: ev.type,
        path,
        visit_id: visitId,
        visitor_id: consentMode === "all" ? visitorId : null,
        session_id: consentMode === "all" ? sessionId : null,
        user_id: consentMode === "all" ? userId : null,
        account_id: consentMode === "all" ? accountId : null,
        referrer_host:
          ev.type === "pageview" ? sanitizeReferrerHost(ev.referrer, currentHost) : null,
        device,
        x,
        y,
        page_height: pageHeight,
        click_label:
          ev.type === "click" || ev.type === "rage" ? sanitizeClickLabel(ev.clickLabel) : null,
        is_dead_click: Boolean(ev.isDeadClick) && (ev.type === "click" || ev.type === "rage"),
        visible_ms: ev.type === "leave" ? visibleMs : null,
        max_scroll_pct: ev.type === "leave" ? maxScrollPct : null,
      });
    }

    if (rows.length > 0) {
      const service = getAnalyticsServiceClient();
      if (service) {
        await service.from("hire_analytics_events").insert(rows);
      }
    }

    const res = noContent();
    if (consentMode === "all" && visitorId && sessionId) {
      res.cookies.set(
        HIRE_VID_COOKIE,
        visitorId,
        buildHostOnlyCookieOptions(req, { httpOnly: true, maxAge: VID_MAX_AGE_SECONDS }),
      );
      res.cookies.set(
        HIRE_SID_COOKIE,
        sessionId,
        buildHostOnlyCookieOptions(req, { httpOnly: true, maxAge: SID_MAX_AGE_SECONDS }),
      );
    }
    return res;
  } catch {
    return noContent();
  }
}
