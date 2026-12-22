import { createClient } from "@supabase/supabase-js";
import { getEnv } from "@/env";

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
  exampleValues: string[];
}

export interface WhatsAppTemplateStatusRecord {
  name: string;
  language: string;
  status: WhatsAppTemplateStatus;
  category?: string;
  previous_category?: string;
  meta_id?: string;
  rejected_reason?: string;
  error?: string;
  is_custom?: boolean;
  components?: Array<Record<string, unknown>>;
  updated_at: string;
}

export const WHATSAPP_TEMPLATE_LANGUAGES = [
  { code: "en", label: "en (English — Recommended)" },
  { code: "en_US", label: "en_US (English US)" },
  { code: "en_GB", label: "en_GB (English UK)" },
  { code: "hi", label: "hi (Hindi)" },
  { code: "es", label: "es (Spanish)" },
  { code: "es_ES", label: "es_ES (Spanish Spain)" },
  { code: "es_MX", label: "es_MX (Spanish Mexico)" },
  { code: "fr", label: "fr (French)" },
  { code: "de", label: "de (German)" },
  { code: "pt_BR", label: "pt_BR (Portuguese Brazil)" },
  { code: "ar", label: "ar (Arabic)" },
  { code: "id", label: "id (Indonesian)" },
  { code: "it", label: "it (Italian)" },
  { code: "ja", label: "ja (Japanese)" },
  { code: "ko", label: "ko (Korean)" },
  { code: "nl", label: "nl (Dutch)" },
  { code: "ru", label: "ru (Russian)" },
  { code: "tr", label: "tr (Turkish)" },
  { code: "zh_CN", label: "zh_CN (Chinese Simplified)" },
] as const;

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
      "Hi {{1}}, congratulations on moving forward for the {{2}} role at {{3}}!\n\nPlease book your interview slot using this link:\n{{4}}\n\nYou can review the Job Description before your interview here:\n{{5}}\n\nWe look forward to speaking with you.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/book/123",
      "https://scalepods.tech/jd/123",
    ],
  },
  {
    name: "booking_reminder_day1",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, a quick reminder to book your interview slot for the {{2}} role at {{3}}. You can pick a time here: {{4}}. Let us know if you need any help.",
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
      "Hi {{1}}, we're still waiting for you to select an interview time for the {{2}} position at {{3}}. Please book here: {{4}}. Slots are filling up, so we'd recommend choosing one soon.",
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
      "Hi {{1}}, this is your final reminder to book your interview slot for the {{2}} role at {{3}}. The link will expire soon: {{4}}. Please book now to keep your application active.",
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
      "Hi {{1}}, a reminder that your interview for the {{2}} role at {{3}} is scheduled for {{4}}, about 24 hours from now. Please be ready a few minutes early. Good luck!",
    exampleValues: ["Aarav", "Senior Backend Engineer", "Acme Corp", "Tomorrow at 3:00 PM IST"],
  },
  {
    name: "interview_link_today",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, your interview for the {{2}} role at {{3}} is today! Join using this secure link: {{4}}. Please join a few minutes before your slot.",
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
      "Hi {{1}}, congratulations on moving forward to the practical assignment round for the {{2}} role at {{3}}! Please review your assignment details and submit it here: {{4}}. Good luck!",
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
      "Hi {{1}}, a reminder that your assignment for the {{2}} role at {{3}} is due in 24 hours. Submit it here: {{4}}. Good luck!",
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
      "Hi {{1}}, congratulations on moving forward for the {{2}} role at {{3}}!\n\nYou have been invited to complete your AI-powered interview. Please access your interview room here:\n{{4}}\n\nBefore starting, please review the Job Description and our AI Interview Guide:\nJob Description: {{5}}\nVideo Guide: {{6}}\nPDF Guide: {{7}}\n\nThis link is valid for 5 days. You will need a laptop or desktop PC, quiet environment, camera, and microphone. Best of luck!",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/interview/123",
      "https://scalepods.tech/jd/123",
      "https://fvjsaourhzzyvvzrgwan.supabase.co/storage/v1/object/public/Logo%27s/ai-interview-guide.mp4",
      "https://fvjsaourhzzyvvzrgwan.supabase.co/storage/v1/object/public/Logo%27s/ai-interview-guide.pdf",
    ],
  },
  {
    name: "ai_interview_reminder_day1",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, a quick reminder to complete your AI-powered interview for the {{2}} role at {{3}}.\n\nYou can start whenever you're ready using this link: {{4}}",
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
      "Hi {{1}}, we are still waiting for you to complete your AI interview for the {{2}} role at {{3}}.\n\nPlease access your interview session here: {{4}}.\n\nWe recommend completing it soon so we can review your application.",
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
      "Hi {{1}}, this is your final reminder to complete your AI interview for the {{2}} role at {{3}}.\n\nYour access link will expire soon: {{4}}.\n\nPlease complete it now to keep your application active.",
    exampleValues: [
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/interview/123",
    ],
  },
  {
    name: "result_next_round",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, great news! You've cleared this round for the {{2}} role at {{3}}. Our team will share the next steps shortly. Congratulations!",
    exampleValues: ["Aarav", "Senior Backend Engineer", "Acme Corp"],
  },
  {
    name: "result_not_selected",
    language: "en",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, thank you for your time and effort in the process for the {{2}} role at {{3}}. After careful review, we won't be moving forward with your application at this time. We wish you all the best ahead.",
    exampleValues: ["Aarav", "Senior Backend Engineer", "Acme Corp"],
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

function defaultExampleValuesForTemplate(
  name: string,
  varCount: number,
  fallbackExamples?: string[],
): string[] {
  if (varCount <= 0) return [];
  if (fallbackExamples && fallbackExamples.length >= varCount) {
    return fallbackExamples.slice(0, varCount);
  }
  const fourth =
    name === "pre_interview_24h"
      ? "Tomorrow at 3:00 PM IST"
      : name === "interview_link_today"
        ? "https://meet.google.com/abc-defg-hij"
        : name.startsWith("assignment")
          ? "https://scalepods.tech/assignment/123"
          : name.startsWith("ai_interview")
            ? "https://scalepods.tech/interview/123"
            : "https://scalepods.tech/book/123";
  return ["Aarav", "Senior Backend Engineer", "Acme Corp", fourth].slice(0, varCount);
}

/**
 * Loads the canonical global WhatsApp templates from Supabase `notification_templates`
 * (`account_id is null`, `channel = 'whatsapp'`), falling back to `SCALEPODS_WHATSAPP_TEMPLATES`.
 */
async function getCanonicalWhatsAppTemplates(): Promise<WhatsAppTemplateDefinition[]> {
  const byName = new Map<string, WhatsAppTemplateDefinition>(
    SCALEPODS_WHATSAPP_TEMPLATES.map((def) => [def.name, def]),
  );

  try {
    const env = getEnv();
    const key =
      env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (env.NEXT_PUBLIC_SUPABASE_URL && key) {
      const supabaseAdmin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await supabaseAdmin
        .from("notification_templates")
        .select("meta_template_name, locale, body_html")
        .eq("channel", "whatsapp")
        .is("account_id", null)
        .not("meta_template_name", "is", null)
        .not("body_html", "is", null);

      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const name = String(row.meta_template_name || "").trim();
          const bodyText = String(row.body_html || "").trim();
          if (!name || !bodyText) continue;

          const existing = byName.get(name);
          const varCount = extractTemplateVariableCount(bodyText);
          byName.set(name, {
            name,
            language: String(row.locale || existing?.language || "en").trim() || "en",
            category: existing?.category || "UTILITY",
            bodyText,
            exampleValues: defaultExampleValuesForTemplate(name, varCount, existing?.exampleValues),
          });
        }
      }
    }
  } catch (err) {
    console.warn("[whatsapp-templates] Unable to load global templates from Supabase:", err);
  }

  return Array.from(byName.values());
}

