import { createClient } from "@supabase/supabase-js";
import { getEnv } from "@/env";

export interface LiveAccountDiagnostics {
  account?: {
    id: string;
    tier: string | null;
    company_name: string | null;
  };
  integrations?: Array<{
    channel: string;
    status: string;
    display_phone_number?: string | null;
    waba_id?: string | null;
    updated_at?: string | null;
  }>;
  active_campaign?: {
    id: string;
    title: string | null;
    status: string | null;
  } | null;
}

/**
 * Fetches safe, non-sensitive account, integration, and active-resource state
 * scoped strictly to the authenticated user so the AI assistant can diagnose
 * configuration or workflow issues on the spot.
 */
export async function buildLiveAccountDiagnostics({
  userId,
  pathname,
}: {
  userId: string;
  pathname?: string;
}): Promise<LiveAccountDiagnostics> {
  if (!userId || userId === "acc_unknown") return {};

  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const adminClient = createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });

  const diagnostics: LiveAccountDiagnostics = {};

  try {
    const [accRes, intRes] = await Promise.all([
      adminClient.from("accounts").select("id, tier, company_name").eq("id", userId).maybeSingle(),
      adminClient
        .from("account_channel_integrations")
        .select("channel, status, display_phone_number, waba_id, updated_at")
        .eq("account_id", userId),
    ]);

    if (accRes.data) {
      diagnostics.account = {
        id: accRes.data.id,
        tier: accRes.data.tier ?? null,
        company_name: accRes.data.company_name ?? null,
      };
    }

    if (Array.isArray(intRes.data)) {
      diagnostics.integrations = intRes.data.map((row) => ({
        channel: String(row.channel || ""),
        status: String(row.status || ""),
        display_phone_number:
          typeof row.display_phone_number === "string" ? row.display_phone_number : null,
        waba_id: typeof row.waba_id === "string" ? row.waba_id : null,
        updated_at: typeof row.updated_at === "string" ? row.updated_at : null,
      }));
    }

    const campaignMatch = pathname?.match(/^\/campaigns\/([0-9a-fA-F-]{8,})/);
    if (campaignMatch?.[1]) {
      const { data: camp } = await adminClient
        .from("campaigns")
        .select("id, title, status")
        .eq("id", campaignMatch[1])
        .eq("account_id", userId)
        .maybeSingle();

      if (camp) {
        diagnostics.active_campaign = {
          id: camp.id,
          title: camp.title ?? null,
          status: camp.status ?? null,
        };
      }
    }
  } catch {
    // Best-effort diagnostics; never block chat responses
  }

  return diagnostics;
}

/**
 * Concise, accurate ScalePods platform guide injected into the n8n AI system prompt.
 */
export function buildScalePodsKnowledgeSummary(): string {
  return [
    "SCALEPODS PLATFORM & TROUBLESHOOTING GUIDE:",
    "1. WHATSAPP BUSINESS & TECH PROVIDER (/whatsapp):",
    "   - Custom WhatsApp Business (WABA) connection requires Basic/Growth/Enterprise tier (not Free).",
    "   - Templates tab: 14 ScalePods templates can be synced with Meta. Only APPROVED templates can send outbound business-initiated messages; REJECTED or PAUSED templates require editing/resubmission.",
    "   - WhatsApp Flows tab: Flows are interactive in-app candidate forms (Screening Flow, Slot Picker Flow). A Flow stays in DRAFT if it has validation_errors, an invalid endpoint_uri, or failed Meta publish checks. Click a Flow card to view validation errors, preview URL, edit flow.json (while DRAFT), Publish, Deprecate (if PUBLISHED), or Delete Draft.",
    "   - Number Health & Profile tab: Shows phone quality rating (GREEN/YELLOW/RED), messaging limit tier, Business Profile details, and Coexistence sync.",
    "2. CAMPAIGNS (/campaigns & /campaigns/[id]):",
    "   - Free: 1 open campaign; Basic: 5; Growth/Enterprise: unlimited.",
    "   - Wizard steps: Basics (Role, Openings, JD) -> Rounds (Resume Screen, DialNexa Voice, AI Video, Human Interview, Assignment, Cutoffs 0-100) -> Cadence (Email/WhatsApp follow-ups).",
    "3. DIALNEXA AI VOICE SCREENING (/campaigns & Voice Studio):",
    "   - Requires Basic, Growth, or Enterprise plan. Configure voice, speed (0.7x-1.3x), custom prompt, screening topics, and max duration.",
    "4. BILLING & TIERS (/billing):",
    "   - Free ($0/mo), Basic ($149/mo), Growth ($349/mo), Enterprise ($1,099/mo) via Razorpay.",
    "5. SETTINGS & TEAM (/settings):",
    "   - Invite team members (Admin, Recruiter, Interviewer) and connect Google Calendar OAuth for human interview slot booking.",
  ].join("\n");
}
