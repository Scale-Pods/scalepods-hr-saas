import { NextResponse } from "next/server";
import { type SyncDialnexaAgentParams, syncDialnexaAgentConfig } from "@/lib/dialnexa";
import { resolveWorkspaceDialnexaApiKey } from "@/lib/dialnexa-server";
import { supabaseServer } from "@/lib/supabase/server";
import { resolveTelephonyAuth } from "@/lib/telephony-auth";

export const dynamic = "force-dynamic";

interface DialnexaApiPostCallField {
  id?: string;
  field_name: string;
  field_type: "TEXT" | "SELECTOR" | "BOOLEAN" | "NUMBER" | "DATETIME";
  field_description?: string | null;
  additional_fields?: unknown;
  display_order?: number | null;
  llm_id?: string | null;
}

interface DialnexaApiFunction {
  id?: string;
  type: string;
  display_name?: string | null;
  displayName?: string | null;
  description?: string | null;
  config?: Record<string, unknown> | null;
}

interface DialnexaApiAgentVersion {
  version_number?: number | string;
  version_title?: string | null;
  title?: string | null;
  description?: string | null;
  is_published?: boolean;
  llm_id?: string | null;
  llm_auto?: boolean;
  llm_temperature?: number;
  fallback_llm_enabled?: boolean | null;
  llm_fallback_model?: string | null;
  llm_fallback_delay_ms?: number | null;
  language_id?: string;
  secondary_language_ids?: string[];
  speech_to_speech_english_accent?: "indian" | "british" | "american";
  voice_id?: string;
  voice_model_id?: string | null;
  voice_speed?: number | null;
  voice_pitch?: number | null;
  voice_temperature?: number | null;
  voice_volume?: number | null;
  emotion_tags_enabled?: boolean;
  prompt_text?: string;
  system_prompt_text?: string | null;
  welcome_message?: string | null;
  default_dynamic_variables?: Record<string, string> | null;
  agent_identity?: string | null;
  agent_background?: string | null;
  knowledge_base_ids?: string[] | null;
  kb_max_chunks?: number | null;
  kb_min_score?: number | null;
  lead_memory_enabled?: boolean;
  lead_memory_save_enabled?: boolean;
  response_eagerness?: number;
  responsiveness?: number;
  interruption_sensitivity?: number;
  listening_backchannel?: boolean;
  listening_backchannel_frequency?: number;
  backchanneling?: boolean;
  backchannel_frequency?: number;
  backchannel_keywords?: string[] | string;
  email_capture?: boolean;
  phone_capture?: boolean;
  max_call_duration_sec?: number;
  end_call_on_silence_sec?: number;
  end_call_on_hold_sec?: number | null;
  ring_duration_sec?: number;
  reminder_message_interval?: number | null;
  reminder_message_content?: string | null;
  ambient_noise?: boolean;
  background_sound?: "coffee-shop" | "office" | "crowded-room" | "contact-center" | null;
  background_sound_volume?: number;
  denoising_mode?: "remove_noise" | "remove_noise_and_speech" | null;
  denoise_strength?: number | null;
  transcriber_auto?: boolean;
  transcriber_id?: string | null;
  fallback_stt_enabled?: boolean | null;
  stt_fallback_transcriber_id?: string | null;
  stt_fallback_wait_ms?: number | null;
  boosted_keywords?: string[] | string | null;
  boost_dynamic_variables?: boolean | null;
  predictive_preprocessing_enabled?: boolean | null;
  prompt_caching_enabled?: boolean | null;
  audio_cache_enabled?: boolean | null;
  voicemail_detection?: boolean | null;
  hangup_on_voicemail?: boolean | null;
  voicemail_message?: string | null;
  answering_machine_handling_enabled?: boolean;
  postcall_analysis?: DialnexaApiPostCallField[];
  post_call_analysis?: DialnexaApiPostCallField[];
  agent_functions?: DialnexaApiFunction[];
  variable_sources?: Array<Record<string, unknown>> | null;
  goal?: string | null;
  goal_type?: "primary" | "linear" | "non_linear";
  goal_steps?: Array<{ id?: string; text: string }> | null;
  goal_rules?: string | null;
  prompt_tokens?: number | null;
  language?: Record<string, unknown> | null;
  voice?: Record<string, unknown> | null;
  llm?: Record<string, unknown> | null;
}

