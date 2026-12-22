import { ArrowRight, CheckCircle2, Lightbulb, MessageSquare, PlayCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GuideImageZoom } from "@/components/guide/GuideImageZoom";

export const metadata: Metadata = {
  title: "How to Set Up WhatsApp Business Channel | ScalePods",
  description:
    "Step-by-step guide to connecting your WhatsApp Business number via Meta Embedded Signup, verifying billing and templates, and configuring the AI Reply Agent.",
};

interface StepItem {
  num: number;
  title: string;
  text: string;
  image: string;
  alt: string;
  width: number;
  height: number;
  tips?: string[];
}

interface GuideSection {
  id: string;
  label: string;
  intro: string;
  steps: StepItem[];
}

const sections: GuideSection[] = [
  {
    id: "start",
    label: "1 · Start in Settings",
    intro:
      "Connect your company WhatsApp Business number from Settings so candidate outreach, reminders, and interview links come from your verified brand.",
    steps: [
      {
        num: 1,
        title: "Open Channel Identities & Integrations",
        text: "Go to Settings and scroll to Channel Identities & Integrations. Under WhatsApp Business Channel, click Connect WhatsApp Business.",
        image: "01-settings-whatsapp-card.png",
        alt: "ScalePods Settings showing Channel Identities and Integrations with Connect WhatsApp Business button",
        width: 1546,
        height: 780,
        tips: [
          "Requires the Growth or Enterprise plan. Until you connect your own number, ScalePods sends automated updates via the managed fallback line.",
          "Allow pop-ups in your browser if the Meta Embedded Signup window does not appear.",
        ],
      },
    ],
  },
  {
    id: "meta-signup",
    label: "2 · Meta Embedded Signup",
    intro:
      "Complete Meta's guided onboarding popup to link your Business portfolio and verify your WhatsApp phone number.",
    steps: [
      {
        num: 2,
        title: "Log into Facebook",
        text: "Sign in with the Facebook account that manages your Meta Business portfolio.",
        image: "02-facebook-login.png",
        alt: "Facebook login popup for Meta Embedded Signup",
        width: 708,
        height: 902,
      },
      {
        num: 3,
        title: "Review permissions and continue",
        text: "On the 'Seamlessly connect your account to ScalePods' screen, review the permissions and terms, then click Continue.",
        image: "03-meta-connect-intro.png",
        alt: "Meta Embedded Signup onboarding screen to connect your business account to ScalePods",
        width: 697,
        height: 835,
      },
      {
        num: 4,
        title: "Select your Business portfolio and WhatsApp account",
        text: "Open the Business portfolio dropdown to choose an existing portfolio (or select Create a business portfolio), then choose or create your WhatsApp Business Account and click Next.",
        image: "04-select-business-assets.png",
        alt: "Meta Embedded Signup screen to select Business portfolio and WhatsApp account",
        width: 692,
        height: 901,
      },
      {
        num: 5,
        title: "Enter business information (for new assets)",
        text: "If you are creating a new Business or WhatsApp account, fill in your business Name, Category, Country, Website, and Time zone, then click Next.",
        image: "05-business-information.png",
        alt: "Meta Embedded Signup form for business name, category, country, website, and time zone",
        width: 700,
        height: 837,
      },
      {
        num: 6,
        title: "Add your WhatsApp phone number",
        text: "Select your country code, enter the phone number you want to use for candidate messaging, choose Text message or Phone call verification, and click Next.",
        image: "06-add-whatsapp-number.png",
        alt: "Meta Embedded Signup screen to add a WhatsApp phone number and choose SMS or call verification",
        width: 697,
        height: 911,
        tips: [
          "Use a number that is not currently active on the regular WhatsApp or WhatsApp Business mobile app, or delete that app account first.",
        ],
      },
      {
        num: 7,
        title: "Verify your phone number",
        text: "Enter the 6-digit verification code sent by Meta to finish linking your number and return to ScalePods.",
        image: "07-verify-phone-otp.png",
        alt: "Meta Embedded Signup 6-digit OTP phone verification screen",
        width: 707,
        height: 840,
      },
    ],
  },
  {
    id: "billing-templates",
    label: "3 · Billing & Templates",
    intro:
      "Ensure your Meta Business account has an active payment method and approved message templates so outbound notifications deliver reliably.",
    steps: [
      {
        num: 8,
        title: "Add a payment method in Meta Billing Hub",
        text: "Under WABA Payment & Billing, click Meta Billing Hub (or Add Payment Method) to attach a payment method to your WhatsApp Business Account, then click Verify Setup.",
        image: "08-waba-billing-bar.png",
        alt: "WABA Payment and Billing action bar showing Meta Billing Hub, Verify Setup, and Details",
        width: 702,
        height: 82,
        tips: [
          "If you just added a card in Meta Billing Hub and Meta's status hasn't refreshed yet, you can click Confirm Payment Added.",
        ],
      },
      {
        num: 9,
        title: "Sync and verify Meta Message Templates",
        text: "Confirm your card shows Verified Business Number and Payment Method Active. Click Sync Templates to submit ScalePods' default hiring templates for Meta approval, and use Refresh or Details to monitor their status.",
        image: "09-whatsapp-connected.png",
        alt: "Connected WhatsApp Business Channel card showing Verified Business Number, Payment Method Active, and 14/14 Approved templates",
        width: 1548,
        height: 453,
        tips: [
          "Once verification and templates are ready, your WhatsApp Business channel automatically starts sending template messages and candidate reminders according to your campaign outreach cadence.",
          "You can also click + New Template to create custom templates with {{1}}–{{4}} variables and assign them to specific hiring stages.",
        ],
      },
    ],
  },
  {
    id: "ai-agent",
    label: "4 · AI Reply Agent (Optional)",
    intro:
      "Optionally let ScalePods answer inbound candidate WhatsApp questions automatically within Meta's 24-hour customer service window.",
    steps: [
      {
        num: 10,
        title: "Enable and configure the WhatsApp AI Reply Agent",
        text: "Toggle on WhatsApp AI Reply Agent (switches from Manual Only to Auto-Reply On) and click Configure to expand the settings panel:",
        image: "10-ai-reply-agent-config.png",
        alt: "Expanded WhatsApp AI Reply Agent configuration panel with Reply Tone, toggles, custom instructions, and FAQ document upload",
        width: 1515,
        height: 618,
        tips: [
          "Reply Tone: Choose Professional, Friendly, or Concise to match your employer brand.",
          "Allow sharing job salary range: Toggle on if the AI can share compensation bands from the job description; leave off to keep salary private.",
          "Hand off to human when unsure: Keep enabled so complex or uncertain candidate questions are escalated to a recruiter.",
          "Company FAQ & Custom Instructions: Add office locations, work model, interview process notes, or rules (up to 4,000 characters). The agent also automatically reads each job's JD, rounds, and the candidate's live status.",
          "Company Handbook & FAQ Documents (pgvector RAG): Click Upload Doc to attach .txt, .md, .csv, or .docx files—ScalePods indexes them so the AI can answer detailed policy or benefits questions.",
          "Click Save Agent Settings when finished. Leave the main toggle off if you prefer recruiters to reply manually from the candidate chat panel.",
        ],
      },
    ],
  },
];

