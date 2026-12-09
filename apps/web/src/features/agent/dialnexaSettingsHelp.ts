export interface DialnexaSettingHelpEntry {
  key: string;
  label: string;
  section: string;
  description: string;
  keywords: string[];
}

/**
 * Two-sentence explanations for every DialNexa Agent Studio section and setting.
 * Sentence 1 explains what the setting does.
 * Sentence 2 explains what happens if you change it and what it affects.
 */
export const DIALNEXA_SETTINGS_HELP: Record<string, DialnexaSettingHelpEntry> = {
  // Header Controls
  agent_title: {
    key: "agent_title",
    label: "Agent Title",
    section: "Header",
    description:
      "Sets the display name used to identify this voice agent across your studio and campaign selectors. Changing it updates how the agent appears in lists and logs without altering its live call behavior or prompt.",
    keywords: ["agent title", "name", "title"],
  },
  pipeline_type: {
    key: "pipeline_type",
    label: "Pipeline Type",
    section: "Header",
    description:
      "Chooses between a Cascaded pipeline (STT -> LLM -> TTS) and a unified Speech-to-Speech model for processing calls. Switching to Speech-to-Speech lowers response latency and disables separate Cascaded LLM and transcriber overrides.",
    keywords: ["pipeline", "cascaded", "speech to speech", "s2s"],
  },
  language_id: {
    key: "language_id",
    label: "Primary Language",
    section: "Header",
    description:
      "Sets the main language your agent speaks and expects from callers during screening conversations. Changing it updates speech recognition and voice pronunciation, and may affect which voices or accents sound natural.",
    keywords: ["primary language", "language", "english", "hindi"],
  },
  phone_number: {
    key: "phone_number",
    label: "Outbound Phone Number",
    section: "Header",
    description:
      "Assigns the caller ID number used when this agent places outbound screening or test calls. Changing or clearing it determines which verified telephony line appears on the candidate's phone and whether test calls can dial out.",
    keywords: ["phone number", "caller id", "outbound", "telephony"],
  },

  // Left Canvas: Prompt & Metadata
  welcome_message: {
    key: "welcome_message",
    label: "Welcome Message",
    section: "Prompt & Identity",
    description:
      "Defines the exact opening greeting spoken immediately when the candidate answers the call, with support for {{variable}} placeholders. Changing it alters the caller's first impression and determines whether dynamic candidate details are spoken upfront.",
    keywords: ["welcome message", "greeting", "first message", "opening"],
  },
  prompt_text: {
    key: "prompt_text",
    label: "Prompt",
    section: "Prompt & Identity",
    description:
      "Provides the core instructions, screening questions, tone, and conversation rules that guide the agent on every turn. Editing this directly changes what questions the agent asks, how it evaluates answers, and how it handles candidate responses.",
    keywords: ["prompt", "instructions", "system", "questions"],
  },
  version_title: {
    key: "version_title",
    label: "Version Title",
    section: "Prompt & Identity",
    description:
      "Labels the current configuration revision so your team can track prompt and setting iterations. Changing it only updates version metadata and has no effect on live call audio or AI responses.",
    keywords: ["version", "version title", "revision"],
  },
  description: {
    key: "description",
    label: "Description",
    section: "Prompt & Identity",
    description:
      "Stores an internal summary describing this agent's role or screening purpose for your recruiting team. Changing it updates the agent card summary in the studio without affecting call behavior.",
    keywords: ["description", "summary", "notes"],
  },
  timezone: {
    key: "timezone",
    label: "Timezone",
    section: "Prompt & Identity",
    description:
      "Sets the reference timezone used for scheduling references, date interpretation, and time-aware responses. Changing it shifts how the agent interprets and speaks dates or interview availability during calls.",
    keywords: ["timezone", "time zone", "clock", "schedule"],
  },
  system_prompt_text: {
    key: "system_prompt_text",
    label: "Static System Prompt",
    section: "Prompt & Identity",
    description:
      "Holds fixed, cacheable system instructions without dynamic {{variables}} that anchor the agent's baseline behavior. Changing it updates the static system context sent to the model and can affect prompt caching efficiency.",
    keywords: ["static system prompt", "system prompt", "system_prompt_text"],
  },
  folder_id: {
    key: "folder_id",
    label: "Folder ID",
    section: "Prompt & Identity",
    description:
      "Associates the agent with an optional DialNexa workspace folder identifier for organization. Changing it only updates folder grouping metadata and does not affect call execution.",
    keywords: ["folder", "folder id"],
  },
  agent_identity: {
    key: "agent_identity",
    label: "Agent Identity",
    section: "Prompt & Identity",
    description:
      "Defines the persona name and role identity the agent adopts when introducing itself to candidates. Changing it alters how the agent refers to itself and frames its authority during the conversation.",
    keywords: ["agent identity", "persona", "identity"],
  },
  agent_background: {
    key: "agent_background",
    label: "Agent Background",
    section: "Prompt & Identity",
    description:
      "Supplies background context about the company, team, or hiring context that the agent can draw on. Changing it updates the factual context available to the LLM when answering candidate questions.",
    keywords: ["agent background", "background", "company context"],
  },
  secondary_language_ids: {
    key: "secondary_language_ids",
    label: "Secondary Languages",
    section: "Prompt & Identity",
    description:
      "Lists additional languages the agent is permitted to understand or switch into if a candidate speaks them. Adding or removing languages expands or restricts multilingual handling during live calls.",
    keywords: ["secondary language", "multilingual", "languages"],
  },
  default_dynamic_variables: {
    key: "default_dynamic_variables",
    label: "Default Dynamic Variables",
    section: "Prompt & Identity",
    description:
      "Sets fallback key-value pairs for {{variable}} placeholders when a campaign or test call does not supply them. Changing these values updates both the variable preview and the fallback text spoken in live calls.",
    keywords: ["dynamic variables", "variables", "placeholders"],
  },

  // Section 1: LLM Settings
  section_llm: {
    key: "section_llm",
    label: "LLM Settings",
    section: "LLM Settings",
    description:
      "Controls which large language model powers the agent's reasoning, its creativity temperature, and automatic failover behavior. Changing these settings directly affects response intelligence, latency, and resilience if a provider slows down.",
    keywords: ["llm settings", "llm", "model", "ai model"],
  },
  llm_auto: {
    key: "llm_auto",
    label: "Auto LLM",
    section: "LLM Settings",
    description:
      "Lets DialNexa automatically select the optimal language model for low-latency voice conversations. Turning it off unlocks manual model selection, which lets you pin a specific LLM at the cost of managing speed and compatibility yourself.",
    keywords: ["auto llm", "automatic llm"],
  },
  llm_id: {
    key: "llm_id",
    label: "LLM Model",
    section: "LLM Settings",
    description:
      "Selects the specific language model used to generate the agent's conversational replies when Auto LLM is off. Changing the model alters reasoning quality, phrasing style, and response speed on every turn.",
    keywords: ["llm model", "llm_id", "gpt", "claude", "gemini"],
  },
  llm_temperature: {
    key: "llm_temperature",
    label: "LLM Temperature",
    section: "LLM Settings",
    description:
      "Controls how deterministic versus creative the language model is when wording its responses. Raising it produces more varied, conversational phrasing, while lowering it keeps answers strict, consistent, and tightly bound to your prompt.",
    keywords: ["temperature", "llm temperature", "creativity"],
  },
  fallback_llm_enabled: {
    key: "fallback_llm_enabled",
    label: "Fallback LLM",
    section: "LLM Settings",
    description:
      "Enables automatic switching to a backup LLM if the primary model times out or fails during a live call. Disabling it prevents failover and may cause awkward silences or dropped turns if the primary model experiences an outage.",
    keywords: ["fallback llm", "backup model", "failover"],
  },
  llm_fallback_model: {
    key: "llm_fallback_model",
    label: "Fallback LLM Model",
    section: "LLM Settings",
    description:
      "Specifies which backup model takes over when the primary LLM exceeds the fallback delay threshold. Changing it affects the tone and latency of recovery responses whenever failover triggers.",
    keywords: ["fallback model", "llm_fallback_model"],
  },
  llm_fallback_delay_ms: {
    key: "llm_fallback_delay_ms",
    label: "Fallback Delay",
    section: "LLM Settings",
    description:
      "Sets how many milliseconds to wait for the primary LLM before invoking the fallback model. Lowering it recovers faster from slow responses, while raising it gives the primary model more time before switching.",
    keywords: ["fallback delay", "delay ms", "timeout"],
  },
  predictive_preprocessing_enabled: {
    key: "predictive_preprocessing_enabled",
    label: "Predictive Preprocessing",
    section: "LLM Settings",
    description:
      "Pre-computes likely response context while the candidate is still finishing their sentence to cut perceived delay. Turning it off reduces speculative compute but can make turn-taking feel slightly slower.",
    keywords: ["predictive preprocessing", "latency", "preprocessing"],
  },

  // Section 2: Speech Settings
  section_speech: {
    key: "section_speech",
    label: "Speech Settings",
    section: "Speech Settings",
    description:
      "Configures the agent's synthetic voice, pacing, expressiveness, audio denoising, and optional ambient background sound. Changing these settings directly alters how natural, clear, and fast the agent sounds to candidates on the phone.",
    keywords: ["speech settings", "voice", "tts", "audio"],
  },
  voice_id: {
    key: "voice_id",
    label: "Voice",
    section: "Speech Settings",
    description:
      "Selects the voice persona and accent the agent uses to speak with candidates. Changing the voice immediately alters the speaker's gender, tone, and regional accent on future calls.",
    keywords: ["voice", "voice_id", "aditi", "persona"],
  },
  voice_model_id: {
    key: "voice_model_id",
    label: "Voice Model",
    section: "Speech Settings",
    description:
      "Specifies the underlying text-to-speech synthesis engine used to render the chosen voice. Changing it affects vocal clarity, prosody, and audio generation latency.",
    keywords: ["voice model", "voice_model_id", "tts model"],
  },
  voice_speed: {
    key: "voice_speed",
    label: "Voice Speed",
    section: "Speech Settings",
    description:
      "Adjusts how fast or slow the agent speaks relative to normal conversational pace. Increasing it shortens calls and sounds brisk, while decreasing it improves clarity for complex or non-native listeners.",
    keywords: ["voice speed", "speed", "pace"],
  },
  voice_temperature: {
    key: "voice_temperature",
    label: "Voice Temperature",
    section: "Speech Settings",
    description:
      "Controls vocal expressiveness and pitch variation in the synthesized speech output. Raising it adds livelier inflection, whereas lowering it produces a steadier, more uniform delivery.",
    keywords: ["voice temperature", "expressiveness", "inflection"],
  },
  voice_pitch: {
    key: "voice_pitch",
    label: "Voice Pitch",
    section: "Speech Settings",
    description:
      "Shifts the fundamental frequency of the agent's voice higher or lower from its baseline. Changing it alters perceived vocal warmth and tone without changing the speaking speed.",
    keywords: ["voice pitch", "pitch"],
  },
  speech_to_speech_english_accent: {
    key: "speech_to_speech_english_accent",
    label: "Speech-to-Speech English Accent",
    section: "Speech Settings",
    description:
      "Sets the English pronunciation accent when running in unified Speech-to-Speech pipeline mode. Changing it switches the agent's spoken English between Indian, British, and American accents.",
    keywords: ["accent", "english accent", "speech to speech accent"],
  },
  denoising_mode: {
    key: "denoising_mode",
    label: "Denoising Mode",
    section: "Speech Settings",
    description:
      "Determines whether audio filtering removes only background noise or also suppresses nearby competing speech. Changing it helps isolate the candidate's voice in busy environments but overly aggressive filtering may clip soft speakers.",
    keywords: ["denoising", "noise cancellation", "denoising mode"],
  },
  denoise_strength: {
    key: "denoise_strength",
    label: "Denoise Strength",
    section: "Speech Settings",
    description:
      "Sets how aggressively background noise is suppressed on incoming caller audio from level 0 to 4. Increasing it cleans up noisy calls, while setting it too high can make quiet voices sound muffled.",
    keywords: ["denoise strength", "noise suppression"],
  },
  ambient_noise: {
    key: "ambient_noise",
    label: "Ambient Noise",
    section: "Speech Settings",
    description:
      "Adds subtle background room ambience behind the agent's voice so calls feel less sterile or robotic. Enabling it reveals soundscape and volume controls and subtly changes the call's acoustic atmosphere.",
    keywords: ["ambient noise", "background noise"],
  },
  background_sound: {
    key: "background_sound",
    label: "Background Sound",
    section: "Speech Settings",
    description:
      "Chooses the ambient environment track played softly when Ambient Noise is enabled. Changing it switches between coffee shop, office, crowded room, or contact center audio.",
    keywords: ["background sound", "coffee shop", "office", "contact center"],
  },
  background_sound_volume: {
    key: "background_sound_volume",
    label: "Background Volume",
    section: "Speech Settings",
    description:
      "Controls how loud the ambient background sound track plays relative to the agent's voice. Raising it makes the environment more noticeable, while lowering it keeps the agent's speech crisp and dominant.",
    keywords: ["background volume", "ambient volume"],
  },
  emotion_tags_enabled: {
    key: "emotion_tags_enabled",
    label: "Emotion Tags",
    section: "Speech Settings",
    description:
      "Allows the speech engine to interpret emotional cues for more empathetic or expressive delivery. Turning it off keeps vocal delivery neutral and predictable across all responses.",
    keywords: ["emotion tags", "emotion"],
  },

  // Section 3: Transcription Settings
  section_transcription: {
    key: "section_transcription",
    label: "Transcription Settings",
    section: "Transcription Settings",
    description:
      "Manages speech-to-text recognition, backup transcriber failover, and domain keyword boosting for accurate transcripts. Changing these settings affects how accurately the agent hears candidate names, technical terms, and accents.",
    keywords: ["transcription settings", "stt", "transcriber", "speech to text"],
  },
  transcriber_auto: {
    key: "transcriber_auto",
    label: "Auto Transcriber",
    section: "Transcription Settings",
    description:
      "Automatically selects the best speech-to-text engine for your chosen language and pipeline. Turning it off lets you pick a manual transcriber, which affects recognition accuracy and transcription latency.",
    keywords: ["auto transcriber", "automatic stt"],
  },
  transcriber_id: {
    key: "transcriber_id",
    label: "Transcriber",
    section: "Transcription Settings",
    description:
      "Selects the specific speech-to-text model used to convert caller audio into text when Auto Transcriber is off. Changing it alters transcription accuracy for regional accents and noisy phone lines.",
    keywords: ["transcriber", "transcriber_id", "deepgram", "whisper"],
  },
  fallback_stt_enabled: {
    key: "fallback_stt_enabled",
    label: "Fallback STT",
    section: "Transcription Settings",
    description:
      "Enables automatic failover to a secondary speech-to-text provider if the primary transcriber stalls. Disabling it removes STT redundancy and could delay turn detection during provider hiccups.",
    keywords: ["fallback stt", "backup transcriber"],
  },
  stt_fallback_transcriber_id: {
    key: "stt_fallback_transcriber_id",
    label: "Fallback Transcriber",
    section: "Transcription Settings",
    description:
      "Chooses which backup speech-to-text engine handles transcription when primary STT failover triggers. Changing it determines the accuracy and language support of fallback transcription.",
    keywords: ["fallback transcriber", "stt_fallback_transcriber_id"],
  },
  stt_fallback_wait_ms: {
    key: "stt_fallback_wait_ms",
    label: "Fallback Wait",
    section: "Transcription Settings",
    description:
      "Sets the wait threshold in milliseconds before switching from the primary transcriber to the fallback STT engine. Lowering it speeds up recovery from stalls, while raising it avoids unnecessary provider switches.",
    keywords: ["fallback wait", "stt_fallback_wait_ms"],
  },
  boosted_keywords: {
    key: "boosted_keywords",
    label: "Boosted Keywords",
    section: "Transcription Settings",
    description:
      "Biases speech recognition toward specific role terms, company names, or technical acronyms you list. Adding or editing keywords improves transcript accuracy for jargon without changing how the agent speaks.",
    keywords: ["boosted keywords", "keywords", "vocabulary"],
  },
  boost_dynamic_variables: {
    key: "boost_dynamic_variables",
    label: "Boost Dynamic Variables",
    section: "Transcription Settings",
    description:
      "Automatically boosts speech recognition for values passed in {{dynamic_variables}} such as candidate or company names. Turning it off may cause the transcriber to misspell proper nouns in the transcript.",
    keywords: ["boost dynamic variables", "dynamic variable boost"],
  },

  // Section 4: Call Settings
  section_call: {
    key: "section_call",
    label: "Call Settings",
    section: "Call Settings",
    description:
      "Controls call duration limits, silence/hold timeouts, turn-taking responsiveness, contact capture, and voicemail behavior. Changing these settings affects when calls hang up, how interruptions feel, and how unanswered calls are handled.",
    keywords: ["call settings", "duration", "voicemail", "interruption", "silence"],
  },
  max_call_duration_sec: {
    key: "max_call_duration_sec",
    label: "Max Call Duration",
    section: "Call Settings",
    description:
      "Caps the total length of a phone call in seconds before the system automatically ends it. Raising it allows longer interviews, while lowering it prevents runaway call minutes and cuts off overtime calls.",
    keywords: ["max call duration", "duration", "call length"],
  },
  ring_duration_sec: {
    key: "ring_duration_sec",
    label: "Ring Duration",
    section: "Call Settings",
    description:
      "Sets how many seconds an outbound call rings before giving up as unanswered. Increasing it gives candidates more time to pick up, while decreasing it moves through call queues faster.",
    keywords: ["ring duration", "ringing", "timeout"],
  },
  end_call_on_silence_sec: {
    key: "end_call_on_silence_sec",
    label: "End Call on Silence",
    section: "Call Settings",
    description:
      "Automatically disconnects the call after this many seconds of continuous silence from the caller. Lowering it frees lines quickly on dead air, while raising it gives thoughtful candidates more time to pause.",
    keywords: ["end call on silence", "silence", "hangup"],
  },
  end_call_on_hold_sec: {
    key: "end_call_on_hold_sec",
    label: "End Call on Hold",
    section: "Call Settings",
    description:
      "Disconnects the call if the caller places the agent on hold or inactive audio for the configured duration. Changing it controls how long the agent waits on hold before hanging up.",
    keywords: ["end call on hold", "hold"],
  },
  reminder_message_interval: {
    key: "reminder_message_interval",
    label: "Reminder Interval",
    section: "Call Settings",
    description:
      "Sets how many seconds of caller silence elapse before the agent speaks a gentle check-in reminder. Changing it controls how quickly the agent nudges a quiet candidate before the silence hangup triggers.",
    keywords: ["reminder interval", "check-in", "silence reminder"],
  },
  reminder_message_content: {
    key: "reminder_message_content",
    label: "Reminder Message",
    section: "Call Settings",
    description:
      "Defines the exact phrase the agent speaks when a caller goes quiet for the reminder interval. Changing it customizes the nudge wording candidates hear during pauses.",
    keywords: ["reminder message", "are you still there"],
  },
  response_eagerness: {
    key: "response_eagerness",
    label: "Response Eagerness",
    section: "Call Settings",
    description:
      "Controls how quickly the agent jumps in to reply after the candidate pauses speaking. Raising it makes replies snappier but risks cutting off mid-thought pauses, while lowering it waits longer to ensure the caller finished.",
    keywords: ["response eagerness", "turn taking", "latency"],
  },
  interruption_sensitivity: {
    key: "interruption_sensitivity",
    label: "Interruption Sensitivity",
    section: "Call Settings",
    description:
      "Adjusts how easily the caller's voice can interrupt and stop the agent while it is speaking. Raising it makes the agent yield immediately to barge-in speech, while lowering it prevents background noise from cutting the agent off.",
    keywords: ["interruption sensitivity", "barge in", "interrupt"],
  },
  listening_backchannel: {
    key: "listening_backchannel",
    label: "Listening Backchannel",
    section: "Call Settings",
    description:
      "Enables short natural acknowledgments like 'uh-huh' or 'got it' while the candidate is speaking. Turning it off keeps the agent completely silent until it is ready to take its full turn.",
    keywords: ["listening backchannel", "backchannel", "acknowledgment"],
  },
  listening_backchannel_frequency: {
    key: "listening_backchannel_frequency",
    label: "Backchannel Frequency",
    section: "Call Settings",
    description:
      "Controls how often the agent inserts brief listening acknowledgments during long candidate answers. Raising it makes the agent sound more active, while lowering it reduces interruptions during monologues.",
    keywords: ["backchannel frequency", "frequency"],
  },
  email_capture: {
    key: "email_capture",
    label: "Email Capture",
    section: "Call Settings",
    description:
      "Instructs the call pipeline to actively listen for and extract spoken email addresses accurately. Turning it off disables specialized email-spelling capture during the call.",
    keywords: ["email capture", "email"],
  },
  phone_capture: {
    key: "phone_capture",
    label: "Phone Capture",
    section: "Call Settings",
    description:
      "Optimizes recognition and extraction when a caller reads out a phone number during the call. Turning it off disables specialized digit-sequence capture for spoken phone numbers.",
    keywords: ["phone capture", "phone number capture"],
  },
  answering_machine_handling_enabled: {
    key: "answering_machine_handling_enabled",
    label: "Answering Machine Handling",
    section: "Call Settings",
    description:
      "Enables detection of carrier greetings and answering machines on outbound calls. Turning it off means the agent treats automated greetings like a live human speaker.",
    keywords: ["answering machine", "amd"],
  },
  voicemail_detection: {
    key: "voicemail_detection",
    label: "Voicemail Detection",
    section: "Call Settings",
    description:
      "Detects when an outbound call reaches a candidate's voicemail box instead of a live person. Changing it determines whether voicemail hangup or custom voicemail message rules are triggered.",
    keywords: ["voicemail detection", "voicemail"],
  },
  hangup_on_voicemail: {
    key: "hangup_on_voicemail",
    label: "Hangup on Voicemail",
    section: "Call Settings",
    description:
      "Automatically ends the call as soon as voicemail is detected without leaving a message. Turning it off allows the agent to stay on the line and deliver your configured voicemail message instead.",
    keywords: ["hangup on voicemail", "hangup"],
  },
  voicemail_message: {
    key: "voicemail_message",
    label: "Voicemail Message",
    section: "Call Settings",
    description:
      "Specifies the message the agent leaves when voicemail is detected and Hangup on Voicemail is off. Changing it updates what candidates hear in their missed-call voicemail.",
    keywords: ["voicemail message", "leave message"],
  },

  // Section 5: Knowledge Base & Memory
  section_knowledge: {
    key: "section_knowledge",
    label: "Knowledge Base & Memory",
    section: "Knowledge Base & Memory",
    description:
      "Connects reference documents and cross-call contact memory so the agent can answer factual questions and remember returning candidates. Changing these settings affects retrieval depth, relevance filtering, and whether caller facts persist across calls.",
    keywords: ["knowledge base", "kb", "memory", "rag"],
  },
  lead_memory_enabled: {
    key: "lead_memory_enabled",
    label: "Recall Contact Memory",
    section: "Knowledge Base & Memory",
    description:
      "Loads stored facts and prior call context for the candidate's phone number at the start of a call. Turning it off makes every call start fresh without referencing previous conversations.",
    keywords: ["recall contact memory", "lead memory", "recall"],
  },
  lead_memory_save_enabled: {
    key: "lead_memory_save_enabled",
    label: "Save Contact Memory",
    section: "Knowledge Base & Memory",
    description:
      "Saves key details learned during the call back to the contact's persistent memory profile. Turning it off prevents the agent from updating contact memory after the call ends.",
    keywords: ["save contact memory", "save memory"],
  },
  kb_max_chunks: {
    key: "kb_max_chunks",
    label: "Max Chunks",
    section: "Knowledge Base & Memory",
    description:
      "Sets the maximum number of knowledge-base passages retrieved and injected into the prompt per turn. Raising it provides richer context for detailed answers, while lowering it keeps prompts leaner and faster.",
    keywords: ["max chunks", "kb_max_chunks", "chunks"],
  },
  kb_min_score: {
    key: "kb_min_score",
    label: "Min Score",
    section: "Knowledge Base & Memory",
    description:
      "Sets the minimum semantic similarity threshold a knowledge-base chunk must meet to be used. Raising it enforces stricter relevance, while lowering it allows broader matches when candidate questions are phrased loosely.",
    keywords: ["min score", "kb_min_score", "similarity"],
  },

  // Section 6: Functions
  section_functions: {
    key: "section_functions",
    label: "Functions",
    section: "Functions",
    description:
      "Equips the agent with callable tools such as ending calls, transferring to a recruiter, checking calendars, or hitting custom webhooks. Adding or editing functions changes what real-time actions the agent can trigger mid-conversation.",
    keywords: ["functions", "tools", "webhook", "transfer", "calendar", "end_call"],
  },

  // Section 7: Post-Call Analysis
  section_postcall: {
    key: "section_postcall",
    label: "Post-Call Analysis",
    section: "Post-Call Analysis",
    description:
      "Defines the structured data fields and extraction LLM run automatically on the transcript after each call finishes. Changing these fields determines what structured scores, booleans, and summaries appear in candidate reports and webhooks.",
    keywords: ["post-call analysis", "post call", "extraction", "fields"],
  },
  post_call_analysis_llm_id: {
    key: "post_call_analysis_llm_id",
    label: "Post-Call Extraction LLM",
    section: "Post-Call Analysis",
    description:
      "Chooses which language model analyzes the completed call transcript to populate your post-call extraction fields. Changing it affects extraction accuracy and formatting without impacting live call latency.",
    keywords: ["post call llm", "extraction llm"],
  },

  // Dynamic Variables & Variable Sources
  section_dynamic: {
    key: "section_dynamic",
    label: "Dynamic Variables",
    section: "Dynamic Variables",
    description:
      "Configures fallback variable values and pre-call HTTP lookup endpoints that populate {{variable}} placeholders before a call begins. Changing these updates both live template substitution and automated CRM data fetching.",
    keywords: ["dynamic variables", "variable sources", "placeholders"],
  },
  variable_sources: {
    key: "variable_sources",
    label: "Variable Sources",
    section: "Dynamic Variables",
    description:
      "Calls up to five external HTTP endpoints before each call to map JSON response fields into dynamic variables. Adding or editing sources changes where pre-call candidate context is fetched, with per-call values taking priority over fetched values.",
    keywords: ["variable sources", "crm lookup", "pre-call http"],
  },
  audio_cache_enabled: {
    key: "audio_cache_enabled",
    label: "Audio Cache",
    section: "Speech Settings",
    description:
      "Caches synthesized TTS audio for repeated phrases to reduce response latency on live calls. It is enabled by default on DialNexa and can only be turned off by DialNexa administrators.",
    keywords: ["audio cache", "tts cache"],
  },

  // Agent Goal
  section_goal: {
    key: "section_goal",
    label: "Agent Goal",
    section: "Agent Goal",
    description:
      "Defines the overarching objective and optional step-by-step evaluation criteria for measuring whether a call succeeded. Changing the goal or its step rules updates post-call goal evaluation without altering live call audio.",
    keywords: ["agent goal", "goal", "linear", "non_linear"],
  },
  goal: {
    key: "goal",
    label: "Goal Statement",
    section: "Agent Goal",
    description:
      "Describes in up to 2,000 characters what the agent should achieve on each call. Updating or clearing it changes how DialNexa evaluates whether the call met its objective.",
    keywords: ["goal statement", "goal"],
  },
  goal_type: {
    key: "goal_type",
    label: "Goal Type",
    section: "Agent Goal",
    description:
      "Selects between a primary single-sentence goal, an ordered linear step sequence, or a non-linear step evaluation with custom rules. Changing it determines whether ordered steps or custom evaluation rules are required.",
    keywords: ["goal type", "primary", "linear", "non_linear"],
  },
  goal_steps: {
    key: "goal_steps",
    label: "Goal Steps",
    section: "Agent Goal",
    description:
      "Lists 2 to 8 concrete milestones that should happen during the call for linear or non-linear goals. Adding, reordering, or editing steps changes the exact checkpoints evaluated after each call.",
    keywords: ["goal steps", "milestones"],
  },
  goal_rules: {
    key: "goal_rules",
    label: "Goal Rules",
    section: "Agent Goal",
    description:
      "Specifies in plain text how non-linear goal steps determine Goal met, Partly met, or Not met outcomes. Editing these rules changes the scoring logic applied to non-linear step evaluations.",
    keywords: ["goal rules", "non_linear rules"],
  },
};