interface DialnexaOrgPhoneNumber {
  id?: string;
  phone_number?: string;
  country_iso?: string;
  outbound_agent_id?: string | null;
  outbound_agent_ids?: string[] | null;
}

function formatOrgPhoneDisplay(item: DialnexaOrgPhoneNumber): string {
  const raw = (item.phone_number || "").trim();
  if (!raw) return "";
  if (raw.startsWith("+")) return raw;
  const iso = (item.country_iso || "").replace(/^\+/, "").trim();
  if (iso && !raw.startsWith(iso)) {
    return `+${iso}${raw}`;
  }
  return `+${raw}`;
}

interface DialnexaApiAgent {
  id?: string;
  folder_id?: string | null;
  timezone?: string | null;
  agent_type?: string;
  pipeline_type?: "Cascaded" | "Speech_To_Speech" | null;
  title?: string;
  voice_id?: string;
  prompt_text?: string;
  welcome_message?: string;
  current_version_number?: number | string;
  current_version?: DialnexaApiAgentVersion | null;
  versions?: DialnexaApiAgentVersion[];
  prompt_health?: {
    status: "green" | "yellow" | "red" | "over_ceiling" | "not_applicable";
    prompt_tokens: number;
    limit_tokens: number;
    system_prompt_reserved_tokens: number;
    limited_by?: string | null;
    comment?: string;
  } | null;
  outbound_phone_numbers?: Array<{
    id?: string;
    phone_number?: string;
    country_iso?: string;
    nickname?: string | null;
    sip_trunk_enabled?: boolean;
    linked_at?: string | null;
  }>;
  inbound_phone_numbers?: Array<{
    id?: string;
    phone_number?: string;
    country_iso?: string;
    nickname?: string | null;
    sip_trunk_enabled?: boolean;
    linked_at?: string | null;
  }>;
  updatedAt?: string;
  createdAt?: string;
  updated_at?: string;
  created_at?: string;
}