export function summarizeWhatsAppTemplates(
  records: Record<string, WhatsAppTemplateStatusRecord> | undefined,
  catalog: readonly WhatsAppTemplateDefinition[] = SCALEPODS_WHATSAPP_TEMPLATES,
): WhatsAppTemplatesSummary {
  const total = catalog.length;
  let approved = 0;
  let pending = 0;
  let rejected = 0;
  let missing = 0;

  for (const def of catalog) {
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
  let nextUrl: string | undefined =
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/message_templates?fields=id,name,status,language,category,rejected_reason,components&limit=200`;

  for (let page = 0; page < 10 && nextUrl; page += 1) {
    const res = await fetch(nextUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Meta message_templates GET failed (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as {
      data?: MetaTemplateApiItem[];
      paging?: { next?: string };
    };
    for (const item of json.data || []) {
      if (item.name) {
        map.set(item.name, item);
      }
    }
    nextUrl = json.paging?.next;
  }

  return map;
}

async function fetchSingleMetaTemplateByName(
  wabaId: string,
  templateName: string,
  accessToken: string,
  graphVersion: string,
): Promise<MetaTemplateApiItem | null> {
  try {
    const url = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/message_templates?name=${encodeURIComponent(templateName)}&fields=id,name,status,language,category,rejected_reason`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: MetaTemplateApiItem[] };
    return json.data?.find((item) => item.name === templateName) || json.data?.[0] || null;
  } catch {
    return null;
  }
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

  const varCount = extractTemplateVariableCount(def.bodyText);
  const bodyComponent: Record<string, unknown> = {
    type: "BODY",
    text: def.bodyText,
  };
  if (varCount > 0) {
    bodyComponent.example = {
      body_text: [def.exampleValues.slice(0, varCount)],
    };
  }

  return {
    name: def.name,
    language: def.language,
    category: def.category,
    components: [bodyComponent],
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
  const [existing, catalog] = await Promise.all([
    fetchMetaTemplatesForWaba(wabaId, accessToken, graphVersion),
    getCanonicalWhatsAppTemplates(),
  ]);
  const now = new Date().toISOString();
  const templates: Record<string, WhatsAppTemplateStatusRecord> = {};

  for (const def of catalog) {
    const item = existing.get(def.name);
    templates[def.name] = {
      name: def.name,
      language: item?.language || def.language,
      status: item ? normalizeStatus(item.status) : "MISSING",
      category: item?.category || def.category,
      meta_id: item?.id,
      rejected_reason: item?.rejected_reason,
      is_custom: false,
      ...(item?.components ? { components: item.components } : {}),
      updated_at: now,
    };
  }

  for (const [name, item] of existing.entries()) {
    if (templates[name]) continue;
    templates[name] = {
      name,
      language: item.language || "en",
      status: normalizeStatus(item.status),
      category: item.category || "UTILITY",
      meta_id: item.id,
      rejected_reason: item.rejected_reason,
      is_custom: true,
      ...(item.components ? { components: item.components } : {}),
      updated_at: now,
    };
  }

  return {
    templates,
    summary: summarizeWhatsAppTemplates(templates, catalog),
    synced_at: now,
  };
}

