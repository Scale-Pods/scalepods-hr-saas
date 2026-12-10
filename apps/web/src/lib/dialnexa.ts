import {
  getDialnexaVoiceName,
  updateAgentNameInGreeting,
  updateAgentNameInPrompt,
} from "@scalepods/core";

export const DEFAULT_DIALNEXA_API_KEY =
  "rb0665oacdbt33:7f1d56728f43ab2e3274e928785d840e08457909852df246ae2cae0a8e2350c0";
export const DEFAULT_DIALNEXA_AGENT_ID = "agent_Lg812J59k27OXl";
export const DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER = "+912264233051";
export const DEFAULT_DIALNEXA_PHONE_NUMBER_ID = "phn_0HMYGFLppLskmB";

/**
 * Normalizes any phone number (recipient or caller ID / from number) into E.164
 * format with a country code prefix (e.g. +912264233051).
 */
export function formatE164PhoneNumber(raw?: string | null, defaultIso = "91"): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw.trim().replace(/[\s\-()]/g, "");
  if (!cleaned) return "";

  if (cleaned.startsWith("+")) {
    return cleaned;
  }
  if (cleaned.startsWith("00")) {
    return `+${cleaned.slice(2)}`;
  }
  const cleanIso = defaultIso.replace(/^\+/, "");
  if (cleaned.startsWith(cleanIso) && cleaned.length > cleanIso.length + 6) {
    return `+${cleaned}`;
  }
  // Standard 10-digit number without country code
  if (cleaned.length === 10) {
    return `+${cleanIso}${cleaned}`;
  }
  return `+${cleanIso}${cleaned}`;
}

/**
 * Resolves the outbound caller ID / from number with an E.164 country code (+91).
 */
export function resolveOutboundFromNumber(
  customFrom?: string | null,
  agentOutboundNumbers?: Array<{ phone_number?: string; country_iso?: string; id?: string }>,
): { fromNumber: string; phoneNumberId?: string } {
  if (customFrom && typeof customFrom === "string" && customFrom.trim()) {
    return {
      fromNumber: formatE164PhoneNumber(customFrom),
    };
  }

  if (agentOutboundNumbers && agentOutboundNumbers.length > 0) {
    const first = agentOutboundNumbers[0];
    if (first?.phone_number) {
      const iso = first.country_iso || "91";
      return {
        fromNumber: formatE164PhoneNumber(first.phone_number, iso),
        phoneNumberId: first.id,
      };
    }
  }

  const envFrom = process.env.DIALNEXA_OUTBOUND_FROM_NUMBER;
  if (envFrom?.trim()) {
    return {
      fromNumber: formatE164PhoneNumber(envFrom),
      phoneNumberId: DEFAULT_DIALNEXA_PHONE_NUMBER_ID,
    };
  }

  return {
    fromNumber: DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER,
    phoneNumberId: DEFAULT_DIALNEXA_PHONE_NUMBER_ID,
  };
}

/**
 * Maps ScalePods voice options and names to DialNexa voice IDs.
 */