export function buildDialnexaKnowledgeSummary(): string {
  const entries = Object.values(DIALNEXA_SETTINGS_HELP);
  const grouped = new Map<string, DialnexaSettingHelpEntry[]>();
  for (const entry of entries) {
    const list = grouped.get(entry.section) ?? [];
    list.push(entry);
    grouped.set(entry.section, list);
  }

  const lines: string[] = [
    "DialNexa Agent Studio Configuration Reference:",
    "Every setting below includes what it does and what changing it affects.",
  ];

  for (const [section, items] of grouped.entries()) {
    lines.push(`\n## ${section}`);
    for (const item of items) {
      lines.push(`- **${item.label}**: ${item.description}`);
    }
  }

  return lines.join("\n");
}

export function findDialnexaSettingMatch(query: string): DialnexaSettingHelpEntry[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];

  const entries = Object.values(DIALNEXA_SETTINGS_HELP);
  const scored: Array<{ entry: DialnexaSettingHelpEntry; score: number }> = [];

  for (const entry of entries) {
    let score = 0;
    const labelLower = entry.label.toLowerCase();
    if (q.includes(labelLower)) score += 10;
    for (const kw of entry.keywords) {
      if (q.includes(kw.toLowerCase())) {
        score += kw.length > 5 ? 6 : 3;
      }
    }
    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 4).map((s) => s.entry);
}
