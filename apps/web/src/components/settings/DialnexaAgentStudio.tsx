"use client";

import {
  DEFAULT_DIALNEXA_CONFIG,
  DEFAULT_POST_CALL_ANALYSIS,
  DIALNEXA_TEMPLATES,
  DIALNEXA_TRANSCRIBERS,
  DIALNEXA_VOICES,
  type DialnexaFunctionConfig,
  type DialnexaPostCallField,
  type DialnexaVoiceConfig,
  getDialnexaVoiceName,
  RECOMMENDED_DIALNEXA_AGENTS,
  type RecommendedDialnexaAgentPreset,
} from "@scalepods/core";
import {
  ArrowLeft,
  Bot,
  Braces,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Edit3,
  Eye,
  FileText,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  PhoneCall,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Square,
  Target,
  Trash2,
  Volume2,
  Wrench,
  X,
} from "lucide-react";
import { memo, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { showErrorToast, showToast } from "@/components/shared/TierLimitToast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { DIALNEXA_SETTINGS_HELP } from "@/features/agent/dialnexaSettingsHelp";
import { DIALNEXA_VOICE_ID_MAP, resolveDialnexaVoiceId } from "@/lib/dialnexa";
import { cn } from "@/lib/utils";
import { emitVoiceChanged } from "@/lib/voice/setup/bus";
import type { TelephonyPhoneNumber } from "./DialnexaTelephonySettings";

export interface DialnexaStudioAgentItem {
  id: string;
  folder_id?: string;
  timezone?: string;
  agent_type?: string;
  pipeline_type?: "Cascaded" | "Speech_To_Speech";
  title: string;
  description?: string;
  version_title?: string;
  is_published?: boolean;
  voice_id?: string;
  voice_model_id?: string;
  llm_id?: string;
  llm_auto?: boolean;
  llm_temperature?: number;
  fallback_llm_enabled?: boolean;
  llm_fallback_model?: string;
  llm_fallback_delay_ms?: number;
  language_id?: string;
  secondary_language_ids?: string[];
  speech_to_speech_english_accent?: "indian" | "british" | "american";
  prompt_text?: string;
  system_prompt_text?: string;
  welcome_message?: string;
  default_dynamic_variables?: Record<string, string>;
  agent_identity?: string;
  agent_background?: string;
  knowledge_base_ids?: string[];
  kb_max_chunks?: number;
  kb_min_score?: number;
  lead_memory_enabled?: boolean;
  lead_memory_save_enabled?: boolean;
  current_version_number?: number;
  voice_speed?: number;
  voice_pitch?: number;
  voice_temperature?: number;
  emotion_tags_enabled?: boolean;
  response_eagerness?: number;
  interruption_sensitivity?: number;
  listening_backchannel?: boolean;
  listening_backchannel_frequency?: number;
  email_capture?: boolean;
  phone_capture?: boolean;
  max_call_duration_sec?: number;
  end_call_on_silence_sec?: number;
  end_call_on_hold_sec?: number;
  ring_duration_sec?: number;
  reminder_message_interval?: number;
  reminder_message_content?: string;
  ambient_noise?: boolean;
  background_sound?: "coffee-shop" | "office" | "crowded-room" | "contact-center";
  background_sound_volume?: number;
  denoising_mode?: "remove_noise" | "remove_noise_and_speech";
  denoise_strength?: number;
  transcriber_auto?: boolean;
  transcriber_id?: string;
  fallback_stt_enabled?: boolean;
  stt_fallback_transcriber_id?: string;
  stt_fallback_wait_ms?: number;
  boosted_keywords?: string;
  boost_dynamic_variables?: boolean;
  predictive_preprocessing_enabled?: boolean;
  audio_cache_enabled?: boolean;
  voicemail_detection?: boolean;
  hangup_on_voicemail?: boolean;
  voicemail_message?: string;
  answering_machine_handling_enabled?: boolean;
  post_call_analysis?: DialnexaPostCallField[];
  post_call_analysis_llm_id?: string | null;
  agent_functions?: DialnexaFunctionConfig[];
  outbound_phone_numbers?: Array<{ id?: string; phone_number?: string; country_iso?: string }>;
  inbound_phone_numbers?: Array<{ id?: string; phone_number?: string; country_iso?: string }>;
  versions?: Array<{ version_number: number; version_title?: string; is_published: boolean }>;
  voice?: { id?: string; name?: string; title?: string; provider?: string } | null;
  llm?: { id?: string; name?: string; title?: string; provider?: string } | null;
  language?: { id?: string; name?: string; title?: string; code?: string } | null;
  campaigns: Array<{ id: string; name: string }>;
}

interface CatalogItem {
  id: string;
  name?: string;
  title?: string;
  provider?: string;
  gender?: string;
  accent?: string;
  code?: string;
  voice_count?: number;
  recording?: string | null;
  supported_language_codes?: string[] | null;
  is_primary?: boolean;
  is_fallback?: boolean;
  languages?: Array<{ id: string; name?: string; code?: string }>;
  llms?: Array<{ id: string; name?: string; provider?: string; provider_id?: string }>;
}

interface DialnexaCatalogState {
  voices: CatalogItem[];
  s2s_voices?: CatalogItem[];
  voice_language_options?: CatalogItem[];
  voice_accents?: string[];
  llms: CatalogItem[];
  fallback_llms: CatalogItem[];
  languages: CatalogItem[];
  transcribers: CatalogItem[];
  fallback_transcribers: CatalogItem[];
  knowledge_bases: CatalogItem[];
}

type StudioAccordionId =
  | "llm"
  | "speech"
  | "transcription"
  | "call"
  | "knowledge"
  | "functions"
  | "dynamic"
  | "postcall"
  | "goal";

const DIALNEXA_TIMEZONES: Array<{ value: string; label: string }> = [
  { value: "America/New_York", label: "America/New York (GMT-05:00)" },
  { value: "America/Chicago", label: "America/Chicago (GMT-06:00)" },
  { value: "America/Denver", label: "America/Denver (GMT-07:00)" },
  { value: "America/Los_Angeles", label: "America/Los Angeles (GMT-08:00)" },
  { value: "America/Toronto", label: "America/Toronto (GMT-05:00)" },
  { value: "Europe/London", label: "Europe/London (GMT+00:00)" },
  { value: "Europe/Paris", label: "Europe/Paris (GMT+01:00)" },
  { value: "Europe/Berlin", label: "Europe/Berlin (GMT+01:00)" },
  { value: "Asia/Dubai", label: "Asia/Dubai (GMT+04:00)" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (GMT+05:30)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (GMT+08:00)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (GMT+09:00)" },
  { value: "Asia/Shanghai", label: "Asia/Shanghai (GMT+08:00)" },
  { value: "Australia/Sydney", label: "Australia/Sydney (GMT+11:00)" },
  { value: "Pacific/Auckland", label: "Pacific/Auckland (GMT+13:00)" },
  { value: "Etc/UTC", label: "Etc/UTC (GMT+00:00)" },
];

const DIALNEXA_LLM_RATES_INR: Record<string, number> = {
  "gpt-5.4 mini": 3.53,
  "gpt-5.4 nano": 0.94,
  "gpt-6 luna": 0.63,
  "gpt-4.1": 6.1,
  "gpt-4o mini": 0.63,
  "gpt oss 20b": 0.71,
  "gemini 3.1 flash lite": 0.8,
  "sarvam 105b conversations": 1.46,
};

const DIALNEXA_TRANSCRIBER_RATES_INR: Record<string, number> = {
  "deepgram flux": 0.63,
  "deepgram nova-3": 0.63,
  "deepgram nova 2": 0.63,
  "sarvam saaras": 0.63,
  soniox: 0.63,
  "elevenlabs scribe": 0.63,
};

function getDialnexaLlmRatePerMin(nameOrId?: string | null): number | undefined {
  if (!nameOrId) return undefined;
  const key = nameOrId.trim().toLowerCase();
  if (DIALNEXA_LLM_RATES_INR[key] !== undefined) return DIALNEXA_LLM_RATES_INR[key];
  for (const [k, rate] of Object.entries(DIALNEXA_LLM_RATES_INR)) {
    if (key.includes(k)) return rate;
  }
  return undefined;
}

function getDialnexaTranscriberRatePerMin(nameOrId?: string | null): number | undefined {
  if (!nameOrId) return undefined;
  const key = nameOrId.trim().toLowerCase();
  if (DIALNEXA_TRANSCRIBER_RATES_INR[key] !== undefined) return DIALNEXA_TRANSCRIBER_RATES_INR[key];
  for (const [k, rate] of Object.entries(DIALNEXA_TRANSCRIBER_RATES_INR)) {
    if (key.includes(k)) return rate;
  }
  return undefined;
}

const DEFAULT_VARIABLE_SUGGESTIONS: Array<{ key: string; sample: string }> = [
  { key: "candidate_name", sample: "Alex Morgan" },
  { key: "role_title", sample: "Senior Engineer" },
  { key: "company_name", sample: "ScalePods" },
];

const ACCORDION_SEARCH_KEYWORDS: Record<StudioAccordionId, string> = {
  llm: "llm auto primary model temperature fallback delay predictive preprocessing",
  speech:
    "speech voice speed pitch temperature accent denoise denoising ambient noise background sound volume emotion tags audio cache",
  transcription:
    "transcription stt auto transcriber fallback wait boosted keywords dynamic variables",
  call: "call phone number duration ring silence hold reminder eagerness interruption backchannel email capture voicemail answering machine",
  knowledge: "knowledge base kb chunks min score recall save contact lead memory",
  functions: "functions tools end_call call_transfer custom calendar integration",
  dynamic: "dynamic variables default values variable sources pre-call http lookup",
  postcall: "post call analysis extraction fields text number boolean selector datetime llm",
  goal: "agent goal linear non_linear primary steps rules milestones",
};

function interpolatePreviewText(text: string, vars: Record<string, string>): string {
  if (!text) return "";
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => {
    if (vars[k] !== undefined && vars[k] !== "") return vars[k];
    const presetSample = DEFAULT_VARIABLE_SUGGESTIONS.find((s) => s.key === k)?.sample;
    return presetSample || `[${k}]`;
  });
}

function StudioSettingTooltip({
  helpKey,
  children,
  side = "left",
}: {
  helpKey?: string;
  children: React.ReactElement;
  side?: "top" | "right" | "bottom" | "left";
}) {
  const entry = helpKey ? DIALNEXA_SETTINGS_HELP[helpKey] : undefined;
  if (!entry) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side={side}
        sideOffset={6}
        className="z-[70] max-w-xs border border-border/80 bg-popover/95 px-3 py-2 text-[11px] leading-relaxed text-popover-foreground shadow-lg"
      >
        <div className="mb-0.5 font-semibold text-foreground">{entry.label}</div>
        <p>{entry.description}</p>
      </TooltipContent>
    </Tooltip>
  );
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function useDialogFocusTrap(containerRef: RefObject<HTMLDivElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (!container.contains(document.activeElement)) {
      const firstFocusable = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        container.focus();
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !container.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !container.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [containerRef, active]);
}

const StudioSwitch = memo(function StudioSwitch({
  label,
  checked,
  disabled,
  apiField,
  helpKey,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  apiField?: string;
  helpKey?: string;
  onChange: (checked: boolean) => void;
}) {
  const resolvedHelpKey = helpKey ?? apiField;
  return (
    <StudioSettingTooltip helpKey={resolvedHelpKey}>
      <label
        title={apiField ? `API field: ${apiField}` : undefined}
        className={cn(
          "flex items-center justify-between gap-2.5 rounded-lg border border-border/60 bg-background/50 px-2.5 py-1.5 text-xs select-none transition-colors",
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:border-border",
        )}
      >
        <span className="font-medium text-foreground">{label}</span>
        <span className="relative inline-flex shrink-0 items-center">
          <input
            type="checkbox"
            disabled={disabled}
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            className="peer sr-only"
          />
          <span className="h-4 w-7 rounded-full border border-border/80 bg-muted transition-colors peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background" />
          <span className="pointer-events-none absolute left-0.5 h-3 w-3 rounded-full bg-background shadow-xs transition-transform peer-checked:translate-x-3" />
        </span>
      </label>
    </StudioSettingTooltip>
  );
});

const StudioSliderHeader = memo(function StudioSliderHeader({
  htmlFor,
  label,
  value,
  defaultValue,
  unit = "",
  apiField,
  helpKey,
  onReset,
}: {
  htmlFor: string;
  label: string;
  value: number;
  defaultValue: number;
  unit?: string;
  apiField?: string;
  helpKey?: string;
  onReset: () => void;
}) {
  const isModified = Math.abs(value - defaultValue) > 0.001;
  const resolvedHelpKey = helpKey ?? apiField;
  return (
    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
      <StudioSettingTooltip helpKey={resolvedHelpKey}>
        <label
          htmlFor={htmlFor}
          tabIndex={resolvedHelpKey && DIALNEXA_SETTINGS_HELP[resolvedHelpKey] ? 0 : undefined}
          title={apiField ? `API field: ${apiField}` : undefined}
          className="truncate cursor-help underline decoration-dotted decoration-muted-foreground/40 underline-offset-2"
        >
          {label}
        </label>
      </StudioSettingTooltip>
      <div className="flex items-center gap-1.5 shrink-0">
        {isModified && (
          <button
            type="button"
            onClick={onReset}
            title={`Reset to ${defaultValue}${unit}`}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        )}
        <span className="rounded bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
          {Number.isInteger(value) && Number.isInteger(defaultValue) ? value : value.toFixed(2)}
          {unit}
        </span>
      </div>
    </div>
  );
});

const DIALNEXA_FUNCTION_TYPES: Array<{
  type: DialnexaFunctionConfig["type"];
  label: string;
}> = [
  { type: "end_call", label: "end_call" },
  { type: "call_transfer", label: "call_transfer" },
  { type: "custom", label: "custom" },
  { type: "check_calendar_availability", label: "check_calendar_availability" },
  { type: "book_calendar", label: "book_calendar" },
  { type: "integration", label: "integration" },
];

function createInitialAgentDraft(
  numbers: TelephonyPhoneNumber[],
  preset?: RecommendedDialnexaAgentPreset,
): DialnexaVoiceConfig {
  const firstNumber = numbers[0];

  if (preset) {
    const presetVoice = preset.config.voice || "aditi";
    return {
      ...DEFAULT_DIALNEXA_CONFIG,
      agent_id: undefined,
      agent_title: preset.config.agent_title ?? preset.title,
      description: preset.config.description ?? "",
      version_title: "Version 0",
      timezone: "Asia/Kolkata",
      pipeline_type: "Cascaded",
      is_published: true,
      agent_version_number: undefined,
      phone_number_row_id: firstNumber?.id,
      phone_number_id: firstNumber?.dialnexa_phone_number_id,
      outbound_from_number: firstNumber?.phone_number || "",
      from_phone_number: firstNumber?.phone_number || "",
      from_number: firstNumber?.phone_number || "",
      caller_id: firstNumber?.phone_number || "",
      language_id: "lang_mfgsys4f62f0vb",
      secondary_language_ids: [],
      speech_to_speech_english_accent: "indian",
      llm_auto: true,
      transcriber_auto: true,
      system_prompt_text: "",
      default_dynamic_variables: {},
      knowledge_base_ids: [],
      kb_max_chunks: 5,
      kb_min_score: 0.5,
      lead_memory_enabled: false,
      lead_memory_save_enabled: false,
      listening_backchannel: true,
      listening_backchannel_frequency: 0.8,
      email_capture: false,
      phone_capture: false,
      end_call_on_hold_sec: 20,
      ring_duration_sec: 30,
      background_sound: "coffee-shop",
      background_sound_volume: 0.6,
      emotion_tags_enabled: false,
      answering_machine_handling_enabled: true,
      stt_fallback_wait_ms: 200,
      agent_functions: [
        {
          id: "func_end_call",
          type: "end_call",
          display_name: "End Call",
          description: "End the call when the conversation concludes.",
          enabled: true,
          config: {},
        },
      ],
      post_call_analysis: DEFAULT_POST_CALL_ANALYSIS.map((p) => ({ ...p })),
      post_call_analysis_llm_id: null,
      ...preset.config,
      voice: presetVoice,
      voice_id: resolveDialnexaVoiceId(presetVoice),
      first_message: preset.config.first_message ?? DIALNEXA_TEMPLATES[0].first_message,
      prompt: preset.config.prompt ?? DIALNEXA_TEMPLATES[0].prompt,
    };
  }

  // Blank Custom Agent — strict DialNexa API defaults with zero ScalePods-specific filler
  return {
    prompt: "",
    system_prompt_text: "",
    voice: "",
    voice_id: "",
    voice_model_id: "",
    voice_speed: 1,
    voice_temperature: 0.65,
    voice_pitch: 0,
    emotion_tags_enabled: false,
    ambient_noise: false,
    background_sound: "coffee-shop",
    background_sound_volume: 0.6,
    denoising_mode: "remove_noise",
    denoise_strength: 1,
    audio_cache_enabled: true,
    first_message: "",
    agent_id: undefined,
    agent_title: "",
    description: "",
    version_title: "Version 0",
    folder_id: "",
    timezone: "Asia/Kolkata",
    pipeline_type: "Cascaded",
    is_published: true,
    language_id: "lang_mfgsys4hhg8gdn",
    secondary_language_ids: [],
    speech_to_speech_english_accent: "indian",
    agent_identity: "",
    agent_background: "",
    default_dynamic_variables: {},
    llm_auto: true,
    llm_id: "",
    llm_temperature: 1,
    fallback_llm_enabled: false,
    llm_fallback_model: "",
    llm_fallback_delay_ms: 200,
    predictive_preprocessing_enabled: true,
    transcriber_auto: true,
    transcriber_id: "",
    fallback_stt_enabled: false,
    stt_fallback_transcriber_id: "",
    stt_fallback_wait_ms: 200,
    boosted_keywords: "",
    boost_dynamic_variables: false,
    max_duration_seconds: 600,
    ring_duration_sec: 30,
    end_call_on_silence_sec: 20,
    end_call_on_hold_sec: 20,
    reminder_message_interval: 10,
    reminder_message_content: "",
    response_eagerness: 0.5,
    interruption_sensitivity: 0.5,
    listening_backchannel: true,
    listening_backchannel_frequency: 0.8,
    email_capture: false,
    phone_capture: false,
    voicemail_detection: true,
    hangup_on_voicemail: true,
    voicemail_message: "",
    answering_machine_handling_enabled: true,
    knowledge_base_ids: [],
    kb_max_chunks: 5,
    kb_min_score: 0.5,
    lead_memory_enabled: false,
    lead_memory_save_enabled: false,
    agent_functions: [],
    post_call_analysis: [],
    post_call_analysis_llm_id: null,
    phone_number_row_id: firstNumber?.id,
    phone_number_id: firstNumber?.dialnexa_phone_number_id,
    outbound_from_number: firstNumber?.phone_number || "",
    from_phone_number: firstNumber?.phone_number || "",
    from_number: firstNumber?.phone_number || "",
    caller_id: firstNumber?.phone_number || "",
  };
}

function matchVoiceKeyFromId(voiceId?: string): string | undefined {
  if (!voiceId) return undefined;
  const found = Object.entries(DIALNEXA_VOICE_ID_MAP).find(([, vid]) => vid === voiceId);
  return found?.[0];
}

function mapDtoToConfig(
  dto: DialnexaStudioAgentItem,
  numbers: TelephonyPhoneNumber[],
): DialnexaVoiceConfig {
  const matchedVoice = matchVoiceKeyFromId(dto.voice_id);
  const firstAttached = dto.outbound_phone_numbers?.[0];
  const matchedNum = numbers.find(
    (n) =>
      (firstAttached?.id && n.dialnexa_phone_number_id === firstAttached.id) ||
      (firstAttached?.phone_number && n.phone_number === firstAttached.phone_number),
  );
  return {
    agent_id: dto.id,
    agent_title: dto.title,
    description: dto.description ?? "",
    version_title: dto.version_title ?? `Version ${dto.current_version_number ?? 0}`,
    folder_id: dto.folder_id ?? "",
    timezone: dto.timezone ?? "Asia/Kolkata",
    pipeline_type: dto.pipeline_type ?? "Cascaded",
    is_published: dto.is_published ?? true,
    agent_version_number: dto.current_version_number,
    voice: matchedVoice || dto.voice_id || "",
    voice_id: dto.voice_id || "",
    voice_model_id: dto.voice_model_id ?? "",
    llm_id: dto.llm_id ?? "",
    llm_auto: Boolean(dto.llm_auto),
    llm_temperature: dto.llm_temperature ?? 1,
    fallback_llm_enabled: Boolean(dto.fallback_llm_enabled),
    llm_fallback_model: dto.llm_fallback_model ?? "",
    llm_fallback_delay_ms: dto.llm_fallback_delay_ms ?? 200,
    language_id: dto.language_id ?? "lang_mfgsys4f62f0vb",
    secondary_language_ids: dto.secondary_language_ids ?? [],
    speech_to_speech_english_accent: dto.speech_to_speech_english_accent ?? "indian",
    prompt: dto.prompt_text ?? "",
    system_prompt_text: dto.system_prompt_text ?? "",
    first_message: dto.welcome_message ?? "",
    default_dynamic_variables: dto.default_dynamic_variables ?? {},
    agent_identity: dto.agent_identity ?? "",
    agent_background: dto.agent_background ?? "",
    knowledge_base_ids: dto.knowledge_base_ids ?? [],
    kb_max_chunks: dto.kb_max_chunks ?? 5,
    kb_min_score: dto.kb_min_score ?? 0.5,
    lead_memory_enabled: Boolean(dto.lead_memory_enabled),
    lead_memory_save_enabled: Boolean(dto.lead_memory_save_enabled),
    voice_speed: dto.voice_speed ?? 1,
    voice_pitch: dto.voice_pitch ?? 0,
    voice_temperature: dto.voice_temperature ?? 0.65,
    emotion_tags_enabled: Boolean(dto.emotion_tags_enabled),
    response_eagerness: dto.response_eagerness ?? 0.5,
    interruption_sensitivity: dto.interruption_sensitivity ?? 0.5,
    listening_backchannel: dto.listening_backchannel ?? true,
    listening_backchannel_frequency: dto.listening_backchannel_frequency ?? 0.8,
    email_capture: Boolean(dto.email_capture),
    phone_capture: Boolean(dto.phone_capture),
    max_duration_seconds: dto.max_call_duration_sec ?? 600,
    end_call_on_silence_sec: dto.end_call_on_silence_sec ?? 20,
    end_call_on_hold_sec: dto.end_call_on_hold_sec ?? 20,
    ring_duration_sec: dto.ring_duration_sec ?? 30,
    reminder_message_interval: dto.reminder_message_interval ?? 10,
    reminder_message_content: dto.reminder_message_content ?? "",
    ambient_noise: Boolean(dto.ambient_noise),
    background_sound: dto.background_sound ?? "coffee-shop",
    background_sound_volume: dto.background_sound_volume ?? 0.6,
    denoising_mode: dto.denoising_mode ?? "remove_noise",
    denoise_strength: dto.denoise_strength ?? 1,
    transcriber_auto: Boolean(dto.transcriber_auto),
    transcriber_id: dto.transcriber_id ?? "",
    fallback_stt_enabled: Boolean(dto.fallback_stt_enabled),
    stt_fallback_transcriber_id: dto.stt_fallback_transcriber_id ?? "",
    stt_fallback_wait_ms: dto.stt_fallback_wait_ms ?? 200,
    boosted_keywords: dto.boosted_keywords ?? "",
    boost_dynamic_variables: Boolean(dto.boost_dynamic_variables),
    predictive_preprocessing_enabled: dto.predictive_preprocessing_enabled ?? true,
    audio_cache_enabled: dto.audio_cache_enabled ?? true,
    voicemail_detection: dto.voicemail_detection ?? true,
    hangup_on_voicemail: Boolean(dto.hangup_on_voicemail),
    voicemail_message: dto.voicemail_message ?? "",
    answering_machine_handling_enabled: dto.answering_machine_handling_enabled ?? true,
    agent_functions: Array.isArray(dto.agent_functions) ? dto.agent_functions : [],
    post_call_analysis: Array.isArray(dto.post_call_analysis) ? dto.post_call_analysis : [],
    post_call_analysis_llm_id: dto.post_call_analysis_llm_id ?? null,
    phone_number_row_id: matchedNum?.id,
    phone_number_id: matchedNum?.dialnexa_phone_number_id || firstAttached?.id,
    outbound_from_number: matchedNum?.phone_number || firstAttached?.phone_number,
  };
}

const StudioAccordionCard = memo(function StudioAccordionCard({
  id,
  title,
  subtitle,
  badge,
  icon,
  openSection,
  forceOpen = false,
  onToggle,
  children,
}: {
  id: StudioAccordionId;
  title: string;
  subtitle: string;
  badge?: string;
  icon: React.ReactNode;
  openSection: StudioAccordionId | null;
  forceOpen?: boolean;
  onToggle: (id: StudioAccordionId) => void;
  children: React.ReactNode;
}) {
  const isOpen = forceOpen || openSection === id;
  return (
    <div className="rounded-xl border border-border/70 bg-card/80 overflow-hidden">
      <StudioSettingTooltip helpKey={`section_${id}`} side="left">
        <button
          type="button"
          onClick={() => onToggle(id)}
          aria-expanded={isOpen}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {icon}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-foreground">{title}</span>
                {badge && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">
                    {badge}
                  </Badge>
                )}
              </div>
              <div className="text-xs text-muted-foreground truncate">{subtitle}</div>
            </div>
          </div>
          {isOpen ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          )}
        </button>
      </StudioSettingTooltip>
      {isOpen && <div className="border-t border-border/60 p-4 space-y-3.5">{children}</div>}
    </div>
  );
});

