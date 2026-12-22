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

async function resolveSenderCreds(accountId: string) {
  const sender = await resolveAccountWhatsAppSender(accountId);
  const phoneNumberId = sender.phone_number_id || PLATFORM_FALLBACK_WHATSAPP_PHONE_ID;
  const metaToken = sender.is_fallback
    ? process.env.META_SYSTEM_USER_TOKEN || ""
    : sender.access_token || process.env.META_SYSTEM_USER_TOKEN || "";
  return { sender, phoneNumberId, metaToken };
}

async function check24hWindow(
  admin: SupabaseClient,
  accountId: string,
  candidateId: string,
): Promise<{ window: WhatsAppWindowStatus; closedResult?: SendWhatsAppTextResult }> {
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
      window,
      closedResult: {
        ok: false,
        status: 409,
        code: "whatsapp_window_closed",
        error:
          "The 24-hour WhatsApp reply window is closed. Free-form replies can only be sent within 24 hours of a candidate's reply.",
        window,
      },
    };
  }
  return { window };
}

async function dispatchMetaPayloadAndLog({
  admin,
  accountId,
  candidateId,
  applicationId,
  roundInstanceId,
  recipientDigits,
  stage,
  messageType,
  messageBody,
  metaPayload,
  metadata,
  window,
}: {
  admin: SupabaseClient;
  accountId: string;
  candidateId: string;
  applicationId?: string | null;
  roundInstanceId?: string | null;
  recipientDigits: string;
  stage: string;
  messageType: string;
  messageBody: string;
  metaPayload: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  window: WhatsAppWindowStatus;
}): Promise<SendWhatsAppTextResult> {
  const { sender, phoneNumberId, metaToken } = await resolveSenderCreds(accountId);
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
        ...metaPayload,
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
      application_id: applicationId ?? null,
      round_instance_id: roundInstanceId ?? null,
      stage,
      channel: "whatsapp",
      direction: "outbound",
      message_type: messageType,
      delivery_state: "sent",
      fallback_used: sender.is_fallback,
      sent_at: now,
      message_body: messageBody,
      provider_message_id: wamid,
      recipient: recipientDigits,
      metadata: {
        ...(metadata || {}),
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

/**
 * Checks Meta's 24-hour customer service window, sends a free-form WhatsApp text message
 * using the account's configured WABA (or platform fallback), and logs it to `outreach_log`.
 */
export async function sendWhatsAppTextMessage(
  params: SendWhatsAppTextParams,
): Promise<SendWhatsAppTextResult> {
  const { window, closedResult } = await check24hWindow(
    params.admin,
    params.accountId,
    params.candidateId,
  );
  if (closedResult) return closedResult;

  return dispatchMetaPayloadAndLog({
    admin: params.admin,
    accountId: params.accountId,
    candidateId: params.candidateId,
    applicationId: params.applicationId,
    roundInstanceId: params.roundInstanceId,
    recipientDigits: params.recipientDigits,
    stage: params.stage,
    messageType: "text",
    messageBody: params.message,
    metaPayload: {
      type: "text",
      text: {
        preview_url: false,
        body: params.message,
      },
    },
    metadata: params.metadata,
    window,
  });
}

/**
 * Uploads a media file directly to Meta's Cloud API Media endpoint (`POST /{phone_number_id}/media`)
 * and returns the `mediaId` for immediate sending.
 */
export async function uploadWhatsAppMedia({
  accountId,
  fileBuffer,
  fileName,
  mimeType,
}: {
  accountId: string;
  fileBuffer: ArrayBuffer | Uint8Array;
  fileName: string;
  mimeType: string;
}): Promise<string> {
  const { phoneNumberId, metaToken } = await resolveSenderCreds(accountId);
  if (!metaToken) {
    throw new Error("WhatsApp sending credentials are not configured.");
  }
  const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";
  const fd = new FormData();
  fd.append("messaging_product", "whatsapp");
  fd.append("type", mimeType);
  fd.append(
    "file",
    new Blob([new Uint8Array(fileBuffer)], { type: mimeType }),
    fileName || "attachment",
  );

  const res = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/media`, {
    method: "POST",
    headers: { Authorization: `Bearer ${metaToken}` },
    body: fd,
  });
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!res.ok || !json.id) {
    throw new Error(json.error?.message || `Meta media upload failed (${res.status})`);
  }
  return json.id;
}

export async function sendWhatsAppMediaMessage(params: {
  admin: SupabaseClient;
  accountId: string;
  candidateId: string;
  applicationId?: string | null;
  roundInstanceId?: string | null;
  recipientDigits: string;
  mediaType: "image" | "document" | "video" | "audio";
  mediaId?: string;
  mediaUrl?: string;
  caption?: string;
  filename?: string;
  stage?: string;
}): Promise<SendWhatsAppTextResult> {
  const { window, closedResult } = await check24hWindow(
    params.admin,
    params.accountId,
    params.candidateId,
  );
  if (closedResult) return closedResult;

  const mediaObj: Record<string, unknown> = params.mediaId
    ? { id: params.mediaId }
    : { link: params.mediaUrl };
  if (params.caption && params.mediaType !== "audio") {
    mediaObj.caption = params.caption;
  }
  if (params.filename && params.mediaType === "document") {
    mediaObj.filename = params.filename;
  }

  return dispatchMetaPayloadAndLog({
    admin: params.admin,
    accountId: params.accountId,
    candidateId: params.candidateId,
    applicationId: params.applicationId,
    roundInstanceId: params.roundInstanceId,
    recipientDigits: params.recipientDigits,
    stage: params.stage || "recruiter_reply",
    messageType: params.mediaType,
    messageBody: params.caption || `[${params.mediaType}: ${params.filename || "attachment"}]`,
    metaPayload: {
      type: params.mediaType,
      [params.mediaType]: mediaObj,
    },
    metadata: {
      attachment: {
        filename: params.filename,
        media_id: params.mediaId,
        media_type: params.mediaType,
      },
    },
    window,
  });
}

export async function sendWhatsAppInteractiveMessage(params: {
  admin: SupabaseClient;
  accountId: string;
  candidateId: string;
  applicationId?: string | null;
  recipientDigits: string;
  interactive: Record<string, unknown>;
  fallbackText: string;
  stage?: string;
}): Promise<SendWhatsAppTextResult> {
  const { window, closedResult } = await check24hWindow(
    params.admin,
    params.accountId,
    params.candidateId,
  );
  if (closedResult) return closedResult;

  return dispatchMetaPayloadAndLog({
    admin: params.admin,
    accountId: params.accountId,
    candidateId: params.candidateId,
    applicationId: params.applicationId,
    recipientDigits: params.recipientDigits,
    stage: params.stage || "recruiter_reply",
    messageType: "interactive",
    messageBody: params.fallbackText,
    metaPayload: {
      type: "interactive",
      interactive: params.interactive,
    },
    metadata: { interactive: params.interactive },
    window,
  });
}

/**
 * Sends an approved Meta template message (works even when the 24-hour customer service window is closed).
 */
export async function sendWhatsAppTemplateMessage(params: {
  admin: SupabaseClient;
  accountId: string;
  candidateId: string;
  applicationId?: string | null;
  roundInstanceId?: string | null;
  recipientDigits: string;
  templateName: string;
  languageCode?: string;
  bodyParams?: string[];
  stage?: string;
}): Promise<SendWhatsAppTextResult> {
  const components: Array<Record<string, unknown>> = [];
  if (params.bodyParams && params.bodyParams.length > 0) {
    components.push({
      type: "body",
      parameters: params.bodyParams.map((text) => ({ type: "text", text })),
    });
  }

  return dispatchMetaPayloadAndLog({
    admin: params.admin,
    accountId: params.accountId,
    candidateId: params.candidateId,
    applicationId: params.applicationId,
    roundInstanceId: params.roundInstanceId,
    recipientDigits: params.recipientDigits,
    stage: params.stage || "recruiter_template",
    messageType: "template",
    messageBody: `[Template: ${params.templateName}]`,
    metaPayload: {
      type: "template",
      template: {
        name: params.templateName,
        language: { code: params.languageCode || "en" },
        ...(components.length > 0 ? { components } : {}),
      },
    },
    metadata: {
      template_name: params.templateName,
      body_params: params.bodyParams || [],
    },
    window: { windowOpen: false, lastInboundAt: null, windowExpiresAt: null, remainingMs: 0 },
  });
}

export async function markWhatsAppMessageRead({
  accountId,
  wamid,
  showTypingIndicator = false,
}: {
  accountId: string;
  wamid: string;
  showTypingIndicator?: boolean;
}): Promise<void> {
  const { phoneNumberId, metaToken } = await resolveSenderCreds(accountId);
  if (!metaToken || !wamid) return;
  const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";
  await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${metaToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      status: "read",
      message_id: wamid,
      ...(showTypingIndicator ? { typing_indicator: { type: "text" } } : {}),
    }),
  }).catch(() => {});
}

export async function sendWhatsAppReaction({
  accountId,
  recipientDigits,
  targetWamid,
  emoji,
}: {
  accountId: string;
  recipientDigits: string;
  targetWamid: string;
  emoji: string;
}): Promise<boolean> {
  const { phoneNumberId, metaToken } = await resolveSenderCreds(accountId);
  if (!metaToken || !targetWamid) return false;
  const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";
  const res = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${metaToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipientDigits,
      type: "reaction",
      reaction: { message_id: targetWamid, emoji },
    }),
  });
  return res.ok;
}
