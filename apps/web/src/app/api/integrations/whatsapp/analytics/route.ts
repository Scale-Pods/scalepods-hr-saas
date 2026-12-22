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
  const startDateParam = searchParams.get("startDate");
  const endDateParam = searchParams.get("endDate");
  const directionFilter = (searchParams.get("direction") || "all").toLowerCase();

  let startSec = Math.floor(Date.now() / 1000) - days * 86400;
  let endSec = Math.floor(Date.now() / 1000);

  if (startDateParam) {
    const parsedStart = new Date(`${startDateParam}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(parsedStart)) {
      startSec = Math.floor(parsedStart / 1000);
    }
  }
  if (endDateParam) {
    const parsedEnd = new Date(`${endDateParam}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(parsedEnd)) {
      endSec = Math.floor(parsedEnd / 1000);
    }
  }
  if (endSec < startSec) {
    endSec = startSec + 86400;
  }

  const sinceIso = new Date(startSec * 1000).toISOString();
  const untilIso = new Date(endSec * 1000).toISOString();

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

  // 1. Local outreach_log summary + message feed
  const { data: logs } = await adminClient
    .from("outreach_log")
    .select(
      "id, candidate_id, application_id, direction, stage, message_type, delivery_state, message_body, sent_at, recipient, fallback_used, metadata",
    )
    .eq("account_id", user.id)
    .eq("channel", "whatsapp")
    .gte("sent_at", sinceIso)
    .lte("sent_at", untilIso)
    .order("sent_at", { ascending: false })
    .limit(500);

  const localCounts = {
    outbound: 0,
    inbound: 0,
    delivered: 0,
    read: 0,
    failed: 0,
  };

  const filteredLogs: NonNullable<typeof logs> = [];
  for (const log of logs || []) {
    const isInbound =
      log.direction === "inbound" ||
      log.delivery_state === "received" ||
      log.stage === "candidate_reply" ||
      log.stage === "candidate_quick_reply";
    const state = String(log.delivery_state || "").toLowerCase();

    if (isInbound) {
      localCounts.inbound += 1;
    } else {
      localCounts.outbound += 1;
      if (state === "delivered") localCounts.delivered += 1;
      if (state === "read") {
        localCounts.delivered += 1;
        localCounts.read += 1;
      }
      if (state === "failed" || state === "bounced") localCounts.failed += 1;
    }

    if (
      directionFilter === "all" ||
      (directionFilter === "inbound" && isInbound) ||
      (directionFilter === "outbound" && !isInbound) ||
      (directionFilter === "failed" && (state === "failed" || state === "bounced"))
    ) {
      if (filteredLogs.length < 100) {
        filteredLogs.push(log);
      }
    }
  }

  // Enrich with candidate names & phones
  const candidateIds = Array.from(
    new Set(filteredLogs.map((l) => l.candidate_id).filter((id): id is string => Boolean(id))),
  );
  const candidateMap = new Map<string, { name: string | null; phone: string | null }>();
  if (candidateIds.length > 0) {
    const { data: cands } = await adminClient
      .from("candidates")
      .select("id, name, phone")
      .in("id", candidateIds);
    for (const c of cands || []) {
      candidateMap.set(c.id, { name: c.name ?? null, phone: c.phone ?? null });
    }
  }

  const recentMessages = filteredLogs.map((log) => {
    const cand = log.candidate_id ? candidateMap.get(log.candidate_id) : undefined;
    const isInbound =
      log.direction === "inbound" ||
      log.delivery_state === "received" ||
      log.stage === "candidate_reply" ||
      log.stage === "candidate_quick_reply";
    return {
      ...log,
      direction: isInbound ? "inbound" : "outbound",
      candidate_name: cand?.name || null,
      candidate_phone: cand?.phone || log.recipient || null,
    };
  });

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
    start_date: sinceIso.slice(0, 10),
    end_date: untilIso.slice(0, 10),
    local: localCounts,
    recent_messages: recentMessages,
    meta_analytics: metaAnalytics,
  });
}
