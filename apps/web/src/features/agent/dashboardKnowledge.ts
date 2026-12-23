import {
  buildDialnexaKnowledgeSummary,
  DIALNEXA_SETTINGS_HELP,
  findDialnexaSettingMatch,
} from "@/features/agent/dialnexaSettingsHelp";

export interface DashboardAgentActionButton {
  label: string;
  href: string;
  isExternal?: boolean;
}

export interface DashboardAgentResponse {
  reply: string;
  suggestions?: string[];
  actionButtons?: DashboardAgentActionButton[];
  ticketId?: string;
}

export const PLATFORM_KNOWLEDGE = {
  campaigns: {
    title: "Hiring Campaigns & Drives",
    summary:
      "Campaigns allow you to define job specifications, create multiple evaluation stages, and track candidate pipelines automatically.",
    steps: [
      "Navigate to Campaigns in the sidebar.",
      "Click 'New Campaign' in the top-right toolbar.",
      "Step 0 (Basics): Enter role name, openings (0 to infinite), hiring dates, and paste or upload the Job Description document.",
      "Step 1 (Rounds): Choose evaluation formats (AI Resume Screen, DialNexa Voice Phone Call, AI Video Interview, Human Interview, Practical Assignment) and set cutoff threshold scores (0-100).",
      "Step 2 (Channels & Cadence): Configure touchpoint intervals across Email and WhatsApp.",
    ],
    limits: {
      free: "1 open campaign",
      basic: "5 open campaigns",
      growth: "Unlimited open campaigns",
      enterprise: "Unlimited open campaigns",
    },
  },
  resumeScreening: {
    title: "AI Resume Screening & Ranking",
    summary:
      "Automated extraction and evaluation of candidate CVs benchmarked directly against your campaign's Job Description.",
    features: [
      "Accepts single PDF documents or bulk ZIP archives containing multiple candidate resumes.",
      "Scores each applicant on a 0-100 scale based on technical skills, experience relevance, and role qualifications.",
      "Detects key strengths, missing prerequisites, and provides hiring manager summary notes.",
    ],
  },
  voiceScreening: {
    title: "DialNexa AI Voice Phone Screening",
    summary:
      "ScalePods proprietary conversational Voice AI engine that autonomously calls candidates on the phone to conduct verbal pre-screening.",
    steps: [
      "1. Create a DialNexa account at https://app.dialnexa.com, add credits/countries, and generate an API key in DialNexa Settings -> API Keys.",
      "2. In ScalePods Settings (/settings), connect your DialNexa API key and sync or purchase an outbound phone number.",
      "3. In Settings -> Voice Agents, click Create Voice Agent to launch DialNexa Agent Studio (choose a preset or Build Full Custom Agent from scratch).",
      "4. Configure Welcome Message, Prompt, LLM, Speech, Transcription, Call Settings, Knowledge Base & Memory, Functions, and Post-Call Analysis, run a Test Call, and publish.",
      "5. Select your published Voice Agent in any Campaign's Voice Screening round.",
    ],
    features: [
      "Select voice persona (Aditi, Maya, David, etc.) and calibrate speech speed (0.25x to 4.0x), pitch, and temperature.",
      "Choose between Cascaded (STT -> LLM -> TTS) and unified Speech-to-Speech pipelines.",
      "Configure LLM Settings, Speech Settings, Transcription Settings, Call Settings, Knowledge Base & Memory, Functions, and Post-Call Analysis.",
      "Automated call recording playback, sentiment scoring, and verbatim transcripts inside the candidate details page.",
      "Available on Basic (20 calls/mo), Growth (100 calls/mo), and Enterprise plans.",
    ],
    configurationReference: DIALNEXA_SETTINGS_HELP,
    configurationSummary: buildDialnexaKnowledgeSummary(),
  },
  interviews: {
    title: "AI & Human Interview Stages",
    summary:
      "Multi-stage evaluation support including vision-proctored AI video interviews and recruiter calendar bookings.",
    features: [
      "AI Video Interviews: Real-time webcam proctoring monitoring gaze direction, multi-face presence, and candidate spoken answers.",
      "Human Recruiter Interviews: Direct Google Calendar sync with self-serve candidate booking slots.",
      "Practical Assignments: Configurable project briefs, deadline countdowns, and automated AI scoring upon submission.",
    ],
  },
  whatsapp: {
    title: "WhatsApp Business Integration & Dashboard",
    summary:
      "Connect your company WhatsApp Business Account via Meta Embedded Signup, view date-filtered candidate replies, build/edit Meta templates, monitor number health, and run WhatsApp Flows.",
    steps: [
      "1. Connect in Settings (/settings): Under Channel Identities & Integrations -> WhatsApp Business Channel, click Connect WhatsApp Business and complete Meta Embedded Signup (Growth+ plans).",
      "2. Open WhatsApp Dashboard (/whatsapp): Click Open Dashboard on the WhatsApp card in Settings.",
      "3. View Replies & Filter by Date: In Overview & Replies, pick Today, Last 7 Days, Last 30 Days, or custom From/To dates and filter by Candidate Replies Only. Click Reply Here to respond inline.",
      "4. Create or Edit Meta Templates: In the Templates tab, click + New Template (supports Text/Image/Video/PDF Headers, Body variables, Footers, Buttons, Authentication OTP, and Live Preview) or click Edit on any existing template with a Meta ID.",
      "5. Number Health & Flows: Check Meta Quality Rating (GREEN/YELLOW/RED), update your WhatsApp Business Profile, and publish prebuilt Candidate Screening or Slot Picker Flows.",
    ],
  },
  offers: {
    title: "Offer AI Generation & Dispatch",
    summary:
      "Transform employment agreements into automated templates with AI variable extraction and candidate email dispatch.",
    features: [
      "Upload custom Word/PDF offer letters or select pre-built master templates.",
      "AI automatically extracts dynamic placeholders like {{CANDIDATE_NAME}}, {{ROLE}}, {{SALARY}}, {{START_DATE}}.",
      "Interactive in-browser editing before compiling to a verified PDF and emailing to the candidate.",
    ],
  },
  billing: {
    title: "Subscription Plans & Razorpay Billing",
    summary:
      "Transparent pricing tiers supporting high-growth recruiting teams. Upgrade anytime via Razorpay.",
    plans: [
      {
        name: "Free Tier",
        price: "$0/mo",
        limit: "15 resume screens, 1 active campaign, 1 AI interview credit",
      },
      {
        name: "Basic Plan",
        price: "$149/mo",
        limit: "500 resume screens, 10 AI interviews, 100 voice screening calls",
      },
      {
        name: "Growth Plan",
        price: "$349/mo",
        limit:
          "Unlimited resume screens, 100 AI interviews, 200 AI voice calls, assignments, calendar sync",
      },
      {
        name: "Enterprise Plan",
        price: "$1,099/mo or custom",
        limit:
          "Unlimited resume screens, 6+ custom stages, dedicated RBAC team workspaces, 24/7 SLA",
      },
    ],
  },
};