async function postTemplateWithRetry(
  url: string,
  accessToken: string,
  payload: Record<string, unknown>,
): Promise<Response> {
  let lastRes: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    lastRes = res;
    if (res.ok || (res.status !== 429 && res.status < 500)) {
      return res;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return lastRes as Response;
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
  const [existing, fallbackOverrides, catalog] = await Promise.all([
    fetchMetaTemplatesForWaba(wabaId, accessToken, graphVersion),
    fetchFallbackTemplateOverrides(graphVersion),
    getCanonicalWhatsAppTemplates(),
  ]);

  const now = new Date().toISOString();
  const templates: Record<string, WhatsAppTemplateStatusRecord> = {};
  let createdCount = 0;

  for (const def of catalog) {
    const current = existing.get(def.name);
    if (current) {
      templates[def.name] = {
        name: def.name,
        language: current.language || def.language,
        status: normalizeStatus(current.status),
        category: current.category || def.category,
        meta_id: current.id,
        rejected_reason: current.rejected_reason,
        ...(current.components ? { components: current.components } : {}),
        updated_at: now,
      };
      continue;
    }

    const payload = buildCreatePayload(def, fallbackOverrides.get(def.name));
    try {
      const createRes = await postTemplateWithRetry(
        `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/message_templates`,
        accessToken,
        payload,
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
          is_custom: false,
          updated_at: now,
        };
      } else {
        const errBody = await createRes.text().catch(() => "");
        if (errBody.includes("2388024") || errBody.includes("already exists")) {
          const existingItem = await fetchSingleMetaTemplateByName(
            wabaId,
            def.name,
            accessToken,
            graphVersion,
          );
          templates[def.name] = {
            name: def.name,
            language: existingItem?.language || def.language,
            status: existingItem ? normalizeStatus(existingItem.status) : "PENDING",
            category: existingItem?.category || def.category,
            meta_id: existingItem?.id,
            rejected_reason: existingItem?.rejected_reason,
            is_custom: false,
            updated_at: now,
          };
          continue;
        }
        templates[def.name] = {
          name: def.name,
          language: def.language,
          status: "ERROR",
          category: def.category,
          is_custom: false,
          error: `Meta (${createRes.status}): ${errBody.slice(0, 240)}`,
          updated_at: now,
        };
      }
    } catch (err) {
      templates[def.name] = {
        name: def.name,
        language: def.language,
        status: "ERROR",
        category: def.category,
        is_custom: false,
        error: err instanceof Error ? err.message : "Failed to create template",
        updated_at: now,
      };
    }
  }

  for (const [name, item] of existing.entries()) {
    if (templates[name]) continue;
    templates[name] = {
      name,
      language: item.language || "en",
      status: normalizeStatus(item.status),
      category: item.category || "UTILITY",
      meta_id: item.id,
      rejected_reason: item.rejected_reason,
      is_custom: true,
      ...(item.components ? { components: item.components } : {}),
      updated_at: now,
    };
  }

  return {
    templates,
    summary: summarizeWhatsAppTemplates(templates, catalog),
    created_count: createdCount,
    synced_at: now,
  };
}

