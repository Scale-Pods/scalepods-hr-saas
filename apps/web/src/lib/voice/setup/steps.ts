import type { Step } from "./types";

export const VOICE_GUIDE_BASE_PATH = "/settings";

/**
 * DialNexa Voice Guided Setup steps.
 * Strictly covers the end-to-end DialNexa voice setup:
 * 1. Overview of the DialNexa process
 * 2. Creating a DialNexa account
 * 3. Buying a phone number
 * 4. Enabling "Share number with agents" on DialNexa
 * 5. Copying the DialNexa API key and pasting it in ScalePods
 * 6. Creating & configuring an AI voice agent (detailed)
 * 7. Connecting the phone number to the agent
 * 8. Using the agent in a campaign
 */
export const VOICE_GUIDE_STEPS: Step[] = [
  {
    id: "welcome",
    phase: "Welcome",
    href: "/settings",
    hash: "dialnexa",
    title: "1. Overview of the DialNexa voice setup",
    lines: [
      "Welcome to the DialNexa Voice Setup Guide. Here is the complete end-to-end flow to go from zero to live AI voice screening calls:",
      "Create your DialNexa account, buy a phone number, enable 'Share number with agents' in DialNexa, paste your API key into ScalePods, build your AI voice agent, link your phone number to it, and select that agent in a campaign.",
    ],
    modal: true,
  },
  {
    id: "setup-account",
    phase: "Setup",
    href: "/settings",
    hash: "dialnexa",
    nav: "/settings",
    title: "2. Create a DialNexa account",
    lines: [
      "First, sign up or log in to your DialNexa workspace at app.dialnexa.com.",
      "Once your DialNexa organization is created, you will be able to purchase a phone number and generate an API key for ScalePods.",
    ],
    links: [{ label: "Open DialNexa", href: "https://app.dialnexa.com" }],
    callout: {
      title: "Already have an account?",
      body: "If your team already has a DialNexa workspace, log in to that workspace and tick the confirmation below.",
    },
    confirm: "I have created or logged into my DialNexa account",
    flag: "dialnexaAccountCreated",
  },
  {
    id: "setup-number",
    phase: "Setup",
    href: "/settings",
    hash: "dialnexa",
    nav: "/settings",
    title: "3. Buy a phone number",
    lines: [
      "In your DialNexa dashboard, go to Phone Numbers and purchase an outbound phone number for the country/region you want to call.",
      "You can also buy or import a number later from the Phone Numbers tab in ScalePods once your API key is connected.",
    ],
    links: [{ label: "Open DialNexa", href: "https://app.dialnexa.com" }],
    check: (s) => s.phoneNumbersCount > 0 || Boolean(s.flags.phoneNumberConfigured),
    checkLabel: "Phone number purchased",
    confirm: "I have purchased a phone number in DialNexa",
    flag: "phoneNumberConfigured",
  },
  {
    id: "setup-share-number",
    phase: "Setup",
    href: "/settings",
    hash: "dialnexa",
    nav: "/settings",
    title: "4. Enable 'Share number with agents' on DialNexa",
    lines: [
      "In DialNexa, open your purchased phone number's settings and turn ON the 'Share number with agents' option.",
      "This permission is required so your AI voice agents in ScalePods can attach and place outbound calls using that number.",
    ],
    links: [{ label: "Open DialNexa", href: "https://app.dialnexa.com" }],
    callout: {
      title: "Why this matters",
      body: "Without 'Share number with agents' enabled in DialNexa, attaching the number to an agent will fail or the number won't be usable for outbound calls.",
    },
    confirm: "I have enabled 'Share number with agents' on DialNexa",
    flag: "shareNumberEnabled",
  },
  {
    id: "setup-api-key",
    phase: "Setup",
    href: "/settings",
    hash: "dialnexa",
    nav: "/settings",
    title: "5. Copy DialNexa API key & paste it here",
    lines: [
      "In DialNexa, open Settings -> API Keys and copy your workspace API key.",
      "Come back here to Settings -> AI Voice Calling (DialNexa) -> Account & Key, paste the API key, and click Connect DialNexa / Save Key.",
    ],
    links: [{ label: "Open DialNexa", href: "https://app.dialnexa.com" }],
    check: (s) => s.dialnexaConnected || Boolean(s.flags.dialnexaApiKeyAdded),
    checkLabel: "DialNexa API key saved & connected",
    confirms: [
      {
        label: "I have copied my DialNexa API key and pasted it here",
        flag: "dialnexaApiKeyAdded",
        auto: (s) => s.dialnexaConnected,
      },
    ],
    support: {
      title: "Need help finding your API key?",
      body: "Our team can walk you through generating your DialNexa API key and verifying the connection.",
      subject: "Help connecting my DialNexa API key",
      category: "voice-setup",
    },
  },
  {
    id: "setup-agent",
    phase: "Setup",
    href: "/settings",
    hash: "dialnexa",
    nav: "/settings",
    title: "6. Create & configure an AI voice agent",
    lines: [
      "Open the Voice Agents tab and click '+ Create Voice Agent'. Pick a Recommended preset for 1-click setup, or choose Full Custom Agent to configure everything yourself:",
      "1) Identity, Language & Voice: Name your agent, pick your primary language (plus optional secondary languages), and preview/select a voice.",
      "2) Opening Message & System Prompt: Write the greeting the agent speaks when a candidate answers, then define the agent's role, screening questions, tone, and call-ending rules using {{variable}} chips.",
      "3) LLM, Transcriber & Speech Settings: Select your AI model (and fallback), Speech-to-Text transcriber, and tune Interruption Sensitivity, Response Eagerness, Thinking Fillers, and Listening Sounds.",
      "4) Call Settings & Functions: Configure Voicemail Detection, Silence/Hold timeouts, Max Call Duration, Ambient Noise, Knowledge Base, or Functions, then click Create Agent & Publish.",
    ],
    checks: [
      { label: "DialNexa connected", ok: (s) => s.dialnexaConnected },
      {
        label: "At least 1 voice agent created",
        ok: (s) => s.agentsCount > 0 || Boolean(s.flags.agentTested),
      },
    ],
    confirms: [
      {
        label: "I have created and configured my AI voice agent",
        flag: "agentTested",
        auto: (s) => s.agentsCount > 0,
      },
    ],
    support: {
      title: "Need help configuring your agent?",
      body: "Our team can help you craft your screening prompt, tune speech settings, and publish your agent.",
      subject: "Help creating my DialNexa AI voice agent",
      category: "voice-setup",
    },
  },
  {
    id: "setup-connect-number",
    phase: "Setup",
    href: "/settings",
    hash: "dialnexa",
    nav: "/settings",
    title: "7. Connect the phone number to your agent",
    lines: [
      "In the Voice Agents tab, select your outbound phone number in the dropdown next to your agent (or in the Agent Studio header bar when editing).",
      "Once linked, all outbound calls from that agent will ring candidates from your selected phone number.",
    ],
    callout: {
      title: "Number not attaching?",
      body: "Double-check Step 4 in DialNexa: 'Share number with agents' must be enabled for that phone number.",
    },
    confirm: "I have connected my outbound phone number to my agent",
    flag: "agentPhoneLinked",
  },
  {
    id: "launch-campaign",
    phase: "Launch",
    href: "/campaigns/new",
    nav: "/campaigns",
    title: "8. Use your agent in a campaign",
    lines: [
      "You're ready to use your agent! When creating a campaign, add a round in Step 1 (Rounds) and select DialNexa Voice Calls as the format.",
      "Choose your configured DialNexa voice agent from the dropdown, save the round, and launch your campaign.",
    ],
    callout: {
      title: "Selecting your agent",
      body: "Any published DialNexa agent you created in Settings appears automatically in the Campaign Round voice agent selector.",
    },
    check: (s) => s.voiceCampaignsCount > 0 || Boolean(s.flags.campaignReviewed),
    checkLabel: "Ready to use voice agent in campaigns",
    confirm: "I know how to select my voice agent when creating a campaign",
    flag: "campaignReviewed",
    optional: true,
  },
  {
    id: "done",
    phase: "Welcome",
    href: "/settings",
    title: "You're all set!",
    lines: [
      "Your DialNexa account, phone number, and AI voice agent are ready for campaigns.",
      "You can reopen this Setup Guide anytime from DialNexa Settings or Help & support.",
    ],
    modal: true,
  },
];

export function getVoiceGuideStep(stepId?: string | null): Step {
  if (stepId) {
    const found = VOICE_GUIDE_STEPS.find((s) => s.id === stepId);
    if (found) return found;
  }
  return VOICE_GUIDE_STEPS[0];
}

export function getVoiceGuideStepIndex(stepId?: string | null): number {
  if (!stepId) return 0;
  const idx = VOICE_GUIDE_STEPS.findIndex((s) => s.id === stepId);
  return idx >= 0 ? idx : 0;
}
