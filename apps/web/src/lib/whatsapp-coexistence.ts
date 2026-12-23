import type { SupabaseClient } from "@supabase/supabase-js";

export interface CoexistenceState {
  enabled: boolean;
  sync_status: "pending" | "syncing" | "synced" | "disconnected" | "error";
  contacts_synced: number;
  history_synced: number;
  history_progress?: number;
  connected_at?: string;
  last_synced_at?: string;
  last_error?: string;
}

export interface CoexistenceContactRecord {
  phone_number: string;
  full_name?: string;
  first_name?: string;
  action?: string;
  synced_at: string;
}

/**
 * Triggers Meta's Coexistence SMB App Data sync (`smb_app_state_sync` for contacts
 * or `history` for past chats) on a connected WhatsApp Business App phone number.
 */
export async function triggerSmbAppDataSync({
  phoneNumberId,
  accessToken,
  syncType,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  phoneNumberId: string;
  accessToken: string;
  syncType: "smb_app_state_sync" | "history";
  graphVersion?: string;
}): Promise<{ request_id?: string }> {
  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/smb_app_data`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        sync_type: syncType,
      }),
    },
  );

  const json = (await res.json().catch(() => ({}))) as {
    request_id?: string;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json.error?.message || `Meta SMB sync (${syncType}) failed (${res.status})`);
  }
  return { request_id: json.request_id };
}

async function resolveIntegrationByPhoneOrWaba(
  supabaseAdmin: SupabaseClient,
  { phoneNumberId, wabaId }: { phoneNumberId?: string; wabaId?: string },
) {
  if (phoneNumberId) {
    const { data } = await supabaseAdmin
      .from("account_channel_integrations")
      .select("id, account_id, metadata")
      .eq("channel", "whatsapp")
      .eq("phone_number_id", phoneNumberId)
      .eq("status", "active")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) return data;
  }
  if (wabaId) {
    const { data } = await supabaseAdmin
      .from("account_channel_integrations")
      .select("id, account_id, metadata")
      .eq("channel", "whatsapp")
      .eq("waba_id", wabaId)
      .eq("status", "active")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data) return data;
  }
  return null;
}

async function findCandidateIdByPhone(
  supabaseAdmin: SupabaseClient,
  accountId: string,
  digits: string,
): Promise<{ candidateId: string; applicationId: string | null } | null> {
  const clean = digits.replace(/\D/g, "");
  if (clean.length < 7) return null;
  const last10 = clean.slice(-10);

  const { data: candidate } = await supabaseAdmin
    .from("candidates")
    .select("id")
    .eq("account_id", accountId)
    .ilike("phone", `%${last10}%`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!candidate?.id) return null;

  const { data: latestApp } = await supabaseAdmin
    .from("applications")
    .select("id")
    .eq("account_id", accountId)
    .eq("candidate_id", candidate.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return { candidateId: candidate.id, applicationId: latestApp?.id ?? null };
}

function extractMessageText(msg: Record<string, unknown>): { type: string; body: string } {
  const rawType = String(msg.type || "text").toLowerCase();
  if (rawType === "text") {
    const textObj = msg.text as Record<string, unknown> | undefined;
    return { type: "text", body: String(textObj?.body || "").trim() || "[text]" };
  }
  const mediaObj = msg[rawType] as Record<string, unknown> | undefined;
  const caption = mediaObj?.caption ? String(mediaObj.caption).trim() : "";
  const filename = mediaObj?.filename ? String(mediaObj.filename).trim() : "";
  return {
    type: rawType,
    body: caption || `[${rawType}${filename ? `: ${filename}` : ""}]`,
  };
}

/**
 * Processes `smb_message_echoes` webhooks (messages sent directly from the tenant's
 * WhatsApp Business mobile app) and logs them to `outreach_log` so the SaaS inbox stays in sync.
 */
export async function processSmbMessageEchoes(
  supabaseAdmin: SupabaseClient,
  params: {
    phoneNumberId?: string;
    wabaId?: string;
    echoes: Array<Record<string, unknown>>;
  },
): Promise<{ stored: number }> {
  const integration = await resolveIntegrationByPhoneOrWaba(supabaseAdmin, params);
  if (!integration?.account_id) return { stored: 0 };

  let stored = 0;
  for (const echo of params.echoes) {
    const wamid = String(echo.id || "").trim();
    const toDigits = String(echo.to || "").replace(/\D/g, "");
    if (!wamid || !toDigits) continue;

    const { data: existing } = await supabaseAdmin
      .from("outreach_log")
      .select("id")
      .eq("provider_message_id", wamid)
      .limit(1)
      .maybeSingle();
    if (existing?.id) continue;

    const match = await findCandidateIdByPhone(supabaseAdmin, integration.account_id, toDigits);
    if (!match) continue;

    const rawTs = Number(echo.timestamp);
    const sentAt =
      Number.isFinite(rawTs) && rawTs > 0
        ? new Date(rawTs * 1000).toISOString()
        : new Date().toISOString();
    const { type, body } = extractMessageText(echo);

    const { error } = await supabaseAdmin.from("outreach_log").insert({
      account_id: integration.account_id,
      candidate_id: match.candidateId,
      application_id: match.applicationId,
      stage: "mobile_app_echo",
      channel: "whatsapp",
      direction: "outbound",
      message_type: type,
      delivery_state: "sent",
      fallback_used: false,
      sent_at: sentAt,
      message_body: body,
      provider_message_id: wamid,
      recipient: toDigits,
      metadata: {
        source: "whatsapp_business_app",
        phone_number_id: params.phoneNumberId || null,
      },
    });
    if (!error) stored += 1;
  }

  return { stored };
}

/**
 * Processes `smb_app_state_sync` webhooks (contacts synced from the WhatsApp Business mobile app).
 */
export async function processSmbAppStateSync(
  supabaseAdmin: SupabaseClient,
  params: {
    phoneNumberId?: string;
    wabaId?: string;
    events: Array<Record<string, unknown>>;
  },
): Promise<{ synced: number }> {
  const integration = await resolveIntegrationByPhoneOrWaba(supabaseAdmin, params);
  if (!integration?.id) return { synced: 0 };

  const existingMeta = (integration.metadata || {}) as Record<string, unknown>;
  const existingContacts = Array.isArray(existingMeta.coexistence_contacts)
    ? (existingMeta.coexistence_contacts as CoexistenceContactRecord[])
    : [];
  const byPhone = new Map<string, CoexistenceContactRecord>(
    existingContacts.map((c) => [c.phone_number, c]),
  );

  const now = new Date().toISOString();
  let synced = 0;

  for (const ev of params.events) {
    if (String(ev.type || "").toLowerCase() !== "contact") continue;
    const contact = (ev.contact || {}) as Record<string, unknown>;
    const phone = String(contact.phone_number || "").replace(/\D/g, "");
    if (!phone) continue;

    const action = String(ev.action || "add").toLowerCase();
    if (action === "remove") {
      byPhone.delete(phone);
    } else {
      byPhone.set(phone, {
        phone_number: phone,
        full_name: contact.full_name ? String(contact.full_name) : undefined,
        first_name: contact.first_name ? String(contact.first_name) : undefined,
        action,
        synced_at: now,
      });
      synced += 1;
    }
  }

  const prevCoex = (existingMeta.coexistence || {}) as Partial<CoexistenceState>;
  const updatedList = Array.from(byPhone.values()).slice(0, 500);

  await supabaseAdmin
    .from("account_channel_integrations")
    .update({
      metadata: {
        ...existingMeta,
        coexistence_contacts: updatedList,
        coexistence: {
          ...prevCoex,
          enabled: true,
          sync_status: "synced",
          contacts_synced: updatedList.length,
          history_synced: prevCoex.history_synced || 0,
          last_synced_at: now,
        } satisfies CoexistenceState,
      },
      updated_at: now,
    })
    .eq("id", integration.id);

  return { synced };
}

/**
 * Processes `history` webhooks (historical chat threads & messages from the WhatsApp Business mobile app).
 */
export async function processSmbHistorySync(
  supabaseAdmin: SupabaseClient,
  params: {
    phoneNumberId?: string;
    wabaId?: string;
    historyItems: Array<Record<string, unknown>>;
    businessPhoneDigits?: string;
  },
): Promise<{ imported: number }> {
  const integration = await resolveIntegrationByPhoneOrWaba(supabaseAdmin, params);
  if (!integration?.id || !integration.account_id) return { imported: 0 };

  const existingMeta = (integration.metadata || {}) as Record<string, unknown>;
  const prevCoex = (existingMeta.coexistence || {}) as Partial<CoexistenceState>;
  const now = new Date().toISOString();

  let imported = 0;
  let latestProgress = prevCoex.history_progress ?? 0;

  for (const item of params.historyItems) {
    const metaObj = (item.metadata || {}) as Record<string, unknown>;
    if (typeof metaObj.progress === "number") {
      latestProgress = metaObj.progress;
    }

    const threads = Array.isArray(item.threads)
      ? (item.threads as Array<Record<string, unknown>>)
      : [];

    for (const thread of threads) {
      const threadPhone = String(thread.id || "").replace(/\D/g, "");
      const messages = Array.isArray(thread.messages)
        ? (thread.messages as Array<Record<string, unknown>>)
        : [];

      for (const msg of messages) {
        const wamid = String(msg.id || "").trim();
        if (!wamid) continue;

        const { data: existing } = await supabaseAdmin
          .from("outreach_log")
          .select("id")
          .eq("provider_message_id", wamid)
          .limit(1)
          .maybeSingle();
        if (existing?.id) continue;

        const fromDigits = String(msg.from || "").replace(/\D/g, "");
        const isEcho =
          Boolean(params.businessPhoneDigits && fromDigits === params.businessPhoneDigits) ||
          Boolean(msg.history_context && (msg.history_context as Record<string, unknown>).from_me);
        const candidatePhone = isEcho ? threadPhone : fromDigits || threadPhone;
        if (!candidatePhone) continue;

        const match = await findCandidateIdByPhone(
          supabaseAdmin,
          integration.account_id,
          candidatePhone,
        );
        if (!match) continue;

        const rawTs = Number(msg.timestamp);
        const sentAt =
          Number.isFinite(rawTs) && rawTs > 0 ? new Date(rawTs * 1000).toISOString() : now;
        const { type, body } = extractMessageText(msg);

        const { error } = await supabaseAdmin.from("outreach_log").insert({
          account_id: integration.account_id,
          candidate_id: match.candidateId,
          application_id: match.applicationId,
          stage: isEcho ? "mobile_app_echo" : "candidate_reply",
          channel: "whatsapp",
          direction: isEcho ? "outbound" : "inbound",
          message_type: type,
          delivery_state: isEcho ? "sent" : "received",
          fallback_used: false,
          sent_at: sentAt,
          message_body: body,
          provider_message_id: wamid,
          recipient: isEcho ? candidatePhone : null,
          metadata: {
            source: "whatsapp_business_app_history",
            phone_number_id: params.phoneNumberId || null,
          },
        });
        if (!error) imported += 1;
      }
    }
  }

  const totalHistory = (prevCoex.history_synced || 0) + imported;
  await supabaseAdmin
    .from("account_channel_integrations")
    .update({
      metadata: {
        ...existingMeta,
        coexistence: {
          ...prevCoex,
          enabled: true,
          sync_status: latestProgress >= 100 ? "synced" : "syncing",
          contacts_synced: prevCoex.contacts_synced || 0,
          history_synced: totalHistory,
          history_progress: latestProgress,
          last_synced_at: now,
        } satisfies CoexistenceState,
      },
      updated_at: now,
    })
    .eq("id", integration.id);

  return { imported };
}
