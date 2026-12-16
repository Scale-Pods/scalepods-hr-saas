import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/env";
import { supabaseServer } from "@/lib/supabase/server";
import { normalizeWhatsAppAgentSettings } from "@/lib/whatsapp-reply-agent";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  auto_reply_tone: z.enum(["professional", "friendly", "concise"]).optional(),
  share_salary_details: z.boolean().optional(),
  custom_instructions: z.string().max(4000).optional(),
  escalate_to_human_on_uncertain: z.boolean().optional(),
});

async function getAuthenticatedUserId(req: NextRequest): Promise<string | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (token) {
    const env = getEnv();
    const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    const {
      data: { user },
    } = await anon.auth.getUser(token);
    return user?.id ?? null;
  }

  try {
    const server = await supabaseServer();
    const {
      data: { user },
    } = await server.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
}

function getAdminClient() {
  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });
}

export async function GET(req: NextRequest) {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = getAdminClient();
  const { data, error } = await admin
    .from("accounts")
    .select("whatsapp_agent_settings")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    settings: normalizeWhatsAppAgentSettings(data?.whatsapp_agent_settings),
  });
}

export async function PATCH(req: NextRequest) {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid settings payload", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const admin = getAdminClient();
  const { data: existing } = await admin
    .from("accounts")
    .select("whatsapp_agent_settings")
    .eq("id", userId)
    .maybeSingle();

  const current = normalizeWhatsAppAgentSettings(existing?.whatsapp_agent_settings);
  const nextSettings = normalizeWhatsAppAgentSettings({
    ...current,
    ...parsed.data,
  });

  const { error } = await admin
    .from("accounts")
    .update({ whatsapp_agent_settings: nextSettings })
    .eq("id", userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    settings: nextSettings,
  });
}
