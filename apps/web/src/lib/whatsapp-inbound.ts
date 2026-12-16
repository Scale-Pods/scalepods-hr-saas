import type { SupabaseClient } from "@supabase/supabase-js";
import { PLATFORM_FALLBACK_WHATSAPP_PHONE_ID } from "@/lib/channel-integrations";
import { BUCKETS } from "@/lib/storage";

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const OPT_OUT_KEYWORDS = new Set(["stop", "unsubscribe", "opt out", "optout", "cancel"]);

export interface WhatsAppWindowStatus {
  windowOpen: boolean;
  lastInboundAt: string | null;
  windowExpiresAt: string | null;
  remainingMs: number;
}

/**
 * Computes whether Meta's 24-hour customer service window is currently open
 * based on the candidate's most recent inbound WhatsApp message timestamp.
 */
export function computeWhatsAppWindow(
  lastInboundAt: string | null | undefined,
  nowMs = Date.now(),
): WhatsAppWindowStatus {
  if (!lastInboundAt) {
    return {
      windowOpen: false,
      lastInboundAt: null,
      windowExpiresAt: null,
      remainingMs: 0,
    };
  }
  const inboundMs = new Date(lastInboundAt).getTime();
  if (Number.isNaN(inboundMs)) {
    return {
      windowOpen: false,
      lastInboundAt: null,
      windowExpiresAt: null,
      remainingMs: 0,
    };
  }
  const expiresMs = inboundMs + TWENTY_FOUR_HOURS_MS;
  const remainingMs = Math.max(0, expiresMs - nowMs);
  return {
    windowOpen: remainingMs > 0,
    lastInboundAt,
    windowExpiresAt: new Date(expiresMs).toISOString(),
    remainingMs,
  };
}

export interface ParsedInboundMessage {
  wamid: string;
  fromDigits: string;
  sentAt: string;
  messageType: string;
  bodyText: string;
  replyToWamid: string | null;
  quickReplyPayload: string | null;
  mediaId: string | null;
  mediaFilename: string | null;
  mediaMimeType: string | null;
  isOptOut: boolean;
}

/**
 * Extracts normalized fields from a Meta WhatsApp Cloud API `messages[]` item.
 */
