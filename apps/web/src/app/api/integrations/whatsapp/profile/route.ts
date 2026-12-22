import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";
import {
  fetchWhatsAppPhoneHealthAndProfile,
  updateWhatsAppBusinessProfile,
} from "@/lib/whatsapp-profile";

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

async function getActiveWhatsAppRow(userId: string) {
  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });

  const { data: row, error } = await adminClient
    .from("account_channel_integrations")
    .select("*")
    .eq("account_id", userId)
    .eq("channel", "whatsapp")
    .eq("status", "active")
    .maybeSingle();

  return { adminClient, row, error };
}

export async function GET(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) return tierError;

  const { adminClient, row, error } = await getActiveWhatsAppRow(user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!row?.phone_number_id) {
    return NextResponse.json(
      { error: "No active WhatsApp phone number connected." },
      { status: 404 },
    );
  }

  const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
  if (!accessToken) {
    return NextResponse.json({ error: "Missing Meta access token." }, { status: 400 });
  }

  try {
    const result = await fetchWhatsAppPhoneHealthAndProfile({
      phoneNumberId: row.phone_number_id,
      accessToken,
    });

    const existingMeta = (row.metadata || {}) as Record<string, unknown>;
    await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: {
          ...existingMeta,
          health: result.health,
          profile: result.profile,
          ...(result.health.verified_name ? { verified_name: result.health.verified_name } : {}),
        },
        updated_at: result.health.updated_at,
      })
      .eq("id", row.id);

    return NextResponse.json({
      success: true,
      health: result.health,
      profile: result.profile,
      account_alerts: Array.isArray(existingMeta.account_alerts) ? existingMeta.account_alerts : [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load WhatsApp profile." },
      { status: 502 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) return tierError;

  const { adminClient, row, error } = await getActiveWhatsAppRow(user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!row?.phone_number_id) {
    return NextResponse.json(
      { error: "No active WhatsApp phone number connected." },
      { status: 404 },
    );
  }

  const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
  if (!accessToken) {
    return NextResponse.json({ error: "Missing Meta access token." }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    await updateWhatsAppBusinessProfile({
      phoneNumberId: row.phone_number_id,
      accessToken,
      input: {
        about: typeof body.about === "string" ? body.about : undefined,
        address: typeof body.address === "string" ? body.address : undefined,
        description: typeof body.description === "string" ? body.description : undefined,
        email: typeof body.email === "string" ? body.email : undefined,
        vertical: typeof body.vertical === "string" ? body.vertical : undefined,
        websites: Array.isArray(body.websites) ? body.websites.map((w) => String(w)) : undefined,
        profile_picture_handle:
          typeof body.profile_picture_handle === "string" ? body.profile_picture_handle : undefined,
      },
    });

    const refreshed = await fetchWhatsAppPhoneHealthAndProfile({
      phoneNumberId: row.phone_number_id,
      accessToken,
    });

    const existingMeta = (row.metadata || {}) as Record<string, unknown>;
    await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: {
          ...existingMeta,
          health: refreshed.health,
          profile: refreshed.profile,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);

    return NextResponse.json({
      success: true,
      health: refreshed.health,
      profile: refreshed.profile,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update WhatsApp profile." },
      { status: 502 },
    );
  }
}
