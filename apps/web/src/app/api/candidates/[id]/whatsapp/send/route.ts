import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/env";
import {
  PLATFORM_FALLBACK_WHATSAPP_NUMBER,
  PLATFORM_FALLBACK_WHATSAPP_PHONE_ID,
  resolveAccountWhatsAppSender,
} from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";
import { computeWhatsAppWindow } from "@/lib/whatsapp-inbound";
import { sendWhatsAppTextMessage } from "@/lib/whatsapp-send";

export const dynamic = "force-dynamic";

const sendBodySchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty").max(4096, "Message too long"),
  application_id: z.string().uuid().optional().nullable(),
});

async function getAuthenticatedContext(req: NextRequest): Promise<{
  user: User;
  db: SupabaseClient;
} | null> {
  const env = getEnv();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (bearer) {
    const authClient = createClient(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${bearer}` } },
      },
    );
    const {
      data: { user },
    } = await authClient.auth.getUser(bearer);
    if (user) {
      const db = serviceKey
        ? createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
            auth: { persistSession: false },
          })
        : (authClient as unknown as SupabaseClient);
      return { user, db };
    }
  }

  try {
    const serverClient = await supabaseServer();
    const {
      data: { user },
    } = await serverClient.auth.getUser();
    if (user) {
      const db = serviceKey
        ? createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
            auth: { persistSession: false },
          })
        : (serverClient as unknown as SupabaseClient);
      return { user, db };
    }
  } catch {}

  return null;
}

async function resolveCandidateForUser(
  admin: SupabaseClient,
  user: User,
  candidateOrAppId: string,
): Promise<{
  candidate: {
    id: string;
    account_id: string;
    name: string | null;
    phone: string | null;
    whatsapp_opt_in: boolean;
  } | null;
  forbidden: boolean;
}> {
  let { data: cand, error: candErr } = await admin
    .from("candidates")
    .select("id, account_id, name, phone")
    .eq("id", candidateOrAppId)
    .maybeSingle();

  if (candErr) {
    console.error("[api/candidates/whatsapp/send] Candidate lookup error:", candErr.message);
  }

  let optInFromApp: boolean | null = null;

  if (!cand) {
    const { data: app } = await admin
      .from("applications")
      .select("candidate_id, whatsapp_opt_in")
      .eq("id", candidateOrAppId)
      .maybeSingle();

    if (app?.candidate_id) {
      optInFromApp = app.whatsapp_opt_in ?? null;
      const { data: candByApp } = await admin
        .from("candidates")
        .select("id, account_id, name, phone")
        .eq("id", app.candidate_id)
        .maybeSingle();
      cand = candByApp ?? null;
    }
  }

  if (!cand) {
    return { candidate: null, forbidden: false };
  }

  if (cand.account_id && cand.account_id !== user.id) {
    const { data: member } = await admin
      .from("team_members")
      .select("id")
      .eq("account_id", cand.account_id)
      .eq("email", user.email || "")
      .maybeSingle();

    if (!member) {
      return { candidate: null, forbidden: true };
    }
  }

  if (optInFromApp === null) {
    const { data: latestApp } = await admin
      .from("applications")
      .select("whatsapp_opt_in")
      .eq("candidate_id", cand.id)
      .eq("account_id", cand.account_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    optInFromApp = latestApp?.whatsapp_opt_in ?? true;
  }

  return {
    candidate: { ...cand, whatsapp_opt_in: optInFromApp ?? true },
    forbidden: false,
  };
}

/**
 * GET /api/candidates/[id]/whatsapp/send
 * Returns the WhatsApp message thread and 24-hour customer service window status.
 */
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { user, db: admin } = auth;

  const { id } = await context.params;
  const { candidate, forbidden } = await resolveCandidateForUser(admin, user, id);
  if (forbidden) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!candidate) {
    return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
  }

  const accountId = candidate.account_id || user.id;

  const { data: messages, error } = await admin
    .from("outreach_log")
    .select(
      "id, sent_at, stage, channel, direction, message_type, delivery_state, fallback_used, message_body, provider_message_id, reply_to_wamid, recipient, metadata",
    )
    .eq("account_id", accountId)
    .eq("candidate_id", candidate.id)
    .eq("channel", "whatsapp")
    .order("sent_at", { ascending: true })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = messages || [];
  const lastInbound = [...rows]
    .reverse()
    .find(
      (r) =>
        r.direction === "inbound" ||
        r.stage === "candidate_reply" ||
        r.stage === "candidate_quick_reply" ||
        r.delivery_state === "received",
    );
  const window = computeWhatsAppWindow(lastInbound?.sent_at);
  const sender = await resolveAccountWhatsAppSender(accountId);
  const { data: accountRow } = await admin
    .from("accounts")
    .select("whatsapp_agent_settings")
    .eq("id", accountId)
    .maybeSingle();
  const agentEnabled = Boolean(
    (accountRow?.whatsapp_agent_settings as { enabled?: boolean } | null)?.enabled,
  );

  return NextResponse.json({
    candidate_id: candidate.id,
    candidate_phone: candidate.phone,
    whatsapp_opt_in: candidate.whatsapp_opt_in ?? true,
    whatsapp_agent_enabled: agentEnabled,
    messages: rows,
    window,
    sender: {
      is_fallback: sender.is_fallback,
      phone_number: sender.phone_number || PLATFORM_FALLBACK_WHATSAPP_NUMBER,
      phone_number_id: sender.phone_number_id || PLATFORM_FALLBACK_WHATSAPP_PHONE_ID,
    },
  });
}

/**
 * POST /api/candidates/[id]/whatsapp/send
 * Sends a free-form WhatsApp reply to a candidate inside Meta's 24-hour customer service window.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthenticatedContext(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { user, db: admin } = auth;

  const body = await req.json().catch(() => null);
  const parsed = sendBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  const { candidate, forbidden } = await resolveCandidateForUser(admin, user, id);
  if (forbidden) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!candidate) {
    return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
  }

  const accountId = candidate.account_id || user.id;

  if (!candidate.phone) {
    return NextResponse.json({ error: "Candidate has no phone number on file." }, { status: 400 });
  }

  const recipientDigits = candidate.phone.replace(/\D/g, "");
  if (recipientDigits.length < 10) {
    return NextResponse.json({ error: "Candidate phone number is invalid." }, { status: 400 });
  }

  const result = await sendWhatsAppTextMessage({
    admin,
    accountId,
    candidateId: candidate.id,
    applicationId: parsed.data.application_id ?? null,
    recipientDigits,
    message: parsed.data.message,
    stage: "recruiter_reply",
    metadata: {
      sent_by_user_id: user.id,
    },
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
        ...(result.metaErrorCode ? { meta_error_code: result.metaErrorCode } : {}),
        ...(result.window ? { window: result.window } : {}),
      },
      { status: result.status },
    );
  }

  return NextResponse.json({
    success: true,
    wamid: result.wamid,
    message: result.message,
    window: result.window,
  });
}
