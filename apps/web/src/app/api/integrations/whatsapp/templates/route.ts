import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { supabaseServer } from "@/lib/supabase/server";
import {
  fetchWabaTemplateStatuses,
  provisionWhatsAppTemplates,
  SCALEPODS_WHATSAPP_TEMPLATES,
} from "@/lib/whatsapp-templates";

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

async function syncTemplates(req: NextRequest, mode: "fetch" | "provision") {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
    .eq("account_id", user.id)
    .eq("channel", "whatsapp")
    .eq("status", "active")
    .maybeSingle();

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

  try {
    const result =
      mode === "provision"
        ? await provisionWhatsAppTemplates({ wabaId: row.waba_id, accessToken })
        : await fetchWabaTemplateStatuses({ wabaId: row.waba_id, accessToken });

    const existingMeta = (row.metadata || {}) as Record<string, unknown>;
    const updatedMeta = {
      ...existingMeta,
      templates: result.templates,
      templates_synced_at: result.synced_at,
    };

    const { error: updateErr } = await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: updatedMeta,
        updated_at: result.synced_at,
      })
      .eq("id", row.id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      waba_id: row.waba_id,
      synced_at: result.synced_at,
      summary: result.summary,
      created_count: "created_count" in result ? result.created_count : 0,
      templates: SCALEPODS_WHATSAPP_TEMPLATES.map((def) => result.templates[def.name]),
    });
  } catch (err) {
    console.error(`[api/integrations/whatsapp/templates] ${mode} error:`, err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sync WhatsApp templates" },
      { status: 502 },
    );
  }
}

export async function GET(req: NextRequest) {
  return syncTemplates(req, "fetch");
}

export async function POST(req: NextRequest) {
  return syncTemplates(req, "provision");
}