export function parseInboundWhatsAppMessage(
  msg: Record<string, unknown>,
): ParsedInboundMessage | null {
  const wamid = String(msg.id || "").trim();
  const fromDigits = String(msg.from || "").replace(/\D/g, "");
  if (!wamid || !fromDigits) return null;

  const rawTs = Number(msg.timestamp);
  const sentAt =
    Number.isFinite(rawTs) && rawTs > 0
      ? new Date(rawTs * 1000).toISOString()
      : new Date().toISOString();

  const contextObj =
    msg.context && typeof msg.context === "object"
      ? (msg.context as Record<string, unknown>)
      : null;
  const replyToWamid = contextObj?.id ? String(contextObj.id) : null;

  const rawType = String(msg.type || "text").toLowerCase();
  let messageType = rawType;
  let bodyText = "";
  let quickReplyPayload: string | null = null;
  let mediaId: string | null = null;
  let mediaFilename: string | null = null;
  let mediaMimeType: string | null = null;

  if (rawType === "text") {
    const textObj = msg.text as Record<string, unknown> | undefined;
    bodyText = String(textObj?.body || "").trim();
  } else if (rawType === "button") {
    const btnObj = msg.button as Record<string, unknown> | undefined;
    bodyText = String(btnObj?.text || btnObj?.payload || "Button reply").trim();
    quickReplyPayload = btnObj?.payload ? String(btnObj.payload) : bodyText;
  } else if (rawType === "interactive") {
    const inter = msg.interactive as Record<string, unknown> | undefined;
    const interType = String(inter?.type || "");
    if (interType === "button_reply") {
      const br = inter?.button_reply as Record<string, unknown> | undefined;
      bodyText = String(br?.title || br?.id || "Button reply").trim();
      quickReplyPayload = br?.id ? String(br.id) : bodyText;
    } else if (interType === "list_reply") {
      const lr = inter?.list_reply as Record<string, unknown> | undefined;
      bodyText = String(lr?.title || lr?.id || "List selection").trim();
      quickReplyPayload = lr?.id ? String(lr.id) : bodyText;
    } else if (interType === "nfm_reply") {
      const nfm = inter?.nfm_reply as Record<string, unknown> | undefined;
      bodyText = String(nfm?.body || "Completed WhatsApp Flow").trim();
      quickReplyPayload = nfm?.response_json ? String(nfm.response_json) : null;
      messageType = "flow_reply";
    } else {
      bodyText = "Interactive reply";
    }
  } else if (
    rawType === "document" ||
    rawType === "image" ||
    rawType === "audio" ||
    rawType === "video"
  ) {
    const mediaObj = msg[rawType] as Record<string, unknown> | undefined;
    mediaId = mediaObj?.id ? String(mediaObj.id) : null;
    mediaFilename = mediaObj?.filename ? String(mediaObj.filename) : null;
    mediaMimeType = mediaObj?.mime_type ? String(mediaObj.mime_type) : null;
    const caption = mediaObj?.caption ? String(mediaObj.caption).trim() : "";
    bodyText =
      caption ||
      (mediaFilename ? `Sent ${rawType}: ${mediaFilename}` : `Sent ${rawType} attachment`);
  } else {
    bodyText = `[${rawType} message]`;
  }

  const normalized = bodyText.trim().toLowerCase();
  const isOptOut = OPT_OUT_KEYWORDS.has(normalized);

  return {
    wamid,
    fromDigits,
    sentAt,
    messageType,
    bodyText,
    replyToWamid,
    quickReplyPayload,
    mediaId,
    mediaFilename,
    mediaMimeType,
    isOptOut,
  };
}

