import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";
import { type CoexistenceState, triggerSmbAppDataSync } from "@/lib/whatsapp-coexistence";
import { fetchWabaPaymentStatus, type WabaPaymentStatus } from "@/lib/whatsapp-payment";
import {
  provisionWhatsAppTemplates,
  type WhatsAppTemplateStatusRecord,
  type WhatsAppTemplatesSummary,
} from "@/lib/whatsapp-templates";

export const dynamic = "force-dynamic";

const signupPayloadSchema = z.object({
  code: z.string().min(1, "Authorization code is required"),
  waba_id: z.string().optional(),
  phone_number_id: z.string().optional(),
  business_id: z.string().optional(),
  coexistence: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  let user: { id: string } | null = null;
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (token) {
    const env = getEnv();
    const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    const {
      data: { user: tokenUser },
    } = await anon.auth.getUser(token);
    user = tokenUser;
  } else {
    try {
      const server = await supabaseServer();
      const {
        data: { user: cookieUser },
      } = await server.auth.getUser();
      user = cookieUser;
    } catch {}
  }

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) {
    return tierError;
  }

  const body = await req.json().catch(() => null);
  const parsed = signupPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const {
    code,
    waba_id: clientWabaId,
    phone_number_id: clientPhoneId,
    business_id: clientBusinessId,
    coexistence = false,
  } = parsed.data;

  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || "";
  const appSecret = process.env.META_APP_SECRET || "";
  const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";

  let accessToken = "";
  const resolvedPhoneNumberId = clientPhoneId || "";
  const resolvedWabaId = clientWabaId || "";
  let displayPhoneNumber = "";
  let verifiedBusinessName = "";

  // 1. Exchange authorization code for access token server-side (never exposed to browser)
  if (!appId || !appSecret) {
    return NextResponse.json(
      { error: "Meta App credentials (META_APP_ID / META_APP_SECRET) are not configured." },
      { status: 500 },
    );
  }

  try {
    const tokenRes = await fetch(`https://graph.facebook.com/${graphVersion}/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: appId,
        client_secret: appSecret,
        code,
      }).toString(),
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      console.error(
        "[api/integrations/whatsapp/embedded-signup] Meta token exchange failed:",
        errText,
      );
      return NextResponse.json(
        { error: "Meta authorization code exchange failed. Please try connecting again." },
        { status: 502 },
      );
    }

    const tokenData = await tokenRes.json();
    accessToken = tokenData.access_token || "";
    if (!accessToken) {
      return NextResponse.json({ error: "Meta did not return an access token." }, { status: 502 });
    }
  } catch (err) {
    console.error("[api/integrations/whatsapp/embedded-signup] Meta token error:", err);
    return NextResponse.json({ error: "Failed to contact Meta OAuth server." }, { status: 502 });
  }

  // 2. Query phone number details if phone_number_id is available
  if (resolvedPhoneNumberId && accessToken) {
    try {
      const phoneRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/${resolvedPhoneNumberId}?fields=display_phone_number,verified_name`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (phoneRes.ok) {
        const phoneData = await phoneRes.json();
        displayPhoneNumber = phoneData.display_phone_number || "";
        verifiedBusinessName = phoneData.verified_name || "";
      }
    } catch (err) {
      console.warn("[api/integrations/whatsapp/embedded-signup] Fetch phone details error:", err);
    }
  }

  // 3. Subscribe WABA to app webhooks so delivery states hit /api/webhooks/whatsapp
  if (resolvedWabaId && accessToken) {
    try {
      const subRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/${resolvedWabaId}/subscribed_apps`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (!subRes.ok) {
        console.warn(
          "[api/integrations/whatsapp/embedded-signup] Subscribe WABA warning:",
          await subRes.text(),
        );
      }
    } catch (err) {
      console.warn("[api/integrations/whatsapp/embedded-signup] Subscribe WABA warning:", err);
    }
  }

  // 4. Register phone number for WhatsApp Cloud API sending (skipped for Coexistence SMB numbers)
  if (resolvedPhoneNumberId && accessToken && !coexistence) {
    try {
      const regRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/${resolvedPhoneNumberId}/register`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            pin: process.env.WHATSAPP_DEFAULT_2FA_PIN || "123456",
          }),
        },
      );
      if (!regRes.ok) {
        console.warn(
          "[api/integrations/whatsapp/embedded-signup] Register phone warning:",
          await regRes.text(),
        );
      }
    } catch (err) {
      console.warn("[api/integrations/whatsapp/embedded-signup] Register phone warning:", err);
    }
  }

  // 4b. For Coexistence (WhatsApp Business App + Cloud API), trigger initial contacts & history sync
  let coexistenceState: CoexistenceState | undefined;
  if (coexistence && resolvedPhoneNumberId && accessToken) {
    const nowIso = new Date().toISOString();
    coexistenceState = {
      enabled: true,
      sync_status: "syncing",
      contacts_synced: 0,
      history_synced: 0,
      connected_at: nowIso,
    };
    try {
      await Promise.allSettled([
        triggerSmbAppDataSync({
          phoneNumberId: resolvedPhoneNumberId,
          accessToken,
          syncType: "smb_app_state_sync",
          graphVersion,
        }),
        triggerSmbAppDataSync({
          phoneNumberId: resolvedPhoneNumberId,
          accessToken,
          syncType: "history",
          graphVersion,
        }),
      ]);
    } catch (err) {
      console.warn("[api/integrations/whatsapp/embedded-signup] Coexistence sync warning:", err);
    }
  }

  // 5. Auto-provision ScalePods WhatsApp templates on the connected WABA
  let templatesMap: Record<string, WhatsAppTemplateStatusRecord> | undefined;
  let templatesSummary: WhatsAppTemplatesSummary | undefined;
  let templatesSyncedAt: string | undefined;

  if (resolvedWabaId && accessToken) {
    try {
      const provisioned = await provisionWhatsAppTemplates({
        wabaId: resolvedWabaId,
        accessToken,
        graphVersion,
      });
      templatesMap = provisioned.templates;
      templatesSummary = provisioned.summary;
      templatesSyncedAt = provisioned.synced_at;
    } catch (err) {
      console.warn(
        "[api/integrations/whatsapp/embedded-signup] Auto-provision templates warning:",
        err,
      );
    }
  }

  // 5b. Check initial WABA payment/billing configuration (best-effort)
  let paymentStatus: WabaPaymentStatus | undefined;
  if (resolvedWabaId && accessToken) {
    try {
      const checkedPayment = await fetchWabaPaymentStatus({
        wabaId: resolvedWabaId,
        accessToken,
      });
      if (!checkedPayment.error) {
        paymentStatus = checkedPayment;
      }
    } catch (err) {
      console.warn(
        "[api/integrations/whatsapp/embedded-signup] Payment config check warning:",
        err,
      );
    }
  }

  // Fallback defaults if client passes verified number info directly
  if (!displayPhoneNumber && clientPhoneId) {
    displayPhoneNumber = `WABA Phone (${clientPhoneId.slice(-6)})`;
  }

  const resolvedBusinessId = paymentStatus?.business_id || clientBusinessId || "";

  // 6. Save to account_channel_integrations via admin Supabase client
  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });

  const integrationData = {
    account_id: user.id,
    channel: "whatsapp",
    provider: "meta_embedded",
    status: "active",
    phone_number: displayPhoneNumber || null,
    phone_number_id: resolvedPhoneNumberId || null,
    waba_id: resolvedWabaId || null,
    access_token: accessToken || null,
    metadata: {
      verified_name: verifiedBusinessName || null,
      connected_at_timestamp: Date.now(),
      ...(resolvedBusinessId ? { business_id: resolvedBusinessId } : {}),
      ...(templatesMap ? { templates: templatesMap } : {}),
      ...(templatesSyncedAt ? { templates_synced_at: templatesSyncedAt } : {}),
      ...(paymentStatus ? { payment: paymentStatus } : {}),
      ...(coexistenceState ? { coexistence: coexistenceState } : {}),
    },
    updated_at: new Date().toISOString(),
  };

  const { error: dbErr } = await adminClient
    .from("account_channel_integrations")
    .upsert(integrationData, { onConflict: "account_id,channel,provider" });

  if (dbErr) {
    console.error("[api/integrations/whatsapp/embedded-signup] DB upsert failed:", dbErr);
    return NextResponse.json({ error: dbErr.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    message: "WhatsApp Business Account connected successfully.",
    phone_number: displayPhoneNumber,
    phone_number_id: resolvedPhoneNumberId,
    waba_id: resolvedWabaId,
    business_id: resolvedBusinessId || null,
    templates_summary: templatesSummary || null,
    payment: paymentStatus || null,
    coexistence: coexistenceState || null,
  });
}