export function getScalePodsDashboardAnswer(message: string): DashboardAgentResponse {
  const q = message.toLowerCase().trim();

  // Support / Help request
  if (
    q.includes("support") ||
    q.includes("human") ||
    q.includes("contact") ||
    q.includes("email") ||
    q.includes("ticket") ||
    q.includes("issue") ||
    q.includes("bug") ||
    q.includes("error") ||
    q.includes("not working") ||
    q.includes("help")
  ) {
    return {
      reply:
        "I'm here to help! If you're encountering an issue or need assistance from our engineering and support team, click **'Email Support'** below or let me know what you need, and I will dispatch a support ticket directly to our engineers.\n\n" +
        "You can also reach our team directly on WhatsApp at **+91 98672 71848** or email **info@scalepods.co**.",
      suggestions: [
        "Submit support ticket",
        "How do I create a campaign?",
        "What are the plan limits?",
      ],
      actionButtons: [
        { label: "Open Campaigns", href: "/campaigns" },
        {
          label: "WhatsApp Support (+91 98672 71848)",
          href: "https://wa.me/919867271848",
          isExternal: true,
        },
      ],
    };
  }

  const isWhatsAppQuery =
    q.includes("whatsapp") ||
    q.includes("waba") ||
    q.includes("meta template") ||
    q.includes("24h") ||
    q.includes("24-hour") ||
    q.includes("embedded signup") ||
    (q.includes("template") && !q.includes("offer")) ||
    (q.includes("replies") && !q.includes("email"));

  if (isWhatsAppQuery) {
    return {
      reply:
        "### WhatsApp Business Integration & Dashboard\n\n" +
        "1. **Connect Your Number:** Go to **Settings** (`/settings`) → **WhatsApp Business Channel** and click **Connect WhatsApp Business** to link your WABA via Meta Embedded Signup (Growth & Enterprise plans; otherwise ScalePods uses the managed fallback line).\n" +
        "2. **View Replies & Filter by Date:** Click **Open Dashboard** on the WhatsApp card in Settings (opens `/whatsapp`). In **Overview & Replies**, filter by **Today / 7d / 30d / custom From–To dates** and **Candidate Replies Only**, then click **Reply Here** to chat inline or send an approved template if the 24-hour window is closed.\n" +
        "3. **Create or Edit Templates:** In the **Templates** tab on `/whatsapp`, click **+ New Template** (supports Text/Image/Video/PDF Headers, Body variables, Footers, Buttons, Authentication OTP, and Live Preview) or click **Edit** on any existing template.\n" +
        "4. **Health, Profile & Flows:** Check your Meta Quality Rating (`GREEN`/`YELLOW`/`RED`), edit your Business Profile, and publish prebuilt **WhatsApp Flows** (Screening & Slot Picker) from the other tabs.\n" +
        "5. **Mobile App Coexistence:** Use **Connect Mobile App (Coexistence)** in Settings to keep using your WhatsApp Business mobile app alongside ScalePods — mobile replies mirror automatically (`smb_message_echoes`) and you can sync contacts & chat history from `/whatsapp`.\n" +
        "6. **AI Reply Agent:** Toggle **WhatsApp AI Reply Agent** in Settings and upload FAQ/JD knowledge documents for automated 24-hour window replies.",
      suggestions: [
        "Where do I see WhatsApp replies?",
        "How do I edit a WhatsApp template?",
        "How does the 24-hour WhatsApp window work?",
      ],
      actionButtons: [
        { label: "Open WhatsApp Dashboard", href: "/whatsapp" },
        { label: "WhatsApp Settings", href: "/settings" },
        { label: "Setup Guide", href: "/guide/whatsapp-setup" },
      ],
    };
  }

  const isAgentCreationQuery =
    (q.includes("create") ||
      q.includes("build") ||
      q.includes("setup") ||
      q.includes("set up") ||
      q.includes("how do i")) &&
    (q.includes("voice agent") ||
      q.includes("custom agent") ||
      q.includes("dialnexa") ||
      q.includes("agent studio"));

  // Specific DialNexa setting questions (skip when user is asking how to create/setup an agent)
  const matchedDialnexaSettings = isAgentCreationQuery ? [] : findDialnexaSettingMatch(q);
  if (matchedDialnexaSettings.length > 0) {
    const details = matchedDialnexaSettings
      .map((entry) => `- **${entry.label}** _(${entry.section})_: ${entry.description}`)
      .join("\n");

    return {
      reply:
        "### DialNexa Configuration Details\n\n" +
        details +
        "\n\nYou can also hover or focus any setting in **DialNexa Agent Studio** to see its two-sentence guide.",
      suggestions: [
        "Explain Cascaded vs Speech-to-Speech",
        "How do Response Eagerness and Interruption Sensitivity work?",
        "How does Post-Call Analysis work?",
      ],
      actionButtons: [
        { label: "Open Voice Settings", href: "/settings" },
        { label: "Configure in Campaigns", href: "/campaigns" },
      ],
    };
  }

  // Voice screening / DialNexa general configuration & custom agent creation
  if (
    q.includes("voice") ||
    q.includes("dialnexa") ||
    q.includes("phone") ||
    q.includes("call") ||
    q.includes("audio") ||
    q.includes("agent studio") ||
    q.includes("configure agent") ||
    q.includes("custom agent") ||
    q.includes("create agent")
  ) {
    return {
      reply:
        "### How to Create & Configure a Custom Voice Agent (DialNexa)\n\n" +
        "To create a custom AI voice agent in ScalePods, you first connect your DialNexa account and then build the agent in **Settings**:\n\n" +
        "1. **Create & Connect a DialNexa Account:** Sign up at **app.dialnexa.com**, verify your email, add wallet credits/enable countries, and generate an API key under **Settings -> API Keys**. Then open ScalePods **Settings** (`/settings`), paste your API key to connect DialNexa, and buy or sync a phone number.\n" +
        "2. **Create Your Voice Agent in Settings:** Go to **Settings -> Voice Agents** and click **Create Voice Agent**. Choose a **Recommended Preset** or click **Build Full Custom Agent** to open **DialNexa Agent Studio**.\n" +
        "3. **Configure Your Agent:** Set your **Welcome Message**, **Prompt**, **Pipeline Type** (`Cascaded` or `Speech-to-Speech`), and **Phone Number**, then fine-tune the 7 Studio sections:\n" +
        `   - **LLM Settings:** ${DIALNEXA_SETTINGS_HELP.section_llm.description}\n` +
        `   - **Speech Settings:** ${DIALNEXA_SETTINGS_HELP.section_speech.description}\n` +
        `   - **Transcription Settings:** ${DIALNEXA_SETTINGS_HELP.section_transcription.description}\n` +
        `   - **Call Settings:** ${DIALNEXA_SETTINGS_HELP.section_call.description}\n` +
        `   - **Knowledge Base & Memory:** ${DIALNEXA_SETTINGS_HELP.section_knowledge.description}\n` +
        `   - **Functions & Post-Call Analysis:** ${DIALNEXA_SETTINGS_HELP.section_postcall.description}\n` +
        "4. **Test & Publish:** Run a **Test Call** right from the studio header, click **Create Agent & Publish**, and then select your published agent inside any Campaign's Voice Screening round.\n\n" +
        "Ask me about any specific setting (e.g., *LLM Temperature*, *Response Eagerness*, *Voicemail Detection*, or *Boosted Keywords*) for exact details!",
      suggestions: [
        "Explain Cascaded vs Speech-to-Speech",
        "How do Response Eagerness and Interruption Sensitivity work?",
        "How does Voicemail Detection work?",
      ],
      actionButtons: [
        { label: "Open Voice Settings", href: "/settings" },
        { label: "Configure in Campaigns", href: "/campaigns" },
      ],
    };
  }

  // Campaigns / Creating
  if (
    q.includes("campaign") ||
    q.includes("create") ||
    q.includes("wizard") ||
    q.includes("job description") ||
    q.includes("jd") ||
    q.includes("opening")
  ) {
    return {
      reply:
        "### Hiring Campaigns Overview\n\n" +
        "To launch a new hiring campaign:\n\n" +
        "1. Go to **Campaigns** in the sidebar.\n" +
        "2. Click the **+ New Campaign** button in the top-right toolbar.\n" +
        "3. **Step 0 (Basics):** Enter role title, location, number of openings (0 to infinite), and upload or paste the Job Description.\n" +
        "4. **Step 1 (Rounds):** Set up your evaluation stages (Resume Screen, Voice Call, Video Interview, Human Interview, Practical Assignment) and define cutoff scores.\n" +
        "5. **Step 2 (Cadence):** Configure candidate reminder intervals across Email and WhatsApp.\n\n" +
        "*Tip:* Campaign drafts are auto-saved locally so you won't lose your progress if you step away.",
      suggestions: [
        "How do I bulk upload resumes?",
        "How many campaigns can I run?",
        "How does scoring work?",
      ],
      actionButtons: [
        { label: "Go to Campaigns", href: "/campaigns" },
        { label: "Launch New Campaign", href: "/campaigns?tab=new" },
      ],
    };
  }

  // Resume screening
  if (
    q.includes("resume") ||
    q.includes("cv") ||
    q.includes("score") ||
    q.includes("scoring") ||
    q.includes("rubric") ||
    q.includes("upload")
  ) {
    return {
      reply:
        "### AI Resume Screening & Scoring\n\n" +
        "ScalePods automatically evaluates candidate CVs against your campaign's Job Description:\n\n" +
        "- **Bulk Upload:** Upload a `.zip` archive containing multiple PDF resumes or drop single files directly.\n" +
        "- **0–100% Alignment Score:** AI assesses core skills, years of relevant experience, and role qualifications.\n" +
        "- **Strengths & Gaps:** Highlights candidate proficiencies and missing prerequisites.\n" +
        "- **Cutoff Thresholds:** Filter candidates automatically above your specified pass mark to advance them to the next interview round.",
      suggestions: [
        "What formats are supported?",
        "How do I bulk advance candidates?",
        "Guide to resume scoring",
      ],
      actionButtons: [
        { label: "How We Score Guide", href: "/guide/resume-scoring" },
        { label: "View Campaigns", href: "/campaigns" },
      ],
    };
  }

  // Offers
  if (
    q.includes("offer") ||
    q.includes("letter") ||
    q.includes("salary") ||
    q.includes("contract") ||
    q.includes("agreement")
  ) {
    return {
      reply:
        "### Offer AI Generation & Dispatch\n\n" +
        "ScalePods provides an end-to-end offer letter workflow:\n\n" +
        "1. **Template Selection:** Upload your organization's custom Word (`.docx`), PDF, or HTML offer letter, or pick a master template.\n" +
        "2. **AI Variable Extraction:** The AI detects placeholders like `{{CANDIDATE_NAME}}`, `{{ROLE}}`, `{{SALARY}}`, and `{{START_DATE}}`.\n" +
        "3. **Interactive Editor:** Fine-tune terms and review live preview.\n" +
        "4. **PDF & Email Dispatch:** Generates a high-resolution branded PDF and emails it directly to the hired candidate.",
      suggestions: [
        "How do I upload custom templates?",
        "Can I edit offer variables?",
        "Connect with support",
      ],
      actionButtons: [{ label: "View Campaigns", href: "/campaigns" }],
    };
  }

  // Pricing / Billing
  if (
    q.includes("pricing") ||
    q.includes("plan") ||
    q.includes("tier") ||
    q.includes("cost") ||
    q.includes("price") ||
    q.includes("billing") ||
    q.includes("upgrade")
  ) {
    return {
      reply:
        "### ScalePods Subscription Plans\n\n" +
        "- **Free Tier ($0/mo):** 15 resume screens/mo, 1 active campaign, 1 AI interview credit, basic tracking.\n" +
        "- **Basic Plan ($149/mo):** 500 resume screens, 10 AI interviews, 100 AI voice screening calls, WhatsApp updates, up to 3 interview rounds.\n" +
        "- **Growth Plan ($349/mo):** Unlimited resume screens, 100 AI interviews, 200 AI voice calls, take-home assignments, Google Calendar sync, up to 6 interview rounds.\n" +
        "- **Enterprise Plan ($1,099/mo or custom):** Unlimited resume screens, 6+ custom stages, dedicated RBAC team workspaces, custom cutoffs, priority 24/7 SLA.\n\n" +
        "Subscriptions are billed securely through Razorpay with cards, UPI, and international methods.",
      suggestions: [
        "What happens if I exceed limits?",
        "How do I upgrade my plan?",
        "Contact sales team",
      ],
      actionButtons: [{ label: "Go to Billing", href: "/billing" }],
    };
  }

  // Default General Fallback
  return {
    reply:
      "I am your **ScalePods Talent Intelligence Assistant**. I can help you with anything inside this dashboard, including:\n\n" +
      "- Creating and managing **Hiring Campaigns**\n" +
      "- Configuring **DialNexa AI Voice screening calls**\n" +
      "- Managing **WhatsApp Business, Replies & Meta Templates**\n" +
      "- Running **AI Resume Screening** and reviewing candidate scores\n" +
      "- Generating and sending **AI Offer Letters**\n" +
      "- Managing your **Subscription Plan & Billing**\n\n" +
      "If you have a question that isn't answered here or need technical support, you can click **'Contact Support'** to dispatch an email ticket directly to our engineering team.",
    suggestions: [
      "How do I create a new campaign?",
      "How does DialNexa voice screening work?",
      "Contact support team",
    ],
    actionButtons: [
      { label: "New Campaign", href: "/campaigns?tab=new" },
      { label: "View Billing", href: "/billing" },
    ],
  };
}
