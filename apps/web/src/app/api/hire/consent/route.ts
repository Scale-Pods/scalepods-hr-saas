import { NextResponse } from "next/server";
import { getAnalyticsServiceClient } from "@/lib/analytics/admin";
import {
  buildHostOnlyCookieOptions,
  CONSENT_ALL_VALUE,
  CONSENT_MAX_AGE_SECONDS,
  CONSENT_NECESSARY_VALUE,
  HIRE_CONSENT_COOKIE,
  HIRE_SID_COOKIE,
  HIRE_VID_COOKIE,
  SID_MAX_AGE_SECONDS,
  VID_MAX_AGE_SECONDS,
} from "@/lib/analytics/config";
import { supabaseServer } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readCookieFromHeader(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export async function POST(req: Request) {
  let analytics = false;
  try {
    const body = (await req.json()) as { analytics?: unknown };
    analytics = Boolean(body?.analytics);
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const consentValue = analytics ? CONSENT_ALL_VALUE : CONSENT_NECESSARY_VALUE;
  const response = NextResponse.json({ ok: true, consent: consentValue });

  response.cookies.set(
    HIRE_CONSENT_COOKIE,
    consentValue,
    buildHostOnlyCookieOptions(req, { httpOnly: false, maxAge: CONSENT_MAX_AGE_SECONDS }),
  );

  let visitorId: string | null = null;
  let userId: string | null = null;

  if (analytics) {
    const existingVid = readCookieFromHeader(req, HIRE_VID_COOKIE);
    visitorId = existingVid && UUID_RE.test(existingVid) ? existingVid : crypto.randomUUID();

    const existingSid = readCookieFromHeader(req, HIRE_SID_COOKIE);
    const sessionId = existingSid && UUID_RE.test(existingSid) ? existingSid : crypto.randomUUID();

    response.cookies.set(
      HIRE_VID_COOKIE,
      visitorId,
      buildHostOnlyCookieOptions(req, { httpOnly: true, maxAge: VID_MAX_AGE_SECONDS }),
    );
    response.cookies.set(
      HIRE_SID_COOKIE,
      sessionId,
      buildHostOnlyCookieOptions(req, { httpOnly: true, maxAge: SID_MAX_AGE_SECONDS }),
    );

    try {
      const supabase = await supabaseServer();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      userId = user?.id ?? null;
    } catch {
      userId = null;
    }
  } else {
    // Choosing necessary-only deletes _vid and _sid cookies
    response.cookies.set(
      HIRE_VID_COOKIE,
      "",
      buildHostOnlyCookieOptions(req, { httpOnly: true, maxAge: 0 }),
    );
    response.cookies.set(
      HIRE_SID_COOKIE,
      "",
      buildHostOnlyCookieOptions(req, { httpOnly: true, maxAge: 0 }),
    );
  }

  // Record every choice in hire_consent_log (best-effort; never fail user action)
  try {
    const service = getAnalyticsServiceClient();
    if (service) {
      await service.from("hire_consent_log").insert({
        analytics,
        visitor_id: analytics ? visitorId : null,
        user_id: analytics ? userId : null,
      });
    }
  } catch {
    // Swallow DB errors if migration hasn't been applied yet
  }

  return response;
}
