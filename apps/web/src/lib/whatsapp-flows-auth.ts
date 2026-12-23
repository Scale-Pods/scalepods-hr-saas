import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";

export interface WabaFlowContext {
  userId: string;
  wabaId: string;
  accessToken: string;
}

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

/**
 * Authenticates the request, enforces WhatsApp integration tier, and returns the active WABA credentials.
 */
export async function resolveWabaFlowContext(
  req: NextRequest,
): Promise<{ context: WabaFlowContext } | { errorResponse: NextResponse }> {
  const user = await authenticateRequest(req);
  if (!user) {
    return { errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) {
    return { errorResponse: tierError };
  }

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
    .select("waba_id, access_token")
    .eq("account_id", user.id)
    .eq("channel", "whatsapp")
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    return { errorResponse: NextResponse.json({ error: error.message }, { status: 500 }) };
  }
  if (!row?.waba_id) {
    return {
      errorResponse: NextResponse.json({ error: "No active WABA connected." }, { status: 404 }),
    };
  }

  const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
  if (!accessToken) {
    return {
      errorResponse: NextResponse.json({ error: "Missing Meta access token." }, { status: 400 }),
    };
  }

  return {
    context: {
      userId: user.id,
      wabaId: row.waba_id,
      accessToken,
    },
  };
}