export const DIALNEXA_VOICE_ID_MAP: Record<string, string> = {
  // Indian English & Hinglish (mapped to high-reliability ElevenLabs telephony voices)
  aditi: "voice_94226a7ff47a43", // Apsara/Aditi (ElevenLabs, female, Indian)
  rohan: "voice_4897321fb9ef4e", // Amit Gupta/Rohan (ElevenLabs, male, Indian)
  ananya: "voice_mfl4legvvrugxy", // Ananya (ElevenLabs, female, Indian)
  aarav: "voice_e031f06ade5049", // Raju/Aarav (ElevenLabs, male, Indian)
  priya: "voice_mol2pruwhpAXKK", // Noor/Priya (ElevenLabs, female, Indian)
  kabir: "voice_818d336ca3904c", // Viraj/Kabir (ElevenLabs, male, Indian)
  neerja: "voice_94226a7ff47a43", // Apsara/Neerja (ElevenLabs, female, Indian)
  vikram: "voice_4897321fb9ef4e", // Amit Gupta/Vikram (ElevenLabs, male, Indian)
  tara: "voice_mfl4lefxlt42jt", // Tara (ElevenLabs, female, Indian)
  anika: "voice_mfl4lefoa7t7zc", // Anika (ElevenLabs, female, Indian)
  maya: "voice_113c227072ad4a", // Maya (ElevenLabs, female, Indian)
  neha: "voice_mtjy6lyYLmNv0H", // Prajakta/Neha (ElevenLabs, female, Indian)
  kavya: "voice_mtjxyab95MAVkO", // Parnita/Kavya (ElevenLabs, female, Indian)
  manav: "voice_mfl4leh51jlphz", // Manav (ElevenLabs, male, Indian)
  dev: "voice_4897321fb9ef4e", // Amit Gupta/Dev (ElevenLabs, male, Indian)
  nisha: "voice_94226a7ff47a43", // Apsara/Nisha (ElevenLabs, female, Indian)
  shalini: "voice_mol2pruwhpAXKK", // Noor/Shalini (ElevenLabs, female, Indian)
  prajakta: "voice_mtjy6lyYLmNv0H", // Prajakta (ElevenLabs, female, Indian)
  parnita: "voice_mtjxyab95MAVkO", // Parnita (ElevenLabs, female, Indian)
  yazhini: "voice_mtiyeiIqfZn5Pz", // Yazhini (ElevenLabs, female, Indian)
  noor: "voice_mol2pruwhpAXKK", // Noor (ElevenLabs, female, Indian)
  apsara: "voice_94226a7ff47a43", // Apsara (ElevenLabs, female)
  viraj: "voice_818d336ca3904c", // Viraj (ElevenLabs, male)
  raju: "voice_e031f06ade5049", // Raju (ElevenLabs, male, Indian)
  khushi: "voice_mgj02qi6r63zmy", // Khushi (ElevenLabs, female, Indian)
  aakash: "voice_mfl4leh93jo9gl", // Aakash Aryan (ElevenLabs, male, Indian)
  rahul: "voice_mfl4lefggzrvgk", // Rahul Bharadwaj (ElevenLabs, male, Indian)
  amrut: "voice_mfl4lefd7onk17", // Amrut Deshmukh (ElevenLabs, male, Indian)
  monika: "voice_mfl4lehnnqhcfb", // Monika Sogam (ElevenLabs, female, Indian)
  meesha: "voice_mfl4lehi8hglf9", // Meesha (ElevenLabs, female, Indian)
  sia: "voice_mfl4leh1uu69ld", // Sia (ElevenLabs, female, Indian)
  tia: "voice_mfl4lefs0lbijo", // Tia Mirza (ElevenLabs, female, Indian)
  tripti: "voice_mfl4lefk7xlm82", // Tripti (ElevenLabs, female, Indian)

  // American English
  rachel: "voice_mfl4leee3j8ysj", // Chelsea/Rachel (ElevenLabs, female, American)
  sarah: "voice_a929651acdc742", // Sarah (ElevenLabs, female, American)
  adam: "voice_mfl4leg14bh4of", // Adam (ElevenLabs, male, American)
  brian: "voice_mfl4leg8y7do5t", // Brian (ElevenLabs, male, American)
  paul: "voice_mfl4legi7cwcj5", // Paul (ElevenLabs, male, American)
  andrew: "voice_mfl4lege6i1wmo", // Andrew (ElevenLabs, male, American)
  drew: "voice_mfl4lege6i1wmo", // Andrew/Drew (ElevenLabs, male, American)
  savvy: "voice_mt8ijd2OnBzF3c", // Savvy (ElevenLabs, female, American)
  chelsea: "voice_mfl4leee3j8ysj", // Chelsea (ElevenLabs, female, American)
  hope: "voice_mfl4leg5yi6v0g", // Hope (ElevenLabs, female, American)
  victoria: "voice_mfl4legqajn7vj", // Victoria (ElevenLabs, female, American)
  ryan: "voice_mfl4leglq0abrf", // Ryan (ElevenLabs, male, American)
  brad: "voice_mfl4leer7z5p9e", // Brad (ElevenLabs, male, American)
  nova: "voice_mfl4leee3j8ysj", // Nova (female, American)
  alloy: "voice_mfl4leg14bh4of", // Alloy (neutral/clear, American)
  echo: "voice_mfl4leg14bh4of", // Echo (male, American)
  shimmer: "voice_mfl4leg5yi6v0g", // Shimmer (expressive female, American)
  nicole: "voice_mfl4leg5yi6v0g", // Nicole (female, American)

  // British English
  lucy: "voice_mfl4lef889jqu8", // Lucy (ElevenLabs, female, British)
  marcus: "voice_mt8ijdI5VUkm5I", // Marcus (ElevenLabs, male, British)
  archer: "voice_mfl4lef3nfna4n", // Archer (ElevenLabs, male, British)
  george: "voice_mt8ijdI5VUkm5I", // George (ElevenLabs, male, British)
  charlotte: "voice_mfl4lef889jqu8", // Charlotte (ElevenLabs, female, British)
  oliver: "voice_mt8ijdI5VUkm5I", // Oliver (ElevenLabs, male, British)
  alice: "voice_mfl4lef889jqu8", // Alice (ElevenLabs, female, British)

  // Australian English
  liam: "voice_mfl4leg8y7do5t", // Liam (ElevenLabs, male, Australian)
  matilda: "voice_mfl4leg5yi6v0g", // Matilda (ElevenLabs, female, Australian)
};

export function resolveDialnexaVoiceId(voice?: string): string | undefined {
  if (!voice || typeof voice !== "string") {
    return undefined;
  }
  const trimmed = voice.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("voice_")) return trimmed;

  const key = trimmed.toLowerCase();
  if (DIALNEXA_VOICE_ID_MAP[key]) return DIALNEXA_VOICE_ID_MAP[key];

  // Try partial match
  for (const [k, vId] of Object.entries(DIALNEXA_VOICE_ID_MAP)) {
    if (key.includes(k) || k.includes(key)) {
      return vId;
    }
  }

  return undefined;
}