export function DialnexaAgentStudio({
  accessToken,
  numbers,
  onAgentsChange,
  onGoToPhoneNumbers,
}: {
  accessToken?: string;
  numbers: TelephonyPhoneNumber[];
  onAgentsChange?: (count: number) => void;
  onGoToPhoneNumbers?: () => void;
}) {
  const onAgentsChangeRef = useRef(onAgentsChange);
  onAgentsChangeRef.current = onAgentsChange;
  const [agents, setAgents] = useState<DialnexaStudioAgentItem[]>([]);
  const [catalog, setCatalog] = useState<DialnexaCatalogState>({
    voices: [],
    llms: [],
    fallback_llms: [],
    languages: [],
    transcribers: [],
    fallback_transcribers: [],
    knowledge_bases: [],
  });
  const [loading, setLoading] = useState(true);
  const [editorMode, setEditorMode] = useState<"list" | "choose" | "create" | "edit">("list");
  const [chosenPhoneRowId, setChosenPhoneRowId] = useState<string>("");
  const [selectedPresetLabel, setSelectedPresetLabel] = useState<string | null>(null);
  const [openAccordion, setOpenAccordion] = useState<StudioAccordionId | null>("llm");
  const [studioSearch, setStudioSearch] = useState("");
  const [voiceAccentFilter, setVoiceAccentFilter] = useState("");
  const [previewVariables, setPreviewVariables] = useState(false);
  const [previewPresetId, setPreviewPresetId] = useState<string | null>(null);
  const [showAdvancedPrompt, setShowAdvancedPrompt] = useState(false);
  const [expandPrompt, setExpandPrompt] = useState(false);
  const [showTestCallBar, setShowTestCallBar] = useState(false);
  const [showDiscardDialog, setShowDiscardDialog] = useState(false);
  const [agentVersions, setAgentVersions] = useState<
    Array<{ version_number: number; version_title?: string; is_published: boolean }>
  >([]);
  const [loadedAgentMeta, setLoadedAgentMeta] = useState<{
    voice?: { id?: string; name?: string; title?: string; provider?: string } | null;
    llm?: { id?: string; name?: string; title?: string; provider?: string } | null;
    language?: { id?: string; name?: string; title?: string; code?: string } | null;
  } | null>(null);
  const [selectedVoiceDetail, setSelectedVoiceDetail] = useState<{
    id: string;
    name?: string;
    gender?: string;
    provider?: string;
    accent?: string | null;
    supported_languages?: Array<{ id: string; code?: string; name?: string }>;
    unavailable?: boolean;
  } | null>(null);

  const [draft, setDraft] = useState<DialnexaVoiceConfig>(() => createInitialAgentDraft(numbers));
  const initialSnapshotRef = useRef<string>("");
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const chooseDialogRef = useRef<HTMLDivElement | null>(null);
  const studioDialogRef = useRef<HTMLDivElement | null>(null);

  useDialogFocusTrap(chooseDialogRef, editorMode === "choose");
  useDialogFocusTrap(
    studioDialogRef,
    (editorMode === "create" || editorMode === "edit") && !showDiscardDialog,
  );
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [assigningPhoneAgentId, setAssigningPhoneAgentId] = useState<string | null>(null);

  const [newDynKey, setNewDynKey] = useState("");
  const [newDynVal, setNewDynVal] = useState("");
  const [manualKbInput, setManualKbInput] = useState("");
  const [secondaryLangInput, setSecondaryLangInput] = useState("");
  const [newFunctionType, setNewFunctionType] =
    useState<DialnexaFunctionConfig["type"]>("call_transfer");
  const [showAddFunctionMenu, setShowAddFunctionMenu] = useState(false);
  const [showAddKbMenu, setShowAddKbMenu] = useState(false);

  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [testPhone, setTestPhone] = useState("+91");
  const [testName, setTestName] = useState("");
  const [testingCall, setTestingCall] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (accessToken) h.Authorization = `Bearer ${accessToken}`;
    return h;
  }, [accessToken]);

  const loadAgents = useCallback(async () => {
    setLoading(true);
    try {
      const [agentsRes, catalogRes] = await Promise.all([
        fetch("/api/telephony/agents", {
          headers: authHeaders(),
          cache: "no-store",
        }),
        fetch("/api/telephony/catalog", {
          headers: authHeaders(),
          cache: "no-store",
        }).catch(() => null),
      ]);
      const data = await agentsRes.json().catch(() => ({}));
      if (agentsRes.ok && Array.isArray(data.agents)) {
        setAgents(data.agents);
        onAgentsChangeRef.current?.(data.agents.length);
      }
      if (catalogRes?.ok) {
        const cData = (await catalogRes
          .json()
          .catch(() => null)) as Partial<DialnexaCatalogState> | null;
        if (cData) {
          setCatalog({
            voices: Array.isArray(cData.voices) ? cData.voices : [],
            s2s_voices: Array.isArray(cData.s2s_voices) ? cData.s2s_voices : [],
            voice_language_options: Array.isArray(cData.voice_language_options)
              ? cData.voice_language_options
              : [],
            voice_accents: Array.isArray(cData.voice_accents) ? cData.voice_accents : [],
            llms: Array.isArray(cData.llms) ? cData.llms : [],
            fallback_llms: Array.isArray(cData.fallback_llms) ? cData.fallback_llms : [],
            languages: Array.isArray(cData.languages) ? cData.languages : [],
            transcribers: Array.isArray(cData.transcribers) ? cData.transcribers : [],
            fallback_transcribers: Array.isArray(cData.fallback_transcribers)
              ? cData.fallback_transcribers
              : [],
            knowledge_bases: Array.isArray(cData.knowledge_bases) ? cData.knowledge_bases : [],
          });
        }
      }
    } catch {
      // ignore initial load error
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  const didInitialLoadRef = useRef(false);
  useEffect(() => {
    if (didInitialLoadRef.current) return;
    didInitialLoadRef.current = true;
    void loadAgents();
  }, [loadAgents]);

  // Refresh compatible voices from GET /v1/voices using language_ids and (for S2S) llm_id
  const secondaryLangsKey = (draft.secondary_language_ids || []).join(",");
  useEffect(() => {
    if (editorMode !== "create" && editorMode !== "edit") return;
    const params = new URLSearchParams();
    const secondaryLangs = secondaryLangsKey ? secondaryLangsKey.split(",") : [];
    const langIds = [draft.language_id, ...secondaryLangs].filter((id): id is string =>
      Boolean(id && id.trim()),
    );
    if (langIds.length > 1) {
      params.set("language_ids", langIds.join(","));
    } else if (langIds.length === 1) {
      params.set("language_id", langIds[0]);
    }
    if (draft.pipeline_type === "Speech_To_Speech" && draft.llm_id?.trim()) {
      params.set("llm_id", draft.llm_id.trim());
    }
    if (voiceAccentFilter) {
      params.set("accent", voiceAccentFilter);
    }
    const qs = params.toString();
    if (!qs) return;

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/telephony/catalog?${qs}`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const cData = (await res.json().catch(() => null)) as Partial<DialnexaCatalogState> | null;
        if (!cancelled && cData) {
          setCatalog((prev) => ({
            ...prev,
            ...(Array.isArray(cData.voices) ? { voices: cData.voices } : {}),
            ...(Array.isArray(cData.voice_language_options)
              ? { voice_language_options: cData.voice_language_options }
              : {}),
            ...(Array.isArray(cData.voice_accents) ? { voice_accents: cData.voice_accents } : {}),
          }));
        }
      } catch {
        // ignore filter refresh errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    editorMode,
    draft.language_id,
    secondaryLangsKey,
    draft.pipeline_type,
    draft.llm_id,
    voiceAccentFilter,
    authHeaders,
  ]);

  // Validate & enrich selected voice via GET /v1/voices/{id} + GET /v1/voices/{id}/languages
  useEffect(() => {
    if (editorMode !== "create" && editorMode !== "edit") return;
    const vid = draft.voice_id?.trim();
    if (!vid) {
      setSelectedVoiceDetail(null);
      return;
    }
    const s2sPool = draft.pipeline_type === "Speech_To_Speech" ? catalog.s2s_voices || [] : [];
    const inCatalog =
      (s2sPool.length > 0 ? s2sPool.find((v) => v.id === vid) : undefined) ||
      catalog.voices.find((v) => v.id === vid);
    if (inCatalog) {
      setSelectedVoiceDetail((prev) => ({
        id: inCatalog.id,
        name: inCatalog.name || inCatalog.title,
        gender: inCatalog.gender,
        provider: inCatalog.provider,
        accent: inCatalog.accent ?? null,
        supported_languages:
          inCatalog.languages ?? (prev?.id === vid ? prev.supported_languages : undefined),
        unavailable: false,
      }));
      if (inCatalog.languages && inCatalog.languages.length > 0) {
        return;
      }
    } else {
      const localMeta = DIALNEXA_VOICES.find((v) => v.id === vid);
      if (localMeta) {
        setSelectedVoiceDetail({
          id: localMeta.id,
          name: localMeta.label,
          gender: localMeta.gender.toLowerCase(),
          provider: localMeta.provider.toLowerCase(),
          accent: localMeta.accent?.toLowerCase() ?? null,
          unavailable: false,
        });
        return;
      }
    }

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/telephony/catalog?voiceId=${encodeURIComponent(vid)}`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        if (cancelled) return;
        if (res.status === 404) {
          setSelectedVoiceDetail({ id: vid, unavailable: true });
          return;
        }
        if (!res.ok) return;
        const json = (await res.json().catch(() => null)) as {
          voice?: CatalogItem | null;
          languages?: Array<{ id: string; code?: string; name?: string }>;
        } | null;
        if (!cancelled && (json?.voice?.id || inCatalog)) {
          const v = json?.voice ?? inCatalog;
          setSelectedVoiceDetail({
            id: v?.id || vid,
            name: v?.name || v?.title,
            gender: v?.gender,
            provider: v?.provider,
            accent: v?.accent ?? null,
            supported_languages: Array.isArray(json?.languages) ? json.languages : undefined,
            unavailable: false,
          });
        }
      } catch {
        // ignore lookup errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    editorMode,
    draft.voice_id,
    draft.pipeline_type,
    catalog.voices,
    catalog.s2s_voices,
    authHeaders,
  ]);

  // Resolve unknown transcriber_id via GET /v1/transcribers/{id} when editing
  useEffect(() => {
    if (editorMode !== "create" && editorMode !== "edit") return;
    const tid = draft.transcriber_id?.trim();
    if (!tid || catalog.transcribers.some((t) => t.id === tid)) return;

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/telephony/catalog?transcriberId=${encodeURIComponent(tid)}`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json().catch(() => null)) as {
          transcriber?: CatalogItem | null;
        } | null;
        if (!cancelled && json?.transcriber?.id) {
          setCatalog((prev) =>
            prev.transcribers.some((t) => t.id === json.transcriber!.id)
              ? prev
              : { ...prev, transcribers: [json.transcriber!, ...prev.transcribers] },
          );
        }
      } catch {
        // ignore lookup errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [editorMode, draft.transcriber_id, catalog.transcribers, authHeaders]);

  // Resolve unknown llm_id via GET /v1/llms/{id} when editing
  useEffect(() => {
    if (editorMode !== "create" && editorMode !== "edit") return;
    const mid = draft.llm_id?.trim();
    if (!mid || catalog.llms.some((m) => m.id === mid)) return;

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/telephony/catalog?llmId=${encodeURIComponent(mid)}`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json().catch(() => null)) as {
          llm?: CatalogItem | null;
        } | null;
        if (!cancelled && json?.llm?.id) {
          setCatalog((prev) =>
            prev.llms.some((m) => m.id === json.llm!.id)
              ? prev
              : { ...prev, llms: [json.llm!, ...prev.llms] },
          );
        }
      } catch {
        // ignore lookup errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [editorMode, draft.llm_id, catalog.llms, authHeaders]);

  // Resolve unknown language_id via GET /v1/languages/{id} when editing
  useEffect(() => {
    if (editorMode !== "create" && editorMode !== "edit") return;
    const lid = draft.language_id?.trim();
    if (!lid || catalog.languages.some((l) => l.id === lid)) return;

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/telephony/catalog?languageId=${encodeURIComponent(lid)}`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json().catch(() => null)) as {
          language?: CatalogItem | null;
        } | null;
        if (!cancelled && json?.language?.id) {
          setCatalog((prev) =>
            prev.languages.some((l) => l.id === json.language!.id)
              ? prev
              : { ...prev, languages: [json.language!, ...prev.languages] },
          );
        }
      } catch {
        // ignore lookup errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [editorMode, draft.language_id, catalog.languages, authHeaders]);

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore audio error
      }
      audioRef.current = null;
    }
    setPlayingVoiceId(null);
  }, []);

  useEffect(() => () => stopAudio(), [stopAudio]);

  const getVoiceSampleAudioUrl = useCallback(
    (voiceId?: string) => {
      const targetId = voiceId || draft.voice_id;
      if (!targetId) return undefined;
      const s2sMatch = (catalog.s2s_voices || []).find((v) => v.id === targetId);
      if (s2sMatch?.recording) return s2sMatch.recording;
      const catalogVoice = s2sMatch || catalog.voices.find((v) => v.id === targetId);
      if (catalogVoice) {
        const catalogName = catalogVoice.name || catalogVoice.title;
        if (!catalogName) return undefined;
        const exactNameMatch = DIALNEXA_VOICES.find(
          (v) =>
            v.id.toLowerCase() === catalogName.toLowerCase() ||
            v.label.toLowerCase() === catalogName.toLowerCase(),
        );
        return exactNameMatch?.sampleAudioUrl;
      }
      const directMeta = DIALNEXA_VOICES.find((v) => v.id === targetId);
      return directMeta?.sampleAudioUrl;
    },
    [catalog.s2s_voices, catalog.voices, draft.voice_id],
  );

  const playVoiceSample = (voiceId?: string) => {
    const targetId = voiceId || draft.voice_id;
    if (!targetId) return;
    if (playingVoiceId === targetId) {
      stopAudio();
      return;
    }
    stopAudio();

    const sampleAudioUrl = getVoiceSampleAudioUrl(targetId);
    if (!sampleAudioUrl) return;
    setPlayingVoiceId(targetId);

    try {
      const audio = new Audio(sampleAudioUrl);
      audioRef.current = audio;
      audio.onended = () => setPlayingVoiceId(null);
      audio.onerror = () => setPlayingVoiceId(null);
      audio.play().catch(() => setPlayingVoiceId(null));
    } catch {
      setPlayingVoiceId(null);
    }
  };

  const openPresetChooser = () => {
    setChosenPhoneRowId(numbers.length === 1 ? numbers[0].id : numbers.length === 0 ? "none" : "");
    setEditorMode("choose");
  };

  const applyChosenPhoneToDraft = (base: DialnexaVoiceConfig): DialnexaVoiceConfig => {
    if (!chosenPhoneRowId || chosenPhoneRowId === "none") {
      return {
        ...base,
        phone_number_row_id: undefined,
        phone_number_id: undefined,
        outbound_from_number: undefined,
        from_phone_number: undefined,
        from_number: undefined,
        caller_id: undefined,
      };
    }
    const match = numbers.find((n) => n.id === chosenPhoneRowId);
    if (!match) return base;
    return {
      ...base,
      phone_number_row_id: match.id,
      phone_number_id: match.dialnexa_phone_number_id,
      outbound_from_number: match.phone_number,
      from_phone_number: match.phone_number,
      from_number: match.phone_number,
      caller_id: match.phone_number,
    };
  };

  const ensurePhoneChosen = () => {
    if (numbers.length > 1 && !chosenPhoneRowId) {
      showErrorToast(
        "Please select which phone number to assign to this agent (or choose 'Don't assign right now').",
      );
      return false;
    }
    return true;
  };

  const startFromPreset = (preset?: RecommendedDialnexaAgentPreset) => {
    if (!ensurePhoneChosen()) return;
    const initial = applyChosenPhoneToDraft(createInitialAgentDraft(numbers, preset));
    initialSnapshotRef.current = JSON.stringify(initial);
    setDraft(initial);
    setSelectedPresetLabel(preset ? preset.title : null);
    setOpenAccordion("llm");
    setStudioSearch("");
    setPreviewVariables(false);
    setShowAdvancedPrompt(false);
    setShowTestCallBar(false);
    setEditorMode("create");
  };

  const quickDeployPreset = async (preset: RecommendedDialnexaAgentPreset) => {
    if (!ensurePhoneChosen()) return;
    const presetDraft = applyChosenPhoneToDraft(createInitialAgentDraft(numbers, preset));
    setSaving(true);
    try {
      const res = await fetch("/api/telephony/agents", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          ...presetDraft,
          agent_title: preset.config.agent_title || preset.title,
          is_published: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || !data.agent_id) {
        showErrorToast(data.error || "Failed to deploy preset agent.");
        return;
      }
      showToast(`Created & published "${preset.title}" (${data.agent_id})!`);
      setEditorMode("list");
      await loadAgents();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Failed to deploy preset agent.");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = async (
    ag: DialnexaStudioAgentItem,
    duplicate = false,
    options?: { openTestCall?: boolean },
  ) => {
    setLoadingDetailId(ag.id);
    setSelectedPresetLabel(null);
    setStudioSearch("");
    setPreviewVariables(false);
    setShowTestCallBar(Boolean(options?.openTestCall));
    try {
      const res = await fetch(`/api/telephony/agents?agentId=${encodeURIComponent(ag.id)}`, {
        headers: authHeaders(),
        cache: "no-store",
      });
      const json = (await res.json().catch(() => ({}))) as { agent?: DialnexaStudioAgentItem };
      const fullAgent = json?.agent ? { ...ag, ...json.agent } : ag;
      const mapped = mapDtoToConfig(fullAgent, numbers);
      setAgentVersions(Array.isArray(fullAgent.versions) ? fullAgent.versions : []);
      setLoadedAgentMeta({
        voice: fullAgent.voice ?? null,
        llm: fullAgent.llm ?? null,
        language: fullAgent.language ?? null,
      });
      if (duplicate) {
        mapped.agent_id = undefined;
        mapped.agent_version_number = undefined;
        mapped.agent_title = `${fullAgent.title} (Copy)`;
        setEditorMode("create");
      } else {
        setEditorMode("edit");
      }
      initialSnapshotRef.current = JSON.stringify(mapped);
      setDraft(mapped);
      setOpenAccordion("llm");
    } catch {
      const mapped = mapDtoToConfig(ag, numbers);
      initialSnapshotRef.current = JSON.stringify(mapped);
      setDraft(mapped);
      setEditorMode(duplicate ? "create" : "edit");
      setOpenAccordion("llm");
    } finally {
      setLoadingDetailId(null);
    }
  };

  const loadAgentVersion = async (versionNum: number) => {
    if (!draft.agent_id) return;
    setLoadingDetailId(draft.agent_id);
    try {
      const res = await fetch(
        `/api/telephony/agents?agentId=${encodeURIComponent(draft.agent_id)}&version=${versionNum}`,
        { headers: authHeaders(), cache: "no-store" },
      );
      const json = (await res.json().catch(() => ({}))) as { agent?: DialnexaStudioAgentItem };
      if (json?.agent) {
        const mapped = mapDtoToConfig(json.agent, numbers);
        initialSnapshotRef.current = JSON.stringify(mapped);
        setDraft(mapped);
        setLoadedAgentMeta({
          voice: json.agent.voice ?? null,
          llm: json.agent.llm ?? null,
          language: json.agent.language ?? null,
        });
      }
    } finally {
      setLoadingDetailId(null);
    }
  };

  const hasUnsavedChanges = useMemo(() => {
    if (editorMode !== "create" && editorMode !== "edit") return false;
    return JSON.stringify(draft) !== initialSnapshotRef.current;
  }, [draft, editorMode]);

  const requestCloseStudio = useCallback(() => {
    if (hasUnsavedChanges) {
      setShowDiscardDialog(true);
      return;
    }
    setEditorMode("list");
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (editorMode !== "create" && editorMode !== "edit") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestCloseStudio();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editorMode, requestCloseStudio]);

  useEffect(() => {
    if (typeof document === "undefined" || editorMode === "list") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [editorMode]);

  const insertPromptVariable = (varKey: string) => {
    const token = `{{${varKey}}}`;
    const el = promptTextareaRef.current;
    const current = draft.prompt ?? "";
    if (!el || typeof el.selectionStart !== "number") {
      setDraft({ ...draft, prompt: current ? `${current} ${token}` : token });
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd ?? start;
    const updated = `${current.slice(0, start)}${token}${current.slice(end)}`;
    setDraft({ ...draft, prompt: updated });
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleSaveAgent = async (publishVersion = true): Promise<string | undefined> => {
    const isEdit = editorMode === "edit" && Boolean(draft.agent_id);
    if (!isEdit && !publishVersion) {
      showErrorToast("New agents must be fully configured and published (no drafts in DialNexa).");
      return undefined;
    }

    const title = draft.agent_title?.trim() || "";
    if (!title) {
      showErrorToast("Please enter an Agent Title.");
      return undefined;
    }
    if ((publishVersion || !isEdit) && !draft.prompt?.trim()) {
      showErrorToast("Please enter a Prompt before creating or publishing this agent.");
      return undefined;
    }
    if (!isEdit) {
      if (
        numbers.length > 0 &&
        !draft.phone_number_row_id &&
        !draft.phone_number_id &&
        !draft.outbound_from_number
      ) {
        showErrorToast("Please select an outbound phone number for this agent.");
        return undefined;
      }
      if (!draft.voice_id?.trim()) {
        showErrorToast("Please select a voice for this agent.");
        return undefined;
      }
      if (selectedVoiceDetail?.unavailable) {
        showErrorToast("Selected voice is unavailable in your DialNexa workspace.");
        return undefined;
      }
      if (!draft.llm_auto && !draft.llm_id?.trim()) {
        showErrorToast("Please select a Primary LLM or enable Auto LLM.");
        return undefined;
      }
      if (!draft.transcriber_auto && !draft.transcriber_id?.trim()) {
        showErrorToast("Please select a Primary Transcriber or enable Auto Transcriber.");
        return undefined;
      }
      if (transcriberLanguageMismatch) {
        showErrorToast("Selected transcriber does not support the selected language(s).");
        return undefined;
      }
      if (draft.fallback_llm_enabled && !draft.llm_auto && !draft.llm_fallback_model?.trim()) {
        showErrorToast("Please select a Fallback LLM or disable Fallback LLM.");
        return undefined;
      }
      if (
        draft.fallback_stt_enabled &&
        !draft.transcriber_auto &&
        !draft.stt_fallback_transcriber_id?.trim()
      ) {
        showErrorToast("Please select a Fallback Transcriber or disable Fallback STT.");
        return undefined;
      }
      if (
        draft.voicemail_detection &&
        !draft.hangup_on_voicemail &&
        !draft.voicemail_message?.trim()
      ) {
        showErrorToast("Please enter a Voicemail Message or choose Hang up on voicemail.");
        return undefined;
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/telephony/agents", {
        method: isEdit ? "PATCH" : "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          ...draft,
          agent_title: title,
          is_published: isEdit ? publishVersion : true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error || !data.agent_id) {
        showErrorToast(data.error || "Failed to save DialNexa agent.");
        return undefined;
      }

      const nextDraft: DialnexaVoiceConfig = {
        ...draft,
        agent_id: data.agent_id,
        is_published: isEdit ? publishVersion : true,
        agent_version_number:
          data.version_number !== undefined
            ? Number(data.version_number)
            : draft.agent_version_number,
      };
      initialSnapshotRef.current = JSON.stringify(nextDraft);
      setDraft(nextDraft);
      setEditorMode(isEdit ? "edit" : "list");
      showToast(
        publishVersion
          ? isEdit
            ? `Updated & published "${title}" (v${data.version_number ?? 0}).`
            : `Created & published "${title}" (${data.agent_id}).`
          : `Saved draft for "${title}".`,
      );
      await loadAgents();
      emitVoiceChanged();
      return String(data.agent_id);
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Failed to save agent.");
      return undefined;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAgent = async (ag: DialnexaStudioAgentItem) => {
    setDeletingId(ag.id);
    try {
      const res = await fetch(`/api/telephony/agents?agentId=${encodeURIComponent(ag.id)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        showErrorToast(data.error || "Could not delete DialNexa agent.");
        return;
      }
      showToast(`Deleted agent "${ag.title}".`);
      await loadAgents();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Failed to delete agent.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleAssignPhoneNumber = async (ag: DialnexaStudioAgentItem, rowId: string) => {
    const match = numbers.find((n) => n.id === rowId);
    setAssigningPhoneAgentId(ag.id);
    try {
      const res = await fetch("/api/telephony/agents", {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({
          action: "assign_phone",
          agent_id: ag.id,
          phone_number_row_id: rowId || undefined,
          phone_number_id: match?.dialnexa_phone_number_id,
          outbound_from_number: match?.phone_number,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        showErrorToast(data.error || "Could not update phone number for agent.");
        return;
      }
      setAgents((prev) =>
        prev.map((item) =>
          item.id === ag.id
            ? {
                ...item,
                outbound_phone_numbers: match
                  ? [
                      {
                        id: match.dialnexa_phone_number_id,
                        phone_number: match.phone_number,
                      },
                    ]
                  : [],
              }
            : item,
        ),
      );
      showToast(
        match
          ? `Assigned ${match.phone_number} to "${ag.title}".`
          : `Removed phone number from "${ag.title}".`,
      );
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Failed to update agent phone number.");
    } finally {
      setAssigningPhoneAgentId(null);
    }
  };

  const handleSettingsTestCall = async () => {
    if (!testPhone || testPhone.trim().length < 8) {
      showErrorToast("Enter a valid phone number with country code (e.g. +919876543210).");
      return;
    }
    let agentIdToTest = draft.agent_id;
    if (!agentIdToTest) {
      agentIdToTest = await handleSaveAgent(true);
      if (!agentIdToTest) return;
    }
    setTestingCall(true);
    try {
      const res = await fetch("/api/voice-screen/test-call", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          phone_number: testPhone.trim(),
          agent_id: agentIdToTest,
          agent_title: draft.agent_title?.trim() || undefined,
          candidate_name: testName.trim() || "Test Call",
          role_title: draft.agent_title?.trim() || "Voice Agent Test",
          prompt: draft.prompt,
          first_message: draft.first_message,
          phone_number_id: draft.phone_number_id,
          from_phone_number: draft.outbound_from_number,
          voice_call_config: {
            ...draft,
            agent_id: agentIdToTest,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        showErrorToast(data.error || "Failed to place test call.");
        return;
      }
      showToast(`Test call dispatched to ${testPhone.trim()}!`);
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Test call failed.");
    } finally {
      setTestingCall(false);
    }
  };

  const functionsList: DialnexaFunctionConfig[] = draft.agent_functions ?? [];
  const postCallFields: DialnexaPostCallField[] = draft.post_call_analysis ?? [];

  const { cascadedLlmOptions, llmOptions } = useMemo(() => {
    const s2sLlmMap = new Map<
      string,
      { id: string; name?: string; title?: string; provider?: string }
    >();
    for (const v of catalog.s2s_voices || []) {
      for (const l of v.llms || []) {
        if (l.id && !s2sLlmMap.has(l.id)) {
          s2sLlmMap.set(l.id, l);
        }
      }
    }
    const isS2sLlm = (m: { id: string; name?: string; title?: string; provider?: string }) => {
      const provider = (m.provider || "").toLowerCase();
      const label = m.name || m.title || "";
      return (
        s2sLlmMap.has(m.id) ||
        provider === "ultravox" ||
        provider === "openai_live" ||
        /\b(live|realtime)\b/i.test(label)
      );
    };
    const formatLlm = (m: { id: string; name?: string; title?: string; provider?: string }) => {
      const displayName = m.name || m.title || m.id;
      const rate = getDialnexaLlmRatePerMin(displayName);
      return {
        id: m.id,
        label: `${displayName}${m.provider ? ` (${m.provider})` : ""}${rate !== undefined ? ` · ₹${rate.toFixed(2)}/min` : ""}`,
      };
    };

    const cascaded = catalog.llms.filter((m) => !isS2sLlm(m)).map(formatLlm);

    let base: Array<{ id: string; label: string }>;
    if (draft.pipeline_type === "Speech_To_Speech") {
      const selectedS2sVoice = draft.voice_id
        ? (catalog.s2s_voices || []).find((v) => v.id === draft.voice_id)
        : undefined;
      if (selectedS2sVoice?.llms && selectedS2sVoice.llms.length > 0) {
        base = selectedS2sVoice.llms.map(formatLlm);
      } else if (s2sLlmMap.size > 0) {
        base = Array.from(s2sLlmMap.values()).map(formatLlm);
      } else {
        base = catalog.llms.filter(isS2sLlm).map(formatLlm);
      }
    } else {
      base = [...cascaded];
    }

    if (draft.llm_id && loadedAgentMeta?.llm && !base.some((m) => m.id === draft.llm_id)) {
      base.unshift({
        id: draft.llm_id,
        label: `${loadedAgentMeta.llm.name || loadedAgentMeta.llm.title || draft.llm_id}${loadedAgentMeta.llm.provider ? ` (${loadedAgentMeta.llm.provider})` : ""}`,
      });
    }
    return { cascadedLlmOptions: cascaded, llmOptions: base };
  }, [
    catalog.llms,
    catalog.s2s_voices,
    draft.pipeline_type,
    draft.voice_id,
    draft.llm_id,
    loadedAgentMeta?.llm,
  ]);

  const fallbackLlmOptions = useMemo(() => {
    const source =
      catalog.fallback_llms.length > 0
        ? catalog.fallback_llms.map((m) => ({
            id: m.id,
            label: `${m.name || m.title || m.id}${m.provider ? ` (${m.provider})` : ""}`,
          }))
        : llmOptions;
    return draft.llm_id ? source.filter((m) => m.id !== draft.llm_id) : source;
  }, [catalog.fallback_llms, llmOptions, draft.llm_id]);

  const voiceOptions = useMemo(() => {
    const isS2S = draft.pipeline_type === "Speech_To_Speech";
    const sourceList =
      isS2S && (catalog.s2s_voices?.length ?? 0) > 0
        ? (catalog.s2s_voices || []).filter((v) => {
            if (
              voiceAccentFilter &&
              (v.accent || "").toLowerCase() !== voiceAccentFilter.toLowerCase()
            ) {
              return false;
            }
            if (!draft.language_id || !v.languages || v.languages.length === 0) return true;
            const required = [draft.language_id, ...(draft.secondary_language_ids || [])].filter(
              Boolean,
            );
            return required.every((lid) => v.languages!.some((l) => l.id === lid));
          })
        : catalog.voices;
    const raw = sourceList
      .filter((v) => Boolean(getVoiceSampleAudioUrl(v.id)))
      .map((v) => ({
        id: v.id,
        name: (v.name || v.title || v.id).toLowerCase(),
        label: `${v.name || v.title || v.id}${v.provider ? ` (${v.provider})` : ""}`,
      }));
    if (!isS2S) {
      const seenNames = new Set(raw.map((v) => v.name));
      for (const localVoice of DIALNEXA_VOICES) {
        if (!localVoice.sampleAudioUrl) continue;
        if (
          voiceAccentFilter &&
          (localVoice.accent || "").toLowerCase() !== voiceAccentFilter.toLowerCase()
        ) {
          continue;
        }
        const lowerLabel = localVoice.label.toLowerCase();
        const lowerId = localVoice.id.toLowerCase();
        if (seenNames.has(lowerLabel) || seenNames.has(lowerId)) continue;
        seenNames.add(lowerLabel);
        raw.push({
          id: localVoice.id,
          name: lowerLabel,
          label: `${localVoice.label} (${localVoice.provider})`,
        });
      }
    }
    if (
      draft.voice_id &&
      loadedAgentMeta?.voice &&
      getVoiceSampleAudioUrl(draft.voice_id) &&
      !raw.some((v) => v.id === draft.voice_id)
    ) {
      raw.unshift({
        id: draft.voice_id,
        name: (
          loadedAgentMeta.voice.name ||
          loadedAgentMeta.voice.title ||
          draft.voice_id
        ).toLowerCase(),
        label: `${loadedAgentMeta.voice.name || loadedAgentMeta.voice.title || draft.voice_id}${loadedAgentMeta.voice.provider ? ` (${loadedAgentMeta.voice.provider})` : ""}`,
      });
    }
    const seen = new Set<string>();
    return raw
      .filter((v) => {
        if (!v.id || seen.has(v.id)) return false;
        seen.add(v.id);
        return true;
      })
      .map(({ id, label }) => ({ id, label }));
  }, [
    catalog.voices,
    catalog.s2s_voices,
    draft.pipeline_type,
    draft.language_id,
    draft.secondary_language_ids,
    draft.voice_id,
    loadedAgentMeta?.voice,
    getVoiceSampleAudioUrl,
    voiceAccentFilter,
  ]);

  const availableVoiceAccents = useMemo(() => {
    const isS2S = draft.pipeline_type === "Speech_To_Speech";
    const accents = new Set<string>();
    const pool =
      isS2S && (catalog.s2s_voices?.length ?? 0) > 0 ? catalog.s2s_voices || [] : catalog.voices;
    for (const v of pool) {
      if (v.accent && getVoiceSampleAudioUrl(v.id)) {
        accents.add(v.accent.trim().toLowerCase());
      }
    }
    if (!isS2S) {
      for (const localVoice of DIALNEXA_VOICES) {
        if (localVoice.sampleAudioUrl && localVoice.accent) {
          accents.add(localVoice.accent.trim().toLowerCase());
        }
      }
    }
    return Array.from(accents)
      .sort()
      .map((a) => ({
        value: a,
        label: a.charAt(0).toUpperCase() + a.slice(1),
      }));
  }, [catalog.voices, catalog.s2s_voices, draft.pipeline_type, getVoiceSampleAudioUrl]);

  const transcriberOptions = useMemo(() => {
    if (catalog.transcribers.length > 0) {
      const selectedLangIds = [draft.language_id, ...(draft.secondary_language_ids || [])].filter(
        (id): id is string => Boolean(id),
      );
      const selectedLangCodes = selectedLangIds
        .map((lid) => catalog.languages.find((l) => l.id === lid)?.code?.toLowerCase())
        .filter((c): c is string => Boolean(c));
      return catalog.transcribers
        .filter((t) => {
          if (t.is_primary === false) return false;
          if (
            selectedLangCodes.length > 0 &&
            Array.isArray(t.supported_language_codes) &&
            t.supported_language_codes.length > 0
          ) {
            const supportedSet = new Set(t.supported_language_codes.map((c) => c.toLowerCase()));
            return selectedLangCodes.every((code) => {
              const baseCode = code.split(/[-_]/)[0];
              return supportedSet.has(code) || supportedSet.has(baseCode);
            });
          }
          return true;
        })
        .map((t) => {
          const displayName = t.name || t.title || t.id;
          const rate = getDialnexaTranscriberRatePerMin(displayName);
          return {
            id: t.id,
            label: `${displayName}${t.provider ? ` (${t.provider})` : ""}${rate !== undefined ? ` · ₹${rate.toFixed(2)}/min` : ""}`,
          };
        });
    }
    return DIALNEXA_TRANSCRIBERS.map((t) => {
      const rate = getDialnexaTranscriberRatePerMin(t.label);
      return {
        id: t.id,
        label: `${t.label} (${t.provider})${rate !== undefined ? ` · ₹${rate.toFixed(2)}/min` : ""}`,
      };
    });
  }, [catalog.transcribers, catalog.languages, draft.language_id, draft.secondary_language_ids]);

  const fallbackTranscriberOptions = useMemo(() => {
    const source =
      catalog.fallback_transcribers.length > 0
        ? catalog.fallback_transcribers
            .filter((t) => t.is_fallback !== false)
            .map((t) => ({
              id: t.id,
              label: `${t.name || t.title || t.id}${t.provider ? ` (${t.provider})` : ""}`,
            }))
        : transcriberOptions;
    return draft.transcriber_id ? source.filter((t) => t.id !== draft.transcriber_id) : source;
  }, [catalog.fallback_transcribers, transcriberOptions, draft.transcriber_id]);

  const transcriberLanguageMismatch = useMemo(() => {
    if (
      draft.transcriber_auto ||
      draft.pipeline_type === "Speech_To_Speech" ||
      !draft.transcriber_id
    ) {
      return false;
    }
    const trs = catalog.transcribers.find((t) => t.id === draft.transcriber_id);
    if (
      !trs ||
      !Array.isArray(trs.supported_language_codes) ||
      trs.supported_language_codes.length === 0
    ) {
      return false;
    }
    const selectedLangIds = [draft.language_id, ...(draft.secondary_language_ids || [])].filter(
      (id): id is string => Boolean(id),
    );
    const supportedSet = new Set(trs.supported_language_codes.map((c) => c.toLowerCase()));
    return selectedLangIds.some((lid) => {
      const lang = catalog.languages.find((l) => l.id === lid);
      const code = lang?.code?.toLowerCase();
      return Boolean(code && !supportedSet.has(code));
    });
  }, [
    draft.transcriber_auto,
    draft.pipeline_type,
    draft.transcriber_id,
    draft.language_id,
    draft.secondary_language_ids,
    catalog.transcribers,
    catalog.languages,
  ]);

  const languageOptions = useMemo(() => {
    const base =
      catalog.languages.length > 0
        ? catalog.languages.map((l) => ({
            id: l.id,
            label: `${l.name || l.title || l.id}${l.code ? ` (${l.code})` : ""}`,
          }))
        : [
            { id: "lang_mfgsys4hhg8gdn", label: "English (en)" },
            { id: "lang_mfgsys4f62f0vb", label: "Hindi (hi)" },
          ];
    if (
      draft.language_id &&
      loadedAgentMeta?.language &&
      !base.some((l) => l.id === draft.language_id)
    ) {
      base.unshift({
        id: draft.language_id,
        label: `${loadedAgentMeta.language.name || loadedAgentMeta.language.title || draft.language_id}${loadedAgentMeta.language.code ? ` (${loadedAgentMeta.language.code})` : ""}`,
      });
    }
    return base;
  }, [catalog.languages, draft.language_id, loadedAgentMeta?.language]);

  const secondaryLanguageOptions = useMemo(() => {
    const opts = catalog.voice_language_options;
    if (opts && opts.length > 0) {
      return opts.map((l) => ({
        id: l.id,
        label: `${l.name || l.title || l.id}${l.code ? ` (${l.code})` : ""}${typeof l.voice_count === "number" ? ` · ${l.voice_count} voices` : ""}`,
      }));
    }
    const selected = new Set([draft.language_id, ...(draft.secondary_language_ids || [])]);
    return languageOptions.filter((l) => !selected.has(l.id));
  }, [
    catalog.voice_language_options,
    languageOptions,
    draft.language_id,
    draft.secondary_language_ids,
  ]);

  const getVoiceDisplayLabel = useCallback(
    (voiceId?: string) => {
      if (!voiceId) return "No voice selected";
      const catalogMatch =
        (catalog.s2s_voices || []).find((v) => v.id === voiceId) ||
        catalog.voices.find((v) => v.id === voiceId);
      if (catalogMatch) {
        return catalogMatch.name || catalogMatch.title || catalogMatch.id;
      }
      if (loadedAgentMeta?.voice && voiceId === draft.voice_id) {
        return loadedAgentMeta.voice.name || loadedAgentMeta.voice.title || voiceId;
      }
      const key = matchVoiceKeyFromId(voiceId);
      if (key) return getDialnexaVoiceName(key);
      return voiceId;
    },
    [catalog.voices, catalog.s2s_voices, draft.voice_id, loadedAgentMeta?.voice],
  );

  const promptDetectedVarKeys = useMemo(() => {
    const keys: string[] = [];
    const seen = new Set<string>();
    const combined = `${draft.first_message || ""}\n${draft.prompt || ""}`;
    const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
    for (const m of combined.matchAll(regex)) {
      if (m[1] && !seen.has(m[1])) {
        seen.add(m[1]);
        keys.push(m[1]);
      }
    }
    return keys;
  }, [draft.first_message, draft.prompt]);

  const allDynamicVarKeys = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    for (const k of [
      ...promptDetectedVarKeys,
      ...Object.keys(draft.default_dynamic_variables || {}),
    ]) {
      if (k && !seen.has(k)) {
        seen.add(k);
        result.push(k);
      }
    }
    return result;
  }, [promptDetectedVarKeys, draft.default_dynamic_variables]);

  const toggleSection = (id: StudioAccordionId) =>
    setOpenAccordion((prev) => (prev === id ? null : id));

  const addFunctionItem = (typeOverride?: DialnexaFunctionConfig["type"]) => {
    const type = typeOverride ?? newFunctionType;
    const item: DialnexaFunctionConfig = {
      id: `func_${type}_${Date.now()}`,
      type,
      display_name: type,
      description: "",
      enabled: true,
      config:
        type === "call_transfer"
          ? { transfer_phone_number: "", transfer_message: "" }
          : type === "custom"
            ? { endpoint_url: "" }
            : {},
    };
    setDraft({ ...draft, agent_functions: [...functionsList, item] });
    setShowAddFunctionMenu(false);
  };

  return (
    <div className="rounded-xl border border-border/70 bg-card/70 p-4 space-y-4">
      {/* Compact Settings Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-foreground">
              Voice AI Agents ({agents.length})
            </h4>
            <p className="text-xs text-muted-foreground">
              Create recommended or full custom DialNexa agents here, then pick one when launching
              campaigns.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void loadAgents()}
          >
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
          <Button type="button" size="sm" onClick={openPresetChooser}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Create Voice Agent
          </Button>
        </div>
      </div>

      {/* Agents List */}
      <div className="space-y-3">
        {loading ? (
          <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading voice agents from DialNexa...
          </div>
        ) : agents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center space-y-2.5">
            <Sparkles className="mx-auto h-6 w-6 text-primary" />
            <p className="text-sm font-semibold text-foreground">No Voice AI Agents Created Yet</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Start with a recommended pre-configured agent or open DialNexa Studio to build a full
              custom agent.
            </p>
            <Button type="button" size="sm" onClick={openPresetChooser}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Create Your First Voice Agent
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border/70 rounded-xl border border-border/70 bg-background/50">
            {agents.map((ag) => {
              const voiceLabel = getVoiceDisplayLabel(ag.voice_id);
              const firstAttached = ag.outbound_phone_numbers?.[0];
              const attachedDigits = (firstAttached?.phone_number || "").replace(/\D/g, "");
              const matchedNumber = numbers.find((n) => {
                if (firstAttached?.id && n.dialnexa_phone_number_id === firstAttached.id) {
                  return true;
                }
                if (firstAttached?.phone_number && n.phone_number === firstAttached.phone_number) {
                  return true;
                }
                const numDigits = n.phone_number.replace(/\D/g, "");
                return Boolean(
                  attachedDigits &&
                    numDigits &&
                    (numDigits === attachedDigits ||
                      numDigits.endsWith(attachedDigits) ||
                      attachedDigits.endsWith(numDigits)),
                );
              });
              return (
                <div
                  key={ag.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{ag.title}</span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {ag.id}
                      </Badge>
                      {ag.current_version_number !== undefined && (
                        <Badge variant="secondary" className="text-[10px]">
                          v{ag.current_version_number}
                        </Badge>
                      )}
                      {(() => {
                        const isPublished =
                          ag.is_published !== false ||
                          Boolean(ag.versions?.some((v) => v.is_published));
                        return (
                          <Badge
                            className={cn(
                              "text-[10px]",
                              !isPublished
                                ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                : "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
                            )}
                          >
                            {!isPublished ? "Draft" : "Published"}
                          </Badge>
                        );
                      })()}
                      {ag.pipeline_type && (
                        <Badge variant="outline" className="text-[10px]">
                          {ag.pipeline_type === "Speech_To_Speech"
                            ? "Speech-to-Speech"
                            : ag.pipeline_type}
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>Voice: {voiceLabel}</span>
                      {firstAttached?.phone_number && numbers.length === 0 && (
                        <span>· Number: {firstAttached.phone_number}</span>
                      )}
                      {ag.campaigns.length > 0 && (
                        <span>
                          · Used in:{" "}
                          <strong className="text-foreground">
                            {ag.campaigns.map((c) => c.name).join(", ")}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {numbers.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <PhoneCall className="h-3 w-3 text-muted-foreground shrink-0" />
                        <select
                          aria-label={`Phone number for ${ag.title}`}
                          value={matchedNumber?.id || ""}
                          disabled={assigningPhoneAgentId === ag.id}
                          onChange={(e) => void handleAssignPhoneNumber(ag, e.target.value)}
                          className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground disabled:opacity-50"
                        >
                          <option value="">No phone assigned</option>
                          {numbers.map((num) => (
                            <option key={num.id} value={num.id}>
                              {num.phone_number}
                              {num.friendly_name ? ` — ${num.friendly_name}` : ""}
                            </option>
                          ))}
                        </select>
                        {assigningPhoneAgentId === ag.id && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
                        )}
                      </div>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      title="Open Studio with Test Call"
                      disabled={loadingDetailId === ag.id}
                      onClick={() => void startEdit(ag, false, { openTestCall: true })}
                      className="text-emerald-500 hover:text-emerald-400 hover:bg-emerald-500/10"
                    >
                      <PhoneCall className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={loadingDetailId === ag.id}
                      onClick={() => void startEdit(ag, false)}
                    >
                      {loadingDetailId === ag.id ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <Edit3 className="mr-1 h-3 w-3" />
                      )}
                      Customize
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      title="Duplicate as new agent"
                      disabled={loadingDetailId === ag.id}
                      onClick={() => void startEdit(ag, true)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      title={
                        ag.campaigns.length > 0
                          ? "Unlink from campaigns before deleting"
                          : "Delete agent"
                      }
                      disabled={deletingId === ag.id || ag.campaigns.length > 0}
                      onClick={() => void handleDeleteAgent(ag)}
                      className="text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                    >
                      {deletingId === ag.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Step 0: Phone Assignment + Recommended vs Full Custom Choice Modal */}
      {editorMode === "choose" &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={chooseDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Choose Voice Agent Creation Mode"
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
          >
            <div className="w-full max-w-4xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-auto">
              <div className="flex items-center justify-between border-b border-border px-6 py-4">
                <div>
                  <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    How would you like to create your Voice Agent?
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Assign a phone number, then choose a recommended preset or build a custom
                    DialNexa agent.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="Close agent creation picker"
                  onClick={() => setEditorMode("list")}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
                {/* Step 1: Select Phone Number Before Creating Agent */}
                <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="chooser-assign-phone"
                      className="text-xs font-semibold uppercase tracking-wider text-foreground flex items-center gap-1.5"
                    >
                      <PhoneCall className="h-3.5 w-3.5 text-primary" />
                      Step 1 · Select Phone Number to Assign
                    </label>
                    <span className="text-[11px] text-muted-foreground">
                      Links this number to the new agent
                    </span>
                  </div>

                  {numbers.length > 0 ? (
                    <select
                      id="chooser-assign-phone"
                      aria-label="Phone Number to Assign to Agent"
                      value={chosenPhoneRowId}
                      onChange={(e) => setChosenPhoneRowId(e.target.value)}
                      className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                    >
                      {numbers.length > 1 && (
                        <option value="">Select which phone number to assign…</option>
                      )}
                      {numbers.map((num) => (
                        <option key={num.id} value={num.id}>
                          {num.phone_number}
                          {num.friendly_name ? ` — ${num.friendly_name}` : ""}
                        </option>
                      ))}
                      <option value="none">Don&apos;t assign a phone number right now</option>
                    </select>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        No phone numbers added in your DialNexa workspace yet. You can create the
                        agent now and assign a number later.
                      </p>
                      {onGoToPhoneNumbers && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditorMode("list");
                            onGoToPhoneNumbers();
                          }}
                          className="h-7 text-xs shrink-0"
                        >
                          Add or Buy a Phone Number →
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                {/* Step 2: Recommended Configured Agents */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Step 2 · Recommended Pre-Configured Agents
                    </h4>
                    <span className="text-[11px] text-muted-foreground">
                      1-click deploy or customize in Studio
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {RECOMMENDED_DIALNEXA_AGENTS.map((preset) => (
                      <div
                        key={preset.id}
                        className="rounded-xl border border-border/80 bg-background/60 p-4 flex flex-col justify-between gap-3 hover:border-primary/40 transition-colors"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold text-foreground">
                                {preset.title}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {preset.tagline}
                              </div>
                            </div>
                            <Badge variant="secondary" className="text-[10px] shrink-0">
                              {preset.badge}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {preset.description}
                          </p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {preset.highlights.map((hl) => (
                              <span
                                key={hl}
                                className="rounded-md border border-border/60 bg-muted/50 px-2 py-0.5 text-[10px] text-muted-foreground"
                              >
                                {hl}
                              </span>
                            ))}
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewPresetId((prev) =>
                                  prev === preset.id ? null : preset.id,
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline cursor-pointer"
                            >
                              <Eye className="h-3 w-3" />
                              {previewPresetId === preset.id
                                ? "Hide Script Preview"
                                : "Preview Script & Voice"}
                            </button>
                            {preset.config.voice && getVoiceSampleAudioUrl(preset.config.voice) && (
                              <button
                                type="button"
                                onClick={() => playVoiceSample(preset.config.voice)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer ml-auto"
                              >
                                {playingVoiceId === preset.config.voice ? (
                                  <>
                                    <Square className="h-3 w-3 text-rose-400" /> Stop Voice
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3 w-3 text-emerald-500" /> Listen Voice
                                  </>
                                )}
                              </button>
                            )}
                          </div>

                          {previewPresetId === preset.id && (
                            <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5 space-y-1.5 text-[11px]">
                              {preset.config.first_message && (
                                <p className="italic text-foreground">
                                  &ldquo;{preset.config.first_message}&rdquo;
                                </p>
                              )}
                              {preset.config.prompt && (
                                <p className="text-muted-foreground line-clamp-4 font-mono text-[10px] leading-relaxed">
                                  {preset.config.prompt}
                                </p>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-border/50">
                          <Button
                            type="button"
                            size="sm"
                            disabled={saving}
                            onClick={() => void quickDeployPreset(preset)}
                            className="flex-1 text-xs"
                          >
                            {saving ? (
                              <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="mr-1.5 h-3 w-3" />
                            )}
                            Use Recommended
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={saving}
                            onClick={() => startFromPreset(preset)}
                            className="text-xs"
                          >
                            Customize Preset
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Full Custom Agent (Exact DialNexa Studio) */}
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <Sliders className="h-4 w-4 text-primary" />
                      Full Custom Agent (From Scratch)
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Configure every DialNexa API field directly in DialNexa Studio.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => startFromPreset(undefined)}
                    className="shrink-0 border-primary/40 text-primary hover:bg-primary/10"
                  >
                    Build Full Custom Agent →
                  </Button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* DialNexa Studio — Exact 1-to-1 Editable Fields from DialNexa v1 API */}
      {(editorMode === "create" || editorMode === "edit") &&
        typeof document !== "undefined" &&
        createPortal(
          <TooltipProvider delayDuration={150}>
            <div
              ref={studioDialogRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label="DialNexa Agent Studio"
              className="fixed inset-0 z-40 flex flex-col bg-background"
            >
              {/* Top Studio Header Bar */}
              <div className="border-b border-border bg-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-[280px] overflow-hidden">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={requestCloseStudio}
                    className="gap-1.5 text-xs shrink-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Agents
                    {hasUnsavedChanges && (
                      <span
                        className="ml-0.5 h-2 w-2 rounded-full bg-amber-400"
                        title="Unsaved changes"
                      />
                    )}
                  </Button>

                  <div className="h-5 w-px bg-border hidden sm:block shrink-0" />

                  <StudioSettingTooltip helpKey="agent_title" side="bottom">
                    <div className="min-w-0 flex-1 max-w-xs">
                      <Input
                        id="studio-agent-title"
                        aria-label="Agent Title *"
                        maxLength={70}
                        value={draft.agent_title ?? ""}
                        onChange={(e) => setDraft({ ...draft, agent_title: e.target.value })}
                        placeholder="Agent title (max 70 chars)"
                        className="h-8 text-sm font-semibold bg-background/80"
                      />
                    </div>
                  </StudioSettingTooltip>

                  <div className="hidden xl:flex items-center gap-1.5 shrink-0">
                    {draft.agent_id ? (
                      <Badge variant="outline" className="font-mono text-[10px] whitespace-nowrap">
                        {draft.agent_id}
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-[10px] whitespace-nowrap">
                        Single Prompt Agent
                      </Badge>
                    )}
                    {selectedPresetLabel && (
                      <Badge className="bg-primary/15 text-primary border-primary/20 text-[10px] whitespace-nowrap">
                        {selectedPresetLabel}
                      </Badge>
                    )}
                    {(() => {
                      const selectedLlm = catalog.llms.find((m) => m.id === draft.llm_id);
                      const selectedTrs = catalog.transcribers.find(
                        (t) => t.id === draft.transcriber_id,
                      );
                      const llmRate = draft.llm_auto
                        ? 0.63
                        : (getDialnexaLlmRatePerMin(
                            selectedLlm?.name || selectedLlm?.title || draft.llm_id,
                          ) ?? 0.63);
                      const sttRate = draft.transcriber_auto
                        ? 0.63
                        : (getDialnexaTranscriberRatePerMin(
                            selectedTrs?.name || selectedTrs?.title || draft.transcriber_id,
                          ) ?? 0.63);
                      const ttsRate = 2.75;
                      const total = (ttsRate + llmRate + sttRate).toFixed(2);
                      return (
                        <Badge
                          variant="secondary"
                          title="Estimated cost per minute (Voice + Model + Transcription), excluding carrier telephony"
                          className="text-[10px] font-medium whitespace-nowrap"
                        >
                          ₹{total}/min + Telephony
                        </Badge>
                      );
                    })()}
                  </div>
                </div>

                {/* Outbound Phone + Version + Test Call + Draft/Publish */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <StudioSettingTooltip helpKey="phone_number" side="bottom">
                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        aria-label="Studio Agent Phone Number"
                        title="Outbound phone number for this agent"
                        value={draft.phone_number_row_id || ""}
                        disabled={numbers.length === 0}
                        onChange={(e) => {
                          const rowId = e.target.value;
                          const match = numbers.find((n) => n.id === rowId);
                          setDraft({
                            ...draft,
                            phone_number_row_id: rowId || undefined,
                            phone_number_id: match?.dialnexa_phone_number_id || undefined,
                            outbound_from_number: match?.phone_number || undefined,
                            from_phone_number: match?.phone_number || undefined,
                            from_number: match?.phone_number || undefined,
                            caller_id: match?.phone_number || undefined,
                          });
                        }}
                        className="h-8 max-w-[185px] rounded-md border border-border bg-background px-2 text-xs text-foreground shrink-0 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="">
                          {numbers.length > 0 ? "Outbound: None selected" : "No outbound numbers"}
                        </option>
                        {numbers.map((num) => (
                          <option key={num.id} value={num.id}>
                            Outbound: {num.phone_number}
                            {num.friendly_name ? ` — ${num.friendly_name}` : ""}
                          </option>
                        ))}
                      </select>
                      {numbers.length === 0 && onGoToPhoneNumbers && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={onGoToPhoneNumbers}
                          className="h-8 text-xs shrink-0"
                        >
                          Add Number
                        </Button>
                      )}
                    </div>
                  </StudioSettingTooltip>

                  {editorMode === "edit" && agentVersions.length > 0 && (
                    <select
                      aria-label="Agent Version Selector"
                      value={String(
                        draft.agent_version_number ?? agentVersions[0]?.version_number ?? 0,
                      )}
                      onChange={(e) => void loadAgentVersion(Number(e.target.value))}
                      className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {agentVersions.map((ver) => (
                        <option key={ver.version_number} value={String(ver.version_number)}>
                          {`v${ver.version_number}${ver.is_published ? " (Live)" : " (Draft)"}${ver.version_title ? ` — ${ver.version_title}` : ""}`}
                        </option>
                      ))}
                    </select>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant={showTestCallBar ? "default" : "outline"}
                    onClick={() => setShowTestCallBar((p) => !p)}
                    className="h-8 text-xs gap-1.5"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    Test Call
                  </Button>

                  {editorMode === "edit" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => void handleSaveAgent(false)}
                      className="h-8 text-xs"
                    >
                      Save as Draft
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    disabled={saving}
                    onClick={() => void handleSaveAgent(true)}
                    className="h-8 text-xs font-semibold gap-1.5"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Publishing...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {editorMode === "edit"
                          ? "Save Changes & Publish"
                          : "Create Agent & Publish"}
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {/* Quick Test Call Bar */}
              {showTestCallBar && (
                <div className="border-b border-border bg-muted/40 px-5 py-2.5 flex flex-wrap items-center gap-2 shrink-0">
                  <Volume2 className="h-4 w-4 text-primary shrink-0" />
                  <span className="text-xs font-medium text-foreground">Test Call:</span>
                  <Input
                    value={testName}
                    onChange={(e) => setTestName(e.target.value)}
                    placeholder="Name (optional)"
                    aria-label="Test call name"
                    className="h-8 text-xs w-40"
                  />
                  <Input
                    type="tel"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    aria-label="Test call phone number"
                    className="h-8 text-xs w-52"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={testingCall || saving}
                    onClick={() => void handleSettingsTestCall()}
                    className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {testingCall ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <PhoneCall className="h-3.5 w-3.5" />
                    )}
                    {draft.agent_id ? "Dial Now" : "Publish & Dial"}
                  </Button>
                </div>
              )}

              {/* Two-Column DialNexa Studio Workspace */}
              <div className="flex-1 overflow-y-auto lg:overflow-hidden grid lg:grid-cols-12">
                {/* LEFT CANVAS: Prompt-First Editor, Variables & Metadata */}
                <div className="lg:col-span-7 lg:overflow-y-auto p-5 pb-24 space-y-4 border-b lg:border-b-0 lg:border-r border-border">
                  {/* Top Quick-Config Strip (Voice | Model | Transcription | Timezone) */}
                  <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                    {/* VOICE */}
                    <div className="rounded-xl border border-border/70 bg-card/70 p-2 space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Voice
                      </span>
                      <div className="flex items-center gap-1">
                        <select
                          aria-label="Quick Voice Selector"
                          value={draft.voice_id || ""}
                          onChange={(e) => {
                            const vid = e.target.value;
                            const voiceKey = matchVoiceKeyFromId(vid);
                            setDraft({
                              ...draft,
                              voice_id: vid,
                              voice: voiceKey || vid,
                              voice_model_id: "",
                            });
                          }}
                          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <option value="">
                            {voiceOptions.length > 0 ? "Select voice..." : "No voices available"}
                          </option>
                          {voiceOptions.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setOpenAccordion("speech")}
                          aria-label="Configure Voice Options"
                          title="Configure Speech & Voice Settings"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <Settings className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* MODEL */}
                    <div className="rounded-xl border border-border/70 bg-card/70 p-2 space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Model
                      </span>
                      <div className="flex items-center gap-1">
                        <select
                          aria-label="Quick Model Selector"
                          disabled={draft.pipeline_type === "Speech_To_Speech"}
                          value={draft.llm_auto ? "__auto__" : draft.llm_id || ""}
                          onChange={(e) => {
                            if (e.target.value === "__auto__") {
                              setDraft({ ...draft, llm_auto: true });
                            } else {
                              setDraft({ ...draft, llm_auto: false, llm_id: e.target.value });
                            }
                          }}
                          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-1.5 text-xs text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <option value="__auto__">Auto (recommended)</option>
                          {llmOptions.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setOpenAccordion("llm")}
                          aria-label="Configure Model Options"
                          title="Configure LLM & Fallback Settings"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <Settings className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* TRANSCRIPTION */}
                    <div className="rounded-xl border border-border/70 bg-card/70 p-2 space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Transcription
                      </span>
                      <div className="flex items-center gap-1">
                        <select
                          aria-label="Quick Transcription Selector"
                          disabled={draft.pipeline_type === "Speech_To_Speech"}
                          value={draft.transcriber_auto ? "__auto__" : draft.transcriber_id || ""}
                          onChange={(e) => {
                            if (e.target.value === "__auto__") {
                              setDraft({ ...draft, transcriber_auto: true });
                            } else {
                              setDraft({
                                ...draft,
                                transcriber_auto: false,
                                transcriber_id: e.target.value,
                              });
                            }
                          }}
                          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-1.5 text-xs text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <option value="__auto__">Auto (recommended)</option>
                          {transcriberOptions.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setOpenAccordion("transcription")}
                          aria-label="Configure Transcription Options"
                          title="Configure Transcription & Fallback STT"
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <Settings className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* TIMEZONE */}
                    <StudioSettingTooltip helpKey="timezone" side="bottom">
                      <div className="rounded-xl border border-border/70 bg-card/70 p-2 space-y-1">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Timezone
                        </span>
                        <div className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <select
                            aria-label="Quick Timezone Selector"
                            value={draft.timezone || "Asia/Kolkata"}
                            onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
                            className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {DIALNEXA_TIMEZONES.map((tz) => (
                              <option key={tz.value} value={tz.value}>
                                {tz.label}
                              </option>
                            ))}
                            {draft.timezone &&
                              !DIALNEXA_TIMEZONES.some((tz) => tz.value === draft.timezone) && (
                                <option value={draft.timezone}>{draft.timezone}</option>
                              )}
                          </select>
                        </div>
                      </div>
                    </StudioSettingTooltip>
                  </div>

                  {/* Welcome Message */}
                  <StudioSettingTooltip helpKey="welcome_message" side="right">
                    <div className="rounded-xl border border-border/70 bg-card/70 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="studio-first-message"
                          title="API field: welcome_message"
                          className="text-xs font-semibold text-foreground"
                        >
                          Welcome Message
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {(draft.first_message || "").length} chars
                          </span>
                          <button
                            type="button"
                            onClick={() => setPreviewVariables((p) => !p)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer",
                              previewVariables
                                ? "border-primary/40 bg-primary/15 text-primary"
                                : "border-border/70 bg-background text-muted-foreground hover:text-foreground",
                            )}
                          >
                            <Eye className="h-3 w-3" />
                            {previewVariables ? "Editing Mode" : "Preview Variables"}
                          </button>
                        </div>
                      </div>
                      {previewVariables ? (
                        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-foreground italic leading-relaxed">
                          {interpolatePreviewText(
                            draft.first_message || "No welcome message configured.",
                            draft.default_dynamic_variables || {},
                          )}
                        </div>
                      ) : (
                        <textarea
                          id="studio-first-message"
                          rows={2}
                          value={draft.first_message ?? ""}
                          onChange={(e) => setDraft({ ...draft, first_message: e.target.value })}
                          placeholder="Opening message spoken when the call connects. Supports {{variable}} syntax."
                          className="w-full rounded-lg border border-border bg-background p-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      )}
                    </div>
                  </StudioSettingTooltip>

                  {/* Main Prompt */}
                  <StudioSettingTooltip helpKey="prompt_text" side="right">
                    <div className="rounded-xl border border-border/70 bg-card/70 p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor="studio-system-prompt"
                            title="API field: prompt_text"
                            className="text-xs font-semibold text-foreground"
                          >
                            Prompt *
                          </label>
                          <span className="text-[10px] font-mono text-muted-foreground">
                            {(draft.prompt || "").trim().split(/\s+/).filter(Boolean).length} words
                            · ~{Math.ceil((draft.prompt || "").length / 4)} tokens
                          </span>
                        </div>
                        {selectedPresetLabel && (
                          <select
                            aria-label="Load starter prompt"
                            value=""
                            onChange={(e) => {
                              const tpl = DIALNEXA_TEMPLATES.find((t) => t.id === e.target.value);
                              if (!tpl) return;
                              setDraft({
                                ...draft,
                                prompt: tpl.prompt,
                                first_message: tpl.first_message,
                              });
                            }}
                            className="h-7 rounded border border-border bg-background px-2 text-[11px]"
                          >
                            <option value="">Switch preset script...</option>
                            {DIALNEXA_TEMPLATES.map((tpl) => (
                              <option key={tpl.id} value={tpl.id}>
                                {tpl.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandPrompt((p) => !p)}
                          className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        >
                          {expandPrompt ? (
                            <>
                              <Minimize2 className="h-3 w-3" />
                              Collapse prompt
                            </>
                          ) : (
                            <>
                              <Maximize2 className="h-3 w-3" />
                              Expand prompt
                            </>
                          )}
                        </button>
                      </div>

                      {/* Click-to-insert Dynamic Variable Chips */}
                      {!previewVariables && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-medium text-muted-foreground">
                            Insert variable:
                          </span>
                          {Array.from(
                            new Set([
                              ...DEFAULT_VARIABLE_SUGGESTIONS.map((v) => v.key),
                              ...Object.keys(draft.default_dynamic_variables || {}),
                            ]),
                          ).map((varKey) => (
                            <button
                              key={varKey}
                              type="button"
                              onClick={() => insertPromptVariable(varKey)}
                              className="rounded-md border border-border/70 bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:border-primary/40 hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer"
                            >
                              {`{{${varKey}}}`}
                            </button>
                          ))}
                        </div>
                      )}

                      {previewVariables ? (
                        <div className="min-h-[240px] rounded-lg border border-primary/20 bg-primary/5 p-3 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap">
                          {interpolatePreviewText(
                            draft.prompt || "No prompt configured yet.",
                            draft.default_dynamic_variables || {},
                          )}
                        </div>
                      ) : (
                        <textarea
                          ref={promptTextareaRef}
                          id="studio-system-prompt"
                          rows={expandPrompt ? 24 : 14}
                          value={draft.prompt ?? ""}
                          onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
                          placeholder="Enter main instructions for the agent. Supports {{variable}} syntax."
                          className="w-full rounded-lg border border-border bg-background p-3 font-mono text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      )}
                      {/* Prompt Health Bar */}
                      {(() => {
                        const estTokens =
                          draft.prompt_health?.prompt_tokens ??
                          Math.ceil((draft.prompt || "").length / 4);
                        const limitTokens = draft.prompt_health?.limit_tokens ?? 10891;
                        const ratio = Math.min(1, estTokens / Math.max(1, limitTokens));
                        const healthStatus =
                          draft.prompt_health?.status ??
                          (ratio > 1
                            ? "over_ceiling"
                            : ratio > 0.85
                              ? "red"
                              : ratio > 0.65
                                ? "yellow"
                                : "green");
                        return (
                          <div className="space-y-1 pt-1">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn(
                                  "h-full transition-all",
                                  healthStatus === "over_ceiling" || healthStatus === "red"
                                    ? "bg-rose-500"
                                    : healthStatus === "yellow"
                                      ? "bg-amber-500"
                                      : "bg-emerald-500",
                                )}
                                style={{ width: `${Math.max(2, Math.round(ratio * 100))}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-xs">
                              <span
                                className={cn(
                                  "font-medium",
                                  healthStatus === "over_ceiling" || healthStatus === "red"
                                    ? "text-rose-400"
                                    : healthStatus === "yellow"
                                      ? "text-amber-400"
                                      : "text-emerald-400",
                                )}
                              >
                                {healthStatus === "over_ceiling"
                                  ? "Over ceiling"
                                  : healthStatus === "red"
                                    ? "Near limit"
                                    : healthStatus === "yellow"
                                      ? "Moderate"
                                      : "Good"}{" "}
                                <span className="font-mono text-muted-foreground font-normal">
                                  ~{estTokens.toLocaleString()} / {limitTokens.toLocaleString()}{" "}
                                  tokens
                                </span>
                              </span>
                              {draft.prompt_health?.comment && (
                                <span className="text-muted-foreground truncate max-w-[260px]">
                                  {draft.prompt_health.comment}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </StudioSettingTooltip>

                  {/* Agent Metadata Strip */}
                  <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-border/70 bg-card/60 p-3.5">
                    <StudioSettingTooltip helpKey="version_title" side="top">
                      <div>
                        <label
                          htmlFor="studio-version-title"
                          title="API field: version_title"
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Version Title
                        </label>
                        <Input
                          id="studio-version-title"
                          maxLength={150}
                          value={draft.version_title ?? ""}
                          onChange={(e) => setDraft({ ...draft, version_title: e.target.value })}
                          placeholder="Version 0"
                          className="h-8 text-xs"
                        />
                      </div>
                    </StudioSettingTooltip>
                    <StudioSettingTooltip helpKey="description" side="top">
                      <div>
                        <label
                          htmlFor="studio-description"
                          title="API field: description"
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Description
                        </label>
                        <Input
                          id="studio-description"
                          value={draft.description ?? ""}
                          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                          placeholder="Agent description"
                          className="h-8 text-xs"
                        />
                      </div>
                    </StudioSettingTooltip>
                    <StudioSettingTooltip helpKey="timezone" side="top">
                      <div>
                        <label
                          htmlFor="studio-timezone"
                          title="API field: timezone"
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Timezone
                        </label>
                        <select
                          id="studio-timezone"
                          value={draft.timezone || "Asia/Kolkata"}
                          onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
                          className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {DIALNEXA_TIMEZONES.map((tz) => (
                            <option key={tz.value} value={tz.value}>
                              {tz.label}
                            </option>
                          ))}
                          {draft.timezone &&
                            !DIALNEXA_TIMEZONES.some((tz) => tz.value === draft.timezone) && (
                              <option value={draft.timezone}>{draft.timezone}</option>
                            )}
                        </select>
                      </div>
                    </StudioSettingTooltip>
                  </div>

                  {/* Collapsible API Advanced Prompt / Languages / Dynamic Variables */}
                  <div className="rounded-xl border border-border/70 bg-card/60 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedPrompt((p) => !p)}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-muted/30 cursor-pointer"
                    >
                      <span>
                        System Prompt{" "}
                        <span className="font-normal text-rose-400">
                          (Caution: This change may cause drastic changes in agent&apos;s
                          personality)
                        </span>
                      </span>
                      {showAdvancedPrompt ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                    </button>

                    {showAdvancedPrompt && (
                      <div className="border-t border-border/60 p-4 space-y-4">
                        <StudioSettingTooltip helpKey="system_prompt_text" side="right">
                          <div>
                            <label
                              htmlFor="studio-static-system-prompt"
                              title="API field: system_prompt_text"
                              className="mb-1 block text-xs font-medium text-muted-foreground"
                            >
                              Static System Prompt (static instructions only — no{" "}
                              <code>{"{{variables}}"}</code>)
                            </label>
                            <textarea
                              id="studio-static-system-prompt"
                              rows={4}
                              value={draft.system_prompt_text ?? ""}
                              onChange={(e) =>
                                setDraft({ ...draft, system_prompt_text: e.target.value })
                              }
                              placeholder="Leave blank to use DialNexa's default system prompt (populated from DialNexa after creation), or enter custom static instructions."
                              className="w-full rounded-md border border-border bg-background p-2 font-mono text-xs"
                            />
                          </div>
                        </StudioSettingTooltip>
                      </div>
                    )}
                  </div>
                </div>

                {/* RIGHT SIDEBAR: Global settings (Only OpenAPI-editable fields) */}
                <div className="lg:col-span-5 lg:overflow-y-auto bg-muted/15 p-4 pb-24 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-foreground">Global settings</h3>
                  </div>
                  {/* Settings Search Filter */}
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      type="search"
                      aria-label="Search studio settings"
                      placeholder="Search settings (LLM, voice, voicemail, KB, functions...)"
                      value={studioSearch}
                      onChange={(e) => setStudioSearch(e.target.value)}
                      className="h-8 pl-8 text-xs bg-background/80"
                    />
                  </div>

                  {/* 1. LLM Settings */}
                  {(!studioSearch.trim() ||
                    ACCORDION_SEARCH_KEYWORDS.llm.includes(studioSearch.trim().toLowerCase())) && (
                    <StudioAccordionCard
                      id="llm"
                      title="LLM Settings"
                      subtitle={
                        draft.pipeline_type === "Speech_To_Speech"
                          ? "Unified Speech-to-Speech model"
                          : draft.llm_auto
                            ? "Auto LLM"
                            : draft.llm_id || "Manual LLM"
                      }
                      badge={
                        draft.pipeline_type === "Speech_To_Speech"
                          ? "S2S"
                          : draft.llm_auto
                            ? "Auto"
                            : "Manual"
                      }
                      icon={<Brain className="h-3.5 w-3.5" />}
                      openSection={openAccordion}
                      forceOpen={Boolean(studioSearch.trim())}
                      onToggle={toggleSection}
                    >
                      {draft.pipeline_type === "Speech_To_Speech" && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                          Speech-to-Speech uses a unified voice model — Cascaded LLM options are
                          inactive.
                        </div>
                      )}

                      <StudioSwitch
                        label="Auto LLM"
                        apiField="llm_auto"
                        disabled={draft.pipeline_type === "Speech_To_Speech"}
                        checked={Boolean(draft.llm_auto)}
                        onChange={(checked) => setDraft({ ...draft, llm_auto: checked })}
                      />

                      <div className="grid gap-3 sm:grid-cols-2">
                        <StudioSettingTooltip helpKey="llm_id">
                          <div>
                            <label
                              htmlFor="studio-llm-id"
                              title="API field: llm_id"
                              className="mb-1 block text-xs text-muted-foreground"
                            >
                              Primary LLM
                            </label>
                            {llmOptions.length > 0 ? (
                              <select
                                id="studio-llm-id"
                                disabled={
                                  Boolean(draft.llm_auto) ||
                                  draft.pipeline_type === "Speech_To_Speech"
                                }
                                value={draft.llm_id || ""}
                                onChange={(e) => setDraft({ ...draft, llm_id: e.target.value })}
                                className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs disabled:opacity-50"
                              >
                                <option value="">Select LLM...</option>
                                {llmOptions.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <Input
                                id="studio-llm-id"
                                disabled={
                                  Boolean(draft.llm_auto) ||
                                  draft.pipeline_type === "Speech_To_Speech"
                                }
                                value={draft.llm_id ?? ""}
                                onChange={(e) => setDraft({ ...draft, llm_id: e.target.value })}
                                placeholder="llm_..."
                                className="h-8 text-xs font-mono"
                              />
                            )}
                          </div>
                        </StudioSettingTooltip>

                        <div>
                          <StudioSliderHeader
                            htmlFor="studio-llm-temp"
                            label="LLM Temperature"
                            apiField="llm_temperature"
                            value={draft.llm_temperature ?? 1}
                            defaultValue={1}
                            onReset={() => setDraft({ ...draft, llm_temperature: 1 })}
                          />
                          <input
                            id="studio-llm-temp"
                            type="range"
                            min={0}
                            max={2}
                            step={0.05}
                            disabled={draft.pipeline_type === "Speech_To_Speech"}
                            value={draft.llm_temperature ?? 1}
                            onChange={(e) =>
                              setDraft({ ...draft, llm_temperature: Number(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>

                        <StudioSettingTooltip helpKey="llm_fallback_model">
                          <div>
                            <label
                              htmlFor="studio-fallback-llm-model"
                              title="API field: llm_fallback_model"
                              className="mb-1 block text-xs text-muted-foreground"
                            >
                              Fallback LLM
                            </label>
                            {fallbackLlmOptions.length > 0 ? (
                              <select
                                id="studio-fallback-llm-model"
                                value={draft.llm_fallback_model || ""}
                                disabled={
                                  Boolean(draft.llm_auto) ||
                                  !draft.fallback_llm_enabled ||
                                  draft.pipeline_type === "Speech_To_Speech"
                                }
                                onChange={(e) =>
                                  setDraft({ ...draft, llm_fallback_model: e.target.value })
                                }
                                className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs disabled:opacity-50"
                              >
                                <option value="">Select fallback LLM...</option>
                                {fallbackLlmOptions.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <Input
                                id="studio-fallback-llm-model"
                                value={draft.llm_fallback_model ?? ""}
                                disabled={
                                  Boolean(draft.llm_auto) ||
                                  !draft.fallback_llm_enabled ||
                                  draft.pipeline_type === "Speech_To_Speech"
                                }
                                onChange={(e) =>
                                  setDraft({ ...draft, llm_fallback_model: e.target.value })
                                }
                                placeholder="llm_..."
                                className="h-8 text-xs font-mono"
                              />
                            )}
                          </div>
                        </StudioSettingTooltip>

                        <StudioSettingTooltip helpKey="llm_fallback_delay_ms">
                          <div>
                            <label
                              htmlFor="studio-fallback-delay"
                              title="API field: llm_fallback_delay_ms"
                              className="mb-1 block text-xs text-muted-foreground"
                            >
                              Fallback Delay (0–400 ms)
                            </label>
                            <Input
                              id="studio-fallback-delay"
                              type="number"
                              min={0}
                              max={400}
                              step={10}
                              disabled={
                                Boolean(draft.llm_auto) ||
                                !draft.fallback_llm_enabled ||
                                draft.pipeline_type === "Speech_To_Speech"
                              }
                              value={draft.llm_fallback_delay_ms ?? 200}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  llm_fallback_delay_ms: Math.max(
                                    0,
                                    Math.min(400, Number(e.target.value) || 0),
                                  ),
                                })
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                        </StudioSettingTooltip>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <StudioSwitch
                          label="Fallback LLM"
                          apiField="fallback_llm_enabled"
                          disabled={
                            Boolean(draft.llm_auto) || draft.pipeline_type === "Speech_To_Speech"
                          }
                          checked={Boolean(draft.fallback_llm_enabled)}
                          onChange={(checked) =>
                            setDraft({ ...draft, fallback_llm_enabled: checked })
                          }
                        />
                        <StudioSwitch
                          label="Predictive Preprocessing"
                          apiField="predictive_preprocessing_enabled"
                          checked={Boolean(draft.predictive_preprocessing_enabled)}
                          onChange={(checked) =>
                            setDraft({ ...draft, predictive_preprocessing_enabled: checked })
                          }
                        />
                      </div>
                    </StudioAccordionCard>
                  )}

                  {/* 2. Speech Settings */}
                  {(!studioSearch.trim() ||
                    ACCORDION_SEARCH_KEYWORDS.speech.includes(
                      studioSearch.trim().toLowerCase(),
                    )) && (
                    <StudioAccordionCard
                      id="speech"
                      title="Speech Settings"
                      subtitle={`${getVoiceDisplayLabel(draft.voice_id)} · ${(draft.voice_speed ?? 1).toFixed(2)}x`}
                      badge={draft.ambient_noise ? "Ambient On" : undefined}
                      icon={<Volume2 className="h-3.5 w-3.5" />}
                      openSection={openAccordion}
                      forceOpen={Boolean(studioSearch.trim())}
                      onToggle={toggleSection}
                    >
                      <StudioSettingTooltip helpKey="voice_id">
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label
                              htmlFor="studio-voice-id"
                              title="API field: voice_id"
                              className="block text-xs text-muted-foreground"
                            >
                              Voice
                            </label>
                            {availableVoiceAccents.length > 0 && (
                              <select
                                aria-label="Filter voices by accent"
                                value={voiceAccentFilter}
                                onChange={(e) => setVoiceAccentFilter(e.target.value)}
                                className="h-6 rounded border border-border bg-background px-1.5 text-[11px] text-foreground"
                              >
                                <option value="">All accents</option>
                                {availableVoiceAccents.map((accent) => (
                                  <option key={accent.value} value={accent.value}>
                                    {accent.label}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <select
                              id="studio-voice-id"
                              value={draft.voice_id || ""}
                              onChange={(e) => {
                                const vid = e.target.value;
                                const voiceKey = matchVoiceKeyFromId(vid);
                                setDraft({
                                  ...draft,
                                  voice_id: vid,
                                  voice: voiceKey || vid,
                                  voice_model_id: "",
                                });
                              }}
                              className="h-8 flex-1 rounded-md border border-border bg-background px-2 text-xs"
                            >
                              <option value="">
                                {voiceOptions.length > 0
                                  ? "Select voice..."
                                  : "No voices available"}
                              </option>
                              {voiceOptions.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.label}
                                </option>
                              ))}
                            </select>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-label={playingVoiceId ? "Stop voice preview" : "Preview voice"}
                              title={
                                getVoiceSampleAudioUrl(draft.voice_id)
                                  ? playingVoiceId
                                    ? "Stop voice preview"
                                    : "Preview voice"
                                  : "No audio preview available for this voice"
                              }
                              disabled={!getVoiceSampleAudioUrl(draft.voice_id)}
                              onClick={() => playVoiceSample(draft.voice_id)}
                              className="h-8 w-8 p-0 shrink-0"
                            >
                              {playingVoiceId ? (
                                <Square className="h-3.5 w-3.5" />
                              ) : (
                                <Play className="h-3.5 w-3.5" />
                              )}
                            </Button>
                          </div>
                          {selectedVoiceDetail && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                              {selectedVoiceDetail.unavailable ? (
                                <Badge variant="destructive" className="text-[10px]">
                                  Voice not found or unavailable in workspace
                                </Badge>
                              ) : (
                                <>
                                  {selectedVoiceDetail.provider && (
                                    <Badge variant="secondary" className="text-[10px]">
                                      {selectedVoiceDetail.provider}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.gender && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {selectedVoiceDetail.gender}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.accent && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {selectedVoiceDetail.accent}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.supported_languages &&
                                    selectedVoiceDetail.supported_languages.length > 0 &&
                                    draft.language_id &&
                                    !selectedVoiceDetail.supported_languages.some(
                                      (l) => l.id === draft.language_id,
                                    ) && (
                                      <Badge variant="destructive" className="text-[10px]">
                                        Voice does not support selected primary language
                                      </Badge>
                                    )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </StudioSettingTooltip>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="studio-voice-id-raw"
                            title="API field: voice_id"
                            className="mb-1 block text-xs text-muted-foreground"
                          >
                            Voice ID Override
                          </label>
                          <Input
                            id="studio-voice-id-raw"
                            value={draft.voice_id ?? ""}
                            onChange={(e) => setDraft({ ...draft, voice_id: e.target.value })}
                            className="h-8 text-xs font-mono"
                          />
                        </div>
                        <StudioSettingTooltip helpKey="voice_model_id">
                          <div>
                            <label
                              htmlFor="studio-voice-model-id"
                              title="API field: voice_model_id"
                              className="mb-1 block text-xs text-muted-foreground"
                            >
                              Voice Model ID
                            </label>
                            <Input
                              id="studio-voice-model-id"
                              value={draft.voice_model_id ?? ""}
                              onChange={(e) =>
                                setDraft({ ...draft, voice_model_id: e.target.value })
                              }
                              placeholder="Auto recommended"
                              className="h-8 text-xs font-mono"
                            />
                          </div>
                        </StudioSettingTooltip>
                      </div>

                      {/* Primary & Secondary Languages */}
                      <div className="space-y-2 rounded-lg border border-border/50 bg-muted/20 p-2.5">
                        <StudioSettingTooltip helpKey="language_id" side="top">
                          <div>
                            <label
                              htmlFor="studio-primary-language"
                              title="API field: language_id"
                              className="mb-1 block text-xs font-medium text-muted-foreground"
                            >
                              Primary Language
                            </label>
                            <select
                              id="studio-primary-language"
                              aria-label="Primary Language"
                              value={draft.language_id || ""}
                              onChange={(e) => setDraft({ ...draft, language_id: e.target.value })}
                              className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
                            >
                              <option value="">Auto (from voice)</option>
                              {languageOptions.map((lang) => (
                                <option key={lang.id} value={lang.id}>
                                  {lang.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </StudioSettingTooltip>

                        <span
                          title="API field: secondary_language_ids"
                          className="block text-xs font-medium text-muted-foreground"
                        >
                          Secondary Languages (up to 3)
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(draft.secondary_language_ids || []).map((lid) => (
                            <Badge key={lid} variant="secondary" className="gap-1 text-xs">
                              <span>{languageOptions.find((l) => l.id === lid)?.label || lid}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    secondary_language_ids: (
                                      draft.secondary_language_ids || []
                                    ).filter((id) => id !== lid),
                                  })
                                }
                                className="ml-1 text-rose-400"
                                aria-label={`Remove secondary language ${lid}`}
                              >
                                ×
                              </button>
                            </Badge>
                          ))}
                          {(draft.secondary_language_ids || []).length < 3 && (
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label="Add secondary language"
                                value={secondaryLangInput}
                                onChange={(e) => setSecondaryLangInput(e.target.value)}
                                className="h-8 rounded-md border border-border bg-background px-2 text-xs"
                              >
                                <option value="">Choose language...</option>
                                {secondaryLanguageOptions.map((l) => (
                                  <option key={l.id} value={l.id}>
                                    {l.label}
                                  </option>
                                ))}
                              </select>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!secondaryLangInput}
                                onClick={() => {
                                  if (
                                    secondaryLangInput &&
                                    !(draft.secondary_language_ids || []).includes(
                                      secondaryLangInput,
                                    )
                                  ) {
                                    setDraft({
                                      ...draft,
                                      secondary_language_ids: [
                                        ...(draft.secondary_language_ids || []),
                                        secondaryLangInput,
                                      ].slice(0, 3),
                                    });
                                    setSecondaryLangInput("");
                                  }
                                }}
                              >
                                Add
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <StudioSliderHeader
                            htmlFor="studio-voice-speed"
                            label="Voice Speed"
                            apiField="voice_speed"
                            value={draft.voice_speed ?? 1.0}
                            defaultValue={1.0}
                            unit="x"
                            onReset={() => setDraft({ ...draft, voice_speed: 1.0 })}
                          />
                          <input
                            id="studio-voice-speed"
                            type="range"
                            min={0.25}
                            max={4.0}
                            step={0.05}
                            value={draft.voice_speed ?? 1.0}
                            onChange={(e) =>
                              setDraft({ ...draft, voice_speed: Number(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <StudioSliderHeader
                            htmlFor="studio-voice-temp"
                            label="Voice Temperature"
                            apiField="voice_temperature"
                            value={draft.voice_temperature ?? 0.65}
                            defaultValue={0.65}
                            onReset={() => setDraft({ ...draft, voice_temperature: 0.65 })}
                          />
                          <input
                            id="studio-voice-temp"
                            type="range"
                            min={0}
                            max={2}
                            step={0.05}
                            value={draft.voice_temperature ?? 0.65}
                            onChange={(e) =>
                              setDraft({ ...draft, voice_temperature: Number(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <StudioSliderHeader
                            htmlFor="studio-voice-pitch"
                            label="Voice Pitch"
                            apiField="voice_pitch"
                            value={draft.voice_pitch ?? 0}
                            defaultValue={0}
                            onReset={() => setDraft({ ...draft, voice_pitch: 0 })}
                          />
                          <input
                            id="studio-voice-pitch"
                            type="range"
                            min={-20}
                            max={20}
                            step={1}
                            value={draft.voice_pitch ?? 0}
                            onChange={(e) =>
                              setDraft({ ...draft, voice_pitch: Number(e.target.value) })
                            }
                            className="w-full"
                          />
                        </div>
                        <StudioSettingTooltip helpKey="speech_to_speech_english_accent">
                          <div>
                            <label
                              htmlFor="studio-s2s-accent"
                              title="API field: speech_to_speech_english_accent"
                              className="mb-1 block text-xs text-muted-foreground"
                            >
                              S2S English Accent
                            </label>
                            <select
                              id="studio-s2s-accent"
                              disabled={draft.pipeline_type !== "Speech_To_Speech"}
                              value={draft.speech_to_speech_english_accent || "indian"}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  speech_to_speech_english_accent: e.target.value as
                                    | "indian"
                                    | "british"
                                    | "american",
                                })
                              }
                              className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs disabled:opacity-50"
                            >
                              <option value="indian">Indian</option>
                              <option value="british">British</option>
                              <option value="american">American</option>
                            </select>
                            {draft.pipeline_type !== "Speech_To_Speech" && (
                              <span className="mt-0.5 block text-[10px] text-muted-foreground">
                                Applies only in Speech-to-Speech mode
                              </span>
                            )}
                          </div>
                        </StudioSettingTooltip>
                      </div>
                      {/* TURN-TAKING */}
                      <div className="space-y-3 border-t border-border/50 pt-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Turn-Taking
                        </span>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="studio-interruption"
                              title="API field: interruption_sensitivity"
                              className="text-xs font-medium text-foreground"
                            >
                              Interruption Sensitivity
                            </label>
                            <Input
                              id="studio-interruption"
                              type="number"
                              min={0}
                              max={1}
                              step={0.05}
                              value={draft.interruption_sensitivity ?? 0.6}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  interruption_sensitivity: Math.max(
                                    0,
                                    Math.min(1, Number(e.target.value) || 0),
                                  ),
                                })
                              }
                              className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                            />
                          </div>
                          <input
                            aria-label="Interruption Sensitivity slider"
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={draft.interruption_sensitivity ?? 0.6}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                interruption_sensitivity: Number(e.target.value),
                              })
                            }
                            className="w-full accent-primary"
                          />
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>0</span>
                            <span>1</span>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="studio-eagerness"
                              title="API field: response_eagerness"
                              className="text-xs font-medium text-foreground"
                            >
                              Response Eagerness
                            </label>
                            <Input
                              id="studio-eagerness"
                              type="number"
                              min={0}
                              max={1}
                              step={0.05}
                              value={draft.response_eagerness ?? 0.5}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  response_eagerness: Math.max(
                                    0,
                                    Math.min(1, Number(e.target.value) || 0),
                                  ),
                                })
                              }
                              className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                            />
                          </div>
                          <input
                            aria-label="Response Eagerness slider"
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={draft.response_eagerness ?? 0.5}
                            onChange={(e) =>
                              setDraft({ ...draft, response_eagerness: Number(e.target.value) })
                            }
                            className="w-full accent-primary"
                          />
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Patient (0)</span>
                            <span>Eager (1)</span>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="studio-thinking-fillers"
                              title="API field: backchannel_frequency"
                              className="text-xs font-medium text-foreground"
                            >
                              Thinking Fillers
                            </label>
                            <Input
                              id="studio-thinking-fillers"
                              type="number"
                              min={0.1}
                              max={1}
                              step={0.05}
                              value={draft.backchannel_frequency ?? 0.8}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  backchanneling: true,
                                  backchannel_frequency: Math.max(
                                    0.1,
                                    Math.min(1, Number(e.target.value) || 0.1),
                                  ),
                                })
                              }
                              className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                            />
                          </div>
                          <input
                            aria-label="Thinking Fillers slider"
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={Math.max(0.1, draft.backchannel_frequency ?? 0.8)}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                backchanneling: true,
                                backchannel_frequency: Number(e.target.value),
                              })
                            }
                            className="w-full accent-primary"
                          />
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Rarely (0.1)</span>
                            <span>Often (1)</span>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="studio-backchannel-freq"
                              title="API field: listening_backchannel_frequency"
                              className="text-xs font-medium text-foreground"
                            >
                              Listening Sounds
                            </label>
                            <Input
                              id="studio-backchannel-freq"
                              type="number"
                              min={0.1}
                              max={1}
                              step={0.05}
                              value={draft.listening_backchannel_frequency ?? 0.8}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  listening_backchannel: true,
                                  listening_backchannel_frequency: Math.max(
                                    0.1,
                                    Math.min(1, Number(e.target.value) || 0.1),
                                  ),
                                })
                              }
                              className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                            />
                          </div>
                          <input
                            aria-label="Listening Sounds slider"
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={Math.max(0.1, draft.listening_backchannel_frequency ?? 0.8)}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                listening_backchannel: true,
                                listening_backchannel_frequency: Number(e.target.value),
                              })
                            }
                            className="w-full accent-primary"
                          />
                          <div className="flex justify-between text-[10px] text-muted-foreground">
                            <span>Rarely (0.1)</span>
                            <span>Often (1)</span>
                          </div>
                        </div>
                      </div>

                      {/* HEARING THE CALLER */}
                      <div className="space-y-3 border-t border-border/50 pt-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Hearing the Caller
                        </span>

                        <StudioSwitch
                          label="Denoising"
                          apiField="denoising_mode"
                          checked={draft.denoising_mode !== "remove_noise_and_speech"}
                          onChange={(checked) =>
                            setDraft({
                              ...draft,
                              denoising_mode: checked ? "remove_noise" : "remove_noise_and_speech",
                            })
                          }
                        />

                        {draft.denoising_mode !== "remove_noise_and_speech" && (
                          <div className="ml-1 border-l-2 border-border/70 pl-3 space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <label
                                htmlFor="studio-denoise-strength"
                                title="API field: denoise_strength"
                                className="font-medium text-foreground"
                              >
                                Strength
                              </label>
                              <span className="font-mono text-xs text-foreground">
                                {draft.denoise_strength ?? 1}
                              </span>
                            </div>
                            <input
                              id="studio-denoise-strength"
                              type="range"
                              min={0}
                              max={4}
                              step={1}
                              value={draft.denoise_strength ?? 1}
                              onChange={(e) =>
                                setDraft({ ...draft, denoise_strength: Number(e.target.value) })
                              }
                              className="w-full accent-primary"
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>Light</span>
                              <span>Max</span>
                            </div>
                          </div>
                        )}

                        <StudioSwitch
                          label="Boost Dynamic Variables"
                          apiField="boost_dynamic_variables"
                          checked={draft.boost_dynamic_variables !== false}
                          onChange={(checked) =>
                            setDraft({ ...draft, boost_dynamic_variables: checked })
                          }
                        />
                      </div>

                      {/* AGENT VOICE */}
                      <div className="space-y-2.5 border-t border-border/50 pt-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Agent Voice
                        </span>
                        <div className="flex items-center justify-between rounded-md px-1 py-0.5 text-xs">
                          <span className="font-medium text-foreground">Audio Cache</span>
                          <Badge variant="outline" className="text-[10px]">
                            {draft.audio_cache_enabled === false ? "Off" : "On"}
                          </Badge>
                        </div>
                        <StudioSwitch
                          label="Emotion Tags"
                          apiField="emotion_tags_enabled"
                          checked={Boolean(draft.emotion_tags_enabled)}
                          onChange={(checked) =>
                            setDraft({ ...draft, emotion_tags_enabled: checked })
                          }
                        />
                      </div>

                      {/* CALLER DETAILS */}
                      <div className="space-y-2.5 border-t border-border/50 pt-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Caller Details
                        </span>
                        <StudioSwitch
                          label="Capture Email Live"
                          apiField="email_capture"
                          checked={Boolean(draft.email_capture)}
                          onChange={(checked) => setDraft({ ...draft, email_capture: checked })}
                        />
                        <StudioSwitch
                          label="Capture Phone Live"
                          apiField="phone_capture"
                          checked={Boolean(draft.phone_capture)}
                          onChange={(checked) => setDraft({ ...draft, phone_capture: checked })}
                        />
                      </div>
                    </StudioAccordionCard>
                  )}

                  {/* 3. Transcription Settings */}
                  {(!studioSearch.trim() ||
                    ACCORDION_SEARCH_KEYWORDS.transcription.includes(
                      studioSearch.trim().toLowerCase(),
                    )) && (
                    <StudioAccordionCard
                      id="transcription"
                      title="Transcription Settings"
                      subtitle={
                        draft.pipeline_type === "Speech_To_Speech"
                          ? "Built-in Speech-to-Speech listening"
                          : draft.transcriber_auto
                            ? "Auto Transcriber"
                            : draft.transcriber_id || "Manual STT"
                      }
                      badge={
                        draft.pipeline_type === "Speech_To_Speech"
                          ? "S2S"
                          : draft.transcriber_auto
                            ? "Auto"
                            : "Manual"
                      }
                      icon={<Mic className="h-3.5 w-3.5" />}
                      openSection={openAccordion}
                      forceOpen={Boolean(studioSearch.trim())}
                      onToggle={toggleSection}
                    >
                      {draft.pipeline_type === "Speech_To_Speech" && (
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                          Speech-to-Speech handles audio directly — Cascaded STT options do not
                          apply.
                        </div>
                      )}

                      <StudioSwitch
                        label="Auto Transcriber"
                        apiField="transcriber_auto"
                        disabled={draft.pipeline_type === "Speech_To_Speech"}
                        checked={Boolean(draft.transcriber_auto)}
                        onChange={(checked) => setDraft({ ...draft, transcriber_auto: checked })}
                      />

                      <div className="grid gap-3 sm:grid-cols-2">
                        <StudioSettingTooltip helpKey="transcriber_id">
                          <div>
                            <label
                              htmlFor="studio-transcriber"
                              title="API field: transcriber_id"
                              className="mb-1 block text-xs text-muted-foreground"
                            >
                              Primary Transcriber
                            </label>
                            <select
                              id="studio-transcriber"
                              disabled={
                                Boolean(draft.transcriber_auto) ||
                                draft.pipeline_type === "Speech_To_Speech"
                              }
                              value={draft.transcriber_id || ""}
                              onChange={(e) =>
                                setDraft({ ...draft, transcriber_id: e.target.value })
                              }
                              className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs disabled:opacity-50"
                            >
                              <option value="">Select transcriber...</option>
                              {transcriberOptions.map((trs) => (
                                <option key={trs.id} value={trs.id}>
                                  {trs.label}
                                </option>
                              ))}
                            </select>
                            {transcriberLanguageMismatch && (
                              <p className="mt-1 text-xs text-amber-400">
                                Selected transcriber may not support all configured languages.
                              </p>
                            )}
                          </div>
                        </StudioSettingTooltip>
                        <StudioSettingTooltip helpKey="stt_fallback_transcriber_id">
                          <div>
                            <label
                              htmlFor="studio-fallback-transcriber"
                              title="API field: stt_fallback_transcriber_id"
                              className="mb-1 block text-xs text-muted-foreground"
                            >
                              Fallback STT
                            </label>
                            <select
                              id="studio-fallback-transcriber"
                              value={draft.stt_fallback_transcriber_id || ""}
                              disabled={
                                Boolean(draft.transcriber_auto) ||
                                !draft.fallback_stt_enabled ||
                                draft.pipeline_type === "Speech_To_Speech"
                              }
                              onChange={(e) =>
                                setDraft({ ...draft, stt_fallback_transcriber_id: e.target.value })
                              }
                              className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs disabled:opacity-50"
                            >
                              <option value="">Select fallback transcriber...</option>
                              {fallbackTranscriberOptions.map((trs) => (
                                <option key={trs.id} value={trs.id}>
                                  {trs.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </StudioSettingTooltip>
                        <StudioSettingTooltip helpKey="stt_fallback_wait_ms">
                          <div>
                            <label
                              htmlFor="studio-stt-wait-ms"
                              title="API field: stt_fallback_wait_ms"
                              className="mb-1 block text-xs text-muted-foreground"
                            >
                              Fallback Wait (0–400 ms)
                            </label>
                            <Input
                              id="studio-stt-wait-ms"
                              type="number"
                              min={0}
                              max={400}
                              step={10}
                              disabled={
                                Boolean(draft.transcriber_auto) ||
                                !draft.fallback_stt_enabled ||
                                draft.pipeline_type === "Speech_To_Speech"
                              }
                              value={draft.stt_fallback_wait_ms ?? 200}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  stt_fallback_wait_ms: Math.max(
                                    0,
                                    Math.min(400, Number(e.target.value) || 0),
                                  ),
                                })
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                        </StudioSettingTooltip>
                      </div>

                      <StudioSettingTooltip helpKey="boosted_keywords">
                        <div>
                          <label
                            htmlFor="studio-boosted-keywords"
                            title="API field: boosted_keywords"
                            className="mb-1 block text-xs text-muted-foreground"
                          >
                            Boosted Keywords (letters, numbers &amp; spaces only, comma-separated)
                          </label>
                          <textarea
                            id="studio-boosted-keywords"
                            rows={2}
                            maxLength={2000}
                            value={draft.boosted_keywords ?? ""}
                            onChange={(e) =>
                              setDraft({ ...draft, boosted_keywords: e.target.value })
                            }
                            className="w-full rounded-md border border-border bg-background p-2 text-xs"
                          />
                          {Boolean(
                            draft.boosted_keywords &&
                              /[^a-zA-Z0-9,\s]/.test(draft.boosted_keywords),
                          ) && (
                            <p className="mt-1 text-[10px] text-amber-400">
                              Only letters, numbers, and spaces are supported — punctuation (like
                              &ldquo;.&rdquo; or &ldquo;/&rdquo;) will be stripped automatically on
                              save.
                            </p>
                          )}
                          {selectedVoiceDetail && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                              {selectedVoiceDetail.unavailable ? (
                                <Badge variant="destructive" className="text-[10px]">
                                  Voice not found or unavailable in workspace
                                </Badge>
                              ) : (
                                <>
                                  {selectedVoiceDetail.provider && (
                                    <Badge variant="secondary" className="text-[10px]">
                                      {selectedVoiceDetail.provider}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.gender && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {selectedVoiceDetail.gender}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.accent && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {selectedVoiceDetail.accent}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.supported_languages &&
                                    selectedVoiceDetail.supported_languages.length > 0 &&
                                    draft.language_id &&
                                    !selectedVoiceDetail.supported_languages.some(
                                      (l) => l.id === draft.language_id,
                                    ) && (
                                      <Badge variant="destructive" className="text-[10px]">
                                        Voice does not support selected primary language
                                      </Badge>
                                    )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </StudioSettingTooltip>

                      <div className="grid gap-2 sm:grid-cols-2">
                        <StudioSwitch
                          label="Fallback STT"
                          apiField="fallback_stt_enabled"
                          disabled={
                            Boolean(draft.transcriber_auto) ||
                            draft.pipeline_type === "Speech_To_Speech"
                          }
                          checked={Boolean(draft.fallback_stt_enabled)}
                          onChange={(checked) =>
                            setDraft({ ...draft, fallback_stt_enabled: checked })
                          }
                        />
                        <StudioSwitch
                          label="Boost Dynamic Variables"
                          apiField="boost_dynamic_variables"
                          checked={Boolean(draft.boost_dynamic_variables)}
                          onChange={(checked) =>
                            setDraft({ ...draft, boost_dynamic_variables: checked })
                          }
                        />
                      </div>
                    </StudioAccordionCard>
                  )}

                  {/* 4. Call Settings */}
                  {(!studioSearch.trim() ||
                    ACCORDION_SEARCH_KEYWORDS.call.includes(studioSearch.trim().toLowerCase())) && (
                    <StudioAccordionCard
                      id="call"
                      title="Call Settings"
                      subtitle={`${draft.max_duration_seconds ?? 600}s max · ${draft.ring_duration_sec ?? 30}s ring`}
                      badge={draft.outbound_from_number || undefined}
                      icon={<PhoneCall className="h-3.5 w-3.5" />}
                      openSection={openAccordion}
                      forceOpen={Boolean(studioSearch.trim())}
                      onToggle={toggleSection}
                    >
                      {/* CALL SCREENING */}
                      <div className="space-y-2.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Call Screening
                        </span>
                        <StudioSwitch
                          label="Voicemail Detection"
                          apiField="voicemail_detection"
                          checked={Boolean(draft.voicemail_detection)}
                          onChange={(checked) =>
                            setDraft({ ...draft, voicemail_detection: checked })
                          }
                        />

                        {draft.voicemail_detection && (
                          <StudioSettingTooltip helpKey="hangup_on_voicemail">
                            <div
                              role="radiogroup"
                              aria-label="Voicemail action"
                              className="ml-1 space-y-2 border-l-2 border-border/70 pl-3"
                            >
                              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                                <input
                                  type="radio"
                                  name="voicemail-action"
                                  checked={Boolean(draft.hangup_on_voicemail)}
                                  onChange={() => setDraft({ ...draft, hangup_on_voicemail: true })}
                                  className="h-3.5 w-3.5 accent-primary"
                                />
                                <span>Hang up if reaching voicemail</span>
                              </label>
                              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                                <input
                                  type="radio"
                                  name="voicemail-action"
                                  checked={!draft.hangup_on_voicemail}
                                  onChange={() =>
                                    setDraft({ ...draft, hangup_on_voicemail: false })
                                  }
                                  className="h-3.5 w-3.5 accent-primary"
                                />
                                <span>Leave a message if reaching voicemail</span>
                              </label>
                            </div>
                          </StudioSettingTooltip>
                        )}

                        {draft.voicemail_detection && !draft.hangup_on_voicemail && (
                          <StudioSettingTooltip helpKey="voicemail_message">
                            <div className="ml-1 pl-3">
                              <label
                                htmlFor="studio-voicemail-msg"
                                title="API field: voicemail_message"
                                className="mb-1 block text-xs text-muted-foreground"
                              >
                                Voicemail Message
                              </label>
                              <Input
                                id="studio-voicemail-msg"
                                value={draft.voicemail_message ?? ""}
                                onChange={(e) =>
                                  setDraft({ ...draft, voicemail_message: e.target.value })
                                }
                                placeholder="Enter message to leave on voicemail..."
                                className="h-8 text-xs"
                              />
                            </div>
                          </StudioSettingTooltip>
                        )}
                      </div>

                      {/* SILENCE & HOLD */}
                      <div className="space-y-3 border-t border-border/50 pt-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Silence &amp; Hold
                        </span>

                        <StudioSettingTooltip helpKey="reminder_message_interval">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="studio-reminder-interval"
                                title="API field: reminder_message_interval"
                                className="text-xs font-medium text-foreground"
                              >
                                Reminder Interval
                              </label>
                              <div className="flex items-center gap-1.5">
                                <Input
                                  id="studio-reminder-interval"
                                  type="number"
                                  min={3}
                                  max={25}
                                  value={draft.reminder_message_interval ?? 9}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      reminder_message_interval: Math.max(
                                        3,
                                        Math.min(25, Number(e.target.value) || 3),
                                      ),
                                    })
                                  }
                                  className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                                />
                                <span className="text-[11px] text-muted-foreground w-6">sec</span>
                              </div>
                            </div>
                            <input
                              aria-label="Reminder Interval slider"
                              type="range"
                              min={3}
                              max={25}
                              step={1}
                              value={Math.max(
                                3,
                                Math.min(25, draft.reminder_message_interval ?? 9),
                              )}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  reminder_message_interval: Number(e.target.value),
                                })
                              }
                              className="w-full accent-primary"
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>3</span>
                              <span>25</span>
                            </div>
                          </div>
                        </StudioSettingTooltip>

                        <StudioSettingTooltip helpKey="reminder_message_content">
                          <div className="ml-1 border-l-2 border-border/70 pl-3 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="studio-reminder-content"
                                title="API field: reminder_message_content"
                                className="text-xs font-medium text-foreground"
                              >
                                Reminder Message
                              </label>
                              <span className="text-[10px] text-muted-foreground">
                                {(draft.reminder_message_content ?? "").length}/40
                              </span>
                            </div>
                            <Input
                              id="studio-reminder-content"
                              maxLength={40}
                              value={draft.reminder_message_content ?? ""}
                              placeholder="Hello...? Can you hear me?"
                              onChange={(e) =>
                                setDraft({ ...draft, reminder_message_content: e.target.value })
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                        </StudioSettingTooltip>

                        <StudioSettingTooltip helpKey="end_call_on_silence_sec">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="studio-silence-hangup"
                                title="API field: end_call_on_silence_sec"
                                className="text-xs font-medium text-foreground"
                              >
                                End Call on Silence
                              </label>
                              <div className="flex items-center gap-1.5">
                                <Input
                                  id="studio-silence-hangup"
                                  type="number"
                                  min={15}
                                  max={30}
                                  value={draft.end_call_on_silence_sec ?? 20}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      end_call_on_silence_sec: Math.max(
                                        15,
                                        Math.min(30, Number(e.target.value) || 20),
                                      ),
                                    })
                                  }
                                  className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                                />
                                <span className="text-[11px] text-muted-foreground w-6">sec</span>
                              </div>
                            </div>
                            <input
                              aria-label="End Call on Silence slider"
                              type="range"
                              min={15}
                              max={30}
                              step={1}
                              value={draft.end_call_on_silence_sec ?? 20}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  end_call_on_silence_sec: Number(e.target.value),
                                })
                              }
                              className="w-full accent-primary"
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>15</span>
                              <span>30</span>
                            </div>
                          </div>
                        </StudioSettingTooltip>

                        <StudioSettingTooltip helpKey="end_call_on_hold_sec">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="studio-hold-hangup"
                                title="API field: end_call_on_hold_sec"
                                className="text-xs font-medium text-foreground"
                              >
                                End Call on Hold
                              </label>
                              <div className="flex items-center gap-1.5">
                                <Input
                                  id="studio-hold-hangup"
                                  type="number"
                                  min={10}
                                  max={60}
                                  value={draft.end_call_on_hold_sec ?? 20}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      end_call_on_hold_sec: Math.max(
                                        10,
                                        Math.min(60, Number(e.target.value) || 20),
                                      ),
                                    })
                                  }
                                  className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                                />
                                <span className="text-[11px] text-muted-foreground w-6">sec</span>
                              </div>
                            </div>
                            <input
                              aria-label="End Call on Hold slider"
                              type="range"
                              min={10}
                              max={60}
                              step={1}
                              value={draft.end_call_on_hold_sec ?? 20}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  end_call_on_hold_sec: Number(e.target.value),
                                })
                              }
                              className="w-full accent-primary"
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>10</span>
                              <span>60</span>
                            </div>
                          </div>
                        </StudioSettingTooltip>
                      </div>

                      {/* CALL LIMITS */}
                      <div className="space-y-3 border-t border-border/50 pt-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Call Limits
                        </span>

                        <StudioSettingTooltip helpKey="max_call_duration_sec">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="studio-max-duration"
                                title="API field: max_call_duration_sec"
                                className="text-xs font-medium text-foreground"
                              >
                                Max Call Duration
                              </label>
                              <div className="flex items-center gap-1.5">
                                <Input
                                  id="studio-max-duration"
                                  type="number"
                                  min={1}
                                  max={90}
                                  value={Math.max(
                                    1,
                                    Math.min(
                                      90,
                                      Math.round((draft.max_duration_seconds ?? 480) / 60),
                                    ),
                                  )}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      max_duration_seconds:
                                        Math.max(1, Math.min(90, Number(e.target.value) || 1)) * 60,
                                    })
                                  }
                                  className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                                />
                                <span className="text-[11px] text-muted-foreground w-6">min</span>
                              </div>
                            </div>
                            <input
                              aria-label="Max Call Duration slider"
                              type="range"
                              min={1}
                              max={90}
                              step={1}
                              value={Math.max(
                                1,
                                Math.min(90, Math.round((draft.max_duration_seconds ?? 480) / 60)),
                              )}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  max_duration_seconds: Number(e.target.value) * 60,
                                })
                              }
                              className="w-full accent-primary"
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>1</span>
                              <span>90</span>
                            </div>
                          </div>
                        </StudioSettingTooltip>

                        <StudioSettingTooltip helpKey="ring_duration_sec">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="studio-ring-duration"
                                title="API field: ring_duration_sec"
                                className="text-xs font-medium text-foreground"
                              >
                                Ring Timeout
                              </label>
                              <div className="flex items-center gap-1.5">
                                <Input
                                  id="studio-ring-duration"
                                  type="number"
                                  min={10}
                                  max={30}
                                  value={draft.ring_duration_sec ?? 30}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      ring_duration_sec: Math.max(
                                        10,
                                        Math.min(30, Number(e.target.value) || 30),
                                      ),
                                    })
                                  }
                                  className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                                />
                                <span className="text-[11px] text-muted-foreground w-6">sec</span>
                              </div>
                            </div>
                            <input
                              aria-label="Ring Timeout slider"
                              type="range"
                              min={10}
                              max={30}
                              step={1}
                              value={draft.ring_duration_sec ?? 30}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  ring_duration_sec: Number(e.target.value),
                                })
                              }
                              className="w-full accent-primary"
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>10</span>
                              <span>30</span>
                            </div>
                          </div>
                        </StudioSettingTooltip>
                      </div>

                      {/* BACKGROUND SOUND */}
                      <div className="space-y-2.5 border-t border-border/50 pt-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Background Sound
                        </span>

                        <StudioSwitch
                          label="Ambient Noise"
                          apiField="ambient_noise"
                          checked={Boolean(draft.ambient_noise)}
                          onChange={(checked) => setDraft({ ...draft, ambient_noise: checked })}
                        />

                        {draft.ambient_noise && (
                          <div className="ml-1 space-y-3 border-l-2 border-border/70 pl-3">
                            <StudioSettingTooltip helpKey="background_sound">
                              <div>
                                <select
                                  id="studio-background-sound"
                                  aria-label="Background Sound"
                                  title="API field: background_sound"
                                  value={draft.background_sound ?? "coffee-shop"}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      background_sound: e.target.value as
                                        | "coffee-shop"
                                        | "office"
                                        | "crowded-room"
                                        | "contact-center",
                                    })
                                  }
                                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                                >
                                  <option value="coffee-shop">Coffee Shop (Default)</option>
                                  <option value="office">Office</option>
                                  <option value="crowded-room">Crowded Room</option>
                                  <option value="contact-center">Contact Center</option>
                                </select>
                              </div>
                            </StudioSettingTooltip>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor="studio-background-volume"
                                  title="API field: background_sound_volume"
                                  className="text-xs font-medium text-foreground"
                                >
                                  Ambient Noise Volume
                                </label>
                                <Input
                                  id="studio-background-volume"
                                  type="number"
                                  min={0}
                                  max={1}
                                  step={0.05}
                                  value={draft.background_sound_volume ?? 0.6}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      background_sound_volume: Math.max(
                                        0,
                                        Math.min(1, Number(e.target.value) || 0),
                                      ),
                                    })
                                  }
                                  className="h-7 w-20 px-2 text-center text-xs tabular-nums"
                                />
                              </div>
                              <input
                                aria-label="Ambient Noise Volume slider"
                                type="range"
                                min={0}
                                max={1}
                                step={0.05}
                                value={draft.background_sound_volume ?? 0.6}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    background_sound_volume: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-primary"
                              />
                              <div className="flex justify-between text-[10px] text-muted-foreground">
                                <span>0</span>
                                <span>1</span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </StudioAccordionCard>
                  )}

                  {/* 5. Knowledge Base & Memory */}
                  {(!studioSearch.trim() ||
                    ACCORDION_SEARCH_KEYWORDS.knowledge.includes(
                      studioSearch.trim().toLowerCase(),
                    )) && (
                    <StudioAccordionCard
                      id="knowledge"
                      title="Knowledge Base & Memory"
                      subtitle={`${(draft.knowledge_base_ids || []).length} KB(s) · Memory ${draft.lead_memory_enabled ? "On" : "Off"}`}
                      badge={
                        (draft.knowledge_base_ids || []).length > 0
                          ? `${(draft.knowledge_base_ids || []).length} KB`
                          : undefined
                      }
                      icon={<Database className="h-3.5 w-3.5" />}
                      openSection={openAccordion}
                      forceOpen={Boolean(studioSearch.trim())}
                      onToggle={toggleSection}
                    >
                      {/* KNOWLEDGE BASES */}
                      <div className="space-y-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Knowledge Bases
                        </span>

                        <div className="relative">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-haspopup="menu"
                            aria-expanded={showAddKbMenu}
                            onClick={() => setShowAddKbMenu((prev) => !prev)}
                            className="h-8 rounded-full px-3 text-xs font-medium"
                          >
                            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Knowledge Base
                          </Button>

                          {showAddKbMenu && (
                            <div
                              role="menu"
                              aria-label="Workspace knowledge bases"
                              className="absolute left-0 top-full z-20 mt-1.5 w-64 rounded-lg border border-border bg-popover p-1 shadow-lg"
                            >
                              {catalog.knowledge_bases.length === 0 ? (
                                <div className="px-2.5 py-2 text-xs text-muted-foreground">
                                  No workspace knowledge bases found
                                </div>
                              ) : (
                                catalog.knowledge_bases.map((kb) => {
                                  const selected = (draft.knowledge_base_ids || []).includes(kb.id);
                                  return (
                                    <button
                                      key={kb.id}
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        const current = draft.knowledge_base_ids || [];
                                        const next = selected
                                          ? current.filter((id) => id !== kb.id)
                                          : [...current, kb.id];
                                        setDraft({ ...draft, knowledge_base_ids: next });
                                        setShowAddKbMenu(false);
                                      }}
                                      className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-muted/70 cursor-pointer"
                                    >
                                      <span className="truncate">
                                        {kb.title || kb.name || kb.id}
                                      </span>
                                      {selected && (
                                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                      )}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>

                        {(draft.knowledge_base_ids || []).length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(draft.knowledge_base_ids || []).map((kbid) => {
                              const kbMatch = catalog.knowledge_bases.find((k) => k.id === kbid);
                              return (
                                <Badge key={kbid} variant="secondary" className="gap-1 text-[11px]">
                                  {kbMatch?.title || kbMatch?.name || kbid}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDraft({
                                        ...draft,
                                        knowledge_base_ids: (draft.knowledge_base_ids || []).filter(
                                          (id) => id !== kbid,
                                        ),
                                      })
                                    }
                                    className="ml-1 text-rose-400"
                                    aria-label={`Remove KB ${kbid}`}
                                  >
                                    ×
                                  </button>
                                </Badge>
                              );
                            })}
                          </div>
                        )}

                        <StudioSettingTooltip helpKey="kb_max_chunks">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <label
                                htmlFor="studio-kb-chunks"
                                title="API field: kb_max_chunks"
                                className="font-medium text-foreground"
                              >
                                Chunks Retrieved
                              </label>
                              <span className="font-mono text-xs text-foreground">
                                {draft.kb_max_chunks ?? 3}
                              </span>
                            </div>
                            <input
                              id="studio-kb-chunks"
                              type="range"
                              min={1}
                              max={10}
                              step={1}
                              value={draft.kb_max_chunks ?? 3}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  kb_max_chunks: Number(e.target.value),
                                })
                              }
                              className="w-full accent-primary"
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>1</span>
                              <span>10</span>
                            </div>
                          </div>
                        </StudioSettingTooltip>

                        <StudioSettingTooltip helpKey="kb_min_score">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <label
                                htmlFor="studio-kb-score"
                                title="API field: kb_min_score"
                                className="font-medium text-foreground"
                              >
                                Similarity Threshold
                              </label>
                              <span className="font-mono text-xs text-foreground">
                                {(draft.kb_min_score ?? 0.6).toFixed(2)}
                              </span>
                            </div>
                            <input
                              id="studio-kb-score"
                              type="range"
                              min={0}
                              max={1}
                              step={0.05}
                              value={draft.kb_min_score ?? 0.6}
                              onChange={(e) =>
                                setDraft({ ...draft, kb_min_score: Number(e.target.value) })
                              }
                              className="w-full accent-primary"
                            />
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>Permissive (0)</span>
                              <span>Strict (1)</span>
                            </div>
                          </div>
                        </StudioSettingTooltip>
                      </div>

                      {/* CONTACT MEMORY */}
                      <div className="space-y-2.5 border-t border-border/50 pt-3">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Contact Memory
                        </span>
                        <div className="space-y-0.5">
                          <StudioSwitch
                            label="Save Calls to Memory"
                            apiField="lead_memory_save_enabled"
                            checked={Boolean(draft.lead_memory_save_enabled)}
                            onChange={(checked) =>
                              setDraft({ ...draft, lead_memory_save_enabled: checked })
                            }
                          />
                          <p className="pl-1 text-[10px] text-muted-foreground">₹0.20 per call</p>
                        </div>
                        <StudioSwitch
                          label="Use Contact Memory"
                          apiField="lead_memory_enabled"
                          checked={Boolean(draft.lead_memory_enabled)}
                          onChange={(checked) =>
                            setDraft({ ...draft, lead_memory_enabled: checked })
                          }
                        />
                      </div>
                    </StudioAccordionCard>
                  )}

                  {/* 6. Functions (All 6 OpenAPI enum types) */}
                  {(!studioSearch.trim() ||
                    ACCORDION_SEARCH_KEYWORDS.functions.includes(
                      studioSearch.trim().toLowerCase(),
                    )) && (
                    <StudioAccordionCard
                      id="functions"
                      title="Functions"
                      subtitle={`${functionsList.length} configured`}
                      badge={functionsList.length > 0 ? `${functionsList.length}` : undefined}
                      icon={<Wrench className="h-3.5 w-3.5" />}
                      openSection={openAccordion}
                      forceOpen={Boolean(studioSearch.trim())}
                      onToggle={toggleSection}
                    >
                      <div className="relative">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-haspopup="menu"
                          aria-expanded={showAddFunctionMenu}
                          onClick={() => setShowAddFunctionMenu((prev) => !prev)}
                          className="h-8 rounded-full px-3 text-xs font-medium"
                        >
                          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Function
                        </Button>

                        {showAddFunctionMenu && (
                          <div
                            role="menu"
                            aria-label="Function type to add"
                            className="absolute left-0 top-full z-20 mt-1.5 w-60 rounded-lg border border-border bg-popover p-1 shadow-lg"
                          >
                            {DIALNEXA_FUNCTION_TYPES.map((ft) => (
                              <button
                                key={ft.type}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setNewFunctionType(ft.type);
                                  addFunctionItem(ft.type);
                                }}
                                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left font-mono text-xs text-foreground hover:bg-muted/70 cursor-pointer"
                              >
                                <span>{ft.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="rounded-lg border border-border/60 bg-muted/30 p-2.5 text-xs">
                        <div className="flex items-center gap-1.5 font-mono font-semibold text-foreground">
                          <PhoneCall className="h-3.5 w-3.5 text-muted-foreground" />
                          end_call
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                          Judges the conversation and ends the call once its objective is met, or
                          the moment the caller explicitly asks to hang up.
                        </p>
                      </div>

                      <div className="space-y-2">
                        {functionsList.map((fn, idx) => (
                          <div
                            key={fn.id || `${fn.type}-${idx}`}
                            className="rounded-lg border border-border/70 bg-background/60 p-2.5 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {fn.type}
                              </Badge>
                              <Input
                                value={fn.display_name || ""}
                                aria-label="Function display name"
                                placeholder="Display name"
                                onChange={(e) => {
                                  const next = functionsList.map((item, i) =>
                                    i === idx ? { ...item, display_name: e.target.value } : item,
                                  );
                                  setDraft({ ...draft, agent_functions: next });
                                }}
                                className="h-7 flex-1 text-xs"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label="Remove function"
                                className="h-7 w-7 p-0 text-rose-500"
                                onClick={() => {
                                  const next = functionsList.filter((_, i) => i !== idx);
                                  setDraft({ ...draft, agent_functions: next });
                                }}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>

                            <Input
                              value={fn.description || ""}
                              aria-label="Function description"
                              placeholder="Description"
                              onChange={(e) => {
                                const next = functionsList.map((item, i) =>
                                  i === idx ? { ...item, description: e.target.value } : item,
                                );
                                setDraft({ ...draft, agent_functions: next });
                              }}
                              className="h-7 rounded-full px-3 text-xs font-medium"
                            />

                            {fn.type === "call_transfer" && (
                              <div className="grid gap-2 sm:grid-cols-2">
                                <Input
                                  placeholder="Transfer phone (+91...)"
                                  value={String(fn.config?.transfer_phone_number ?? "")}
                                  onChange={(e) => {
                                    const next = functionsList.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            config: {
                                              ...item.config,
                                              transfer_phone_number: e.target.value,
                                            },
                                          }
                                        : item,
                                    );
                                    setDraft({ ...draft, agent_functions: next });
                                  }}
                                  className="h-7 rounded-full px-3 text-xs font-medium"
                                />
                                <Input
                                  placeholder="Transfer message"
                                  value={String(fn.config?.transfer_message ?? "")}
                                  onChange={(e) => {
                                    const next = functionsList.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            config: {
                                              ...item.config,
                                              transfer_message: e.target.value,
                                            },
                                          }
                                        : item,
                                    );
                                    setDraft({ ...draft, agent_functions: next });
                                  }}
                                  className="h-7 rounded-full px-3 text-xs font-medium"
                                />
                              </div>
                            )}

                            {fn.type === "custom" && (
                              <Input
                                placeholder="Webhook URL"
                                value={String(fn.config?.endpoint_url ?? "")}
                                onChange={(e) => {
                                  const next = functionsList.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          config: { ...item.config, endpoint_url: e.target.value },
                                        }
                                      : item,
                                  );
                                  setDraft({ ...draft, agent_functions: next });
                                }}
                                className="h-7 rounded-full px-3 text-xs font-medium"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </StudioAccordionCard>
                  )}

                  {/* Dynamic Variables & Variable Sources */}
                  {(!studioSearch.trim() ||
                    ACCORDION_SEARCH_KEYWORDS.dynamic.includes(
                      studioSearch.trim().toLowerCase(),
                    )) && (
                    <StudioAccordionCard
                      id="dynamic"
                      title="Dynamic Variables"
                      subtitle={`${allDynamicVarKeys.length} variables · ${(draft.variable_sources ?? []).length} sources`}
                      badge={
                        allDynamicVarKeys.length + (draft.variable_sources ?? []).length > 0
                          ? `${allDynamicVarKeys.length + (draft.variable_sources ?? []).length}`
                          : undefined
                      }
                      icon={<Braces className="h-3.5 w-3.5" />}
                      openSection={openAccordion}
                      forceOpen={Boolean(studioSearch.trim())}
                      onToggle={toggleSection}
                    >
                      <div className="space-y-2.5">
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Default Values
                        </span>
                        {allDynamicVarKeys.length > 0 && (
                          <div className="grid grid-cols-2 gap-2 px-1 text-[11px] font-medium text-muted-foreground">
                            <span>Variable Name</span>
                            <span>Default Value</span>
                          </div>
                        )}
                        {allDynamicVarKeys.map((k) => {
                          const v = (draft.default_dynamic_variables || {})[k] ?? "";
                          const isFromPrompt = promptDetectedVarKeys.includes(k);
                          return (
                            <div key={k} className="flex items-center gap-1.5">
                              <span
                                title={k}
                                className="inline-flex h-7 w-36 shrink-0 items-center truncate rounded-md border border-primary/25 bg-primary/5 px-2 font-mono text-[11px] text-primary"
                              >
                                {k}
                              </span>
                              <Input
                                value={v}
                                placeholder="Default value"
                                aria-label={`Default value for ${k}`}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    default_dynamic_variables: {
                                      ...(draft.default_dynamic_variables || {}),
                                      [k]: e.target.value,
                                    },
                                  })
                                }
                                className="h-7 flex-1 text-xs"
                              />
                              {!isFromPrompt && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Remove variable ${k}`}
                                  className="h-7 w-7 p-0 text-rose-500"
                                  onClick={() => {
                                    const next = { ...(draft.default_dynamic_variables || {}) };
                                    delete next[k];
                                    setDraft({ ...draft, default_dynamic_variables: next });
                                  }}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              )}
                            </div>
                          );
                        })}
                        <div className="flex items-center gap-1.5 pt-1">
                          <Input
                            value={newDynKey}
                            onChange={(e) => setNewDynKey(e.target.value)}
                            placeholder="variable_name"
                            aria-label="New dynamic variable name"
                            className="h-7 w-32 font-mono text-xs"
                          />
                          <Input
                            value={newDynVal}
                            onChange={(e) => setNewDynVal(e.target.value)}
                            placeholder="Default value"
                            aria-label="New dynamic variable value"
                            className="h-7 flex-1 text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!newDynKey.trim()}
                            onClick={() => {
                              const key = newDynKey.trim();
                              if (!key) return;
                              setDraft({
                                ...draft,
                                default_dynamic_variables: {
                                  ...(draft.default_dynamic_variables || {}),
                                  [key]: newDynVal,
                                },
                              });
                              setNewDynKey("");
                              setNewDynVal("");
                            }}
                            className="h-7 text-xs"
                          >
                            Add
                          </Button>
                        </div>
                      </div>

                      <StudioSettingTooltip helpKey="variable_sources">
                        <div className="space-y-2 border-t border-border/60 pt-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Variable Sources (max 5)
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={(draft.variable_sources ?? []).length >= 5}
                              onClick={() => {
                                const list = draft.variable_sources ?? [];
                                setDraft({
                                  ...draft,
                                  variable_sources: [
                                    ...list,
                                    {
                                      id: `src_${Date.now()}`,
                                      name: `Source ${list.length + 1}`,
                                      enabled: true,
                                      method: "GET",
                                      url: "",
                                      timeout_ms: 5000,
                                      response_variables: [{ key: "", path: "" }],
                                    },
                                  ],
                                });
                              }}
                              className="h-7 rounded-full px-3 text-xs font-medium"
                            >
                              <Plus className="mr-1 h-3 w-3" /> Add source
                            </Button>
                          </div>
                          {(draft.variable_sources ?? []).map((src, sIdx) => (
                            <div
                              key={src.id || sIdx}
                              className="space-y-1.5 rounded-lg border border-border/70 bg-background/60 p-2"
                            >
                              <div className="flex items-center gap-1.5">
                                <Input
                                  value={src.name}
                                  aria-label="Variable source name"
                                  placeholder="CRM lookup"
                                  onChange={(e) => {
                                    const next = (draft.variable_sources ?? []).map((item, i) =>
                                      i === sIdx ? { ...item, name: e.target.value } : item,
                                    );
                                    setDraft({ ...draft, variable_sources: next });
                                  }}
                                  className="h-7 flex-1 text-xs"
                                />
                                <select
                                  value={src.method}
                                  aria-label="HTTP method"
                                  onChange={(e) => {
                                    const next = (draft.variable_sources ?? []).map((item, i) =>
                                      i === sIdx
                                        ? {
                                            ...item,
                                            method:
                                              e.target.value === "POST"
                                                ? ("POST" as const)
                                                : ("GET" as const),
                                          }
                                        : item,
                                    );
                                    setDraft({ ...draft, variable_sources: next });
                                  }}
                                  className="h-7 rounded border border-border bg-background px-1.5 text-xs"
                                >
                                  <option value="GET">GET</option>
                                  <option value="POST">POST</option>
                                </select>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  aria-label="Remove variable source"
                                  className="h-7 w-7 p-0 text-rose-500"
                                  onClick={() => {
                                    const next = (draft.variable_sources ?? []).filter(
                                      (_, i) => i !== sIdx,
                                    );
                                    setDraft({ ...draft, variable_sources: next });
                                  }}
                                >
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </div>
                              <Input
                                value={src.url}
                                aria-label="Variable source URL"
                                placeholder="https://api.example.com/candidates?phone={{phone}}"
                                onChange={(e) => {
                                  const next = (draft.variable_sources ?? []).map((item, i) =>
                                    i === sIdx ? { ...item, url: e.target.value } : item,
                                  );
                                  setDraft({ ...draft, variable_sources: next });
                                }}
                                className="h-7 font-mono text-xs"
                              />
                            </div>
                          ))}
                          {selectedVoiceDetail && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                              {selectedVoiceDetail.unavailable ? (
                                <Badge variant="destructive" className="text-[10px]">
                                  Voice not found or unavailable in workspace
                                </Badge>
                              ) : (
                                <>
                                  {selectedVoiceDetail.provider && (
                                    <Badge variant="secondary" className="text-[10px]">
                                      {selectedVoiceDetail.provider}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.gender && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {selectedVoiceDetail.gender}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.accent && (
                                    <Badge variant="outline" className="text-[10px]">
                                      {selectedVoiceDetail.accent}
                                    </Badge>
                                  )}
                                  {selectedVoiceDetail.supported_languages &&
                                    selectedVoiceDetail.supported_languages.length > 0 &&
                                    draft.language_id &&
                                    !selectedVoiceDetail.supported_languages.some(
                                      (l) => l.id === draft.language_id,
                                    ) && (
                                      <Badge variant="destructive" className="text-[10px]">
                                        Voice does not support selected primary language
                                      </Badge>
                                    )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </StudioSettingTooltip>
                    </StudioAccordionCard>
                  )}

                  {studioSearch.trim() &&
                    !(Object.keys(ACCORDION_SEARCH_KEYWORDS) as StudioAccordionId[]).some((k) =>
                      ACCORDION_SEARCH_KEYWORDS[k].includes(studioSearch.trim().toLowerCase()),
                    ) && (
                      <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        No settings matched &ldquo;{studioSearch.trim()}&rdquo;.
                      </div>
                    )}
                </div>
              </div>
            </div>
          </TooltipProvider>,
          document.body,
        )}

      <AlertDialog open={showDiscardDialog} onOpenChange={setShowDiscardDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              You have unsaved edits to this Voice AI Agent. Closing Studio now will discard those
              changes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep Editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setShowDiscardDialog(false);
                setEditorMode("list");
              }}
            >
              Discard Changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
