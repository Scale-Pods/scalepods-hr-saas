import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import {
  resolveAccountEmailSender,
  resolveAccountWhatsAppSender,
} from "@/lib/channel-integrations";

export const dynamic = "force-dynamic";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isBrowserOriginRequest(req: NextRequest): boolean {
  return Boolean(
    req.headers.get("origin") ||
      req.headers.get("referer") ||
      req.headers.get("sec-fetch-site") ||
      req.headers.get("sec-fetch-mode"),
  );
}

/**
 * Resolver endpoint for n8n / backend notification dispatch workers.
 * GET /api/integrations/resolve-sender?account_id=<uuid>&channel=email|whatsapp
 *
 * Tokens are restricted to n8n/server-to-server callers and are never returned to browsers.
 */
export async function GET(req: NextRequest) {
  const internalSecret = process.env.N8N_INTERNAL_SECRET || process.env.INTERNAL_API_SECRET || "";
  const providedSecret =
    req.headers.get("x-n8n-secret") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";

  if (internalSecret) {
    if (!providedSecret || !safeCompare(providedSecret, internalSecret)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (isBrowserOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden: n8n-only endpoint" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const accountId = searchParams.get("account_id");
  const channel = searchParams.get("channel") || "email";
  const recruiterEmail = searchParams.get("recruiter_email") || undefined;
  const companyName = searchParams.get("company_name") || undefined;
  const templateName = searchParams.get("template_name") || undefined;
  const stage = searchParams.get("stage") || undefined;

  if (!accountId || accountId === "null" || accountId === "undefined") {
    // Graceful platform fallback if accountId is not known
    return NextResponse.json({
      sender_type: channel === "email" ? "ses_fallback" : "managed_line_fallback",
      is_fallback: true,
      email: "info@scalepods.tech",
      reply_to: recruiterEmail || "info@scalepods.tech",
      sender_name: companyName || "ScalePods",
      phone_number_id: "1080270115170890",
      phone_number: "+91 77385 58481",
    });
  }

  try {
    if (channel === "email") {
      const result = await resolveAccountEmailSender(accountId, recruiterEmail, companyName);
      if (!internalSecret && isBrowserOriginRequest(req)) {
        const { access_token: _omit, ...safeResult } = result;
        return NextResponse.json(safeResult);
      }
      return NextResponse.json(result);
    }

    if (channel === "whatsapp") {
      const result = await resolveAccountWhatsAppSender(accountId, templateName, stage);
      if (!internalSecret && isBrowserOriginRequest(req)) {
        const { access_token: _omit, ...safeResult } = result;
        return NextResponse.json(safeResult);
      }
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Unsupported channel" }, { status: 400 });
  } catch (err) {
    console.error("[api/integrations/resolve-sender] error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to resolve channel sender" },
      { status: 500 },
    );
  }
}
