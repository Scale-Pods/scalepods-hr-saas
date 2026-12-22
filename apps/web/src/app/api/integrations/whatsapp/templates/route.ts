import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { supabaseServer } from "@/lib/supabase/server";
import {
  createCustomWhatsAppTemplate,
  deleteWhatsAppTemplate,
  editCustomWhatsAppTemplate,
  fetchWabaTemplateStatuses,
  provisionWhatsAppTemplates,
  SCALEPODS_WHATSAPP_TEMPLATES,
  summarizeWhatsAppTemplates,
  type WhatsAppTemplateButtonInput,
  type WhatsAppTemplateHeaderInput,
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

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) {
    return tierError;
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

    // Keep any account-scoped notification_templates rows in sync with Meta approval state
    for (const tmpl of Object.values(result.templates)) {
      await adminClient
        .from("notification_templates")
        .update({
          approval_state: toApprovalState(tmpl.status),
          locale: tmpl.language || "en",
          updated_at: result.synced_at,
        })
        .eq("account_id", row.account_id)
        .eq("channel", "whatsapp")
        .eq("meta_template_name", tmpl.name);
    }

    return NextResponse.json({
      success: true,
      waba_id: row.waba_id,
      synced_at: result.synced_at,
      summary: result.summary,
      created_count: "created_count" in result ? result.created_count : 0,
      templates: formatTemplatesList(result.templates),
    });
  } catch (err) {
    console.error(`[api/integrations/whatsapp/templates] ${mode} error:`, err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sync WhatsApp templates" },
      { status: 502 },
    );
  }
}

const WHATSAPP_NOTIFICATION_STAGES = new Set([
  "interview_invite",
  "booking_reminder_day1",
  "booking_reminder_day3",
  "booking_final_notice",
  "pre_interview_24h",
  "interview_link_today",
  "assignment_issued",
  "assignment_reminder_24h",
  "ai_interview_invite",
  "ai_interview_reminder_day1",
  "ai_interview_reminder_day3",
  "ai_interview_final_notice",
  "result_next_round",
  "result_not_selected",
]);

