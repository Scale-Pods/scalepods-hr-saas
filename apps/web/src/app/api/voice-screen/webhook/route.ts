import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";

export const dynamic = "force-dynamic";

function verifyWebhookSecret(req: NextRequest, rawBody: string): NextResponse | null {
  const secret =
    process.env.DIALNEXA_WEBHOOK_SECRET || process.env.VOICE_SCREEN_WEBHOOK_SECRET || "";
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "Webhook secret is not configured" }, { status: 503 });
    }
    return null;
  }

  // 1. DialNexa native HMAC-SHA256 signature (x-nexa-signature / x-dialnexa-signature)
  const sigHeader = req.headers.get("x-nexa-signature") || req.headers.get("x-dialnexa-signature");
  if (sigHeader) {
    const receivedHex = sigHeader.startsWith("sha256=") ? sigHeader.slice(7) : sigHeader;
    const expectedHex = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const sigBuf = Buffer.from(receivedHex, "hex");
    const expBuf = Buffer.from(expectedHex, "hex");
    if (
      sigBuf.length > 0 &&
      sigBuf.length === expBuf.length &&
      crypto.timingSafeEqual(sigBuf, expBuf)
    ) {
      return null;
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 2. Shared secret header (x-webhook-secret / Authorization: Bearer)
  const provided =
    req.headers.get("x-webhook-secret") ||
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";

  const expectedBuf = Buffer.from(secret, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (
    expectedBuf.length === 0 ||
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

function parseRealScore(val: unknown): number | null {
  if (typeof val === "number" && !Number.isNaN(val)) {
    return val <= 10 ? Math.round(val * 10) : Math.round(val);
  }
  if (typeof val === "string" && val.trim().length > 0) {
    const num = Number.parseFloat(val);
    if (!Number.isNaN(num)) {
      return num <= 10 ? Math.round(num * 10) : Math.round(num);
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const authError = verifyWebhookSecret(req, rawBody);
    if (authError) return authError;
    interface WebhookData {
      event_type?: string;
      type?: string;
      payload?: {
        call?: Record<string, unknown>;
        [key: string]: unknown;
      };
      data?: Record<string, unknown>;
      metadata?: Record<string, unknown>;
      notes?: Record<string, unknown>;
      postcallanalysis?: Record<string, unknown>;
      post_call_analysis?: Record<string, unknown>;
      duration?: number | string;
      status?: string;
      end_reason?: string;
      transcript?: string;
      candidate_id?: string;
      round_instance_id?: string;
      account_id?: string;
      application_id?: string;
      [key: string]: unknown;
    }

    let body: WebhookData = {};
    try {
      body = JSON.parse(rawBody);
    } catch {
      body = {};
    }

    // Handle DialNexa webhook verification challenge
    if (body.event_type === "verification" || body.type === "verification") {
      return NextResponse.json({ success: true, message: "DialNexa webhook verified" });
    }

    // DialNexa supports both flat and nested payloads
    const payload = (body.payload?.call || body.payload || body.data || body) as Record<
      string,
      unknown
    >;
    const meta = (payload.metadata || payload.notes || body.metadata || body.notes || {}) as Record<
      string,
      unknown
    >;

    // Detect test calls - test calls should NEVER be stored in the database or mutate candidate records
    const isTestCall = Boolean(
      payload.is_test_call === true ||
        payload.is_test_call === "true" ||
        meta.is_test_call === true ||
        meta.is_test_call === "true" ||
        body.is_test_call === true ||
        body.is_test_call === "true" ||
        String(payload.source || "")
          .toLowerCase()
          .includes("test") ||
        String(meta.source || "")
          .toLowerCase()
          .includes("test") ||
        String(body.source || "")
          .toLowerCase()
          .includes("test") ||
        String(meta.candidate_name || payload.candidate_name || body.candidate_name || "")
          .toLowerCase()
          .includes("recruiter test") ||
        String(meta.candidate_name || payload.candidate_name || body.candidate_name || "")
          .toLowerCase()
          .includes("alex morgan") ||
        String(meta.role_title || payload.role_title || body.role_title || "")
          .toLowerCase()
          .includes("agent test"),
    );

    if (isTestCall) {
      return NextResponse.json({
        success: true,
        is_test_call: true,
        message: "Test call webhook received - intentionally not stored in database",
      });
    }

    const candidateId = meta.candidate_id || payload.candidate_id || null;
    const roundInstanceId = meta.round_instance_id || payload.round_instance_id || null;
    const accountId = meta.account_id || payload.account_id || null;
    const applicationId = meta.application_id || payload.application_id || null;
    const duration = Number(payload.duration || body.duration || 0);
    const _status = payload.status || body.status || "completed";

    const postAnalysis = (payload.postcallanalysis ||
      payload.post_call_analysis ||
      body.postcallanalysis ||
      {}) as Record<string, unknown>;
    const sentiment = String(postAnalysis.sentiment || "").toUpperCase();
    const transcript =
      payload.transcript ||
      body.transcript ||
      `DialNexa call completed. Duration: ${duration}s, sentiment: ${sentiment || "NEUTRAL"}.`;

    if (!candidateId && !roundInstanceId && !accountId) {
      // Return 200 so DialNexa does not retry invalid ping
      return NextResponse.json({
        success: true,
        message: "No matching candidate metadata in webhook payload",
      });
    }

    const env = getEnv();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const adminSupabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
      auth: { persistSession: false },
    });

    // 1. Resolve application and round if needed
    let resolvedAppId = applicationId;
    let resolvedRiId = roundInstanceId;
    let resolvedAccountId = accountId;
    let resolvedCandId = candidateId;

    if (candidateId && (!resolvedAppId || !resolvedRiId || !resolvedAccountId)) {
      const { data: directApp } = await adminSupabase
        .from("applications")
        .select("id, candidate_id, account_id, current_round_number")
        .eq("id", candidateId)
        .maybeSingle();

      if (directApp) {
        resolvedAppId = resolvedAppId || directApp.id;
        resolvedAccountId = resolvedAccountId || directApp.account_id;
        resolvedCandId = directApp.candidate_id;
      } else {
        const { data: app } = await adminSupabase
          .from("applications")
          .select("id, candidate_id, account_id, current_round_number")
          .eq("candidate_id", candidateId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (app) {
          resolvedAppId = resolvedAppId || app.id;
          resolvedAccountId = resolvedAccountId || app.account_id;
          resolvedCandId = app.candidate_id;
        }
      }

      if (!resolvedRiId && resolvedAppId) {
        const { data: ri } = await adminSupabase
          .from("round_instances")
          .select("id, application_id")
          .or(`application_id.eq.${resolvedAppId},candidate_id.eq.${resolvedCandId}`)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (ri) {
          resolvedRiId = ri.id;
          if (!ri.application_id) {
            await adminSupabase
              .from("round_instances")
              .update({ application_id: resolvedAppId })
              .eq("id", ri.id);
          }
        }
      }
    }

    // 2. Extract real evaluation score from DialNexa post-call analysis
    const rawTech = parseRealScore(
      postAnalysis.technical_qualification_score ??
        postAnalysis.technical_score ??
        postAnalysis.tech_score,
    );
    const rawComm = parseRealScore(
      postAnalysis.communication_skills_score ??
        postAnalysis.communication_score ??
        postAnalysis.comm_score,
    );
    let realScore = parseRealScore(postAnalysis.overall_score ?? postAnalysis.score);
    if (realScore == null && rawTech != null && rawComm != null) {
      realScore = Math.round(rawTech * 0.6 + rawComm * 0.4);
    } else if (realScore == null && (rawTech != null || rawComm != null)) {
      realScore = rawTech ?? rawComm;
    }

    const rationale =
      (typeof postAnalysis.screening_summary === "string" &&
        postAnalysis.screening_summary.trim()) ||
      (typeof postAnalysis.key_strengths_summary === "string" &&
        postAnalysis.key_strengths_summary.trim()) ||
      (realScore != null
        ? `Candidate completed conversational AI voice screening call (duration: ${duration}s) with verified score ${realScore}/100.`
        : null);

    // 3. Insert or update decision_ledger ONLY if real evaluation score exists. Only real scores or nothing.
    if (candidateId && resolvedAccountId) {
      if (realScore != null) {
        await adminSupabase.from("decision_ledger").insert({
          account_id: resolvedAccountId,
          candidate_id: candidateId,
          application_id: resolvedAppId,
          round_instance_id: resolvedRiId || null,
          stage: "voice_screen",
          score: realScore,
          rationale:
            rationale || `AI voice screening completed with evaluation score of ${realScore}/100.`,
          raw_text: transcript,
          source: "dialnexa",
        });
      }

      if (resolvedRiId) {
        await adminSupabase
          .from("round_instances")
          .update({
            status: "completed",
            ...(resolvedAppId ? { application_id: resolvedAppId } : {}),
          })
          .eq("id", resolvedRiId);
      }

      await adminSupabase
        .from("outreach_log")
        .update({ delivery_state: "connected" })
        .eq("candidate_id", resolvedCandId)
        .eq("channel", "voice_call");
    }

    return NextResponse.json({
      success: true,
      score: realScore,
      status: realScore != null ? "evaluated" : "completed",
    });
  } catch (error) {
    console.error("DialNexa webhook handler error:", error);
    return NextResponse.json(
      {
        error: "Webhook processing failed",
        message: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
