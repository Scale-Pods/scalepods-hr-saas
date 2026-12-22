import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";
import { uploadMetaResumableMedia } from "@/lib/whatsapp-templates";

export const dynamic = "force-dynamic";

const MAX_SAMPLE_BYTES = 16 * 1024 * 1024; // 16 MB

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

export async function POST(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) return tierError;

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
    .select("waba_id, access_token")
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
  const appId = process.env.META_APP_ID || process.env.NEXT_PUBLIC_META_APP_ID || "";
  if (!accessToken || !appId) {
    return NextResponse.json(
      { error: "Meta App ID or access token is not configured." },
      { status: 400 },
    );
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "A media file is required." }, { status: 400 });
  }
  if (file.size > MAX_SAMPLE_BYTES) {
    return NextResponse.json({ error: "Sample media file exceeds 16 MB limit." }, { status: 400 });
  }

  try {
    const buffer = await file.arrayBuffer();
    const headerHandle = await uploadMetaResumableMedia({
      appId,
      accessToken,
      fileBuffer: buffer,
      fileName: file.name || "sample",
      mimeType: file.type || "application/octet-stream",
    });

    return NextResponse.json({
      success: true,
      header_handle: headerHandle,
      file_name: file.name,
      mime_type: file.type,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to upload sample media to Meta." },
      { status: 502 },
    );
  }
}