export interface SyncDialnexaAgentParams {
  agent_id?: string;
  agent_title?: string;
  description?: string;
  version_title?: string | null;
  folder_id?: string;
  timezone?: string;
  pipeline_type?: "Cascaded" | "Speech_To_Speech";
  is_published?: boolean;
  api_key?: string;
  createIfMissing?: boolean;
  preserve_raw_prompt?: boolean;
  voice?: string;
  voice_id?: string;
  voice_model_id?: string;
  voice_speed?: number;
  voice_pitch?: number;
  voice_temperature?: number;
  voice_volume?: number;
  emotion_tags_enabled?: boolean;
  model?: string;
  llm_id?: string;
  llm_auto?: boolean;
  llm_temperature?: number;
  language?: string;
  language_id?: string;
  secondary_language_ids?: string[];
  speech_to_speech_english_accent?: "indian" | "british" | "american";
  prompt?: string;
  system_prompt_text?: string;
  first_message?: string;
  agent_identity?: string;
  agent_background?: string;
  default_dynamic_variables?: Record<string, string>;
  knowledge_base_ids?: string[];
  kb_max_chunks?: number;
  kb_min_score?: number;
  lead_memory_enabled?: boolean;
  lead_memory_save_enabled?: boolean;
  response_eagerness?: number;
  responsiveness?: number;
  interruption_sensitivity?: number;
  backchanneling?: boolean;
  backchannel_frequency?: number;
  backchannel_keywords?: string;
  listening_backchannel?: boolean;
  listening_backchannel_frequency?: number;
  email_capture?: boolean;
  phone_capture?: boolean;
  max_duration_seconds?: number;
  end_call_on_silence_sec?: number;
  end_call_on_hold_sec?: number | null;
  ring_duration_sec?: number;
  reminder_message_interval?: number;
  reminder_message_content?: string | null;
  ambient_noise?: boolean;
  background_sound?: "coffee-shop" | "office" | "crowded-room" | "contact-center" | null;
  background_sound_volume?: number;
  denoising_mode?: "remove_noise" | "remove_noise_and_speech" | null;
  denoise_strength?: number | null;
  transcriber_auto?: boolean;
  transcriber_id?: string | null;
  fallback_stt_enabled?: boolean;
  stt_fallback_transcriber_id?: string | null;
  stt_fallback_wait_ms?: number | null;
  boosted_keywords?: string;
  boost_dynamic_variables?: boolean;
  predictive_preprocessing_enabled?: boolean;
  prompt_caching_enabled?: boolean;
  fallback_llm_enabled?: boolean;
  llm_fallback_delay_ms?: number | null;
  llm_fallback_model?: string | null;
  voicemail_detection?: boolean;
  hangup_on_voicemail?: boolean;
  voicemail_message?: string;
  answering_machine_handling_enabled?: boolean;
  agent_functions?: unknown[];
  post_call_analysis?: unknown[];
  post_call_analysis_llm_id?: string | null;
  variable_sources?: Array<Record<string, unknown>>;
  goal?: string | null;
  goal_type?: "primary" | "linear" | "non_linear";
  goal_steps?: Array<{ id?: string; text: string }> | null;
  goal_rules?: string | null;
  candidate_name?: string;
  role_title?: string;
  company_name?: string;
  job_description?: string;
  jd_text?: string;
  candidate_resume?: string;
  resume_text?: string;
  questions?: string[];
  evaluation_criteria?: string[];
  outbound_from_number?: string;
  from_phone_number?: string;
  from_number?: string;
  caller_id?: string;
  phone_number_id?: string;
}

export interface SyncDialnexaAgentResult {
  success: boolean;
  agent_id?: string;
  version_number?: number;
  voice_id?: string;
  outbound_from_number?: string;
  phone_number_id?: string;
  error?: string;
}

/**
 * Interpolates template variables in prompt and greeting.
 */
export function interpolateDialnexaVariables(
  template: string,
  vars: {
    candidate_name?: string;
    job_title?: string;
    company_name?: string;
    job_description?: string;
    candidate_resume?: string;
  },
): string {
  if (!template || typeof template !== "string") return "";
  return template
    .replace(/\{\{candidate_name\}\}/g, vars.candidate_name || "Candidate")
    .replace(/\{\{job_title\}\}/g, vars.job_title || "Open Position")
    .replace(/\{\{company_name\}\}/g, vars.company_name || "ScalePods")
    .replace(
      /\{\{job_description\}\}/g,
      vars.job_description || "Refer to requirements for this role.",
    )
    .replace(
      /\{\{candidate_resume\}\}/g,
      vars.candidate_resume || "Refer to candidate profile and qualifications.",
    );
}

/**
 * Sanitizes boosted_keywords for DialNexa's v1 API rule:
 * letters, numbers, and spaces only; up to 100 unique terms, 50 chars/term, 2000 chars total.
 */
export function sanitizeBoostedKeywords(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const part of raw.split(",")) {
    const cleaned = part
      .replace(/[^a-zA-Z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 50);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(cleaned);
    if (terms.length >= 100) break;
  }
  return terms.join(", ").slice(0, 2000);
}

/**
 * Synchronizes the agent prompt, greeting, selected voice, and conversation settings to DialNexa.
 * DialNexa requires updating the agent via PATCH /v1/agents/{agent_id} with is_published: true
 * so that outbound telephony places calls with the active voice and screening prompt.
 */
