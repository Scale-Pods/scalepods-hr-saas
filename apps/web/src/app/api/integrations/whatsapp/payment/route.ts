import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";
import {
  fetchWabaPaymentStatus,
  getMetaBillingHubUrl,
  type WabaPaymentStatus,
} from "@/lib/whatsapp-payment";

export const dynamic = "force-dynamic";

async function authenticateRequest(req: NextRequest): Promise<{ id: string } | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (token) {
    const env = getEnv();
    const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    const { data } = await anon.auth.getUser(token);
    return data.user;
  }

  try {
    const server = await supabaseServer();
    const { data } = await server.auth.getUser();
    return data.user;
  } catch {
    return null;
  }
}

async function loadActiveWhatsappIntegration(userId: string) {
  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });

  const { data: row, error: fetchErr } = await adminClient
    .from("account_channel_integrations")
    .select("*")
    .eq("account_id", userId)
    .eq("channel", "whatsapp")
    .eq("status", "active")
    .maybeSingle();

  return { adminClient, row, fetchErr };
}

export async function GET(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) {
    return tierError;
  }

  const { adminClient, row, fetchErr } = await loadActiveWhatsappIntegration(user.id);
  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!row?.waba_id) {
    return NextResponse.json(
      { error: "No active WhatsApp Business Account (WABA) connected." },
      { status: 404 },
    );
  }

  const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
  if (!accessToken) {
    return NextResponse.json(
      { error: "Missing Meta access token for this WhatsApp integration." },
      { status: 400 },
    );
  }

  const rawPayment = await fetchWabaPaymentStatus({
    wabaId: row.waba_id,
    accessToken,
  });

  const existingMeta = (row.metadata || {}) as Record<string, unknown>;
  const existingPayment = existingMeta.payment as Partial<WabaPaymentStatus> | undefined;

  let payment: WabaPaymentStatus = rawPayment;
  if (
    !rawPayment.error &&
    !rawPayment.has_payment_method &&
    rawPayment.billing_activity_event !== "BILLING_DELETED" &&
    existingPayment?.manually_confirmed_at
  ) {
    payment = {
      ...rawPayment,
      has_payment_method: true,
      verification_method: "manual_confirm",
      manually_confirmed_at: existingPayment.manually_confirmed_at,
    };
  }

  const billingHubUrl = getMetaBillingHubUrl({
    businessId: payment.business_id || (existingMeta.business_id as string | undefined),
    wabaId: row.waba_id,
  });

  if (!payment.error) {
    const updatedMeta = {
      ...existingMeta,
      ...(payment.business_id ? { business_id: payment.business_id } : {}),
      payment,
    };

    const { error: updateErr } = await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: updatedMeta,
        updated_at: payment.checked_at,
      })
      .eq("id", row.id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }
  }

  if (payment.error) {
    return NextResponse.json(
      {
        success: false,
        error: payment.error,
        payment,
        billing_hub_url: billingHubUrl,
      },
      { status: 502 },
    );
  }

  return NextResponse.json({
    success: true,
    payment,
    billing_hub_url: billingHubUrl,
  });
}

export async function POST(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) {
    return tierError;
  }

  const body = (await req.json().catch(() => ({}))) as { confirmed?: boolean };
  const confirmed = body.confirmed !== false;

  const { adminClient, row, fetchErr } = await loadActiveWhatsappIntegration(user.id);
  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!row?.waba_id) {
    return NextResponse.json(
      { error: "No active WhatsApp Business Account (WABA) connected." },
      { status: 404 },
    );
  }

  const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
  if (!accessToken) {
    return NextResponse.json(
      { error: "Missing Meta access token for this WhatsApp integration." },
      { status: 400 },
    );
  }

  const rawPayment = await fetchWabaPaymentStatus({
    wabaId: row.waba_id,
    accessToken,
  });

  const existingMeta = (row.metadata || {}) as Record<string, unknown>;
  const billingHubUrl = getMetaBillingHubUrl({
    businessId: rawPayment.business_id || (existingMeta.business_id as string | undefined),
    wabaId: row.waba_id,
  });

  if (rawPayment.error) {
    return NextResponse.json(
      {
        success: false,
        error: rawPayment.error,
        payment: rawPayment,
        billing_hub_url: billingHubUrl,
      },
      { status: 502 },
    );
  }

  const confirmedAt = new Date().toISOString();
  const payment: WabaPaymentStatus = confirmed
    ? {
        ...rawPayment,
        has_payment_method: true,
        verification_method: rawPayment.has_payment_method
          ? rawPayment.verification_method
          : "manual_confirm",
        manually_confirmed_at: rawPayment.has_payment_method ? undefined : confirmedAt,
      }
    : {
        ...rawPayment,
        manually_confirmed_at: undefined,
      };

  const { error: updateErr } = await adminClient
    .from("account_channel_integrations")
    .update({
      metadata: {
        ...existingMeta,
        ...(payment.business_id ? { business_id: payment.business_id } : {}),
        payment,
      },
      updated_at: confirmedAt,
    })
    .eq("id", row.id);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    payment,
    billing_hub_url: billingHubUrl,
  });
}
