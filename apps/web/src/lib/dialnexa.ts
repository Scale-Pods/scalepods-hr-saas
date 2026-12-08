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
  api_key?: string;
  createIfMissing?: boolean;
  voice?: string;
  voice_id?: string;
  voice_speed?: number;
  voice_pitch?: number;
  voice_temperature?: number;
  prompt?: string;
  first_message?: string;
  response_eagerness?: number;
  responsiveness?: number;
  interruption_sensitivity?: number;
  max_duration_seconds?: number;
  end_call_on_silence_sec?: number;
  ambient_noise?: boolean;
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
 * Synchronizes the agent prompt, greeting, selected voice, and conversation settings to DialNexa.
 * DialNexa requires updating the agent via PATCH /v1/agents/{agent_id} with is_published: true
 * so that outbound telephony places calls with the active voice and screening prompt.
 */
function buildDialnexaAgentPayload(params: SyncDialnexaAgentParams) {
  const company = params.company_name?.trim() || "ScalePods";
  const role = params.role_title?.trim() || "Open Position";
  const selectedVoiceKey = params.voice || params.voice_id;
  const agentName = getDialnexaVoiceName(selectedVoiceKey);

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

  fullPrompt += `\n\nInstructions for Telephony Call:\n- NEVER RE-INTRODUCE YOURSELF: Your opening greeting and self-introduction were ALREADY spoken to the candidate when the call connected. Do NOT introduce yourself again. NEVER say your name again, do NOT repeat your company name, and NEVER ask "do you have a few minutes?" or "is now a good time?" again. Acknowledge the candidate's confirmation in 2-4 words and immediately proceed to question 1.\n- STRICT CONFIGURED TOPICS ONLY: You must ONLY discuss the specific topics configured for this interview. You are strictly forbidden from bringing up unlisted questions, unlisted technical tools, unlisted criteria, or expanding the interview scope beyond the configured topics.\n- CRISP CALL CONCLUSION (NO FADING OR CUTOFF): When concluding the call, speak a short, confident, and audible farewell sentence (under 15-20 words) ending with a firm period or exclamation mark (e.g. "Thank you for your time today, {{candidate_name}}! Our recruiting team will review our notes and reach out via email. Have a great day, goodbye!"). NEVER trail off with ellipsis ("..."), trailing dashes, or quiet murmurs. Ensure speech remains clear, audible, and complete through the word "goodbye!".\n- Address the candidate warmly by their dynamic variable name {{candidate_name}}.\n- Keep all responses conversational, concise (1-2 sentences), and ask one question at a time.\n- Under no circumstances address the candidate as Gandla Manish unless their name is explicitly Gandla Manish.`;

  const resolvedVoiceId =
    (params.voice ? resolveDialnexaVoiceId(params.voice) : undefined) ||
    (params.voice_id ? resolveDialnexaVoiceId(params.voice_id) : undefined) ||
    (params.voice_id?.startsWith("voice_") ? params.voice_id : undefined) ||
    (params.voice?.startsWith("voice_") ? params.voice : undefined) ||
    DIALNEXA_VOICE_ID_MAP.aditi ||
    "voice_94226a7ff47a43";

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

  const shouldCreate =
    Boolean(params.createIfMissing) &&
    (!params.agent_id || params.agent_id === DEFAULT_DIALNEXA_AGENT_ID);
  let agentId = shouldCreate ? "" : params.agent_id || DEFAULT_DIALNEXA_AGENT_ID;

  let outboundFromNumber = DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER;
  let outboundPhoneNumberId = DEFAULT_DIALNEXA_PHONE_NUMBER_ID;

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
          title: `${role} (${agentName})`.slice(0, 70),
          prompt_text: fullPrompt,
          welcome_message: welcomeMsg,
          voice_id: resolvedVoiceId,
          voice_model_id: "mfl4be3m9z3xd4",
          llm_id: "llm_meqtu4wm4xh2c6",
          language_id: "lang_mfgsys4f62f0vb",
          transcriber_id: "trs_tr0deepnova3xx",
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
      const body: Record<string, unknown> = {
        version_number: vNum,
        version_title: `${agentName} - ${role}`,
        title: `${agentName} (${role})`,
        is_published: true, // Must be published for DialNexa outbound calls to execute this prompt and voice
        conversation_start_type: "agent", // DialNexa treats greeting as opening agent turn to avoid duplicate greetings
        voice_id: resolvedVoiceId,
        voice_model_id: "mfl4be3m9z3xd4", // Eleven Flash v2.5 model is required for DialNexa outbound telephony SIP audio streams
        prompt_text: fullPrompt,
        welcome_message: welcomeMsg,
        boost_dynamic_variables: true,
      };

      if (typeof params.voice_speed === "number" && params.voice_speed > 0) {
        body.voice_speed = params.voice_speed;
      }

      if (typeof params.voice_pitch === "number") {
        body.voice_pitch = params.voice_pitch;
      }

      if (typeof params.voice_temperature === "number" && params.voice_temperature > 0) {
        body.voice_temperature = params.voice_temperature;
      } else {
        body.voice_temperature = 0.65;
      }

      // Positive volume baseline to prevent carrier attenuation
      body.voice_volume = 0.5;

      if (typeof params.response_eagerness === "number") {
        body.response_eagerness = params.response_eagerness;
      }

      if (typeof params.responsiveness === "number") {
        body.responsiveness = params.responsiveness;
      }

      if (typeof params.interruption_sensitivity === "number") {
        body.interruption_sensitivity = params.interruption_sensitivity;
      }

      if (typeof params.max_duration_seconds === "number" && params.max_duration_seconds > 0) {
        body.max_call_duration_sec = params.max_duration_seconds;
      }

      if (typeof params.end_call_on_silence_sec === "number") {
        body.end_call_on_silence_sec = params.end_call_on_silence_sec;
      }

      if (typeof params.ambient_noise === "boolean") {
        body.ambient_noise = params.ambient_noise;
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

    let patchData: { message?: string; error?: string; data?: { id?: string } } = {};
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