function toApprovalState(status: string): "approved" | "pending" | "rejected" {
  const s = status.toUpperCase();
  if (s === "APPROVED") return "approved";
  if (s === "REJECTED" || s === "DISABLED" || s === "PAUSED") return "rejected";
  return "pending";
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

  if (action !== "create") {
    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  }

  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) {
    return tierError;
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

  const existingMeta = (row.metadata || {}) as Record<string, unknown>;
  const existingTemplates = (existingMeta.templates || {}) as Record<
    string,
    WhatsAppTemplateStatusRecord
  >;
  const now = new Date().toISOString();

  const name = typeof body?.name === "string" ? body.name : "";
  const category =
    body?.category === "MARKETING" || body?.category === "AUTHENTICATION"
      ? body.category
      : "UTILITY";
  const language = typeof body?.language === "string" ? body.language : "en";
  const bodyText = typeof body?.bodyText === "string" ? body.bodyText : "";
  const stage =
    typeof body?.stage === "string" && WHATSAPP_NOTIFICATION_STAGES.has(body.stage.trim())
      ? body.stage.trim()
      : null;
  const exampleValues = Array.isArray(body?.exampleValues)
    ? body.exampleValues.map((v) => String(v ?? ""))
    : [];
  const header =
    body?.header && typeof body.header === "object"
      ? (body.header as WhatsAppTemplateHeaderInput)
      : undefined;
  const footerText = typeof body?.footerText === "string" ? body.footerText : undefined;
  const buttons = Array.isArray(body?.buttons)
    ? (body.buttons as WhatsAppTemplateButtonInput[])
    : undefined;
  const addSecurityRecommendation =
    typeof body?.addSecurityRecommendation === "boolean"
      ? body.addSecurityRecommendation
      : undefined;
  const codeExpirationMinutes =
    typeof body?.codeExpirationMinutes === "number" ? body.codeExpirationMinutes : undefined;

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
        header,
        footerText,
        buttons,
        addSecurityRecommendation,
        codeExpirationMinutes,
      },
    });

    const updatedTemplates: Record<string, WhatsAppTemplateStatusRecord> = {
      ...existingTemplates,
      [createdRecord.name]: createdRecord,
    };

    const { error: updateErr } = await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: {
          ...existingMeta,
          templates: updatedTemplates,
          templates_synced_at: now,
        },
        updated_at: now,
      })
      .eq("id", row.id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    if (stage) {
      const approvalState = toApprovalState(createdRecord.status);
      const { data: existingNt } = await adminClient
        .from("notification_templates")
        .select("id")
        .eq("account_id", row.account_id)
        .eq("stage", stage)
        .eq("channel", "whatsapp")
        .maybeSingle();

      if (existingNt?.id) {
        await adminClient
          .from("notification_templates")
          .update({
            meta_template_name: createdRecord.name,
            locale: createdRecord.language,
            body_html: bodyText.trim(),
            approval_state: approvalState,
            updated_at: now,
          })
          .eq("id", existingNt.id);
      } else {
        await adminClient.from("notification_templates").insert({
          account_id: row.account_id,
          stage,
          channel: "whatsapp",
          meta_template_name: createdRecord.name,
          locale: createdRecord.language,
          body_html: bodyText.trim(),
          approval_state: approvalState,
          created_at: now,
          updated_at: now,
        });
      }
    }

    return NextResponse.json({
      success: true,
      template: createdRecord,
      synced_at: now,
      summary: summarizeWhatsAppTemplates(updatedTemplates),
      templates: formatTemplatesList(updatedTemplates),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create template";
    const isValidation =
      msg.includes("Template name") ||
      msg.includes("Template body") ||
      msg.includes("Sample value") ||
      msg.includes("Header") ||
      msg.includes("Footer") ||
      msg.includes("Button") ||
      msg.includes("URL") ||
      msg.includes("Phone") ||
      msg.includes("Flow") ||
      msg.includes("sample") ||
      msg.includes("Meta does not allow") ||
      msg.includes("Meta allows");
    return NextResponse.json({ error: msg }, { status: isValidation ? 400 : 502 });
  }
}

export async function PATCH(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) return tierError;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const templateId = typeof body?.templateId === "string" ? body.templateId.trim() : "";

  if (!name || !templateId) {
    return NextResponse.json(
      { error: "Both templateId and name are required to edit a template." },
      { status: 400 },
    );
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

  const category =
    body?.category === "MARKETING" || body?.category === "AUTHENTICATION"
      ? body.category
      : "UTILITY";
  const language = typeof body?.language === "string" ? body.language : "en";
  const bodyText = typeof body?.bodyText === "string" ? body.bodyText : "";
  const exampleValues = Array.isArray(body?.exampleValues)
    ? body.exampleValues.map((v) => String(v ?? ""))
    : [];
  const header =
    body?.header && typeof body.header === "object"
      ? (body.header as WhatsAppTemplateHeaderInput)
      : undefined;
  const footerText = typeof body?.footerText === "string" ? body.footerText : undefined;
  const buttons = Array.isArray(body?.buttons)
    ? (body.buttons as WhatsAppTemplateButtonInput[])
    : undefined;

  try {
    const editedRecord = await editCustomWhatsAppTemplate({
      templateId,
      accessToken,
      input: {
        name,
        category,
        language,
        bodyText,
        exampleValues,
        header,
        footerText,
        buttons,
      },
    });

    const existingMeta = (row.metadata || {}) as Record<string, unknown>;
    const existingTemplates = (existingMeta.templates || {}) as Record<
      string,
      WhatsAppTemplateStatusRecord
    >;
    const now = new Date().toISOString();
    const updatedTemplates: Record<string, WhatsAppTemplateStatusRecord> = {
      ...existingTemplates,
      [editedRecord.name]: {
        ...existingTemplates[editedRecord.name],
        ...editedRecord,
      },
    };

    const { error: updateErr } = await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: {
          ...existingMeta,
          templates: updatedTemplates,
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
      template: updatedTemplates[editedRecord.name],
      synced_at: now,
      summary: summarizeWhatsAppTemplates(updatedTemplates),
      templates: formatTemplatesList(updatedTemplates),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to edit template";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tierError = await requireIntegrationTier(user.id, "whatsapp");
  if (tierError) return tierError;

  const { searchParams } = new URL(req.url);
  const name = searchParams.get("name")?.trim() || "";
  const hsmId = searchParams.get("hsmId")?.trim() || undefined;
  if (!name) {
    return NextResponse.json({ error: "Template name is required." }, { status: 400 });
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
    await deleteWhatsAppTemplate({
      wabaId: row.waba_id,
      accessToken,
      name,
      hsmId,
    });

    const existingMeta = (row.metadata || {}) as Record<string, unknown>;
    const existingTemplates = {
      ...((existingMeta.templates || {}) as Record<string, WhatsAppTemplateStatusRecord>),
    };
    delete existingTemplates[name];
    const now = new Date().toISOString();

    await adminClient
      .from("account_channel_integrations")
      .update({
        metadata: {
          ...existingMeta,
          templates: existingTemplates,
          templates_synced_at: now,
        },
        updated_at: now,
      })
      .eq("id", row.id);

    await adminClient
      .from("notification_templates")
      .delete()
      .eq("account_id", row.account_id)
      .eq("channel", "whatsapp")
      .eq("meta_template_name", name);

    return NextResponse.json({
      success: true,
      deleted: name,
      synced_at: now,
      summary: summarizeWhatsAppTemplates(existingTemplates),
      templates: formatTemplatesList(existingTemplates),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete template." },
      { status: 502 },
    );
  }
}
