import type { Database } from "./supabase-db";

export type Json = Record<string, unknown> | unknown[] | string | number | boolean | null;

export type Tier = "free" | "basic" | "growth" | "enterprise";

export type RoundType = "ai_interview" | "human_interview" | "assignment" | "ai_voice_call";

export interface DialnexaFunctionConfig {
  id?: string;
  type:
    | "end_call"
    | "call_transfer"
    | "check_calendar_availability"
    | "book_calendar"
    | "custom"
    | "integration";
  display_name: string;
  description: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
}

export interface DialnexaPostCallField {
  id?: string;
  field_name: string;
  field_type: "TEXT" | "SELECTOR" | "BOOLEAN" | "NUMBER" | "DATETIME";
  field_description?: string;
  additional_fields?: string[] | Record<string, unknown> | null;
  display_order?: number;
}

export interface VoiceCallTopic {
  id: string;
  text: string;
}

export interface DialnexaVoiceConfig {
  prompt: string;
  system_prompt_text?: string;
  voice: string;
  voice_id?: string;
  voice_model_id?: string;
  model?: string;
  llm_id?: string;
  llm_auto?: boolean;
  first_message?: string;
  language?: string;
  language_id?: string;
  secondary_language_ids?: string[];
  speech_to_speech_english_accent?: "indian" | "british" | "american";
  max_duration_seconds?: number;
  ring_duration_sec?: number;
  end_call_on_hold_sec?: number | null;
  agent_id?: string;
  agent_title?: string;
  description?: string;
  version_title?: string | null;
  folder_id?: string;
  timezone?: string;
  pipeline_type?: "Cascaded" | "Speech_To_Speech";
  is_published?: boolean;
  agent_version_number?: number;
  agent_identity?: string;
  agent_background?: string;
  default_dynamic_variables?: Record<string, string>;
  outbound_from_number?: string;
  from_phone_number?: string;
  from_number?: string;
  caller_id?: string;
  phone_number_id?: string;
  phone_number_row_id?: string;
  call_type_id?: string;
  topics?: VoiceCallTopic[];

  // Knowledge Base & Contact Memory
  knowledge_base_ids?: string[];
  kb_max_chunks?: number;
  kb_min_score?: number;
  lead_memory_enabled?: boolean;
  lead_memory_save_enabled?: boolean;

  // Turn-Taking & Latency (Eagerness & Responsiveness)
  response_eagerness?: number; // 0.0 (patient) to 1.0 (eager)
  responsiveness?: number; // 0.0 to 1.0
  interruption_sensitivity?: number; // 0.0 to 1.0
  backchanneling?: boolean;
  backchannel_frequency?: number; // 0.0 to 1.0
  backchannel_keywords?: string;
  listening_backchannel?: boolean;
  listening_backchannel_frequency?: number;
  email_capture?: boolean;
  phone_capture?: boolean;
  end_call_on_silence_sec?: number; // 15 to 30
  reminder_message_interval?: number; // 0 to 30
  reminder_message_content?: string | null; // up to 150 chars

  // Acoustic & Voice Polish
  ambient_noise?: boolean;
  background_sound?: "coffee-shop" | "office" | "crowded-room" | "contact-center" | null;
  background_sound_volume?: number; // 0 to 1
  denoising_mode?: "remove_noise" | "remove_noise_and_speech" | null;
  denoise_strength?: number | null; // 0 to 4
  voice_speed?: number; // 0.25 to 4.0
  voice_pitch?: number; // -20 to 20
  voice_temperature?: number; // 0.0 to 2.0
  voice_volume?: number; // -10 to 10
  emotion_tags_enabled?: boolean;
  llm_temperature?: number; // 0.0 to 2.0

  // STT Transcribers & Accelerators
  transcriber_auto?: boolean;
  transcriber_id?: string | null;
  fallback_stt_enabled?: boolean;
  stt_fallback_transcriber_id?: string | null;
  stt_fallback_wait_ms?: number | null; // 0 to 400
  boosted_keywords?: string;
  boost_dynamic_variables?: boolean;
  predictive_preprocessing_enabled?: boolean;
  prompt_caching_enabled?: boolean;
  audio_cache_enabled?: boolean;
  fallback_llm_enabled?: boolean;
  llm_fallback_delay_ms?: number | null; // 0 to 400
  llm_fallback_model?: string | null;

