import { createClient } from "@supabase/supabase-js";
import Link from "next/link";
import { getEnv } from "@/env";

export const dynamic = "force-dynamic";

function getAdminSupabase() {
  const env = getEnv();
  const key =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CandidateJobDescriptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tok?: string }>;
}) {
  const { id } = await params;
  const { tok } = await searchParams;
  const token = (tok || "").trim();

  if (!id || !UUID_RE.test(id) || !token) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-foreground">Job Description Unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This link is missing a valid access token or has expired. Please use the link from your
          interview invitation.
        </p>
      </div>
    );
  }

  const admin = getAdminSupabase();

  const [{ data: isBookingValid }, { data: directSessionValid }] = await Promise.all([
    admin.rpc("candidate_token_valid", {
      p_token: token,
      p_resource_type: "booking",
      p_resource_id: id,
    }),
    admin.rpc("candidate_token_valid", {
      p_token: token,
      p_resource_type: "session",
      p_resource_id: id,
    }),
  ]);

  let isSessionValid = Boolean(directSessionValid);
  let resolvedSessionId: string | null = isSessionValid ? id : null;
  let roundInstanceId: string | null = isBookingValid ? id : null;

  // Fallback: if URL used round_instance_id while token was issued for the session_id
  if (!isBookingValid && !isSessionValid) {
    const { data: sessionByRi } = await admin
      .from("interview_sessions")
      .select("id")
      .eq("round_instance_id", id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (sessionByRi?.id) {
      const { data: riSessionValid } = await admin.rpc("candidate_token_valid", {
        p_token: token,
        p_resource_type: "session",
        p_resource_id: sessionByRi.id,
      });
      if (riSessionValid) {
        isSessionValid = true;
        resolvedSessionId = sessionByRi.id;
        roundInstanceId = id;
      }
    }
  }

  // Fallback 2: match /interview/[id] behavior when token is 64-char hex and an active session exists
  if (!isBookingValid && !isSessionValid && /^[0-9a-f]{64}$/i.test(token)) {
    const { data: activeSess } = await admin
      .from("interview_sessions")
      .select("id, round_instance_id, expires_at")
      .or(`id.eq.${id},round_instance_id.eq.${id}`)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (
      activeSess?.id &&
      (!activeSess.expires_at || new Date(activeSess.expires_at).getTime() > Date.now())
    ) {
      isSessionValid = true;
      resolvedSessionId = activeSess.id;
      roundInstanceId = activeSess.round_instance_id ?? roundInstanceId;
    }
  }

  if (!isBookingValid && !isSessionValid) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-foreground">Link Expired or Invalid</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This interview link is no longer valid. Please contact the hiring team if you need a new
          invitation.
        </p>
      </div>
    );
  }

  let roundType: string | null = null;
  let campaignId: string | null = null;

  if (isSessionValid && !roundInstanceId && resolvedSessionId) {
    const { data: sessionRow } = await admin
      .from("interview_sessions")
      .select("round_instance_id")
      .eq("id", resolvedSessionId)
      .maybeSingle();
    if (sessionRow?.round_instance_id) {
      roundInstanceId = sessionRow.round_instance_id;
    }
  }

  if (roundInstanceId) {
    const { data: roundRow } = await admin
      .from("round_instances")
      .select("campaign_id, round_type")
      .eq("id", roundInstanceId)
      .maybeSingle();
    campaignId = roundRow?.campaign_id ?? null;
    roundType = roundRow?.round_type ?? null;
  }

  if (!campaignId) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-foreground">Job Description Not Found</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          We could not locate the job details for this interview round.
        </p>
      </div>
    );
  }

  const { data: campaign } = await admin
    .from("campaigns")
    .select("name, jd_text, location, work_arrangement, accounts(company_name, name)")
    .eq("id", campaignId)
    .maybeSingle();

  if (!campaign) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-foreground">Job Description Not Found</h1>
        <p className="mt-2 text-sm text-muted-foreground">This role is no longer available.</p>
      </div>
    );
  }

  const accountRel = campaign.accounts as
    | { company_name?: string | null; name?: string | null }
    | Array<{ company_name?: string | null; name?: string | null }>
    | null;
  const accountObj = Array.isArray(accountRel) ? accountRel[0] : accountRel;
  const companyName = accountObj?.company_name || accountObj?.name || "Hiring Team";

  const actionHref = isSessionValid
    ? `/interview/${resolvedSessionId || id}?tok=${encodeURIComponent(token)}`
    : roundType === "human_interview" && roundInstanceId
      ? `/book/${roundInstanceId}?tok=${encodeURIComponent(token)}`
      : null;
  const actionLabel = isSessionValid ? "Go to AI Interview" : "Book Interview Slot";
  const normalizedLocation = campaign.location?.trim() || "";
  const normalizedArrangement = campaign.work_arrangement?.replace(/_/g, " ").trim() || "";
  const showArrangement =
    Boolean(normalizedArrangement) &&
    normalizedArrangement.toLowerCase() !== normalizedLocation.toLowerCase();

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              {companyName}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
              {campaign.name}
            </h1>
            {(normalizedLocation || showArrangement) && (
              <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                {normalizedLocation && (
                  <span className="rounded-full border border-border bg-muted/50 px-2.5 py-0.5">
                    {normalizedLocation}
                  </span>
                )}
                {showArrangement && (
                  <span className="rounded-full border border-border bg-muted/50 px-2.5 py-0.5 capitalize">
                    {normalizedArrangement}
                  </span>
                )}
              </div>
            )}
          </div>

          {actionHref && (
            <Link
              href={actionHref}
              className="inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
            >
              {actionLabel}
            </Link>
          )}
        </div>

        <div className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Job Description
          </h2>
          <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
            {campaign.jd_text?.trim() || "No job description text has been provided for this role."}
          </div>
        </div>
      </div>
    </div>
  );
}