async function resolveInboundTenantAndCandidate(
  supabaseAdmin: SupabaseClient,
  params: {
    phoneNumberId: string;
    fromDigits: string;
    replyToWamid: string | null;
  },
): Promise<{
  accountId: string;
  candidateId: string;
  applicationId: string | null;
  roundInstanceId: string | null;
  accessToken: string | null;
} | null> {
  const last10 = params.fromDigits.slice(-10);

  // 1. Check if this phone_number_id belongs to a connected tenant WABA
  if (params.phoneNumberId && params.phoneNumberId !== PLATFORM_FALLBACK_WHATSAPP_PHONE_ID) {
    const { data: integration } = await supabaseAdmin
      .from("account_channel_integrations")
      .select("account_id, access_token")
      .eq("channel", "whatsapp")
      .eq("phone_number_id", params.phoneNumberId)
      .eq("status", "active")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (integration?.account_id) {
      const { data: candidate } = await supabaseAdmin
        .from("candidates")
        .select("id")
        .eq("account_id", integration.account_id)
        .ilike("phone", `%${last10}%`)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (candidate?.id) {
        const { data: latestApp } = await supabaseAdmin
          .from("applications")
          .select("id")
          .eq("account_id", integration.account_id)
          .eq("candidate_id", candidate.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        return {
          accountId: integration.account_id,
          candidateId: candidate.id,
          applicationId: latestApp?.id ?? null,
          roundInstanceId: null,
          accessToken: integration.access_token || process.env.META_SYSTEM_USER_TOKEN || null,
        };
      }
    }
  }

  // 2. Fallback line (or unmatched WABA): match by replyToWamid first
  if (params.replyToWamid) {
    const { data: parentLog } = await supabaseAdmin
      .from("outreach_log")
      .select("account_id, candidate_id, application_id, round_instance_id")
      .eq("provider_message_id", params.replyToWamid)
      .limit(1)
      .maybeSingle();

    if (parentLog?.account_id && parentLog?.candidate_id) {
      return {
        accountId: parentLog.account_id,
        candidateId: parentLog.candidate_id,
        applicationId: parentLog.application_id ?? null,
        roundInstanceId: parentLog.round_instance_id ?? null,
        accessToken: process.env.META_SYSTEM_USER_TOKEN || null,
      };
    }
  }

  // 3. Fallback: match most recent outbound WhatsApp outreach to this candidate phone
  const { data: candidates } = await supabaseAdmin
    .from("candidates")
    .select("id, account_id")
    .ilike("phone", `%${last10}%`)
    .order("created_at", { ascending: false })
    .limit(5);

  if (!candidates || candidates.length === 0) return null;

  const candIds = candidates.map((c) => c.id);
  const { data: recentOutreach } = await supabaseAdmin
    .from("outreach_log")
    .select("account_id, candidate_id, application_id, round_instance_id")
    .in("candidate_id", candIds)
    .eq("channel", "whatsapp")
    .eq("direction", "outbound")
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (recentOutreach?.account_id && recentOutreach?.candidate_id) {
    return {
      accountId: recentOutreach.account_id,
      candidateId: recentOutreach.candidate_id,
      applicationId: recentOutreach.application_id ?? null,
      roundInstanceId: recentOutreach.round_instance_id ?? null,
      accessToken: process.env.META_SYSTEM_USER_TOKEN || null,
    };
  }

  const fallbackCand = candidates[0];
  return {
    accountId: fallbackCand.account_id,
    candidateId: fallbackCand.id,
    applicationId: null,
    roundInstanceId: null,
    accessToken: process.env.META_SYSTEM_USER_TOKEN || null,
  };
}

async function downloadAndStoreInboundMedia(
  supabaseAdmin: SupabaseClient,
  params: {
    mediaId: string;
    accessToken: string;
    accountId: string;
    candidateId: string;
    filename: string | null;
    mimeType: string | null;
  },
): Promise<{ path: string; bucket: string; filename: string; mimeType: string } | null> {
  const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";
  try {
    const metaRes = await fetch(`https://graph.facebook.com/${graphVersion}/${params.mediaId}`, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!metaRes.ok) return null;
    const metaJson = (await metaRes.json()) as { url?: string; mime_type?: string };
    if (!metaJson.url) return null;

    const fileRes = await fetch(metaJson.url, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });
    if (!fileRes.ok) return null;

    const buf = Buffer.from(await fileRes.arrayBuffer());
    const resolvedMime = params.mimeType || metaJson.mime_type || "application/octet-stream";
    const ext = resolvedMime.split("/")[1]?.split(";")[0] || "bin";
    const safeName = (params.filename || `whatsapp-${params.mediaId}.${ext}`).replace(
      /[^a-zA-Z0-9._-]/g,
      "_",
    );
    const storagePath = `whatsapp-inbound/${params.accountId}/${params.candidateId}/${Date.now()}-${safeName}`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from(BUCKETS.resumes)
      .upload(storagePath, buf, { contentType: resolvedMime, upsert: false });

    if (uploadErr) {
      console.warn("[whatsapp-inbound] Storage upload failed:", uploadErr.message);
      return null;
    }

    return {
      path: storagePath,
      bucket: BUCKETS.resumes,
      filename: safeName,
      mimeType: resolvedMime,
    };
  } catch (err) {
    console.warn("[whatsapp-inbound] Media download error:", err);
    return null;
  }
}

export interface ProcessInboundWhatsAppResult {
  stored: boolean;
  reason?: string;
  context?: {
    accountId: string;
    candidateId: string;
    applicationId: string | null;
    roundInstanceId: string | null;
    inboundWamid: string;
    fromDigits: string;
    inboundText: string;
    isOptOut: boolean;
    messageType: string;
  };
}

/**
 * Processes a single inbound WhatsApp message webhook item:
 * deduplicates, resolves tenant & candidate, handles opt-out/quick-reply/media triggers,
 * and logs the inbound message to `outreach_log`.
 */