  // Voicemail & Answering Machine Handling
  voicemail_detection?: boolean;
  hangup_on_voicemail?: boolean;
  voicemail_message?: string;
  answering_machine_handling_enabled?: boolean;

  // Agent Functions & Tools
  agent_functions?: DialnexaFunctionConfig[];

  // Post-Call Extraction Scorecard
  post_call_analysis?: DialnexaPostCallField[];
  post_call_analysis_llm_id?: string | null;

  // Variable Sources (Pre-call HTTP lookups)
  variable_sources?: Array<{
    id: string;
    name: string;
    enabled: boolean;
    method: "GET" | "POST";
    url: string;
    headers?: Array<{ key: string; value: string }>;
    query_params?: Array<{ key: string; value: string }>;
    body_type?: "none" | "json";
    body?: string;
    timeout_ms?: number;
    response_variables?: Array<{ key: string; path: string }>;
  }>;

  // Agent Goal (Optional)
  goal?: string | null;
  goal_type?: "primary" | "linear" | "non_linear";
  goal_steps?: Array<{ id?: string; text: string }> | null;
  goal_rules?: string | null;

  // Prompt Health (Read-only from API)
  prompt_health?: {
    status: "green" | "yellow" | "red" | "over_ceiling" | "not_applicable";
    prompt_tokens: number;
    limit_tokens: number;
    system_prompt_reserved_tokens: number;
    limited_by?: string | null;
    comment?: string;
  } | null;
}

export type Tables = Database["public"]["Tables"];
export type AccountsRow = Tables["accounts"]["Row"];
export type CompanyDomainsRow = Tables["company_domains"]["Row"];
export type CandidatesRow = Tables["candidates"]["Row"];
export type CampaignsRow = Tables["campaigns"]["Row"];
export type CampaignRoundsRow = Tables["campaign_rounds"]["Row"];
export type ApplicationsRow = Tables["applications"]["Row"];
export type ApplicationEvaluationsRow = Tables["application_evaluations"]["Row"];
export type AssignmentsRow = Tables["assignments"]["Row"];
export type CompanySignwellTemplatesRow = Tables["company_signwell_templates"]["Row"];
export type OffersRow = Tables["offers"]["Row"];
export type OfferCapacityEventsRow = Tables["offer_capacity_events"]["Row"];
export type SignwellCancellationQueueRow = Tables["signwell_cancellation_queue"]["Row"];
export type InterviewerCalendarConnectionsRow = Tables["interviewer_calendar_connections"]["Row"];
export type CalendarOauthStatesRow = Tables["calendar_oauth_states"]["Row"];
export type InterviewerFeedbackLinksRow = Tables["interviewer_feedback_links"]["Row"];
export type InterviewerFeedbackRow = Tables["interviewer_feedback"]["Row"];
export type WorkflowOutboxRow = Tables["workflow_outbox"]["Row"];
export type RoundInstancesRow = Tables["round_instances"]["Row"];
export type DecisionLedgerRow = Tables["decision_ledger"]["Row"];
export type OutreachLogRow = Tables["outreach_log"]["Row"];
export type TeamMemberInvitesRow = Tables["team_member_invites"]["Row"];
export type TeamMemberRow = Tables["team_members"]["Row"];
export type CalendarConnectionRow = Tables["calendar_connections"]["Row"];
export type InterviewSessionRow = Tables["interview_sessions"]["Row"];
export type ScorecardRow = Tables["scorecards"]["Row"];
export type AssignmentSubmissionRow = Tables["assignment_submissions"]["Row"];
export type CreditLedgerRow = Tables["credit_ledger"]["Row"];
export type ProctoringEventRow = Tables["proctoring_events"]["Row"];
export type CampaignCandidatesRow = Database["public"]["Views"]["campaign_candidates"]["Row"];