export type WhatsAppTemplateHeaderFormat = "NONE" | "TEXT" | "IMAGE" | "VIDEO" | "DOCUMENT";

export interface WhatsAppTemplateHeaderInput {
  format: WhatsAppTemplateHeaderFormat;
  text?: string;
  exampleText?: string;
  mediaHandle?: string;
}

export type WhatsAppTemplateButtonInput =
  | { type: "QUICK_REPLY"; text: string }
  | { type: "URL"; text: string; url: string; exampleUrl?: string }
  | { type: "PHONE_NUMBER"; text: string; phone_number: string }
  | { type: "COPY_CODE"; example: string }
  | {
      type: "FLOW";
      text: string;
      flow_id?: string;
      flow_name?: string;
      flow_action?: "navigate" | "data_exchange";
      navigate_screen?: string;
    };

export interface CreateCustomTemplateInput {
  name: string;
  language?: string;
  category?: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  bodyText: string;
  exampleValues?: string[];
  header?: WhatsAppTemplateHeaderInput;
  footerText?: string;
  buttons?: WhatsAppTemplateButtonInput[];
  addSecurityRecommendation?: boolean;
  codeExpirationMinutes?: number;
}

export function extractTemplateVariableCount(bodyText: string): number {
  const matches = bodyText.match(/\{\{(\d+)\}\}/g) || [];
  let max = 0;
  for (const m of matches) {
    const n = Number(m.replace(/\D/g, ""));
    if (n > max) max = n;
  }
  return max;
}

