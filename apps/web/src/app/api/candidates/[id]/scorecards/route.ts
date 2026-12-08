import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getEnv } from "@/env";

function getAdminClient() {
  const env = getEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });
}

async function getAuthenticatedUserId(req: Request): Promise<string | null> {
  const env = getEnv();
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const tokenClient = createClient(
        env.NEXT_PUBLIC_SUPABASE_URL,
        env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        {
          auth: { persistSession: false },
          global: { headers: { Authorization: `Bearer ${token}` } },
        },
      );
      const { data } = await tokenClient.auth.getUser();
      if (data.user?.id) return data.user.id;
    }
  }

  const cookieStore = await cookies();
  const cookieClient = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {},
      },
    },
  );
  const { data } = await cookieClient.auth.getUser();
  return data.user?.id ?? null;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await getAuthenticatedUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: candidateId } = await params;
    if (!candidateId) {
      return NextResponse.json({ error: "Candidate ID is required" }, { status: 400 });
    }

    const url = new URL(req.url);
    const roundIdsParam = url.searchParams.get("roundIds") || "";
    const sessionIdsParam = url.searchParams.get("sessionIds") || "";

    const roundIds = roundIdsParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const sessionIds = sessionIdsParam
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (roundIds.length === 0 && sessionIds.length === 0) {
      return NextResponse.json({ scorecards: [] });
    }

    const admin = getAdminClient();

    // Verify the candidate belongs to the caller's account (or team member's account)
    const { data: cand } = await admin
      .from("candidates")
      .select("id, account_id")
      .eq("id", candidateId)
      .maybeSingle();

    if (!cand) {
      return NextResponse.json({ error: "Candidate not found" }, { status: 404 });
    }

    if (cand.account_id !== userId) {
      const { data: member } = await admin
        .from("team_members")
        .select("id")
        .eq("account_id", cand.account_id)
        .eq("user_id", userId)
        .maybeSingle();
      if (!member) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const allSessionIdSet = new Set<string>(sessionIds);
    if (roundIds.length > 0) {
      const { data: roundSessions } = await admin
        .from("interview_sessions")
        .select("id")
        .in("round_instance_id", roundIds);
      for (const rs of roundSessions ?? []) {
        if (rs.id) allSessionIdSet.add(rs.id);
      }
    }

    const allSessionIds = Array.from(allSessionIdSet);
    if (allSessionIds.length === 0) {
      return NextResponse.json({ scorecards: [] });
    }

    const { data, error } = await admin
      .from("scorecards")
      .select("*")
      .in("session_id", allSessionIds)
      .order("evaluated_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ scorecards: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Internal server error" },
      { status: 500 },
    );
  }
}
