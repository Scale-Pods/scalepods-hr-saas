import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";
import { type CoexistenceState, triggerSmbAppDataSync } from "@/lib/whatsapp-coexistence";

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

  const { row, error } = await getActiveWhatsAppRow(user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!row) {
    return NextResponse.json({ error: "No active WhatsApp integration." }, { status: 404 });
  }

  const meta = (row.metadata || {}) as Record<string, unknown>;
  const coexistence = (meta.coexistence || {
    enabled: false,
    sync_status: "disconnected",
    contacts_synced: 0,
    history_synced: 0,
  }) as CoexistenceState;
  const contacts = Array.isArray(meta.coexistence_contacts) ? meta.coexistence_contacts : [];

  return NextResponse.json({
    success: true,
    coexistence,
    contacts_preview: contacts.slice(0, 25),
  });
}

export async function POST(req: NextRequest) {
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

  const body = (await req.json().catch(() => null)) as {
    sync_type?: "smb_app_state_sync" | "history" | "both";
  } | null;
  const syncType = body?.sync_type || "both";

  try {
    if (syncType === "smb_app_state_sync" || syncType === "both") {
      await triggerSmbAppDataSync({
        phoneNumberId: row.phone_number_id,
        accessToken,
        syncType: "smb_app_state_sync",
      });
    }
    if (syncType === "history" || syncType === "both") {
      await triggerSmbAppDataSync({
        phoneNumberId: row.phone_number_id,
        accessToken,
        syncType: "history",
      });
    }

    const existingMeta = (row.metadata || {}) as Record<string, unknown>;
    const prevCoex = (existingMeta.coexistence || {}) as Partial<CoexistenceState>;
    const now = new Date().toISOString();

    const nextCoex: CoexistenceState = {
      enabled: true,
      sync_status: "syncing",
      contacts_synced: prevCoex.contacts_synced || 0,
      history_synced: prevCoex.history_synced || 0,
      history_progress: prevCoex.history_progress,
      connected_at: prevCoex.connected_at || now,
      last_synced_at: now,
    };

    await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: {
          ...existingMeta,
          coexistence: nextCoex,
        },
        updated_at: now,
      })
      .eq("id", row.id);

    return NextResponse.json({ success: true, coexistence: nextCoex });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to trigger Coexistence sync." },
      { status: 502 },
    );
  }
}
