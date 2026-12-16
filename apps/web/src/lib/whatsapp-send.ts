import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PLATFORM_FALLBACK_WHATSAPP_PHONE_ID,
  resolveAccountWhatsAppSender,
} from "@/lib/channel-integrations";
import { computeWhatsAppWindow, type WhatsAppWindowStatus } from "@/lib/whatsapp-inbound";

export interface SendWhatsAppTextParams {
  admin: SupabaseClient;
  accountId: string;
  candidateId: string;
  applicationId?: string | null;
  roundInstanceId?: string | null;
  recipientDigits: string;
  message: string;
  stage: "recruiter_reply" | "ai_auto_reply";
  metadata?: Record<string, unknown>;
}

export type SendWhatsAppTextResult =
  | {
      ok: true;
      wamid: string | null;
      message: Record<string, unknown> | null;
      window: WhatsAppWindowStatus;
    }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
      metaErrorCode?: number;
      window?: WhatsAppWindowStatus;
    };

/**
 * Checks Meta's 24-hour customer service window, sends a free-form WhatsApp text message
 * using the account's configured WABA (or platform fallback), and logs it to `outreach_log`.
 */
export async function sendWhatsAppTextMessage(
  params: SendWhatsAppTextParams,
): Promise<SendWhatsAppTextResult> {
  const { admin, accountId, candidateId, recipientDigits, message, stage } = params;

  const { data: latestInbound } = await admin
    .from("outreach_log")
    .select("sent_at")
    .eq("account_id", accountId)
    .eq("candidate_id", candidateId)
    .eq("channel", "whatsapp")
    .or(
      "direction.eq.inbound,delivery_state.eq.received,stage.in.(candidate_reply,candidate_quick_reply)",
    )
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const window = computeWhatsAppWindow(latestInbound?.sent_at);
  if (!window.windowOpen) {
    return {
      ok: false,
      status: 409,
      code: "whatsapp_window_closed",
      error:
        "The 24-hour WhatsApp reply window is closed. Free-form replies can only be sent within 24 hours of a candidate's reply.",
      window,
    };
  }

  const sender = await resolveAccountWhatsAppSender(accountId);
  const phoneNumberId = sender.phone_number_id || PLATFORM_FALLBACK_WHATSAPP_PHONE_ID;
  const metaToken = sender.is_fallback
    ? process.env.META_SYSTEM_USER_TOKEN || ""
    : sender.access_token || process.env.META_SYSTEM_USER_TOKEN || "";

  if (!metaToken) {
    return {
      ok: false,
      status: 503,
      error: "WhatsApp sending credentials are not configured for this account.",
    };
  }

  const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";
  const metaRes = await fetch(
    `https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${metaToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipientDigits,
        type: "text",
        text: {
          preview_url: false,
          body: message,
        },
      }),
    },
  );

  const metaJson = (await metaRes.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string; code?: number };
  };

  if (!metaRes.ok) {
    console.error("[whatsapp-send] Meta API error:", JSON.stringify(metaJson));
    return {
      ok: false,
      status: 502,
      error: metaJson.error?.message || "Failed to send WhatsApp message via Meta.",
      metaErrorCode: metaJson.error?.code,
    };
  }

  const wamid = metaJson.messages?.[0]?.id || null;
  const now = new Date().toISOString();

  const { data: inserted, error: insertErr } = await admin
    .from("outreach_log")
    .insert({
      account_id: accountId,
      candidate_id: candidateId,
      application_id: params.applicationId ?? null,
      round_instance_id: params.roundInstanceId ?? null,
      stage,
      channel: "whatsapp",
      direction: "outbound",
      message_type: "text",
      delivery_state: "sent",
      fallback_used: sender.is_fallback,
      sent_at: now,
      message_body: message,
      provider_message_id: wamid,
      recipient: recipientDigits,
      metadata: {
        ...(params.metadata || {}),
        phone_number_id: phoneNumberId,
      },
    })
    .select(
      "id, sent_at, stage, channel, direction, message_type, delivery_state, fallback_used, message_body, provider_message_id, reply_to_wamid, recipient, metadata",
    )
    .single();

  if (insertErr) {
    console.error("[whatsapp-send] DB insert error:", insertErr.message);
  }

  return {
    ok: true,
    wamid,
    message: (inserted as Record<string, unknown> | null) ?? null,
    window,
  };
}
