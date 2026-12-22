import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";
import {
  buildCandidateScreeningFlowJson,
  buildInterviewSlotPickerFlowJson,
  createAndPublishWabaFlow,
  listWabaFlows,
} from "@/lib/whatsapp-flows";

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
    .select("waba_id, access_token")
    .eq("account_id", userId)
    .eq("channel", "whatsapp")
    .eq("status", "active")
    .maybeSingle();

  return { row, error };
}

export async function GET(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) return tierError;

  const { row, error } = await getActiveWhatsAppRow(user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!row?.waba_id) {
    return NextResponse.json({ error: "No active WABA connected." }, { status: 404 });
  }

  const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
  if (!accessToken) {
    return NextResponse.json({ error: "Missing Meta access token." }, { status: 400 });
  }

  try {
    const flows = await listWabaFlows({ wabaId: row.waba_id, accessToken });
    return NextResponse.json({ success: true, flows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch WhatsApp Flows." },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) return tierError;

  const { row, error } = await getActiveWhatsAppRow(user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!row?.waba_id) {
    return NextResponse.json({ error: "No active WABA connected." }, { status: 404 });
  }

  const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
  if (!accessToken) {
    return NextResponse.json({ error: "Missing Meta access token." }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const preset = typeof body?.preset === "string" ? body.preset : "screening";
  const name =
    typeof body?.name === "string" && body.name.trim()
      ? body.name.trim()
      : preset === "slot_picker"
        ? `scalepods_slot_picker_${Date.now()}`
        : `scalepods_screening_${Date.now()}`;

  const flowJson =
    body?.flowJson && typeof body.flowJson === "object"
      ? (body.flowJson as Record<string, unknown>)
      : preset === "slot_picker"
        ? buildInterviewSlotPickerFlowJson()
        : buildCandidateScreeningFlowJson();

  try {
    const created = await createAndPublishWabaFlow({
      wabaId: row.waba_id,
      accessToken,
      name,
      flowJson,
      publish: body?.publish !== false,
      endpointUri: typeof body?.endpointUri === "string" ? body.endpointUri : undefined,
    });
    return NextResponse.json({ success: true, flow: created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create WhatsApp Flow." },
      { status: 502 },
    );
  }
}
