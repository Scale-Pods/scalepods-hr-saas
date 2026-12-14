export type WhatsAppTemplateStatus =
  | "APPROVED"
  | "PENDING"
  | "REJECTED"
  | "PAUSED"
  | "DISABLED"
  | "MISSING"
  | "ERROR";

export interface WhatsAppTemplateDefinition {
  name: string;
  language: string;
  category: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  bodyText: string;
  exampleValues: [string, string, string, string];
}

export interface WhatsAppTemplateStatusRecord {
  name: string;
  language: string;
  status: WhatsAppTemplateStatus;
  category?: string;
  meta_id?: string;
  rejected_reason?: string;
  error?: string;
  updated_at: string;
}

export interface WhatsAppTemplatesSummary {
  total: number;
  approved: number;
  pending: number;
  rejected: number;
  missing: number;
}

/**
 * Canonical WhatsApp template catalog expected by `n8n/4 - Notification Dispatch (sub-workflow).json`.
 * Every template uses 4 positional body parameters:
 *   {{1}} candidate first name
 *   {{2}} role / job title
 *   {{3}} company name
 *   {{4}} action URL or scheduled date/time
 */
export const SCALEPODS_WHATSAPP_TEMPLATES: readonly WhatsAppTemplateDefinition[] = [
  {
    name: "interview_invite_v1",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, you have been shortlisted for the {{2}} role at {{3}}. Please select your preferred interview slot here: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/book/123",
    ],
  },
  {
    name: "booking_reminder_day1",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, friendly reminder to schedule your {{2}} interview with {{3}}. Pick a time slot here: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/book/123",
    ],
  },
  {
    name: "booking_reminder_day3",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, interview slots for the {{2}} role at {{3}} are filling up. Please book your slot soon: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/book/123",
    ],
  },
  {
    name: "booking_final_notice",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, final reminder to schedule your {{2}} interview with {{3}} before the booking window closes: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/book/123",
    ],
  },
  {
    name: "pre_interview_24h",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, reminder that your {{2}} interview with {{3}} is scheduled for {{4}}. Please be ready a few minutes early.",
    exampleValues: ["Aarav", "Senior Backend Engineer", "Acme Corp", "Tomorrow at 3:00 PM IST"],
  },
  {
    name: "interview_link_today",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, your {{2}} interview with {{3}} is today. Join using your interview link here: {{4}}. Good luck!",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://meet.google.com/abc-defg-hij",
    ],
  },
  {
    name: "assignment_invite_v1",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, you have been invited to the practical assignment round for {{2}} at {{3}}. View details and submit here: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/assignment/123",
    ],
  },
  {
    name: "assignment_reminder_24h",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, reminder that your {{2}} assignment for {{3}} is due within 24 hours. Submit your work here: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/assignment/123",
    ],
  },
  {
    name: "ai_interview_invite_v1",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, you are invited to complete your AI interview for the {{2}} role at {{3}}. Start your session here: {{4}}. Good luck!",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/interview/123",
    ],
  },
  {
    name: "ai_interview_reminder_day1",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, reminder to complete your AI interview for {{2}} at {{3}}. Access your session here: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/interview/123",
    ],
  },
  {
    name: "ai_interview_reminder_day3",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, your AI interview for the {{2}} role at {{3}} is still pending. Complete it here: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/interview/123",
    ],
  },
  {
    name: "ai_interview_final_notice",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, final notice to complete your AI interview for {{2}} at {{3}} before the link expires: {{4}}. Thank you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/interview/123",
    ],
  },
];

interface MetaTemplateApiItem {
  id?: string;
  name?: string;
  status?: string;
  language?: string;
  category?: string;
  rejected_reason?: string;
  components?: Array<Record<string, unknown>>;
}

function normalizeStatus(raw?: string): WhatsAppTemplateStatus {
  const s = String(raw || "")
    .toUpperCase()
    .trim();
  if (
    s === "APPROVED" ||
    s === "PENDING" ||
    s === "REJECTED" ||
    s === "PAUSED" ||
    s === "DISABLED"
  ) {
    return s;
  }
  if (s === "IN_APPEAL" || s === "PENDING_DELETION") return "PENDING";
  return "MISSING";
}

export function summarizeWhatsAppTemplates(
  records: Record<string, WhatsAppTemplateStatusRecord> | undefined,
): WhatsAppTemplatesSummary {
  const total = SCALEPODS_WHATSAPP_TEMPLATES.length;
  let approved = 0;
  let pending = 0;
  let rejected = 0;
  let missing = 0;

  for (const def of SCALEPODS_WHATSAPP_TEMPLATES) {
    const rec = records?.[def.name];
    const status = rec?.status || "MISSING";
    if (status === "APPROVED") approved += 1;
    else if (status === "PENDING") pending += 1;
    else if (status === "REJECTED" || status === "DISABLED" || status === "PAUSED") rejected += 1;
    else missing += 1;
  }

  return { total, approved, pending, rejected, missing };
}

