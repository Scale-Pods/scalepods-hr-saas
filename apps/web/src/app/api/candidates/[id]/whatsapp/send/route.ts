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
import {
  markWhatsAppMessageRead,
  sendWhatsAppInteractiveMessage,
  sendWhatsAppMediaMessage,
  sendWhatsAppReaction,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
  uploadWhatsAppMedia,
} from "@/lib/whatsapp-send";
import { SCALEPODS_WHATSAPP_TEMPLATES } from "@/lib/whatsapp-templates";

export const dynamic = "force-dynamic";

const sendBodySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text").default("text"),
    message: z.string().trim().min(1, "Message cannot be empty").max(4096, "Message too long"),
    application_id: z.string().uuid().optional().nullable(),
  }),
  z.object({
    type: z.literal("template"),
    template_name: z.string().trim().min(1),
    language_code: z.string().trim().default("en"),
    body_params: z.array(z.string()).optional(),
    application_id: z.string().uuid().optional().nullable(),
  }),
  z.object({
    type: z.literal("interactive"),
    interactive: z.record(z.string(), z.unknown()),
    fallback_text: z.string().trim().min(1).max(1024),
    application_id: z.string().uuid().optional().nullable(),
  }),
  z.object({
    type: z.literal("reaction"),
    target_wamid: z.string().trim().min(1),
    emoji: z.string().trim().min(1).max(8),
  }),
]);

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

  // Mark latest inbound message as read (best-effort)
  if (lastInbound?.provider_message_id) {
    void markWhatsAppMessageRead({
      accountId,
      wamid: lastInbound.provider_message_id,
    });
  }

  // Load approved templates so recruiter can re-open closed 24h windows
  let approvedTemplates: Array<{ name: string; language: string; category?: string }> = [];
  if (!sender.is_fallback) {
    const { data: waRow } = await admin
      .from("account_channel_integrations")
      .select("metadata")
      .eq("account_id", accountId)
      .eq("channel", "whatsapp")
      .eq("status", "active")
      .maybeSingle();
    const tmpls = (
      waRow?.metadata as {
        templates?: Record<
          string,
          { name: string; language: string; status: string; category?: string }
        >;
      } | null
    )?.templates;
    if (tmpls) {
      approvedTemplates = Object.values(tmpls)
        .filter((t) => t.status === "APPROVED")
        .map((t) => ({ name: t.name, language: t.language || "en", category: t.category }));
    }
  } else {
    approvedTemplates = SCALEPODS_WHATSAPP_TEMPLATES.map((t) => ({
      name: t.name,
      language: t.language,
      category: t.category,
    }));
  }

  return NextResponse.json({
    candidate_id: candidate.id,
    candidate_phone: candidate.phone,
    whatsapp_opt_in: candidate.whatsapp_opt_in ?? true,
    whatsapp_agent_enabled: agentEnabled,
    messages: rows,
    window,
    approved_templates: approvedTemplates,
    sender: {
      is_fallback: sender.is_fallback,
      phone_number: sender.phone_number || PLATFORM_FALLBACK_WHATSAPP_NUMBER,
      phone_number_id: sender.phone_number_id || PLATFORM_FALLBACK_WHATSAPP_PHONE_ID,
    },
  });
}

/**
 * POST /api/candidates/[id]/whatsapp/send
 * Sends a text, media attachment, interactive, template, or reaction WhatsApp message.
 */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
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

  if (!candidate.phone) {
    return NextResponse.json({ error: "Candidate has no phone number on file." }, { status: 400 });
  }

  const recipientDigits = candidate.phone.replace(/\D/g, "");
  if (recipientDigits.length < 10) {
    return NextResponse.json({ error: "Candidate phone number is invalid." }, { status: 400 });
  }

  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const fd = await req.formData().catch(() => null);
    const file = fd?.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Attachment file is required." }, { status: 400 });
    }
    const caption =
      typeof fd?.get("caption") === "string" ? String(fd.get("caption")).trim() : undefined;
    const applicationId =
      typeof fd?.get("application_id") === "string" ? String(fd.get("application_id")) : null;
    const mime = file.type || "application/octet-stream";
    const mediaType: "image" | "video" | "audio" | "document" = mime.startsWith("image/")
      ? "image"
      : mime.startsWith("video/")
        ? "video"
        : mime.startsWith("audio/")
          ? "audio"
          : "document";

    try {
      const mediaId = await uploadWhatsAppMedia({
        accountId,
        fileBuffer: await file.arrayBuffer(),
        fileName: file.name || "attachment",
        mimeType: mime,
      });
      const result = await sendWhatsAppMediaMessage({
        admin,
        accountId,
        candidateId: candidate.id,
        applicationId,
        recipientDigits,
        mediaType,
        mediaId,
        caption,
        filename: file.name,
      });
      if (!result.ok) {
        return NextResponse.json(
          { error: result.error, window: result.window },
          { status: result.status },
        );
      }
      return NextResponse.json({
        success: true,
        wamid: result.wamid,
        message: result.message,
        window: result.window,
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to send WhatsApp attachment." },
        { status: 502 },
      );
    }
  }

  const rawBody = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const normalizedBody = rawBody && !rawBody.type ? { ...rawBody, type: "text" } : rawBody;
  const parsed = sendBodySchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  if (parsed.data.type === "reaction") {
    const ok = await sendWhatsAppReaction({
      accountId,
      recipientDigits,
      targetWamid: parsed.data.target_wamid,
      emoji: parsed.data.emoji,
    });
    return NextResponse.json({ success: ok }, { status: ok ? 200 : 502 });
  }

  const result =
    parsed.data.type === "template"
      ? await sendWhatsAppTemplateMessage({
          admin,
          accountId,
          candidateId: candidate.id,
          applicationId: parsed.data.application_id ?? null,
          recipientDigits,
          templateName: parsed.data.template_name,
          languageCode: parsed.data.language_code,
          bodyParams: parsed.data.body_params,
        })
      : parsed.data.type === "interactive"
        ? await sendWhatsAppInteractiveMessage({
            admin,
            accountId,
            candidateId: candidate.id,
            applicationId: parsed.data.application_id ?? null,
            recipientDigits,
            interactive: parsed.data.interactive,
            fallbackText: parsed.data.fallback_text,
          })
        : await sendWhatsAppTextMessage({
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
