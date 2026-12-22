import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PLATFORM_FALLBACK_WHATSAPP_PHONE_ID,
  resolveAccountWhatsAppSender,
} from "@/lib/channel-integrations";
import { sendWhatsAppInteractiveMessage } from "@/lib/whatsapp-send";

async function resolveCallingCreds(accountId: string) {
  const sender = await resolveAccountWhatsAppSender(accountId);
  const phoneNumberId = sender.phone_number_id || PLATFORM_FALLBACK_WHATSAPP_PHONE_ID;
  const metaToken = sender.is_fallback
    ? process.env.META_SYSTEM_USER_TOKEN || ""
    : sender.access_token || process.env.META_SYSTEM_USER_TOKEN || "";
  return { phoneNumberId, metaToken };
}

export async function requestWhatsAppCallPermission({
  admin,
  accountId,
  candidateId,
  applicationId,
  recipientDigits,
  bodyText = "May we call you on WhatsApp regarding your interview?",
}: {
  admin: SupabaseClient;
  accountId: string;
  candidateId: string;
  applicationId?: string | null;
  recipientDigits: string;
  bodyText?: string;
}) {
  return sendWhatsAppInteractiveMessage({
    admin,
    accountId,
    candidateId,
    applicationId,
    recipientDigits,
    interactive: {
      type: "call_permission_request",
      action: {
        name: "call_permission_request",
      },
      body: {
        text: bodyText,
      },
    },
    fallbackText: `[Call permission request] ${bodyText}`,
    stage: "recruiter_call_permission",
  });
}

export async function initiateWhatsAppCall({
  accountId,
  recipientDigits,
  sdpOffer,
}: {
  accountId: string;
  recipientDigits: string;
  sdpOffer: string;
}): Promise<{ call_id?: string }> {
  const { phoneNumberId, metaToken } = await resolveCallingCreds(accountId);
  if (!metaToken) {
    throw new Error("WhatsApp calling credentials are not configured.");
  }
  const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";
  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/calls`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${metaToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: recipientDigits,
        action: "connect",
        session: {
          sdp_type: "offer",
          sdp: sdpOffer,
        },
      }),
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    calls?: Array<{ id?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(json.error?.message || `Meta call initiation failed (${res.status})`);
  }
  return { call_id: json.calls?.[0]?.id };
}

export async function controlWhatsAppCall({
  accountId,
  callId,
  action,
  sdpAnswer,
}: {
  accountId: string;
  callId: string;
  action: "pre_accept" | "accept" | "reject" | "terminate";
  sdpAnswer?: string;
}): Promise<boolean> {
  const { phoneNumberId, metaToken } = await resolveCallingCreds(accountId);
  if (!metaToken) {
    throw new Error("WhatsApp calling credentials are not configured.");
  }
  const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";
  const res = await fetch(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(phoneNumberId)}/calls`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${metaToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        call_id: callId,
        action,
        ...(sdpAnswer
          ? {
              session: {
                sdp_type: "answer",
                sdp: sdpAnswer,
              },
            }
          : {}),
      }),
    },
  );
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(json.error?.message || `Meta call control failed (${res.status})`);
  }
  return true;
}