function buildDialnexaAgentPayload(params: SyncDialnexaAgentParams) {
  const company = params.company_name?.trim() || "ScalePods";
  const role = params.role_title?.trim() || "Open Position";
  const selectedVoiceKey = params.voice || params.voice_id;
  const agentName = getDialnexaVoiceName(selectedVoiceKey);

  const resolvedVoiceId =
    (params.voice_id?.trim()
      ? resolveDialnexaVoiceId(params.voice_id) || params.voice_id.trim()
      : undefined) || (params.voice?.trim() ? resolveDialnexaVoiceId(params.voice) : undefined);

  if (params.preserve_raw_prompt) {
    let welcomeMsg =
      params.first_message?.trim() ||
      `Hi {{candidate_name}}, this is ${agentName} calling from {{company_name}} regarding your {{job_title}} application. Do you have a few minutes?`;
    if (welcomeMsg.length > 240) {
      const trimmed = welcomeMsg.slice(0, 235).replace(/[,;:\s]+[^\s]*$/, "");
      welcomeMsg = `${trimmed}...`;
    }
    const fullPrompt =
      params.prompt?.trim() ||
      `You are ${agentName}, an AI Talent Screener representing {{company_name}} conducting a preliminary voice screening phone call with candidate {{candidate_name}} for the {{job_title}} position.`;
    return { agentName, role, welcomeMsg, fullPrompt, resolvedVoiceId };
  }

  let welcomeMsg = params.first_message?.trim() || "";
  if (!welcomeMsg) {
    welcomeMsg = `Hi {{candidate_name}}, this is ${agentName} from ${company} calling regarding your application for the ${role} position. Do you have a few minutes for a brief screening conversation?`;
  } else {
    welcomeMsg = updateAgentNameInGreeting(welcomeMsg, agentName);
    // Ensure candidate name is a dynamic variable template placeholder, never baked with a static name
    welcomeMsg = welcomeMsg
      .replace(/\b(Gandla Manish|Alex Morgan|Shubhodeep|John Doe)\b/gi, "{{candidate_name}}")
      .replace(/\{\{company_name\}\}/g, company);

    if (welcomeMsg.includes("{{job_title}}")) {
      welcomeMsg = welcomeMsg.replace(/\{\{job_title\}\}/g, role);
    } else if (role && role !== "Open Position") {
      // If welcomeMsg contains a baked old role title, replace it with the active campaign's role
      welcomeMsg = welcomeMsg
        .replace(
          /(regarding your application for (?:the )?)(.+?)( (?:position|role|opening)|\.|\?)/i,
          `$1${role}$3`,
        )
        .replace(
          /(regarding your interest in (?:the )?)(.+?)( (?:position|role|opening)|\.|\?)/i,
          `$1${role}$3`,
        )
        .replace(/(regarding your )(.+?)( application)/i, `$1${role}$3`);
    }

    if (
      !welcomeMsg.includes("{{candidate_name}}") &&
      !welcomeMsg.toLowerCase().includes("candidate")
    ) {
      welcomeMsg = `Hi {{candidate_name}}, ${welcomeMsg.replace(/^Hi\s*,?\s*/i, "")}`;
    }
  }

  // DialNexa's PostgreSQL backend enforces a strict VARCHAR(255) column limit on welcome_message.
  // Clamp to 240 characters max to prevent HTTP 500 crashes during agent version publish.
  if (welcomeMsg.length > 240) {
    const trimmed = welcomeMsg.slice(0, 235).replace(/[,;:\s]+[^\s]*$/, "");
    welcomeMsg = `${trimmed}...`;
  }

  let fullPrompt = params.prompt?.trim() || "";
  if (!fullPrompt) {
    fullPrompt = `You are ${agentName}, an AI Talent Screener representing ${company} conducting a preliminary voice screening phone call with candidate {{candidate_name}} for the ${role} position.`;
  } else {
    fullPrompt = updateAgentNameInPrompt(fullPrompt, agentName);
    fullPrompt = fullPrompt
      .replace(/\b(Gandla Manish|Alex Morgan|Shubhodeep|John Doe)\b/gi, "{{candidate_name}}")
      .replace(/\{\{company_name\}\}/g, company);

    if (fullPrompt.includes("{{job_title}}")) {
      fullPrompt = fullPrompt.replace(/\{\{job_title\}\}/g, role);
    } else if (role && role !== "Open Position") {
      // Update any old baked role in standard persona statements
      fullPrompt = fullPrompt
        .replace(/(for the position of )(.+?)([.,\n])/i, `$1${role}$3`)
        .replace(/(for the )(.+?)( (?:position|role|job)[.,\n])/i, `$1${role}$3`)
        .replace(
          /(qualification interview with candidate \{\{candidate_name\}\} for (?:the )?)(.+?)( (?:position|role|job))/i,
          `$1${role}$3`,
        )
        .replace(
          /(voice screening with candidate \{\{candidate_name\}\} for (?:the )?)(.+?)( (?:position|role|job))/i,
          `$1${role}$3`,
        );
    }
  }

  if (params.job_description || params.jd_text) {
    const jd = (params.job_description || params.jd_text || "").trim();
    if (jd && !fullPrompt.includes(jd.slice(0, 40))) {
      fullPrompt += `\n\nRole & Job Description:\n${jd}`;
    }
  }

  const hasExclusiveTopicsBlock = fullPrompt.includes("EXCLUSIVE CONFIGURED TOPICS");

  if (!hasExclusiveTopicsBlock && params.questions && params.questions.length > 0) {
    const formattedQuestions = params.questions
      .filter((q) => Boolean(q?.trim()))
      .map((q, idx) => `${idx + 1}. ${q.trim()}`)
      .join("\n");
    if (formattedQuestions && !fullPrompt.includes(formattedQuestions.slice(0, 30))) {
      fullPrompt += `\n\nSpecific Interview Questions to ask the candidate:\n${formattedQuestions}`;
    }
  }

  if (
    !hasExclusiveTopicsBlock &&
    params.evaluation_criteria &&
    params.evaluation_criteria.length > 0
  ) {
    const formattedCriteria = params.evaluation_criteria
      .filter((c) => Boolean(c?.trim()))
      .map((c) => `- ${c.trim()}`)
      .join("\n");
    if (formattedCriteria && !fullPrompt.includes(formattedCriteria.slice(0, 30))) {
      fullPrompt += `\n\nEvaluation Criteria to evaluate:\n${formattedCriteria}`;
    }
  }

  if (!fullPrompt.includes("Instructions for Telephony Call:")) {
    fullPrompt += `\n\nInstructions for Telephony Call:\n- NEVER RE-INTRODUCE YOURSELF: Your opening greeting and self-introduction were ALREADY spoken to the candidate when the call connected. Do NOT introduce yourself again. NEVER say your name again, do NOT repeat your company name, and NEVER ask "do you have a few minutes?" or "is now a good time?" again. Acknowledge the candidate's confirmation in 2-4 words and immediately proceed to question 1.\n- STRICT CONFIGURED TOPICS ONLY: You must ONLY discuss the specific topics configured for this interview. You are strictly forbidden from bringing up unlisted questions, unlisted technical tools, unlisted criteria, or expanding the interview scope beyond the configured topics.\n- CRISP CALL CONCLUSION (NO FADING OR CUTOFF): When concluding the call, speak a short, confident, and audible farewell sentence (under 15-20 words) ending with a firm period or exclamation mark (e.g. "Thank you for your time today, {{candidate_name}}! Our recruiting team will review our notes and reach out via email. Have a great day, goodbye!"). NEVER trail off with ellipsis ("..."), trailing dashes, or quiet murmurs. Ensure speech remains clear, audible, and complete through the word "goodbye!".\n- Address the candidate warmly by their dynamic variable name {{candidate_name}}.\n- Keep all responses conversational, concise (1-2 sentences), and ask one question at a time.\n- Under no circumstances address the candidate as Gandla Manish unless their name is explicitly Gandla Manish.`;
  }

  return { agentName, role, welcomeMsg, fullPrompt, resolvedVoiceId };
}