export function validateCustomTemplateInput(
  input: CreateCustomTemplateInput,
  options?: { skipNameCheck?: boolean },
): string | null {
  const name = input.name.trim();
  if (!options?.skipNameCheck && !/^[a-z0-9_]{1,512}$/.test(name)) {
    return "Template name must contain only lowercase letters, numbers, and underscores.";
  }

  const category = input.category || "UTILITY";

  if (input.header && input.header.format !== "NONE") {
    if (input.header.format === "TEXT") {
      const hText = (input.header.text || "").trim();
      if (!hText) return "Header text is required when header type is TEXT.";
      if (hText.length > 60) return "Header text cannot exceed 60 characters.";
      if (extractTemplateVariableCount(hText) > 1) {
        return "Header text supports at most 1 variable ({{1}}).";
      }
      if (extractTemplateVariableCount(hText) === 1 && !(input.header.exampleText || "").trim()) {
        return "Sample value is required for header variable {{1}}.";
      }
    } else if (!String(input.header.mediaHandle || "").trim()) {
      return `A sample ${input.header.format.toLowerCase()} upload is required for media headers.`;
    }
  }

  if (category !== "AUTHENTICATION") {
    const body = input.bodyText.trim();
    if (!body) {
      return "Template body text is required.";
    }
    if (body.length > 1024) {
      return "Template body cannot exceed 1,024 characters.";
    }
    if (/^\{\{\d+\}\}/.test(body) || /\{\{\d+\}\}$/.test(body)) {
      return "Meta does not allow templates to start or end with a {{variable}}. Add text before/after variables.";
    }

    const varCount = extractTemplateVariableCount(body);
    if (varCount > 0) {
      const examples = input.exampleValues || [];
      for (let i = 0; i < varCount; i += 1) {
        if (!String(examples[i] || "").trim()) {
          return `Sample value is required for variable {{${i + 1}}}.`;
        }
      }
    }
  }

  if (input.footerText && input.footerText.trim().length > 60) {
    return "Footer text cannot exceed 60 characters.";
  }
  if (input.footerText && /\{\{\d+\}\}/.test(input.footerText)) {
    return "Meta does not allow variables in template footers.";
  }

  if (input.buttons && input.buttons.length > 0) {
    if (input.buttons.length > 10) {
      return "Meta allows at most 10 buttons per template.";
    }
    let urlCount = 0;
    let phoneCount = 0;
    let copyCount = 0;
    let flowCount = 0;
    for (const btn of input.buttons) {
      if (btn.type !== "COPY_CODE") {
        const label = (btn.text || "").trim();
        if (!label) return "Every button must have label text.";
        if (label.length > 25) return "Button text cannot exceed 25 characters.";
      }
      if (btn.type === "URL") {
        urlCount += 1;
        if (urlCount > 2) return "Meta allows at most 2 URL buttons per template.";
        const url = (btn.url || "").trim();
        if (!/^https?:\/\//i.test(url)) {
          return "URL button link must start with http:// or https://.";
        }
        if (/\{\{1\}\}/.test(url) && !(btn.exampleUrl || "").trim()) {
          return "Sample URL is required for dynamic URL buttons.";
        }
      } else if (btn.type === "PHONE_NUMBER") {
        phoneCount += 1;
        if (phoneCount > 1) return "Meta allows at most 1 phone number button per template.";
        if (!/^\+?[0-9]{7,15}$/.test((btn.phone_number || "").replace(/[\s()-]/g, ""))) {
          return "Phone button requires a valid E.164 phone number.";
        }
      } else if (btn.type === "COPY_CODE") {
        copyCount += 1;
        if (copyCount > 1) return "Meta allows at most 1 copy-code button per template.";
        if (!(btn.example || "").trim()) return "Sample code is required for copy-code button.";
      } else if (btn.type === "FLOW") {
        flowCount += 1;
        if (flowCount > 1) return "Meta allows at most 1 Flow button per template.";
        if (!btn.flow_id && !btn.flow_name) {
          return "Flow button requires a Flow ID or Flow name.";
        }
      }
    }
  }

  return null;
}