function serializeKeywordList(value?: string[] | string | null): string | undefined {
  if (Array.isArray(value)) {
    const joined = value
      .map((s) => String(s).trim())
      .filter(Boolean)
      .join(", ");
    return joined || undefined;
  }
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function mapApiAgentToDto(
  ag: DialnexaApiAgent,
  campaigns: Array<{ id: string; name: string }> = [],
) {
  const cv = ag.current_version || {};
  const rawPostCall = cv.postcall_analysis ?? cv.post_call_analysis ?? [];
  const postCallLlmId = rawPostCall.find((f) => Boolean(f.llm_id))?.llm_id ?? null;
  const versions = (ag.versions ?? []).map((v) => ({
    version_number: Number(v.version_number ?? 0),
    version_title: v.version_title ?? undefined,
    is_published: Boolean(v.is_published),
  }));
  const hasPublishedVersion = cv.is_published === true || versions.some((v) => v.is_published);

  return {
    id: ag.id || "",
    folder_id: ag.folder_id ?? undefined,
    timezone: ag.timezone ?? undefined,
    agent_type: ag.agent_type,
    pipeline_type: ag.pipeline_type ?? "Cascaded",
    title: ag.title || cv.title || ag.id || "DialNexa Agent",
    description: cv.description ?? undefined,
    version_title: cv.version_title ?? undefined,
    is_published: cv.is_published !== undefined || versions.length > 0 ? hasPublishedVersion : true,
    voice_id: cv.voice_id || ag.voice_id,
    voice_model_id: cv.voice_model_id ?? undefined,
    llm_id: cv.llm_id ?? undefined,
    llm_auto: cv.llm_auto,
    llm_temperature: cv.llm_temperature,
    fallback_llm_enabled: cv.fallback_llm_enabled ?? undefined,
    llm_fallback_model: cv.llm_fallback_model ?? undefined,
    llm_fallback_delay_ms: cv.llm_fallback_delay_ms ?? undefined,
    language_id: cv.language_id,
    secondary_language_ids: cv.secondary_language_ids ?? [],
    speech_to_speech_english_accent: cv.speech_to_speech_english_accent,
    prompt_text: cv.prompt_text || ag.prompt_text,
    system_prompt_text: cv.system_prompt_text ?? undefined,
    welcome_message: cv.welcome_message || ag.welcome_message,
    default_dynamic_variables: cv.default_dynamic_variables ?? {},
    agent_identity: cv.agent_identity ?? undefined,
    agent_background: cv.agent_background ?? undefined,
    knowledge_base_ids: cv.knowledge_base_ids ?? [],
    kb_max_chunks: cv.kb_max_chunks ?? undefined,
    kb_min_score: cv.kb_min_score ?? undefined,
    lead_memory_enabled: cv.lead_memory_enabled,
    lead_memory_save_enabled: cv.lead_memory_save_enabled,
    current_version_number: Number(ag.current_version_number ?? cv.version_number ?? 0),
    voice_speed: cv.voice_speed ?? undefined,
    voice_pitch: cv.voice_pitch ?? undefined,
    voice_temperature: cv.voice_temperature ?? undefined,
    voice_volume: cv.voice_volume ?? undefined,
    emotion_tags_enabled: cv.emotion_tags_enabled,
    response_eagerness: cv.response_eagerness,
    responsiveness: cv.responsiveness,
    interruption_sensitivity: cv.interruption_sensitivity,
    listening_backchannel: cv.listening_backchannel ?? cv.backchanneling,
    listening_backchannel_frequency: cv.listening_backchannel_frequency ?? cv.backchannel_frequency,
    backchannel_keywords: serializeKeywordList(cv.backchannel_keywords),
    email_capture: cv.email_capture,
    phone_capture: cv.phone_capture,
    max_call_duration_sec: cv.max_call_duration_sec,
    end_call_on_silence_sec: cv.end_call_on_silence_sec,
    end_call_on_hold_sec: cv.end_call_on_hold_sec ?? undefined,
    ring_duration_sec: cv.ring_duration_sec,
    reminder_message_interval: cv.reminder_message_interval ?? undefined,
    reminder_message_content: cv.reminder_message_content ?? undefined,
    ambient_noise: cv.ambient_noise,
    background_sound: cv.background_sound ?? undefined,
    background_sound_volume: cv.background_sound_volume,
    denoising_mode: cv.denoising_mode ?? undefined,
    denoise_strength: cv.denoise_strength ?? undefined,
    transcriber_auto: cv.transcriber_auto,
    transcriber_id: cv.transcriber_id ?? undefined,
    fallback_stt_enabled: cv.fallback_stt_enabled ?? undefined,
    stt_fallback_transcriber_id: cv.stt_fallback_transcriber_id ?? undefined,
    stt_fallback_wait_ms: cv.stt_fallback_wait_ms ?? undefined,
    boosted_keywords: serializeKeywordList(cv.boosted_keywords),
    boost_dynamic_variables: cv.boost_dynamic_variables ?? undefined,
    predictive_preprocessing_enabled: cv.predictive_preprocessing_enabled ?? undefined,
    prompt_caching_enabled: cv.prompt_caching_enabled ?? undefined,
    audio_cache_enabled: cv.audio_cache_enabled ?? undefined,
    voicemail_detection: cv.voicemail_detection ?? undefined,
    hangup_on_voicemail: cv.hangup_on_voicemail ?? undefined,
    voicemail_message: cv.voicemail_message ?? undefined,
    answering_machine_handling_enabled: cv.answering_machine_handling_enabled,
    post_call_analysis: rawPostCall,
    post_call_analysis_llm_id: postCallLlmId,
    variable_sources: Array.isArray(cv.variable_sources) ? cv.variable_sources : [],
    goal: cv.goal ?? null,
    goal_type: cv.goal_type ?? "primary",
    goal_steps: Array.isArray(cv.goal_steps) ? cv.goal_steps : null,
    goal_rules: cv.goal_rules ?? null,
    prompt_tokens: cv.prompt_tokens ?? null,
    language: cv.language ?? null,
    voice: cv.voice ?? null,
    llm: cv.llm ?? null,
    prompt_health: ag.prompt_health ?? null,
    agent_functions: (cv.agent_functions ?? []).map((f) => ({
      id: f.id || `func_${f.type}`,
      type: f.type,
      display_name: f.display_name || f.displayName || f.type,
      description: f.description || "",
      enabled: true,
      config: f.config || {},
    })),
    versions: (ag.versions ?? []).map((v) => ({
      version_number: Number(v.version_number ?? 0),
      version_title: v.version_title ?? undefined,
      is_published: Boolean(v.is_published),
    })),
    outbound_phone_numbers: ag.outbound_phone_numbers ?? [],
    inbound_phone_numbers: ag.inbound_phone_numbers ?? [],
    campaigns,
    updated_at: ag.updatedAt || ag.updated_at,
    created_at: ag.createdAt || ag.created_at,
  };
}

async function resolveSelectedPhoneNumber(
  accountId: string,
  phoneNumberRowId?: string,
  fallbackFromNumber?: string,
  fallbackPhoneId?: string,
): Promise<{ phoneNumber?: string; dialnexaPhoneNumberId?: string }> {
  if (!phoneNumberRowId) {
    return {
      phoneNumber: fallbackFromNumber,
      dialnexaPhoneNumberId: fallbackPhoneId,
    };
  }
  try {
    const supabase = await supabaseServer();
    const { data: row } = await supabase
      .from("phone_numbers")
      .select("phone_number, dialnexa_phone_number_id")
      .eq("id", phoneNumberRowId)
      .eq("account_id", accountId)
      .maybeSingle();
    if (row) {
      return {
        phoneNumber: row.phone_number || fallbackFromNumber,
        dialnexaPhoneNumberId: row.dialnexa_phone_number_id || fallbackPhoneId,
      };
    }
  } catch {
    // ignore lookup failure and fall back to provided values
  }
  return {
    phoneNumber: fallbackFromNumber,
    dialnexaPhoneNumberId: fallbackPhoneId,
  };
}

function buildSyncParamsFromBody(
  body: Record<string, unknown>,
  apiKey: string,
  options: {
    createIfMissing: boolean;
    agentId?: string;
    phoneNumber?: string;
    dialnexaPhoneNumberId?: string;
  },
): SyncDialnexaAgentParams {
  const num = (key: string) =>
    typeof body[key] === "number" && Number.isFinite(body[key]) ? (body[key] as number) : undefined;
  const str = (key: string) =>
    typeof body[key] === "string" && (body[key] as string).trim()
      ? (body[key] as string).trim()
      : undefined;
  const bool = (key: string) =>
    typeof body[key] === "boolean" ? (body[key] as boolean) : undefined;

  const normalizedFunctions = Array.isArray(body.agent_functions)
    ? body.agent_functions
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
        .filter((f) => f.enabled !== false)
        .map((f) => ({
          type: String(f.type || "end_call"),
          ...(f.display_name || f.displayName
            ? { displayName: String(f.display_name || f.displayName) }
            : {}),
          ...(f.description ? { description: String(f.description) } : {}),
          ...(f.config && typeof f.config === "object" ? { config: f.config } : {}),
        }))
    : undefined;

  const normalizedPostCall = Array.isArray(body.post_call_analysis)
    ? body.post_call_analysis
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
        .filter((f) => typeof f.field_name === "string" && f.field_name.trim())
        .map((f, idx) => ({
          field_name: String(f.field_name).trim(),
          field_type: String(f.field_type || "TEXT"),
          ...(f.field_description ? { field_description: String(f.field_description) } : {}),
          ...(f.additional_fields !== undefined ? { additional_fields: f.additional_fields } : {}),
          display_order: typeof f.display_order === "number" ? f.display_order : idx,
        }))
    : undefined;

  return {
    api_key: apiKey,
    agent_id: options.agentId,
    createIfMissing: options.createIfMissing,
    preserve_raw_prompt: true,
    agent_title: str("agent_title") || str("title"),
    description: str("description"),
    version_title: str("version_title"),
    folder_id: str("folder_id"),
    timezone: str("timezone"),
    pipeline_type:
      body.pipeline_type === "Speech_To_Speech" || body.pipeline_type === "Cascaded"
        ? body.pipeline_type
        : undefined,
    is_published: bool("is_published"),
    voice: str("voice"),
    voice_id: str("voice_id"),
    voice_model_id: str("voice_model_id"),
    voice_speed: num("voice_speed"),
    voice_pitch: num("voice_pitch"),
    voice_temperature: num("voice_temperature"),
    voice_volume: num("voice_volume"),
    emotion_tags_enabled: bool("emotion_tags_enabled"),
    model: str("model"),
    llm_id: str("llm_id"),
    llm_auto: bool("llm_auto"),
    llm_temperature: num("llm_temperature"),
    language: str("language"),
    language_id: str("language_id"),
    secondary_language_ids: Array.isArray(body.secondary_language_ids)
      ? body.secondary_language_ids.map(String).filter(Boolean).slice(0, 3)
      : undefined,
    speech_to_speech_english_accent:
      body.speech_to_speech_english_accent === "indian" ||
      body.speech_to_speech_english_accent === "british" ||
      body.speech_to_speech_english_accent === "american"
        ? body.speech_to_speech_english_accent
        : undefined,
    prompt: str("prompt") || str("prompt_text"),
    system_prompt_text: str("system_prompt_text"),
    first_message: str("first_message") || str("welcome_message"),
    agent_identity: str("agent_identity"),
    agent_background: str("agent_background"),
    default_dynamic_variables:
      body.default_dynamic_variables &&
      typeof body.default_dynamic_variables === "object" &&
      !Array.isArray(body.default_dynamic_variables)
        ? (body.default_dynamic_variables as Record<string, string>)
        : undefined,
    knowledge_base_ids: Array.isArray(body.knowledge_base_ids)
      ? body.knowledge_base_ids.map(String).filter(Boolean)
      : undefined,
    kb_max_chunks: num("kb_max_chunks"),
    kb_min_score: num("kb_min_score"),
    lead_memory_enabled: bool("lead_memory_enabled"),
    lead_memory_save_enabled: bool("lead_memory_save_enabled"),
    response_eagerness: num("response_eagerness"),
    responsiveness: num("responsiveness"),
    interruption_sensitivity: num("interruption_sensitivity"),
    backchanneling: bool("backchanneling"),
    backchannel_frequency: num("backchannel_frequency"),
    backchannel_keywords: str("backchannel_keywords"),
    listening_backchannel: bool("listening_backchannel"),
    listening_backchannel_frequency: num("listening_backchannel_frequency"),
    email_capture: bool("email_capture"),
    phone_capture: bool("phone_capture"),
    max_duration_seconds: num("max_duration_seconds") ?? num("max_call_duration_sec"),
    end_call_on_silence_sec: num("end_call_on_silence_sec"),
    end_call_on_hold_sec: num("end_call_on_hold_sec"),
    ring_duration_sec: num("ring_duration_sec"),
    reminder_message_interval: num("reminder_message_interval"),
    reminder_message_content: str("reminder_message_content"),
    ambient_noise: bool("ambient_noise"),
    background_sound:
      body.background_sound === "coffee-shop" ||
      body.background_sound === "office" ||
      body.background_sound === "crowded-room" ||
      body.background_sound === "contact-center" ||
      body.background_sound === null
        ? body.background_sound
        : undefined,
    background_sound_volume: num("background_sound_volume"),
    denoising_mode:
      body.denoising_mode === "remove_noise" ||
      body.denoising_mode === "remove_noise_and_speech" ||
      body.denoising_mode === null
        ? body.denoising_mode
        : undefined,
    denoise_strength: body.denoise_strength === null ? null : num("denoise_strength"),
    transcriber_auto: bool("transcriber_auto"),
    transcriber_id: body.transcriber_id === null ? null : str("transcriber_id"),
    fallback_stt_enabled: bool("fallback_stt_enabled"),
    stt_fallback_transcriber_id:
      body.stt_fallback_transcriber_id === null ? null : str("stt_fallback_transcriber_id"),
    stt_fallback_wait_ms: body.stt_fallback_wait_ms === null ? null : num("stt_fallback_wait_ms"),
    boosted_keywords: str("boosted_keywords"),
    boost_dynamic_variables: bool("boost_dynamic_variables"),
    predictive_preprocessing_enabled: bool("predictive_preprocessing_enabled"),
    prompt_caching_enabled: bool("prompt_caching_enabled"),
    fallback_llm_enabled: bool("fallback_llm_enabled"),
    llm_fallback_delay_ms: num("llm_fallback_delay_ms"),
    llm_fallback_model: str("llm_fallback_model"),
    voicemail_detection: bool("voicemail_detection"),
    hangup_on_voicemail: bool("hangup_on_voicemail"),
    voicemail_message: str("voicemail_message"),
    answering_machine_handling_enabled: bool("answering_machine_handling_enabled"),
    agent_functions: normalizedFunctions,
    post_call_analysis: normalizedPostCall,
    post_call_analysis_llm_id:
      body.post_call_analysis_llm_id === null ? null : str("post_call_analysis_llm_id"),
    variable_sources: Array.isArray(body.variable_sources)
      ? (body.variable_sources as Array<Record<string, unknown>>)
      : undefined,
    goal: body.goal === null ? null : typeof body.goal === "string" ? body.goal : undefined,
    goal_type:
      body.goal_type === "primary" || body.goal_type === "linear" || body.goal_type === "non_linear"
        ? body.goal_type
        : undefined,
    goal_steps:
      body.goal_steps === null
        ? null
        : Array.isArray(body.goal_steps)
          ? (body.goal_steps as Array<{ id?: string; text: string }>)
          : undefined,
    goal_rules:
      body.goal_rules === null
        ? null
        : typeof body.goal_rules === "string"
          ? body.goal_rules
          : undefined,
    outbound_from_number: options.phoneNumber,
    phone_number_id: options.dialnexaPhoneNumberId,
  };
}

export async function GET(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const accountId = authResult.auth.user.id;
    const apiKey = await resolveWorkspaceDialnexaApiKey(accountId);
    const url = new URL(req.url);
    const singleAgentId = url.searchParams.get("agentId")?.trim();
    const versionParam = url.searchParams.get("version")?.trim();

    if (singleAgentId) {
      const versionQuery =
        versionParam !== undefined && versionParam !== "" && /^\d+$/.test(versionParam)
          ? `?version=${encodeURIComponent(versionParam)}`
          : "";
      const detailRes = await fetch(
        `https://api.dialnexa.com/v1/agents/${singleAgentId}${versionQuery}`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          cache: "no-store",
        },
      );
      if (!detailRes.ok) {
        return NextResponse.json(
          { error: `Failed to fetch DialNexa agent (${detailRes.status})` },
          { status: detailRes.status },
        );
      }
      const json = (await detailRes.json().catch(() => ({}))) as { data?: DialnexaApiAgent };
      const ag = json?.data || {};
      return NextResponse.json({
        agent: mapApiAgentToDto({ ...ag, id: ag.id || singleAgentId }),
      });
    }

    const supabase = await supabaseServer();
    const [{ data: campaignRows }, dialnexaRes, orgPhonesRes] = await Promise.all([
      supabase
        .from("campaigns")
        .select("id, name, dialnexa_agent_id, voice_call_config")
        .eq("account_id", accountId),
      fetch("https://api.dialnexa.com/v1/agents", {
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: "no-store",
      }).catch(() => null),
      fetch("https://api.dialnexa.com/v1/organization-phone-numbers?limit=100", {
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: "no-store",
      }).catch(() => null),
    ]);

    const phoneNumbersByAgentId = new Map<
      string,
      Array<{ id?: string; phone_number?: string; country_iso?: string }>
    >();
    if (orgPhonesRes?.ok) {
      const orgPhonesJson = (await orgPhonesRes.json().catch(() => ({}))) as {
        data?: { items?: DialnexaOrgPhoneNumber[] } | DialnexaOrgPhoneNumber[];
      };
      const items: DialnexaOrgPhoneNumber[] = Array.isArray(orgPhonesJson?.data)
        ? orgPhonesJson.data
        : Array.isArray(
              (orgPhonesJson?.data as { items?: DialnexaOrgPhoneNumber[] } | undefined)?.items,
            )
          ? ((orgPhonesJson?.data as { items?: DialnexaOrgPhoneNumber[] } | undefined)?.items ?? [])
          : [];
      for (const item of items) {
        const linkedIds = new Set<string>();
        if (item.outbound_agent_id) linkedIds.add(item.outbound_agent_id);
        for (const aid of item.outbound_agent_ids ?? []) {
          if (aid) linkedIds.add(aid);
        }
        for (const aid of linkedIds) {
          const list = phoneNumbersByAgentId.get(aid) ?? [];
          list.push({
            id: item.id,
            phone_number: formatOrgPhoneDisplay(item),
            country_iso: item.country_iso,
          });
          phoneNumbersByAgentId.set(aid, list);
        }
      }
    }

    const campaignsByAgentId = new Map<string, Array<{ id: string; name: string }>>();
    for (const c of campaignRows ?? []) {
      const cfg = (c.voice_call_config as { agent_id?: string } | null) ?? null;
      const aid = c.dialnexa_agent_id || cfg?.agent_id;
      if (!aid) continue;
      const list = campaignsByAgentId.get(aid) ?? [];
      list.push({ id: c.id, name: c.name });
      campaignsByAgentId.set(aid, list);
    }

    const apiJson = dialnexaRes?.ok
      ? ((await dialnexaRes.json().catch(() => ({}))) as {
          data?: { agents?: DialnexaApiAgent[] } | DialnexaApiAgent[];
        })
      : null;

    const rawAgents: DialnexaApiAgent[] = Array.isArray(apiJson?.data)
      ? apiJson.data
      : Array.isArray((apiJson?.data as { agents?: DialnexaApiAgent[] } | undefined)?.agents)
        ? ((apiJson?.data as { agents?: DialnexaApiAgent[] } | undefined)?.agents ?? [])
        : [];

    const agents = rawAgents
      .filter((a): a is DialnexaApiAgent & { id: string } => Boolean(a?.id))
      .map((a) =>
        mapApiAgentToDto(
          {
            ...a,
            outbound_phone_numbers:
              a.outbound_phone_numbers && a.outbound_phone_numbers.length > 0
                ? a.outbound_phone_numbers
                : (phoneNumbersByAgentId.get(a.id) ?? []),
          },
          campaignsByAgentId.get(a.id) ?? [],
        ),
      );

    return NextResponse.json({ agents });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const accountId = authResult.auth.user.id;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const title =
      typeof body.agent_title === "string"
        ? body.agent_title.trim()
        : typeof body.title === "string"
          ? body.title.trim()
          : "";
    if (!title) {
      return NextResponse.json({ error: "Agent name / title is required." }, { status: 400 });
    }
    if (body.is_published === false) {
      return NextResponse.json(
        {
          error:
            "Draft-only agents cannot be created in DialNexa. Complete and publish the full configuration.",
        },
        { status: 400 },
      );
    }
    const promptVal =
      typeof body.prompt === "string"
        ? body.prompt.trim()
        : typeof body.prompt_text === "string"
          ? body.prompt_text.trim()
          : "";
    if (!promptVal) {
      return NextResponse.json(
        { error: "Prompt is required to create a DialNexa agent." },
        { status: 400 },
      );
    }
    const voiceVal =
      typeof body.voice_id === "string" && body.voice_id.trim()
        ? body.voice_id.trim()
        : typeof body.voice === "string" && body.voice.trim()
          ? body.voice.trim()
          : "";
    if (!voiceVal) {
      return NextResponse.json(
        { error: "A valid voice is required to create a DialNexa agent." },
        { status: 400 },
      );
    }

    const apiKey = await resolveWorkspaceDialnexaApiKey(accountId);
    const { phoneNumber, dialnexaPhoneNumberId } = await resolveSelectedPhoneNumber(
      accountId,
      typeof body.phone_number_row_id === "string" ? body.phone_number_row_id : undefined,
      typeof body.outbound_from_number === "string" ? body.outbound_from_number : undefined,
      typeof body.phone_number_id === "string" ? body.phone_number_id : undefined,
    );
    if (
      typeof body.phone_number_row_id === "string" &&
      body.phone_number_row_id.trim() &&
      !dialnexaPhoneNumberId
    ) {
      return NextResponse.json(
        { error: "Selected outbound phone number is not linked to DialNexa." },
        { status: 400 },
      );
    }

    const syncResult = await syncDialnexaAgentConfig(
      buildSyncParamsFromBody(body, apiKey, {
        createIfMissing: true,
        phoneNumber,
        dialnexaPhoneNumberId,
      }),
    );

    if (!syncResult.success || !syncResult.agent_id) {
      return NextResponse.json(
        { error: syncResult.error || "Failed to create DialNexa agent" },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        agent_id: syncResult.agent_id,
        version_number: syncResult.version_number,
        voice_id: syncResult.voice_id,
        outbound_from_number: syncResult.outbound_from_number,
        phone_number_id: syncResult.phone_number_id,
      },
      { status: 201 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const accountId = authResult.auth.user.id;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const agentId = typeof body.agent_id === "string" ? body.agent_id.trim() : "";
    if (!agentId) {
      return NextResponse.json(
        { error: "agent_id is required to update an agent." },
        { status: 400 },
      );
    }

    const apiKey = await resolveWorkspaceDialnexaApiKey(accountId);
    const { phoneNumber, dialnexaPhoneNumberId } = await resolveSelectedPhoneNumber(
      accountId,
      typeof body.phone_number_row_id === "string" ? body.phone_number_row_id : undefined,
      typeof body.outbound_from_number === "string" ? body.outbound_from_number : undefined,
      typeof body.phone_number_id === "string" ? body.phone_number_id : undefined,
    );

    if (body.action === "assign_phone") {
      let alreadyAttachedToThisAgent = false;
      try {
        const detailRes = await fetch(`https://api.dialnexa.com/v1/agents/${agentId}`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          cache: "no-store",
        }).catch(() => null);
        if (detailRes?.ok) {
          const detailJson = (await detailRes.json().catch(() => ({}))) as {
            data?: DialnexaApiAgent;
          };
          const existingNumbers = detailJson?.data?.outbound_phone_numbers ?? [];
          alreadyAttachedToThisAgent = Boolean(
            dialnexaPhoneNumberId?.trim() &&
              existingNumbers.some((n) => n?.id === dialnexaPhoneNumberId.trim()),
          );
          for (const existing of existingNumbers) {
            if (existing?.id && existing.id !== dialnexaPhoneNumberId) {
              await fetch(
                `https://api.dialnexa.com/v1/agents/${agentId}/phone-numbers/${existing.id}`,
                {
                  method: "DELETE",
                  headers: { Authorization: `Bearer ${apiKey}` },
                },
              ).catch(() => null);
            }
          }
        }
      } catch {
        // Best-effort cleanup of previous phone number attachment
      }

      if (dialnexaPhoneNumberId?.trim()) {
        const attachRes = await fetch(
          `https://api.dialnexa.com/v1/agents/${agentId}/phone-numbers`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              phone_number_id: dialnexaPhoneNumberId.trim(),
              direction: "outbound",
            }),
          },
        );
        if (!attachRes.ok && !(attachRes.status === 409 && alreadyAttachedToThisAgent)) {
          const errJson = (await attachRes.json().catch(() => ({}))) as {
            message?: string;
            error?: string;
          };
          return NextResponse.json(
            {
              error:
                errJson.message ||
                errJson.error ||
                `Failed to assign phone number (${attachRes.status})`,
            },
            { status: attachRes.status },
          );
        }
      }

      return NextResponse.json({
        success: true,
        agent_id: agentId,
        outbound_from_number: phoneNumber,
        phone_number_id: dialnexaPhoneNumberId,
      });
    }

    const syncResult = await syncDialnexaAgentConfig(
      buildSyncParamsFromBody(body, apiKey, {
        createIfMissing: false,
        agentId,
        phoneNumber,
        dialnexaPhoneNumberId,
      }),
    );

    if (!syncResult.success || !syncResult.agent_id) {
      return NextResponse.json(
        { error: syncResult.error || "Failed to update DialNexa agent" },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      agent_id: syncResult.agent_id,
      version_number: syncResult.version_number,
      voice_id: syncResult.voice_id,
      outbound_from_number: syncResult.outbound_from_number,
      phone_number_id: syncResult.phone_number_id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const accountId = authResult.auth.user.id;
    const url = new URL(req.url);
    const agentId = url.searchParams.get("agentId")?.trim();
    if (!agentId) {
      return NextResponse.json({ error: "agentId query parameter is required." }, { status: 400 });
    }

    const apiKey = await resolveWorkspaceDialnexaApiKey(accountId);
    const delRes = await fetch(`https://api.dialnexa.com/v1/agents/${agentId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!delRes.ok) {
      const errJson = (await delRes.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };
      return NextResponse.json(
        { error: errJson.message || errJson.error || `Failed to delete agent (${delRes.status})` },
        { status: delRes.status },
      );
    }

    return NextResponse.json({ success: true, deleted_agent_id: agentId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
