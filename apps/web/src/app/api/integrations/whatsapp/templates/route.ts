import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { supabaseServer } from "@/lib/supabase/server";
import {
  createCustomWhatsAppTemplate,
  fetchWabaTemplateStatuses,
  provisionWhatsAppTemplates,
  SCALEPODS_WHATSAPP_TEMPLATES,
  summarizeWhatsAppTemplates,
  type WhatsAppTemplateStatusRecord,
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

function formatTemplatesList(templates: Record<string, WhatsAppTemplateStatusRecord>) {
  const defaultNames = new Set(SCALEPODS_WHATSAPP_TEMPLATES.map((d) => d.name));
  const custom = Object.values(templates).filter((t) => !defaultNames.has(t.name));
  return [...SCALEPODS_WHATSAPP_TEMPLATES.map((def) => templates[def.name]), ...custom].filter(
    Boolean,
  );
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

async function syncTemplates(req: NextRequest, mode: "fetch" | "provision") {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { adminClient, row, error: fetchErr } = await getActiveWhatsAppRow(user.id);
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
      templates: formatTemplatesList(result.templates),
      stage_templates: (existingMeta.stage_templates as Record<string, string>) || {},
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
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = typeof body?.action === "string" ? body.action : "sync";

  if (action === "sync") {
    return syncTemplates(req, "provision");
  }

  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { adminClient, row, error: fetchErr } = await getActiveWhatsAppRow(user.id);
  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!row?.waba_id) {
    return NextResponse.json(
      { error: "No active WhatsApp Business Account (WABA) connected." },
      { status: 404 },
    );
  }

  const existingMeta = (row.metadata || {}) as Record<string, unknown>;
  const existingTemplates = (existingMeta.templates || {}) as Record<
    string,
    WhatsAppTemplateStatusRecord
  >;
  const existingStageMap = (existingMeta.stage_templates || {}) as Record<string, string>;
  const now = new Date().toISOString();

  if (action === "map_stage") {
    const stage = typeof body?.stage === "string" ? body.stage.trim() : "";
    const templateName = typeof body?.template_name === "string" ? body.template_name.trim() : "";
    if (!stage) {
      return NextResponse.json({ error: "Stage is required." }, { status: 400 });
    }

    const updatedStageMap = { ...existingStageMap };
    if (templateName) {
      updatedStageMap[stage] = templateName;
    } else {
      delete updatedStageMap[stage];
    }

    const { error: updateErr } = await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: {
          ...existingMeta,
          stage_templates: updatedStageMap,
        },
        updated_at: now,
      })
      .eq("id", row.id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      stage_templates: updatedStageMap,
    });
  }

  if (action === "create") {
    const accessToken = row.access_token || process.env.META_SYSTEM_USER_TOKEN;
    if (!accessToken) {
      return NextResponse.json(
        { error: "Missing Meta access token for this WhatsApp integration." },
        { status: 400 },
      );
    }

    const name = typeof body?.name === "string" ? body.name : "";
    const category =
      body?.category === "MARKETING" || body?.category === "AUTHENTICATION"
        ? body.category
        : "UTILITY";
    const language = typeof body?.language === "string" ? body.language : "en";
    const bodyText = typeof body?.bodyText === "string" ? body.bodyText : "";
    const exampleValues = Array.isArray(body?.exampleValues)
      ? body.exampleValues.map((v) => String(v ?? ""))
      : [];
    const stage = typeof body?.stage === "string" ? body.stage.trim() : "";

    try {
      const createdRecord = await createCustomWhatsAppTemplate({
        wabaId: row.waba_id,
        accessToken,
        input: {
          name,
          category,
          language,
          bodyText,
          exampleValues,
        },
      });

      const updatedTemplates: Record<string, WhatsAppTemplateStatusRecord> = {
        ...existingTemplates,
        [createdRecord.name]: createdRecord,
      };
      const updatedStageMap = { ...existingStageMap };
      if (stage) {
        updatedStageMap[stage] = createdRecord.name;
      }

      const { error: updateErr } = await adminClient
        .from("account_channel_integrations")
        .update({
          metadata: {
            ...existingMeta,
            templates: updatedTemplates,
            stage_templates: updatedStageMap,
            templates_synced_at: now,
          },
          updated_at: now,
        })
        .eq("id", row.id);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        template: createdRecord,
        synced_at: now,
        summary: summarizeWhatsAppTemplates(updatedTemplates),
        templates: formatTemplatesList(updatedTemplates),
        stage_templates: updatedStageMap,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create template";
      const isValidation =
        msg.includes("Template name") ||
        msg.includes("Template body") ||
        msg.includes("Sample value") ||
        msg.includes("Meta does not allow");
      return NextResponse.json({ error: msg }, { status: isValidation ? 400 : 502 });
    }
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
