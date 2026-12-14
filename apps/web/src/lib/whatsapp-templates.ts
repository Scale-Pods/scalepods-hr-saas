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
  is_custom?: boolean;
  updated_at: string;
}

export interface WhatsAppStageMappingOption {
  stage: string;
  label: string;
  defaultTemplate: string;
}

export const WHATSAPP_TEMPLATE_STAGES: readonly WhatsAppStageMappingOption[] = [
  { stage: "interview_invite", label: "Interview Invite", defaultTemplate: "interview_invite_v1" },
  {
    stage: "booking_reminder_day1",
    label: "Booking Reminder (Day 1)",
    defaultTemplate: "booking_reminder_day1",
  },
  {
    stage: "booking_reminder_day3",
    label: "Booking Reminder (Day 3)",
    defaultTemplate: "booking_reminder_day3",
  },
  {
    stage: "booking_final_notice",
    label: "Booking Final Notice",
    defaultTemplate: "booking_final_notice",
  },
  {
    stage: "pre_interview_24h",
    label: "Pre-Interview (24h)",
    defaultTemplate: "pre_interview_24h",
  },
  {
    stage: "interview_link_today",
    label: "Interview Link (Today)",
    defaultTemplate: "interview_link_today",
  },
  {
    stage: "assignment_issued",
    label: "Assignment Invite",
    defaultTemplate: "assignment_invite_v1",
  },
  {
    stage: "assignment_reminder_24h",
    label: "Assignment Reminder (24h)",
    defaultTemplate: "assignment_reminder_24h",
  },
  {
    stage: "ai_interview_invite",
    label: "AI Interview Invite",
    defaultTemplate: "ai_interview_invite_v1",
  },
  {
    stage: "ai_interview_reminder_day1",
    label: "AI Interview Reminder (Day 1)",
    defaultTemplate: "ai_interview_reminder_day1",
  },
  {
    stage: "ai_interview_reminder_day3",
    label: "AI Interview Reminder (Day 3)",
    defaultTemplate: "ai_interview_reminder_day3",
  },
  {
    stage: "ai_interview_final_notice",
    label: "AI Interview Final Notice",
    defaultTemplate: "ai_interview_final_notice",
  },
];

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
      "Hi {{1}}, final reminder to complete your AI interview for {{2}} at {{3}} before the session closes: {{4}}. Thank you.",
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
      is_custom: false,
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
      updated_at: now,
    };
  }

  return {
    templates,
    summary: summarizeWhatsAppTemplates(templates),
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
      updated_at: now,
    };
  }

  return {
    templates,
    summary: summarizeWhatsAppTemplates(templates),
    created_count: createdCount,
    synced_at: now,
  };
}

export interface CreateCustomTemplateInput {
  name: string;
  language?: string;
  category?: "UTILITY" | "MARKETING" | "AUTHENTICATION";
  bodyText: string;
  exampleValues?: string[];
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

export function validateCustomTemplateInput(input: CreateCustomTemplateInput): string | null {
  const name = input.name.trim();
  if (!/^[a-z0-9_]{1,512}$/.test(name)) {
    return "Template name must contain only lowercase letters, numbers, and underscores.";
  }

  const body = input.bodyText.trim();
  if (!body) {
    return "Template body text is required.";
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

  return null;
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

  const res = await postTemplateWithRetry(
    `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/message_templates`,
    accessToken,
    {
      name,
      language,
      category,
      components: [bodyComponent],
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
    updated_at: new Date().toISOString(),
  };
}
