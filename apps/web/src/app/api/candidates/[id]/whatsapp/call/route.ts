import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { supabaseServer } from "@/lib/supabase/server";
import {
  controlWhatsAppCall,
  initiateWhatsAppCall,
  requestWhatsAppCallPermission,
} from "@/lib/whatsapp-calling";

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

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await authenticateRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });

  const { id } = await context.params;
  const { data: cand } = await admin
    .from("candidates")
    .select("id, account_id, phone")
    .eq("id", id)
    .maybeSingle();

  if (!cand) {
    return NextResponse.json({ error: "Candidate not found." }, { status: 404 });
  }
  const accountId = cand.account_id || user.id;
  const recipientDigits = (cand.phone || "").replace(/\D/g, "");
  if (recipientDigits.length < 10) {
    return NextResponse.json({ error: "Candidate phone number is invalid." }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = typeof body?.action === "string" ? body.action : "request_permission";

  try {
    if (action === "request_permission") {
      const result = await requestWhatsAppCallPermission({
        admin,
        accountId,
        candidateId: cand.id,
        recipientDigits,
        bodyText: typeof body?.bodyText === "string" ? body.bodyText : undefined,
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return NextResponse.json({ success: true, wamid: result.wamid });
    }

    if (action === "connect") {
      const sdpOffer = typeof body?.sdp_offer === "string" ? body.sdp_offer : "";
      if (!sdpOffer) {
        return NextResponse.json(
          { error: "sdp_offer is required to initiate call." },
          { status: 400 },
        );
      }
      const res = await initiateWhatsAppCall({ accountId, recipientDigits, sdpOffer });
      return NextResponse.json({ success: true, ...res });
    }

    if (
      action === "pre_accept" ||
      action === "accept" ||
      action === "reject" ||
      action === "terminate"
    ) {
      const callId = typeof body?.call_id === "string" ? body.call_id : "";
      if (!callId) {
        return NextResponse.json({ error: "call_id is required." }, { status: 400 });
      }
      await controlWhatsAppCall({
        accountId,
        callId,
        action,
        sdpAnswer: typeof body?.sdp_answer === "string" ? body.sdp_answer : undefined,
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported calling action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "WhatsApp calling action failed." },
      { status: 502 },
    );
  }
}