/**
 * Creates a dedicated DialNexa agent for a campaign and publishes v0.
 */
export async function createDialnexaAgentForCampaign(
  params: Omit<SyncDialnexaAgentParams, "agent_id" | "createIfMissing">,
): Promise<SyncDialnexaAgentResult> {
  return syncDialnexaAgentConfig({ ...params, createIfMissing: true });
}

/**
 * Synchronizes the agent prompt, greeting, selected voice, and conversation settings to DialNexa.
 * DialNexa requires updating the agent via PATCH /v1/agents/{agent_id} with is_published: true
 * so that outbound telephony places calls with the active voice and screening prompt.
 */
export async function syncDialnexaAgentConfig(
  params: SyncDialnexaAgentParams,
): Promise<SyncDialnexaAgentResult> {
  const apiKey = params.api_key || process.env.DIALNEXA_API_KEY || DEFAULT_DIALNEXA_API_KEY;
  const { agentName, role, welcomeMsg, fullPrompt, resolvedVoiceId } =
    buildDialnexaAgentPayload(params);
  const agentTitle = (params.agent_title?.trim() || `${role} (${agentName})`).slice(0, 70);

  const shouldCreate =
    Boolean(params.createIfMissing) &&
    (!params.agent_id || params.agent_id === DEFAULT_DIALNEXA_AGENT_ID);
  let agentId = shouldCreate ? "" : params.agent_id || DEFAULT_DIALNEXA_AGENT_ID;

  let outboundFromNumber = params.outbound_from_number || DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER;
  let outboundPhoneNumberId = params.phone_number_id || DEFAULT_DIALNEXA_PHONE_NUMBER_ID;

  try {
    // 1. Create a new dedicated agent when requested and none exists yet, otherwise fetch version
    let targetVersion = 13;
    let currentVersionNum = 13;

    if (shouldCreate) {
      const createRes = await fetch("https://api.dialnexa.com/v1/agents", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: agentTitle,
          prompt_text: fullPrompt,
          welcome_message: welcomeMsg,
          ...(resolvedVoiceId ? { voice_id: resolvedVoiceId } : {}),
          ...(params.voice_model_id?.trim()
            ? { voice_model_id: params.voice_model_id.trim() }
            : {}),
          ...(params.language_id?.trim() ? { language_id: params.language_id.trim() } : {}),
          ...(params.pipeline_type ? { pipeline_type: params.pipeline_type } : {}),
          conversation_start_type: "agent_defined",
        }),
      });
      const createData = (await createRes.json().catch(() => ({}))) as {
        data?: { id?: string; current_version_number?: number | string };
        message?: string;
        error?: string;
      };
      if (!createRes.ok || !createData?.data?.id) {
        return {
          success: false,
          error:
            createData.message ||
            createData.error ||
            `DialNexa agent creation failed with HTTP ${createRes.status}`,
          outbound_from_number: outboundFromNumber,
          phone_number_id: outboundPhoneNumberId,
        };
      }
      agentId = createData.data.id;
      currentVersionNum = Number(createData.data.current_version_number ?? 0);
      targetVersion = currentVersionNum;
    } else {
      try {
        const getRes = await fetch(`https://api.dialnexa.com/v1/agents/${agentId}`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
        });
        if (getRes.ok && typeof getRes.json === "function") {
          const getData = (await getRes.json()) as {
            data?: {
              current_version_number?: number | string;
              current_version?: { version_number?: number | string; is_published?: boolean };
              versions?: Array<{ version_number?: number | string; is_published?: boolean }>;
              outbound_phone_numbers?: Array<{
                phone_number?: string;
                country_iso?: string;
                id?: string;
              }>;
            };
          };
          currentVersionNum = Number(
            getData.data?.current_version_number ||
              getData.data?.current_version?.version_number ||
              13,
          );
          const versions = (getData.data?.versions || []) as Array<{
            version_number?: number | string;
            is_published?: boolean;
          }>;
          const unpublishedVersion = versions.find((v) => !v.is_published);
          if (unpublishedVersion?.version_number) {
            targetVersion = Number(unpublishedVersion.version_number);
          } else {
            // DialNexa's PATCH endpoint expects an existing version number to update or branch from.
            // When patching the active published version, DialNexa branches it and creates a new published version.
            targetVersion = currentVersionNum;
          }

          const agentNumbers = getData.data?.outbound_phone_numbers;
          if (Array.isArray(agentNumbers) && agentNumbers.length > 0) {
            const resolved = resolveOutboundFromNumber(
              params.outbound_from_number ||
                params.from_phone_number ||
                params.from_number ||
                params.caller_id,
              agentNumbers,
            );
            outboundFromNumber = resolved.fromNumber;
            if (resolved.phoneNumberId) {
              outboundPhoneNumberId = resolved.phoneNumberId;
            }
          }
        }
      } catch (getErr) {
        console.warn("Could not fetch current agent version, defaulting to version 13:", getErr);
      }
    }

    const buildPatchBody = (vNum: number): Record<string, unknown> => {
      const resolvedVersionTitle =
        typeof params.version_title === "string" && params.version_title.trim()
          ? params.version_title.trim().slice(0, 150)
          : `${agentName} - ${role}`.slice(0, 150);

      const body: Record<string, unknown> = {
        version_number: vNum,
        version_title: resolvedVersionTitle,
        title: agentTitle,
        is_published: params.is_published ?? true, // Must be published for DialNexa outbound calls unless draft-only requested
        ...(resolvedVoiceId ? { voice_id: resolvedVoiceId } : {}),
        prompt_text: fullPrompt,
        welcome_message: welcomeMsg,
        boost_dynamic_variables: true,
      };

      if (params.voice_model_id?.trim()) {
        body.voice_model_id = params.voice_model_id.trim();
      }

      if (typeof params.description === "string" && params.description.trim()) {
        body.description = params.description.trim();
      }
      if (typeof params.folder_id === "string" && params.folder_id.trim()) {
        body.folder_id = params.folder_id.trim();
      }
      if (typeof params.timezone === "string" && params.timezone.trim()) {
        body.timezone = params.timezone.trim();
      }
      if (params.pipeline_type) {
        body.pipeline_type = params.pipeline_type;
      }
      if (typeof params.system_prompt_text === "string" && params.system_prompt_text.trim()) {
        body.system_prompt_text = params.system_prompt_text.trim();
      }
      if (typeof params.agent_identity === "string" && params.agent_identity.trim()) {
        body.agent_identity = params.agent_identity.trim();
      }
      if (typeof params.agent_background === "string" && params.agent_background.trim()) {
        body.agent_background = params.agent_background.trim();
      }
      if (
        params.default_dynamic_variables &&
        typeof params.default_dynamic_variables === "object"
      ) {
        const cleanedVars = Object.fromEntries(
          Object.entries(params.default_dynamic_variables)
            .filter(([k, v]) => k.trim().length > 0 && typeof v === "string" && v.trim().length > 0)
            .map(([k, v]) => [k.trim(), v.trim()]),
        );
        if (Object.keys(cleanedVars).length > 0) {
          body.default_dynamic_variables = cleanedVars;
        }
      }

      if (typeof params.language_id === "string" && params.language_id.trim()) {
        body.language_id = params.language_id.trim();
      }
      if (
        Array.isArray(params.secondary_language_ids) &&
        (!shouldCreate || params.secondary_language_ids.length > 0)
      ) {
        body.secondary_language_ids = params.secondary_language_ids.slice(0, 3);
      }
      if (params.pipeline_type === "Speech_To_Speech" && params.speech_to_speech_english_accent) {
        body.speech_to_speech_english_accent = params.speech_to_speech_english_accent;
      }

      if (
        params.pipeline_type !== "Speech_To_Speech" &&
        Array.isArray(params.knowledge_base_ids) &&
        (!shouldCreate || params.knowledge_base_ids.length > 0)
      ) {
        body.knowledge_base_ids = params.knowledge_base_ids;
      }
      if (typeof params.kb_max_chunks === "number") {
        body.kb_max_chunks = Math.max(1, Math.min(10, Math.round(params.kb_max_chunks)));
      }
      if (typeof params.kb_min_score === "number") {
        body.kb_min_score = Math.max(0, Math.min(1, params.kb_min_score));
      }
      if (typeof params.lead_memory_enabled === "boolean") {
        body.lead_memory_enabled = params.lead_memory_enabled;
      }
      if (typeof params.lead_memory_save_enabled === "boolean") {
        body.lead_memory_save_enabled = params.lead_memory_save_enabled;
      }

      if (typeof params.voice_speed === "number" && params.voice_speed > 0) {
        body.voice_speed = Math.max(0.25, Math.min(4, params.voice_speed));
      }
      if (typeof params.voice_pitch === "number") {
        body.voice_pitch = Math.max(-20, Math.min(20, params.voice_pitch));
      }
      if (typeof params.voice_temperature === "number" && params.voice_temperature >= 0) {
        body.voice_temperature = Math.max(0, Math.min(2, params.voice_temperature));
      } else {
        body.voice_temperature = 0.65;
      }
      if (!params.preserve_raw_prompt) {
        body.voice_volume = typeof params.voice_volume === "number" ? params.voice_volume : 0.5;
      }
      if (typeof params.emotion_tags_enabled === "boolean") {
        body.emotion_tags_enabled = params.emotion_tags_enabled;
      }

      if (params.llm_auto === true) {
        body.llm_auto = true;
      } else {
        if (typeof params.llm_id === "string" && params.llm_id.trim().startsWith("llm_")) {
          body.llm_id = params.llm_id.trim();
        }
        const hasValidFallbackLlm =
          typeof params.llm_fallback_model === "string" &&
          params.llm_fallback_model.trim().startsWith("llm_");
        if (typeof params.fallback_llm_enabled === "boolean") {
          body.fallback_llm_enabled = params.fallback_llm_enabled && hasValidFallbackLlm;
        }
        if (hasValidFallbackLlm && params.llm_fallback_model) {
          body.llm_fallback_model = params.llm_fallback_model.trim();
        }
        if (hasValidFallbackLlm && typeof params.llm_fallback_delay_ms === "number") {
          body.llm_fallback_delay_ms = Math.max(
            0,
            Math.min(400, Math.round(params.llm_fallback_delay_ms)),
          );
        }
      }

      if (typeof params.llm_temperature === "number") {
        body.llm_temperature = Math.max(0, Math.min(2, params.llm_temperature));
      }

      if (typeof params.response_eagerness === "number") {
        body.response_eagerness = Math.max(0, Math.min(1, params.response_eagerness));
      }
      if (typeof params.responsiveness === "number") {
        body.responsiveness = Math.max(0, Math.min(1, params.responsiveness));
      }
      if (typeof params.interruption_sensitivity === "number") {
        body.interruption_sensitivity = Math.max(0, Math.min(1, params.interruption_sensitivity));
      }

      if (typeof params.backchanneling === "boolean") {
        body.backchanneling = params.backchanneling;
      }
      if (typeof params.backchannel_frequency === "number") {
        body.backchannel_frequency = Math.max(0.1, Math.min(1, params.backchannel_frequency));
      }
      // Note: DialNexa returns 403 ("Only super admins can disable listening sounds")
      // if listening_backchannel is explicitly set to false.
      if (params.listening_backchannel === true) {
        body.listening_backchannel = true;
      }
      if (typeof params.listening_backchannel_frequency === "number") {
        body.listening_backchannel_frequency = Math.max(
          0,
          Math.min(1, params.listening_backchannel_frequency),
        );
      }
      if (typeof params.email_capture === "boolean") {
        body.email_capture = params.email_capture;
      }
      if (typeof params.phone_capture === "boolean") {
        body.phone_capture = params.phone_capture;
      }

      if (typeof params.max_duration_seconds === "number" && params.max_duration_seconds > 0) {
        const cap = params.pipeline_type === "Speech_To_Speech" ? 3600 : 5400;
        body.max_call_duration_sec = Math.max(60, Math.min(cap, params.max_duration_seconds));
      }
      if (typeof params.ring_duration_sec === "number") {
        body.ring_duration_sec = Math.max(10, Math.min(30, Math.round(params.ring_duration_sec)));
      }
      if (typeof params.reminder_message_interval === "number") {
        body.reminder_message_interval = Math.max(0, params.reminder_message_interval);
      }
      if (
        typeof params.reminder_message_content === "string" &&
        params.reminder_message_content.trim()
      ) {
        body.reminder_message_content = params.reminder_message_content.trim().slice(0, 150);
      }
      if (typeof params.end_call_on_silence_sec === "number") {
        const minSilence =
          typeof params.reminder_message_interval === "number" &&
          params.reminder_message_interval > 0
            ? Math.max(15, params.reminder_message_interval + 5)
            : 15;
        body.end_call_on_silence_sec = Math.max(
          minSilence,
          Math.min(30, params.end_call_on_silence_sec),
        );
      }
      if (typeof params.end_call_on_hold_sec === "number") {
        body.end_call_on_hold_sec = Math.max(10, Math.min(60, params.end_call_on_hold_sec));
      }

      if (typeof params.ambient_noise === "boolean") {
        body.ambient_noise = params.ambient_noise;
      }
      if (params.background_sound !== undefined) {
        body.background_sound = params.background_sound;
      }
      if (typeof params.background_sound_volume === "number") {
        body.background_sound_volume = Math.max(0, Math.min(1, params.background_sound_volume));
      }
      if (params.denoising_mode !== undefined) {
        body.denoising_mode = params.denoising_mode;
      }
      if (params.denoise_strength === null || typeof params.denoise_strength === "number") {
        body.denoise_strength =
          params.denoise_strength === null
            ? null
            : Math.max(0, Math.min(4, params.denoise_strength));
      }

      if (params.transcriber_auto === true) {
        body.transcriber_auto = true;
      } else {
        if (params.transcriber_id !== undefined) {
          body.transcriber_id = params.transcriber_id;
        }
        if (typeof params.fallback_stt_enabled === "boolean") {
          body.fallback_stt_enabled = params.fallback_stt_enabled;
        }
        if (params.stt_fallback_transcriber_id !== undefined) {
          body.stt_fallback_transcriber_id = params.stt_fallback_transcriber_id;
        }
        if (
          params.stt_fallback_wait_ms === null ||
          typeof params.stt_fallback_wait_ms === "number"
        ) {
          body.stt_fallback_wait_ms =
            params.stt_fallback_wait_ms === null
              ? null
              : Math.max(0, Math.min(400, Math.round(params.stt_fallback_wait_ms)));
        }
      }

      if (typeof params.boost_dynamic_variables === "boolean") {
        body.boost_dynamic_variables = params.boost_dynamic_variables;
      }
      if (typeof params.boosted_keywords === "string") {
        const kw = sanitizeBoostedKeywords(params.boosted_keywords);
        if (kw) {
          body.boosted_keywords = kw;
        }
      }
      // Note: DialNexa returns 403 if predictive_preprocessing_enabled is explicitly set to false
      if (params.predictive_preprocessing_enabled === true) {
        body.predictive_preprocessing_enabled = true;
      }

      if (typeof params.voicemail_detection === "boolean") {
        body.voicemail_detection = params.voicemail_detection;
      }
      if (typeof params.hangup_on_voicemail === "boolean") {
        body.hangup_on_voicemail = params.hangup_on_voicemail;
      }
      if (typeof params.voicemail_message === "string" && params.voicemail_message.trim()) {
        body.voicemail_message = params.voicemail_message.trim();
      }
      if (
        params.pipeline_type !== "Speech_To_Speech" &&
        typeof params.answering_machine_handling_enabled === "boolean"
      ) {
        body.answering_machine_handling_enabled = params.answering_machine_handling_enabled;
      }

      if (Array.isArray(params.agent_functions)) {
        body.agent_functions = params.agent_functions;
      }
      if (Array.isArray(params.post_call_analysis)) {
        body.post_call_analysis = params.post_call_analysis;
      }
      if (
        params.post_call_analysis_llm_id !== undefined &&
        (params.post_call_analysis_llm_id !== null || !shouldCreate)
      ) {
        body.post_call_analysis_llm_id = params.post_call_analysis_llm_id;
      }
      if (Array.isArray(params.variable_sources)) {
        body.variable_sources = params.variable_sources;
      }
      if (params.goal !== undefined) {
        body.goal = params.goal;
      }
      if (params.goal_type) {
        body.goal_type = params.goal_type;
      }
      if (params.goal_steps !== undefined) {
        body.goal_steps = params.goal_steps;
      }
      if (params.goal_rules !== undefined) {
        body.goal_rules = params.goal_rules;
      }

      return body;
    };

    // 4. Send PATCH request to DialNexa (with retry on published version collision)
    let patchRes = await fetch(`https://api.dialnexa.com/v1/agents/${agentId}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(buildPatchBody(targetVersion)),
    });

    let patchData: { message?: string; error?: string; errors?: string[]; data?: { id?: string } } =
      {};
    const parseRes = async (r: Response) => {
      try {
        return (await r.json()) as typeof patchData;
      } catch {
        return {};
      }
    };
    patchData = await parseRes(patchRes);

    // If 403 "cannot patch an already published agent version" or 404, retry
    let retries = 0;
    while (
      !patchRes.ok &&
      retries < 2 &&
      (patchRes.status === 403 ||
        patchRes.status === 404 ||
        String(patchData.message).toLowerCase().includes("published") ||
        String(patchData.message).toLowerCase().includes("not found"))
    ) {
      targetVersion = retries === 0 ? currentVersionNum : targetVersion + 1;
      retries += 1;
      patchRes = await fetch(`https://api.dialnexa.com/v1/agents/${agentId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildPatchBody(targetVersion)),
      });
      patchData = await parseRes(patchRes);
    }

    if (!patchRes.ok) {
      const errMsg =
        (Array.isArray(patchData.errors) && patchData.errors.length > 0
          ? patchData.errors.join(", ")
          : undefined) ||
        patchData.message ||
        patchData.error ||
        `DialNexa PATCH failed with HTTP ${patchRes.status}`;
      console.warn("DialNexa agent sync warning:", errMsg);
      return {
        success: false,
        error: errMsg,
        outbound_from_number: outboundFromNumber,
        phone_number_id: outboundPhoneNumberId,
      };
    }

    const finalVersionNumber = Number(
      (
        patchData as {
          data?: { current_version_number?: string | number };
        }
      )?.data?.current_version_number || targetVersion,
    );

    if (params.phone_number_id?.trim()) {
      const requestedPhoneId = params.phone_number_id.trim();
      try {
        const attachRes = await fetch(
          `https://api.dialnexa.com/v1/agents/${agentId}/phone-numbers`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              phone_number_id: requestedPhoneId,
              direction: "outbound",
            }),
          },
        );
        if (!attachRes.ok) {
          let alreadyAttachedToThisAgent = false;
          if (attachRes.status === 409) {
            try {
              const verifyRes = await fetch(`https://api.dialnexa.com/v1/agents/${agentId}`, {
                headers: { Authorization: `Bearer ${apiKey}` },
              });
              if (verifyRes.ok) {
                const verifyJson = (await verifyRes.json().catch(() => ({}))) as {
                  data?: { outbound_phone_numbers?: Array<{ id?: string }> };
                };
                alreadyAttachedToThisAgent = (verifyJson?.data?.outbound_phone_numbers ?? []).some(
                  (n) => n?.id === requestedPhoneId,
                );
              }
            } catch {
              // If verification fails, surface the 409 error below
            }
          }
          if (!alreadyAttachedToThisAgent) {
            const attachErr = (await attachRes.json().catch(() => ({}))) as {
              message?: string;
              error?: string;
            };
            const errMsg =
              attachErr.message ||
              attachErr.error ||
              `DialNexa phone number assignment failed with HTTP ${attachRes.status}`;
            console.warn("DialNexa phone number assignment warning:", errMsg);
            return {
              success: false,
              agent_id: agentId,
              version_number: finalVersionNumber,
              voice_id: resolvedVoiceId,
              error: errMsg,
              outbound_from_number: outboundFromNumber,
              phone_number_id: outboundPhoneNumberId,
            };
          }
        }
      } catch (attachErr) {
        const errMsg = attachErr instanceof Error ? attachErr.message : String(attachErr);
        console.warn("DialNexa phone number assignment exception:", errMsg);
        return {
          success: false,
          agent_id: agentId,
          version_number: finalVersionNumber,
          voice_id: resolvedVoiceId,
          error: errMsg,
          outbound_from_number: outboundFromNumber,
          phone_number_id: outboundPhoneNumberId,
        };
      }
    }

    return {
      success: true,
      agent_id: agentId,
      version_number: finalVersionNumber,
      voice_id: resolvedVoiceId,
      outbound_from_number: outboundFromNumber,
      phone_number_id: outboundPhoneNumberId,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn("DialNexa agent sync exception:", errMsg);
    return {
      success: false,
      error: errMsg,
      outbound_from_number: outboundFromNumber,
      phone_number_id: outboundPhoneNumberId,
    };
  }
}