export default function WhatsAppSetupGuidePage() {
  return (
    <div className="min-h-screen bg-[#0b1020] text-[#e6ebf5] selection:bg-[#2f6bff]/30 selection:text-white">
      {/* Top Banner Navigation */}
      <header className="border-b border-[#232c47]/80 bg-[#0b1020]/80 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm font-bold tracking-tight text-white hover:text-[#60a5fa] transition-colors"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
              <MessageSquare className="h-4 w-4" />
            </div>
            <span>ScalePods</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#2f6bff] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#2558d9] transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f6bff]"
            >
              <span>Go to Settings</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:py-16">
        {/* Hero Section */}
        <header className="text-left space-y-4">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            ScalePods Guide
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            How to set up your WhatsApp Business channel
          </h1>
          <p className="text-base sm:text-lg text-[#9aa6bf] max-w-2xl leading-relaxed">
            Connect your verified company WhatsApp number via Meta Embedded Signup, verify billing
            and templates, and optionally enable the AI Reply Agent.
          </p>

          {/* Jump-menu Navigation */}
          <nav aria-label="Guide sections" className="mt-6 flex flex-wrap items-center gap-2 pt-2">
            <a
              href="#video-walkthrough"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-400 hover:border-emerald-500/70 hover:bg-emerald-500/20 hover:text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Video Walkthrough</span>
            </a>
            {sections.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="inline-flex items-center rounded-full border border-[#232c47] bg-[#141b30] px-3.5 py-1.5 text-xs font-medium text-[#cbd5ea] hover:border-emerald-500/60 hover:bg-emerald-500/10 hover:text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                {s.label}
              </a>
            ))}
          </nav>

          <div className="pt-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-2 rounded-xl bg-[#2f6bff] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2558d9] transition-all shadow-md hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f6bff]"
            >
              <span>Open Settings</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </header>

        {/* Optional Video Walkthrough */}
        <section
          id="video-walkthrough"
          className="mt-12 scroll-mt-24 rounded-2xl border border-[#232c47]/80 bg-[#10172a]/80 p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Video Walkthrough</h2>
                <p className="text-xs text-[#9aa6bf]">
                  Prefer to watch? Follow the full 2:05 narrated setup walkthrough below, or scroll
                  for the step-by-step photo guide.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-medium text-emerald-400 shrink-0">
              2:05 · With Voiceover
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#232c47] bg-black">
            {/* biome-ignore lint/a11y/useMediaCaption: Video has burned-in subtitles for every step */}
            <video
              controls
              preload="metadata"
              playsInline
              poster="/guide/whatsapp-setup/01-settings-whatsapp-card.png"
              className="w-full aspect-video"
            >
              <source src="/guide/whatsapp-setup/whatsapp-setup-walkthrough.mp4" type="video/mp4" />
              Your browser does not support the video tag.
            </video>
          </div>
        </section>

        {/* Step Sections */}
        <div className="mt-14 space-y-16 sm:space-y-20">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="scroll-mt-24 space-y-8">
              {/* Section Header */}
              <div className="border-b border-[#232c47] pb-3">
                <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {section.label}
                </h2>
                <p className="mt-1.5 text-sm text-[#9aa6bf] leading-relaxed">{section.intro}</p>
              </div>

              {/* Numbered Steps */}
              <div className="space-y-12">
                {section.steps.map((step) => (
                  <article
                    key={step.num}
                    className="flex flex-col sm:flex-row gap-4 sm:gap-6 rounded-2xl border border-[#232c47]/60 bg-[#10172a]/60 p-4 sm:p-6 backdrop-blur-xs"
                  >
                    {/* Number Badge */}
                    <div className="shrink-0">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-sm font-bold text-white shadow-sm ring-4 ring-emerald-500/20">
                        {step.num}
                      </div>
                    </div>

                    {/* Step Content */}
                    <div className="flex-1 min-w-0 space-y-3">
                      <div>
                        <h3 className="text-lg font-bold text-white sm:text-xl">{step.title}</h3>
                        <p className="mt-1 text-sm text-[#b6c0d6] leading-relaxed">{step.text}</p>
                      </div>

                      {/* Tips list if present */}
                      {step.tips && step.tips.length > 0 && (
                        <div className="rounded-xl border border-[#232c47] bg-[#141b30]/80 p-3 text-xs text-[#9aa6bf]">
                          <div className="flex items-center gap-1.5 font-semibold text-emerald-400 mb-1">
                            <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                            <span>Pro tip:</span>
                          </div>
                          <ul className="space-y-1 pl-4 list-disc marker:text-emerald-400">
                            {step.tips.map((tip) => (
                              <li key={tip}>{tip}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Screenshot with Click to Enlarge Lightbox */}
                      <GuideImageZoom
                        src={`/guide/whatsapp-setup/${step.image}`}
                        alt={step.alt}
                        width={step.width}
                        height={step.height}
                        priority={step.num <= 2}
                      />
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* Where to Manage Everything */}
        <section className="mt-16 rounded-2xl border border-[#232c47] bg-[#141b30]/80 p-6 space-y-4">
          <h2 className="text-xl font-bold text-white">
            Where to View Replies, Filter by Date &amp; Edit Templates
          </h2>
          <p className="text-sm text-[#b6c0d6] leading-relaxed">
            Use the dedicated <strong className="text-white">WhatsApp</strong> page in the left
            sidebar (or click <strong className="text-white">Open Dashboard</strong> in Settings)
            for an uncongested workspace:
          </p>
          <ul className="space-y-2 text-sm text-[#b6c0d6] list-disc pl-5 marker:text-emerald-400">
            <li>
              <strong className="text-white">Overview &amp; Replies:</strong> Filter messages by
              date range (Today, 7d, 30d, or custom From/To dates) and filter to{" "}
              <em>Candidate Replies Only</em>. Click <em>Reply Here</em> on any message to chat
              directly or send an approved template if the 24-hour window is closed.
            </li>
            <li>
              <strong className="text-white">Templates:</strong> Click <em>+ New Template</em> to
              build templates with Headers (text, image, video, PDF), Body variables, Footers,
              Buttons, and Live Preview. Click <em>Edit</em> on any existing template to update and
              re-submit it to Meta.
            </li>
            <li>
              <strong className="text-white">Number Health &amp; Profile:</strong> Check your Meta
              Quality Rating (GREEN/YELLOW/RED), Messaging Tier, and edit your WhatsApp Business
              Profile.
            </li>
            <li>
              <strong className="text-white">WhatsApp Flows:</strong> Publish prebuilt Candidate
              Screening or Interview Slot Picker Flows directly to your WABA.
            </li>
          </ul>
          <div className="pt-1">
            <Link
              href="/whatsapp"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
            >
              <span>Open WhatsApp Dashboard →</span>
            </Link>
          </div>
        </section>

        {/* Closing CTA */}
        <footer className="mt-20 border-t border-[#232c47] pt-12 text-center space-y-4">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 mb-2">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="text-2xl font-bold text-white sm:text-3xl">
            Your WhatsApp Business channel is ready
          </h2>
          <p className="text-sm text-[#9aa6bf] max-w-md mx-auto">
            All active hiring campaigns will now dispatch WhatsApp invites, reminders, and updates
            automatically from your verified business number.
          </p>
          <div className="pt-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-2 rounded-xl bg-[#2f6bff] px-6 py-3 text-sm font-semibold text-white hover:bg-[#2558d9] transition-all shadow-lg hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f6bff]"
            >
              <span>Return to Settings →</span>
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