export function buildTemplateComponents(
  input: CreateCustomTemplateInput,
): Array<Record<string, unknown>> {
  const category = input.category || "UTILITY";
  const components: Array<Record<string, unknown>> = [];

  if (input.header && input.header.format !== "NONE") {
    if (input.header.format === "TEXT") {
      const hText = (input.header.text || "").trim();
      const headerComp: Record<string, unknown> = {
        type: "HEADER",
        format: "TEXT",
        text: hText,
      };
      if (extractTemplateVariableCount(hText) === 1 && input.header.exampleText) {
        headerComp.example = { header_text: [input.header.exampleText.trim()] };
      }
      components.push(headerComp);
    } else {
      components.push({
        type: "HEADER",
        format: input.header.format,
        example: {
          header_handle: [String(input.header.mediaHandle || "").trim()],
        },
      });
    }
  }

  if (category === "AUTHENTICATION") {
    const authBody: Record<string, unknown> = {
      type: "BODY",
    };
    if (input.addSecurityRecommendation !== false) {
      authBody.add_security_recommendation = true;
    }
    components.push(authBody);

    if (input.codeExpirationMinutes && input.codeExpirationMinutes > 0) {
      components.push({
        type: "FOOTER",
        code_expiration_minutes: Math.min(90, Math.max(1, input.codeExpirationMinutes)),
      });
    }

    components.push({
      type: "BUTTONS",
      buttons: [
        {
          type: "OTP",
          otp_type: "COPY_CODE",
          text: "Copy Code",
        },
      ],
    });
    return components;
  }

  const body = input.bodyText.trim();
  const varCount = extractTemplateVariableCount(body);
  const bodyComponent: Record<string, unknown> = {
    type: "BODY",
    text: body,
  };
  if (varCount > 0) {
    bodyComponent.example = {
      body_text: [(input.exampleValues || []).slice(0, varCount).map((v) => v.trim())],
    };
  }
  components.push(bodyComponent);

  if (input.footerText?.trim()) {
    components.push({
      type: "FOOTER",
      text: input.footerText.trim(),
    });
  }

  if (input.buttons && input.buttons.length > 0) {
    const mappedButtons = input.buttons.map((btn) => {
      if (btn.type === "QUICK_REPLY") {
        return { type: "QUICK_REPLY", text: btn.text.trim() };
      }
      if (btn.type === "URL") {
        const out: Record<string, unknown> = {
          type: "URL",
          text: btn.text.trim(),
          url: btn.url.trim(),
        };
        if (/\{\{1\}\}/.test(btn.url) && btn.exampleUrl) {
          out.example = [btn.exampleUrl.trim()];
        }
        return out;
      }
      if (btn.type === "PHONE_NUMBER") {
        return {
          type: "PHONE_NUMBER",
          text: btn.text.trim(),
          phone_number: btn.phone_number.trim(),
        };
      }
      if (btn.type === "COPY_CODE") {
        return {
          type: "COPY_CODE",
          example: btn.example.trim(),
        };
      }
      return {
        type: "FLOW",
        text: btn.text.trim(),
        ...(btn.flow_id ? { flow_id: btn.flow_id } : {}),
        ...(btn.flow_name ? { flow_name: btn.flow_name } : {}),
        flow_action: btn.flow_action || "navigate",
        ...(btn.navigate_screen ? { navigate_screen: btn.navigate_screen } : {}),
      };
    });

    components.push({
      type: "BUTTONS",
      buttons: mappedButtons,
    });
  }

  return components;
}

/**
 * Uploads a sample media file via Meta's Resumable Upload API and returns the `header_handle` (`h`)
 * required for IMAGE / VIDEO / DOCUMENT template headers or Business Profile avatars.
 */
