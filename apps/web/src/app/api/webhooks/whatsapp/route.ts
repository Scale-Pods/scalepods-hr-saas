import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { processInboundWhatsAppMessage } from "@/lib/whatsapp-inbound";
import { maybeAutoReplyWhatsApp } from "@/lib/whatsapp-reply-agent";
import type {
  WhatsAppTemplateStatus,
  WhatsAppTemplateStatusRecord,
} from "@/lib/whatsapp-templates";

function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): boolean {
  if (!signatureHeader?.startsWith("sha256=")) {
    return false;
  }
  const expected = `sha256=${crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

async function updateOutreachStatus(
  supabaseAdmin: SupabaseClient,
  row: { id: string; metadata?: unknown },
  params: { status: string; wamid: string; errors: unknown[] },
) {
  const existingMeta =
    row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {};

  const nextMetadata: Record<string, unknown> = {
    ...existingMeta,
    whatsapp_status: params.status,
    whatsapp_status_at: new Date().toISOString(),
    ...(params.errors.length > 0 ? { whatsapp_errors: params.errors } : {}),
  };

  const updatePayload: Record<string, unknown> = {
    delivery_state: params.status,
    metadata: nextMetadata,
  };
  if (params.wamid) {
    updatePayload.provider_message_id = params.wamid;
  }

  await supabaseAdmin.from("outreach_log").update(updatePayload).eq("id", row.id);
}

// GET: Meta WhatsApp Webhook Verification Challenge
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken =
    process.env.WHATSAPP_VERIFY_TOKEN ||
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ||
    "scalepods_whatsapp_verify_token";

  if (mode === "subscribe" && token === expectedToken) {
    console.log("[api/webhooks/whatsapp] Webhook verified successfully.");
    return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }

  console.warn("[api/webhooks/whatsapp] Verification failed for token:", token);
  return NextResponse.json({ error: "Forbidden: verification token mismatch" }, { status: 403 });
}

// POST: Meta WhatsApp Statuses (delivered, read, sent, failed) & Inbound Messages
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    if (!rawBody) {
      return NextResponse.json({ status: "ignored_empty_payload" }, { status: 200 });
    }

    const appSecret = process.env.META_APP_SECRET || "";
    if (appSecret) {
      const sig = req.headers.get("x-hub-signature-256");
      if (!verifyMetaSignature(rawBody, sig, appSecret)) {
        console.warn("[api/webhooks/whatsapp] Invalid X-Hub-Signature-256 header");
        return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
      }
    }

    let body: Record<string, unknown> | null = null;
    try {
      body = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ status: "ignored_invalid_json" }, { status: 200 });
    }
    if (!body) {
      return NextResponse.json({ status: "ignored_empty_payload" }, { status: 200 });
    }

    const env = getEnv();
    const serviceRoleKey =
      env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const supabaseAdmin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Check for Meta structure: entry[].changes[].value
    const entries = Array.isArray(body.entry) ? (body.entry as Array<Record<string, unknown>>) : [];
    for (const entry of entries) {
      const changes = Array.isArray(entry.changes)
        ? (entry.changes as Array<Record<string, unknown>>)
        : [];
      for (const change of changes) {
        const val = change.value as Record<string, unknown> | undefined;
        if (!val) continue;

        // 0. Process Template Approval Status Updates (message_template_status_update)
        if (change.field === "message_template_status_update" && entry.id) {
          const wabaId = String(entry.id);
          const templateName = String(val.message_template_name || "").trim();
          const eventStatus = String(val.event || "")
            .toUpperCase()
            .trim() as WhatsAppTemplateStatus;
          const language = String(val.message_template_language || "en").trim();
          const reason = val.reason ? String(val.reason) : undefined;

          if (templateName && eventStatus) {
            const { data: rows } = await supabaseAdmin
              .from("account_channel_integrations")
              .select("id, account_id, metadata")
              .eq("channel", "whatsapp")
              .eq("waba_id", wabaId)
              .eq("status", "active");

            const now = new Date().toISOString();
            const approvalState =
              eventStatus === "APPROVED"
                ? "approved"
                : eventStatus === "REJECTED" ||
                    eventStatus === "DISABLED" ||
                    eventStatus === "PAUSED"
                  ? "rejected"
                  : "pending";
            for (const row of rows || []) {
              const existingMeta = (row.metadata || {}) as Record<string, unknown>;
              const existingTemplates = (existingMeta.templates || {}) as Record<
                string,
                WhatsAppTemplateStatusRecord
              >;
              const prev = existingTemplates[templateName];
              const updatedTemplates: Record<string, WhatsAppTemplateStatusRecord> = {
                ...existingTemplates,
                [templateName]: {
                  name: templateName,
                  language: prev?.language || language,
                  status: eventStatus,
                  category: prev?.category,
                  meta_id: val.message_template_id
                    ? String(val.message_template_id)
                    : prev?.meta_id,
                  rejected_reason: reason && reason !== "NONE" ? reason : undefined,
                  updated_at: now,
                },
              };

              await supabaseAdmin
                .from("account_channel_integrations")
                .update({
                  metadata: {
                    ...existingMeta,
                    templates: updatedTemplates,
                    templates_synced_at: now,
                  },
                  updated_at: now,
                })
                .eq("id", row.id);

              if (row.account_id) {
                await supabaseAdmin
                  .from("notification_templates")
                  .update({
                    approval_state: approvalState,
                    locale: prev?.language || language,
                    updated_at: now,
                  })
                  .eq("account_id", row.account_id)
                  .eq("channel", "whatsapp")
                  .eq("meta_template_name", templateName);
              }
            }
          }
          continue;
        }

        // 1. Process Status Updates (delivered, read, sent, failed)
        if (Array.isArray(val.statuses)) {
          for (const statusObj of val.statuses as Array<Record<string, unknown>>) {
            const wamid = String(statusObj.id || "");
            const status = String(statusObj.status || "")
              .toLowerCase()
              .trim();
            const recipient = String(statusObj.recipient_id || "").replace(/\D/g, "");
            const errors = Array.isArray(statusObj.errors) ? statusObj.errors : [];

            if (!status) continue;

            console.log(
              `[api/webhooks/whatsapp] Processing status event: "${status}" for message: ${wamid}, recipient: ${recipient}`,
            );
            if (errors.length > 0 || status === "failed") {
              console.warn(
                `[api/webhooks/whatsapp] Failure details for ${wamid} (${recipient}):`,
                JSON.stringify(errors),
              );
            }

            // Attempt 1: Match exactly by provider_message_id
            if (wamid) {
              const { data: matchedByMsgId } = await supabaseAdmin
                .from("outreach_log")
                .select("id, metadata")
                .eq("provider_message_id", wamid);

              if (matchedByMsgId && matchedByMsgId.length > 0) {
                for (const row of matchedByMsgId) {
                  await updateOutreachStatus(supabaseAdmin, row, { status, wamid, errors });
                }
                console.log(
                  `[api/webhooks/whatsapp] Successfully updated ${matchedByMsgId.length} outreach_log row(s) to "${status}" via message ID.`,
                );
                continue;
              }
            }

            // Attempt 2: Fallback to matching by candidate recipient phone
            if (recipient) {
              const cleanedPhone = recipient.slice(-10); // match last 10 digits
              const { data: candidates } = await supabaseAdmin
                .from("candidates")
                .select("id")
                .ilike("phone", `%${cleanedPhone}%`)
                .limit(5);

              if (candidates && candidates.length > 0) {
                const candIds = candidates.map((c) => c.id);
                // Update latest whatsapp dispatch for this candidate
                const { data: latestOutreach } = await supabaseAdmin
                  .from("outreach_log")
                  .select("id, metadata")
                  .in("candidate_id", candIds)
                  .eq("channel", "whatsapp")
                  .order("sent_at", { ascending: false })
                  .limit(1);

                if (latestOutreach && latestOutreach.length > 0) {
                  await updateOutreachStatus(supabaseAdmin, latestOutreach[0], {
                    status,
                    wamid,
                    errors,
                  });

                  console.log(
                    `[api/webhooks/whatsapp] Successfully updated latest candidate outreach (${latestOutreach[0].id}) to "${status}".`,
                  );
                }
              }
            }
          }
        }

        // 2. Process Inbound Messages (candidate replies, quick-reply buttons, documents)
        if (Array.isArray(val.messages)) {
          const metaObj =
            val.metadata && typeof val.metadata === "object"
              ? (val.metadata as Record<string, unknown>)
              : {};
          const phoneNumberId = String(metaObj.phone_number_id || "").trim();
          const contacts = Array.isArray(val.contacts)
            ? (val.contacts as Array<Record<string, unknown>>)
            : [];
          const contactName =
            contacts[0]?.profile &&
            typeof contacts[0].profile === "object" &&
            (contacts[0].profile as Record<string, unknown>).name
              ? String((contacts[0].profile as Record<string, unknown>).name)
              : undefined;

          for (const msgObj of val.messages as Array<Record<string, unknown>>) {
            const result = await processInboundWhatsAppMessage(supabaseAdmin, {
              phoneNumberId,
              message: msgObj,
              contactName,
            });
            console.log(
              `[api/webhooks/whatsapp] Inbound message result (${phoneNumberId || "unknown"}):`,
              JSON.stringify({ stored: result.stored, reason: result.reason }),
            );

            if (result.stored && result.context) {
              try {
                const autoReply = await maybeAutoReplyWhatsApp(supabaseAdmin, result.context);
                console.log(
                  `[api/webhooks/whatsapp] Auto-reply result (${result.context.accountId}):`,
                  JSON.stringify(autoReply),
                );
              } catch (autoErr) {
                console.warn("[api/webhooks/whatsapp] Auto-reply error (non-fatal):", autoErr);
              }
            }
          }
        }
      }
    }

    // Always respond 200 OK to Meta to acknowledge receipt promptly
    return NextResponse.json({ success: true, processed: true }, { status: 200 });
  } catch (err) {
    console.error("[api/webhooks/whatsapp] Error handling webhook:", err);
    // Respond 200 to prevent Meta from disabling the webhook endpoint on transient error
    return NextResponse.json(
      { success: false, error: "Internal processing error" },
      { status: 200 },
    );
  }
}
