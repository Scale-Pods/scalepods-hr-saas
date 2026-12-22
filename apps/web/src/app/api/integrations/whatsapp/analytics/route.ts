import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";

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

export async function GET(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) return tierError;

  const { searchParams } = new URL(req.url);
  const days = Math.min(90, Math.max(1, Number(searchParams.get("days")) || 30));

  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });

  const { data: row } = await adminClient
    .from("account_channel_integrations")
    .select("waba_id, access_token")
    .eq("account_id", user.id)
    .eq("channel", "whatsapp")
    .eq("status", "active")
    .maybeSingle();

  const endSec = Math.floor(Date.now() / 1000);
  const startSec = endSec - days * 86400;
  const sinceIso = new Date(startSec * 1000).toISOString();

  // 1. Local outreach_log summary (always available)
  const { data: logs } = await adminClient
    .from("outreach_log")
    .select("direction, delivery_state")
    .eq("account_id", user.id)
    .eq("channel", "whatsapp")
    .gte("sent_at", sinceIso);

  const localCounts = {
    outbound: 0,
    inbound: 0,
    delivered: 0,
    read: 0,
    failed: 0,
  };
  for (const log of logs || []) {
    if (log.direction === "inbound" || log.delivery_state === "received") {
      localCounts.inbound += 1;
    } else {
      localCounts.outbound += 1;
      const state = String(log.delivery_state || "").toLowerCase();
      if (state === "delivered") localCounts.delivered += 1;
      if (state === "read") {
        localCounts.delivered += 1;
        localCounts.read += 1;
      }
      if (state === "failed" || state === "bounced") localCounts.failed += 1;
    }
  }

  // 2. Meta WABA Analytics (best-effort)
  let metaAnalytics: Record<string, unknown> | null = null;
  if (row?.waba_id) {
    const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
    const graphVersion = process.env.META_GRAPH_VERSION || "v25.0";
    if (accessToken) {
      const url = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(
        row.waba_id,
      )}?fields=analytics.start(${startSec}).end(${endSec}).granularity(DAY)`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => null);
      if (res?.ok) {
        const json = (await res.json().catch(() => null)) as {
          analytics?: Record<string, unknown>;
        } | null;
        metaAnalytics = json?.analytics ?? null;
      }
    }
  }

  return NextResponse.json({
    success: true,
    days,
    local: localCounts,
    meta_analytics: metaAnalytics,
  });
}