export async function uploadMetaResumableMedia({
  appId,
  accessToken,
  fileBuffer,
  fileName,
  mimeType,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  appId: string;
  accessToken: string;
  fileBuffer: ArrayBuffer | Uint8Array;
  fileName: string;
  mimeType: string;
  graphVersion?: string;
}): Promise<string> {
  const byteLength =
    fileBuffer instanceof Uint8Array ? fileBuffer.byteLength : fileBuffer.byteLength;
  const startUrl = new URL(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(appId)}/uploads`,
  );
  startUrl.searchParams.set("file_name", fileName);
  startUrl.searchParams.set("file_length", String(byteLength));
  startUrl.searchParams.set("file_type", mimeType);
  startUrl.searchParams.set("access_token", accessToken);

  const startRes = await fetch(startUrl.toString(), { method: "POST" });
  const startJson = (await startRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!startRes.ok || !startJson.id) {
    throw new Error(startJson.error?.message || `Meta upload session failed (${startRes.status})`);
  }

  const uploadRes = await fetch(`https://graph.facebook.com/${graphVersion}/${startJson.id}`, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${accessToken}`,
      file_offset: "0",
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array(fileBuffer),
  });
  const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
    h?: string;
    error?: { message?: string };
  };
  if (!uploadRes.ok || !uploadJson.h) {
    throw new Error(uploadJson.error?.message || `Meta media upload failed (${uploadRes.status})`);
  }
  return uploadJson.h;
}

/**
 * Submits a recruiter-created custom WhatsApp template to Meta for approval.
 */
export async function createCustomWhatsAppTemplate({
  wabaId,
  accessToken,
  input,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  wabaId: string;
  accessToken: string;
  input: CreateCustomTemplateInput;
  graphVersion?: string;
}): Promise<WhatsAppTemplateStatusRecord> {
  const validationError = validateCustomTemplateInput(input);
  if (validationError) {
    throw new Error(validationError);
  }

  const name = input.name.trim();
  const language = (input.language || "en").trim();
  const category = input.category || "UTILITY";
  const components = buildTemplateComponents(input);

  const res = await postTemplateWithRetry(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/message_templates`,
    accessToken,
    {
      name,
      language,
      category,
      components,
    },
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Meta (${res.status}): ${errText.slice(0, 300)}`);
  }

  const created = (await res.json()) as { id?: string; status?: string };
  return {
    name,
    language,
    status: normalizeStatus(created.status || "PENDING"),
    category,
    meta_id: created.id,
    is_custom: true,
    components,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Edits an existing Meta WhatsApp template by its Meta template ID (`POST /{template_id}`).
 */
export async function editCustomWhatsAppTemplate({
  templateId,
  accessToken,
  input,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  templateId: string;
  accessToken: string;
  input: CreateCustomTemplateInput;
  graphVersion?: string;
}): Promise<WhatsAppTemplateStatusRecord> {
  const validationError = validateCustomTemplateInput(input, { skipNameCheck: true });
  if (validationError) {
    throw new Error(validationError);
  }

  const category = input.category || "UTILITY";
  const components = buildTemplateComponents(input);

  const res = await postTemplateWithRetry(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(templateId)}`,
    accessToken,
    {
      category,
      components,
    },
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Meta (${res.status}): ${errText.slice(0, 300)}`);
  }

  return {
    name: input.name.trim(),
    language: (input.language || "en").trim(),
    status: "PENDING",
    category,
    meta_id: templateId,
    is_custom: true,
    components,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Deletes a WhatsApp message template from Meta (`DELETE /{waba_id}/message_templates?name=...`).
 */
export async function deleteWhatsAppTemplate({
  wabaId,
  accessToken,
  name,
  hsmId,
  graphVersion = process.env.META_GRAPH_VERSION || "v25.0",
}: {
  wabaId: string;
  accessToken: string;
  name: string;
  hsmId?: string;
  graphVersion?: string;
}): Promise<void> {
  const url = new URL(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/message_templates`,
  );
  url.searchParams.set("name", name.trim());
  if (hsmId) {
    url.searchParams.set("hsm_id", hsmId.trim());
  }

  const res = await fetch(url.toString(), {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Meta (${res.status}): ${errText.slice(0, 300)}`);
  }
}