async function fetchMetaTemplatesForWaba(
  wabaId: string,
  accessToken: string,
  graphVersion: string,
): Promise<Map<string, MetaTemplateApiItem>> {
  const map = new Map<string, MetaTemplateApiItem>();
  const url = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/message_templates?fields=id,name,status,language,category,rejected_reason,components&limit=200`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Meta message_templates GET failed (${res.status}): ${errText}`);
  }

  const json = (await res.json()) as { data?: MetaTemplateApiItem[] };
  for (const item of json.data || []) {
    if (item.name) {
      map.set(item.name, item);
    }
  }
  return map;
}

/**
 * Optionally loads approved template components from ScalePods' fallback WABA so
 * customized wording is mirrored verbatim when META_FALLBACK_WABA_ID + META_SYSTEM_USER_TOKEN are set.
 */
async function fetchFallbackTemplateOverrides(
  graphVersion: string,
): Promise<Map<string, MetaTemplateApiItem>> {
  const fallbackWabaId = process.env.META_FALLBACK_WABA_ID;
  const systemToken = process.env.META_SYSTEM_USER_TOKEN;
  if (!fallbackWabaId || !systemToken) return new Map();

  try {
    return await fetchMetaTemplatesForWaba(fallbackWabaId, systemToken, graphVersion);
  } catch (err) {
    console.warn("[whatsapp-templates] Unable to load fallback WABA templates:", err);
    return new Map();
  }
}

function buildCreatePayload(
  def: WhatsAppTemplateDefinition,
  override?: MetaTemplateApiItem,
): Record<string, unknown> {
  if (override?.components && override.components.length > 0 && override.status === "APPROVED") {
    return {
      name: def.name,
      language: override.language || def.language,
      category: override.category || def.category,
      components: override.components,
    };
  }

  return {
    name: def.name,
    language: def.language,
    category: def.category,
    components: [
      {
        type: "BODY",
        text: def.bodyText,
        example: {
          body_text: [def.exampleValues],
        },
      },
    ],
  };
}

/**
 * Fetches live template statuses for a connected WABA without creating any templates.
 */
export async function fetchWabaTemplateStatuses({
  wabaId,
  accessToken,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  wabaId: string;
  accessToken: string;
  graphVersion?: string;
}): Promise<{
  templates: Record<string, WhatsAppTemplateStatusRecord>;
  summary: WhatsAppTemplatesSummary;
  synced_at: string;
}> {
  const existing = await fetchMetaTemplatesForWaba(wabaId, accessToken, graphVersion);
  const now = new Date().toISOString();
  const templates: Record<string, WhatsAppTemplateStatusRecord> = {};

  for (const def of SCALEPODS_WHATSAPP_TEMPLATES) {
    const item = existing.get(def.name);
    templates[def.name] = {
      name: def.name,
      language: item?.language || def.language,
      status: item ? normalizeStatus(item.status) : "MISSING",
      category: item?.category || def.category,
      meta_id: item?.id,
      rejected_reason: item?.rejected_reason,
      updated_at: now,
    };
  }

  return {
    templates,
    summary: summarizeWhatsAppTemplates(templates),
    synced_at: now,
  };
}

/**
 * Provisions any missing ScalePods WhatsApp templates on the customer's WABA
 * and returns the updated per-template status map.
 */
export async function provisionWhatsAppTemplates({
  wabaId,
  accessToken,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  wabaId: string;
  accessToken: string;
  graphVersion?: string;
}): Promise<{
  templates: Record<string, WhatsAppTemplateStatusRecord>;
  summary: WhatsAppTemplatesSummary;
  created_count: number;
  synced_at: string;
}> {
  const [existing, fallbackOverrides] = await Promise.all([
    fetchMetaTemplatesForWaba(wabaId, accessToken, graphVersion),
    fetchFallbackTemplateOverrides(graphVersion),
  ]);

  const now = new Date().toISOString();
  const templates: Record<string, WhatsAppTemplateStatusRecord> = {};
  let createdCount = 0;

  for (const def of SCALEPODS_WHATSAPP_TEMPLATES) {
    const current = existing.get(def.name);
    if (current) {
      templates[def.name] = {
        name: def.name,
        language: current.language || def.language,
        status: normalizeStatus(current.status),
        category: current.category || def.category,
        meta_id: current.id,
        rejected_reason: current.rejected_reason,
        updated_at: now,
      };
      continue;
    }

    const payload = buildCreatePayload(def, fallbackOverrides.get(def.name));
    try {
      const createRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/message_templates`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      if (createRes.ok) {
        const created = (await createRes.json()) as { id?: string; status?: string };
        createdCount += 1;
        templates[def.name] = {
          name: def.name,
          language: def.language,
          status: normalizeStatus(created.status || "PENDING"),
          category: def.category,
          meta_id: created.id,
          updated_at: now,
        };
      } else {
        const errBody = await createRes.text().catch(() => "");
        templates[def.name] = {
          name: def.name,
          language: def.language,
          status: "ERROR",
          category: def.category,
          error: `Meta (${createRes.status}): ${errBody.slice(0, 200)}`,
          updated_at: now,
        };
      }
    } catch (err) {
      templates[def.name] = {
        name: def.name,
        language: def.language,
        status: "ERROR",
        category: def.category,
        error: err instanceof Error ? err.message : "Failed to create template",
        updated_at: now,
      };
    }
  }

  return {
    templates,
    summary: summarizeWhatsAppTemplates(templates),
    created_count: createdCount,
    synced_at: now,
  };
}