export async function processInboundWhatsAppMessage(
  supabaseAdmin: SupabaseClient,
  params: {
    phoneNumberId: string;
    message: Record<string, unknown>;
    contactName?: string;
  },
): Promise<ProcessInboundWhatsAppResult> {
  const parsed = parseInboundWhatsAppMessage(params.message);
  if (!parsed) {
    return { stored: false, reason: "unparseable_message" };
  }

  // Deduplicate Meta webhook retries by provider_message_id
  const { data: existing } = await supabaseAdmin
    .from("outreach_log")
    .select("id")
    .eq("provider_message_id", parsed.wamid)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    return { stored: false, reason: "duplicate_wamid" };
  }

  const resolved = await resolveInboundTenantAndCandidate(supabaseAdmin, {
    phoneNumberId: params.phoneNumberId,
    fromDigits: parsed.fromDigits,
    replyToWamid: parsed.replyToWamid,
  });

  if (!resolved) {
    console.warn(
      `[whatsapp-inbound] Could not match candidate for inbound message ${parsed.wamid} from ${parsed.fromDigits}`,
    );
    return { stored: false, reason: "candidate_not_found" };
  }

  // Opt-out keyword trigger (whatsapp_opt_in lives on applications)
  if (parsed.isOptOut) {
    await supabaseAdmin
      .from("applications")
      .update({ whatsapp_opt_in: false })
      .eq("candidate_id", resolved.candidateId)
      .eq("account_id", resolved.accountId);
  }

  // Inbound media / document capture (best-effort)
  let attachment: {
    path: string;
    bucket: string;
    filename: string;
    mimeType: string;
  } | null = null;
  if (parsed.mediaId && resolved.accessToken) {
    attachment = await downloadAndStoreInboundMedia(supabaseAdmin, {
      mediaId: parsed.mediaId,
      accessToken: resolved.accessToken,
      accountId: resolved.accountId,
      candidateId: resolved.candidateId,
      filename: parsed.mediaFilename,
      mimeType: parsed.mediaMimeType,
    });
  }

  const metadata: Record<string, unknown> = {
    whatsapp_from: parsed.fromDigits,
    phone_number_id: params.phoneNumberId,
    ...(params.contactName ? { contact_name: params.contactName } : {}),
    ...(parsed.quickReplyPayload ? { quick_reply_payload: parsed.quickReplyPayload } : {}),
    ...(parsed.isOptOut ? { opt_out_triggered: true } : {}),
    ...(attachment ? { attachment } : {}),
  };

  const { error: insertErr } = await supabaseAdmin.from("outreach_log").insert({
    account_id: resolved.accountId,
    candidate_id: resolved.candidateId,
    application_id: resolved.applicationId,
    round_instance_id: resolved.roundInstanceId,
    stage: parsed.quickReplyPayload ? "candidate_quick_reply" : "candidate_reply",
    channel: "whatsapp",
    direction: "inbound",
    message_type: parsed.messageType,
    delivery_state: "received",
    fallback_used: params.phoneNumberId === PLATFORM_FALLBACK_WHATSAPP_PHONE_ID,
    sent_at: parsed.sentAt,
    message_body: parsed.bodyText,
    provider_message_id: parsed.wamid,
    reply_to_wamid: parsed.replyToWamid,
    recipient: params.phoneNumberId || null,
    metadata,
  });

  if (insertErr) {
    console.error("[whatsapp-inbound] Failed to insert outreach_log:", insertErr.message);
    return { stored: false, reason: "db_insert_error" };
  }

  return {
    stored: true,
    context: {
      accountId: resolved.accountId,
      candidateId: resolved.candidateId,
      applicationId: resolved.applicationId,
      roundInstanceId: resolved.roundInstanceId,
      inboundWamid: parsed.wamid,
      fromDigits: parsed.fromDigits,
      inboundText: parsed.bodyText,
      isOptOut: parsed.isOptOut,
      messageType: parsed.messageType,
    },
  };
}
