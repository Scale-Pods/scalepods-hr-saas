import type { CampaignRoundsRow, CampaignsRow } from "@scalepods/core";
import { supabaseBrowser } from "@/lib/supabase/client";
import { callWorkflow } from "@/lib/webhooks";

export interface CampaignListItem extends CampaignsRow {
  candidates: number;
}

/** Tally `campaign_candidates` rows per campaign id (pure, unit-tested). */
export function aggregateCandidateCounts(links: { campaign_id: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const link of links) {
    counts[link.campaign_id] = (counts[link.campaign_id] ?? 0) + 1;
  }
  return counts;
}

export async function fetchCampaigns(): Promise<CampaignListItem[]> {
  const supabase = supabaseBrowser();
  const [campaigns, links] = await Promise.all([
    supabase.from("campaigns").select("*").order("created_at", { ascending: false }),
    supabase.from("round_instances").select("campaign_id,candidate_id"),
  ]);
  if (campaigns.error) throw campaigns.error;

  const counts: Record<string, number> = {};
  const seenByCampaign: Record<string, Set<string>> = {};
  for (const link of (links.data ?? []) as { campaign_id: string; candidate_id: string }[]) {
    if (!seenByCampaign[link.campaign_id]) {
      seenByCampaign[link.campaign_id] = new Set();
    }
    if (!seenByCampaign[link.campaign_id].has(link.candidate_id)) {
      seenByCampaign[link.campaign_id].add(link.candidate_id);
      counts[link.campaign_id] = (counts[link.campaign_id] ?? 0) + 1;
    }
  }

  const activeCampaigns = ((campaigns.data as CampaignsRow[] | null) ?? []).filter(
    (row) => !(row.cadence_config as { is_deleted?: boolean } | null)?.is_deleted,
  );

  return activeCampaigns.map((row) => ({
    ...row,
    candidates: counts[row.id] ?? 0,
  }));
}

export interface ViewCandidate {
  application_id?: string;
  candidate_id: string;
  name: string | null;
  email: string;
  phone: string | null;
  resume_url?: string | null;
  current_stage: string | null;
  current_round_number?: number | null;
  status?: string;
  status_before_hold?: string | null;
  rejection_reason?: string | null;
  latest_score: number | null;
  resume_score?: number | null;
  ai_interview_score?: number | null;
  round_type?: string | null;
  interview_status?:
    | "not_started"
    | "in_progress"
    | "incomplete"
    | "completed"
    | "evaluated"
    | null;
  interview_session_id?: string | null;
  answers_count?: number;
  score_rationale?: string | null;
  decision: string | null;
  round_instance_id?: string | null;
  round_number?: number;
  reviewer_cutoff?: number | null;
  created_at?: string;
  requested_documents?: Array<{
    id?: string;
    name: string;
    status: "pending" | "verified" | "rejected";
    notes?: string;
    requested_at?: string;
    verified_at?: string;
  }> | null;
  documents_status?:
    | "not_requested"
    | "requested"
    | "partially_verified"
    | "verified"
    | "rejected"
    | null;
  documents_requested_at?: string | null;
  documents_verified_at?: string | null;
}

export interface CampaignDetail {
  campaign: CampaignsRow;
  rounds: CampaignRoundsRow[];
  candidates: ViewCandidate[];
  roundStatuses: Record<number, string>;
}

export async function fetchCampaignDetail(id: string): Promise<CampaignDetail> {
  // Try server API route first (which has admin service role fallback and avoids RLS/null issues)
  try {
    const res = await fetch(`/api/campaigns/${id}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.campaign) return data;
    }
  } catch (err) {
    console.warn("API route fetchCampaignDetail failed, falling back to client query:", err);
  }

  const supabase = supabaseBrowser();
  const [c, r, appsRes, ris, statuses] = await Promise.all([
    supabase.from("campaigns").select("*").eq("id", id).maybeSingle(),
    supabase.from("campaign_rounds").select("*").eq("campaign_id", id).order("round_number"),
    supabase
      .from("applications")
      .select("*")
      .eq("campaign_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("round_instances")
      .select(
        "id,candidate_id,campaign_id,application_id,round_number,status,reviewer_cutoff,created_at",
      )
      .eq("campaign_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("round_instances")
      .select("round_number,status")
      .eq("campaign_id", id)
      .in("status", ["passed", "failed", "no_show"]),
  ]);
  if (c.error) throw c.error;

  const byRound: Record<number, string> = {};
  for (const s of (statuses.data ?? []) as { round_number: number; status: string }[]) {
    byRound[s.round_number] = s.status;
  }

  const roundInstances = (ris.data ?? []) as {
    id: string;
    candidate_id: string;
    campaign_id: string;
    application_id?: string | null;
    round_number: number;
    round_type?: string | null;
    status: string;
    created_at: string;
    reviewer_cutoff?: number | null;
  }[];

  interface FallbackAppItem {
    id: string;
    candidate_id: string;
    candidate_name?: string | null;
    candidate_email?: string | null;
    candidate_phone?: string | null;
    resume_path?: string | null;
    current_stage?: string | null;
    current_round_number?: number | null;
    status: string;
    status_before_hold?: string | null;
    rejection_reason?: string | null;
    created_at: string;
    requested_documents?: Array<{
      id?: string;
      name: string;
      status: "pending" | "verified" | "rejected";
      notes?: string;
      requested_at?: string;
      verified_at?: string;
    }> | null;
    documents_status?:
      | "not_requested"
      | "requested"
      | "partially_verified"
      | "verified"
      | "rejected"
      | null;
    documents_requested_at?: string | null;
    documents_verified_at?: string | null;
  }
  interface FallbackSessionItem {
    id: string;
    candidate_id?: string;
    round_instance_id?: string;
    status?: string;
    started_at?: string;
    created_at?: string;
  }
  interface FallbackAnswerItem {
    id: string;
    session_id?: string;
    round_instance_id?: string;
  }
  interface FallbackScorecardItem {
    id: string;
    session_id?: string;
    round_instance_id?: string;
    overall_score?: number | null;
  }
  interface FallbackDlItem {
    application_id?: string | null;
    candidate_id?: string | null;
    round_instance_id?: string | null;
    stage?: string | null;
    score?: number | null;
    score_type?: string | null;
    rationale?: string | null;
    decided_at?: string | null;
    created_at?: string | null;
  }

  const applicationsList = (appsRes.data ?? []) as FallbackAppItem[];
  const roundInstanceIds = roundInstances.map((r) => r.id);
  const appIds = applicationsList.map((a) => a.id);

  const [sessionsRes, answersRes] = await Promise.all([
    roundInstanceIds.length > 0
      ? supabase
          .from("interview_sessions")
          .select("id,candidate_id,round_instance_id,status,started_at,created_at")
          .in("round_instance_id", roundInstanceIds)
      : Promise.resolve({ data: [] }),
    roundInstanceIds.length > 0
      ? (
          supabase as unknown as {
            from: (t: string) => {
              select: (s: string) => {
                in: (k: string, v: string[]) => Promise<{ data: unknown[] }>;
              };
            };
          }
        )
          .from("interview_answers")
          .select("id,session_id,round_instance_id")
          .in("round_instance_id", roundInstanceIds)
      : Promise.resolve({ data: [] }),
  ]);

  const allSessions = (sessionsRes.data ?? []) as FallbackSessionItem[];
  const sessionIds = allSessions.map((s) => s.id);

  const scFilters = [
    roundInstanceIds.length > 0 ? `round_instance_id.in.(${roundInstanceIds.join(",")})` : null,
    sessionIds.length > 0 ? `session_id.in.(${sessionIds.join(",")})` : null,
  ].filter(Boolean);

  const scorecardsRes =
    scFilters.length > 0
      ? await supabase
          .from("scorecards")
          .select("id,session_id,round_instance_id,overall_score")
          .or(scFilters.join(","))
      : { data: [] };

  const allAnswers = (answersRes.data ?? []) as FallbackAnswerItem[];
  const allScorecards = (scorecardsRes.data ?? []) as FallbackScorecardItem[];

  let candidates: ViewCandidate[] = [];

  if (applicationsList.length > 0) {
    const dlFilters = [
      appIds.length > 0 ? `application_id.in.(${appIds.join(",")})` : null,
      roundInstanceIds.length > 0 ? `round_instance_id.in.(${roundInstanceIds.join(",")})` : null,
    ].filter(Boolean);

    const { data: dlData } =
      dlFilters.length > 0
        ? await supabase
            .from("decision_ledger")
            .select(
              "application_id,candidate_id,round_instance_id,stage,score,score_type,rationale,decided_at,created_at",
            )
            .or(dlFilters.join(","))
            .order("created_at", { ascending: false })
        : { data: [] };

    const dlList = (dlData ?? []) as FallbackDlItem[];

    candidates = applicationsList.map((app) => {
      const appResumeScoreRow = dlList.find(
        (d) =>
          d.application_id === app.id &&
          (d.score_type === "resume" ||
            d.stage === "resume_screening" ||
            d.stage?.includes("resume")) &&
          d.score != null,
      );
      const currentRoundNum = app.current_round_number ?? 1;
      const appRi = roundInstances.find(
        (r) =>
          (r.application_id === app.id || r.candidate_id === app.candidate_id) &&
          r.round_number === currentRoundNum,
      );
      const appRoundScoreRow = appRi
        ? dlList.find((d) => d.round_instance_id === appRi.id && d.score != null)
        : null;

      const appSession = appRi ? allSessions.find((s) => s.round_instance_id === appRi.id) : null;
      const appCard = allScorecards.find(
        (sc) =>
          (appSession && sc.session_id === appSession.id) ||
          (appRi && sc.round_instance_id === appRi.id),
      );
      const appAnswers = allAnswers.filter(
        (a) =>
          (appSession && a.session_id === appSession.id) ||
          (appRi && a.round_instance_id === appRi.id),
      );

      let interviewStatus:
        | "not_started"
        | "in_progress"
        | "incomplete"
        | "completed"
        | "evaluated" = "not_started";
      if (appRoundScoreRow || appCard?.overall_score != null) {
        interviewStatus = "evaluated";
      } else if (appSession?.status === "completed" || appRi?.status === "completed") {
        interviewStatus = "completed";
      } else if (appSession?.status === "incomplete" || appRi?.status === "incomplete") {
        interviewStatus = "incomplete";
      } else if (appSession?.status === "in_progress" || appRi?.status === "in_progress") {
        const startMs = appSession?.started_at ? new Date(appSession.started_at).getTime() : 0;
        const isStale = startMs > 0 && Date.now() - startMs > 25 * 60 * 1000;
        interviewStatus = isStale ? "incomplete" : "in_progress";
      } else if (appRi) {
        interviewStatus = "not_started";
      }

      const isRoundStage = app.current_stage === "round" || Boolean(appRi);
      let stageLabel = "Resume Screening";
      if (
        app.current_stage === "document_verification" ||
        app.status === "document_verification" ||
        app.status === "documents_requested" ||
        app.status === "documents_verified"
      ) {
        stageLabel = "Document Verification";
      } else if (isRoundStage) {
        stageLabel = `Round ${app.current_round_number ?? appRi?.round_number ?? 1}`;
      } else if (app.current_stage === "offer") {
        stageLabel = app.status === "offer_sent" ? "Offer Sent" : "Offer Ready";
      }

      const resumeScore = appResumeScoreRow?.score != null ? Number(appResumeScoreRow.score) : null;
      const aiScore =
        appRoundScoreRow?.score != null
          ? Number(appRoundScoreRow.score)
          : appCard?.overall_score != null
            ? Number(appCard.overall_score)
            : null;

      return {
        application_id: app.id,
        candidate_id: app.candidate_id,
        name: app.candidate_name ?? null,
        email: app.candidate_email || "",
        phone: app.candidate_phone ?? null,
        resume_url: app.resume_path ?? null,
        current_stage: stageLabel,
        current_round_number: isRoundStage
          ? (app.current_round_number ?? appRi?.round_number ?? 1)
          : null,
        status: app.status,
        status_before_hold: app.status_before_hold,
        rejection_reason: app.rejection_reason,
        latest_score: aiScore != null ? aiScore : resumeScore,
        resume_score: resumeScore,
        ai_interview_score: aiScore,
        round_type: appRi?.round_type ?? null,
        interview_status: interviewStatus,
        interview_session_id: appSession?.id ?? null,
        answers_count: appAnswers.length,
        score_rationale: (appRoundScoreRow || appResumeScoreRow)?.rationale ?? null,
        decision: app.status === "rejected" ? "rejected" : (appRi?.status ?? app.status),
        round_instance_id: appRi?.id ?? null,
        round_number: isRoundStage
          ? (app.current_round_number ?? appRi?.round_number ?? 1)
          : undefined,
        reviewer_cutoff: appRi?.reviewer_cutoff ?? null,
        created_at: app.created_at,
        requested_documents: app.requested_documents ?? [],
        documents_status: app.documents_status ?? "not_requested",
        documents_requested_at: app.documents_requested_at ?? null,
        documents_verified_at: app.documents_verified_at ?? null,
      };
    });
  } else {
    // Legacy fallback for pre-application campaigns
    const candIds = Array.from(new Set(roundInstances.map((ri) => ri.candidate_id)));
    if (candIds.length > 0) {
      const { data: candsData } = await supabase
        .from("candidates")
        .select("id,name,email,phone,resume_url")
        .in("id", candIds);

      interface FallbackCandItem {
        id: string;
        name?: string | null;
        email?: string | null;
        phone?: string | null;
        resume_url?: string | null;
      }
      const allCands = (candsData ?? []) as FallbackCandItem[];
      candidates = allCands.map((cand) => {
        const candRi = roundInstances.find((r) => r.candidate_id === cand.id);
        return {
          candidate_id: cand.id,
          name: cand.name ?? null,
          email: cand.email ?? "",
          phone: cand.phone ?? null,
          resume_url: cand.resume_url ?? null,
          current_stage: candRi ? `Round ${candRi.round_number}` : "Resume Screening",
          latest_score: null,
          decision: candRi?.status ?? "active",
          round_instance_id: candRi?.id ?? null,
          round_number: candRi?.round_number ?? 1,
          reviewer_cutoff: candRi?.reviewer_cutoff ?? null,
        };
      });
    }
  }

  return {
    campaign: (c.data as CampaignsRow) ?? null,
    rounds: (r.data ?? []) as CampaignRoundsRow[],
    candidates,
    roundStatuses: byRound,
  };
}

export async function decideApplication(params: {
  applicationId: string;
  action: "advance" | "reject" | "hold" | "resume";
  rejectionReason?: string | null;
  bypassDocumentVerification?: boolean;
  overrideReason?: string | null;
}): Promise<Record<string, unknown>> {
  const supabase = supabaseBrowser();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in to change this application.");

  const response = await fetch("/api/applications/command", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      operation: "decision",
      application_id: params.applicationId,
      action: params.action,
      rejection_reason: params.rejectionReason ?? null,
      confirm_rejection: params.action === "reject",
      bypass_document_verification: params.bypassDocumentVerification ?? false,
      override_reason: params.overrideReason ?? null,
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Could not update the application.");
  return result;
}

export async function reviewCandidateRound(params: {
  roundInstanceId: string;
  reviewerCutoff: number;
  decision?: "passed" | "failed";
  campaignId: string;
  candidateId: string;
  applicationId?: string;
  roundNumber?: number;
  numberOfRounds?: number;
  score?: number | null;
  accountId?: string;
  accessToken?: string;
}): Promise<void> {
  let appId = params.applicationId;
  const supabase = supabaseBrowser();

  if (!appId && params.roundInstanceId) {
    try {
      const { data: ri } = await supabase
        .from("round_instances")
        .select("application_id")
        .eq("id", params.roundInstanceId)
        .maybeSingle();
      if (ri?.application_id) {
        appId = ri.application_id;
      }
    } catch (lookupErr) {
      console.warn("Could not lookup application_id for round instance:", lookupErr);
    }
  }

  if (appId) {
    if (params.roundInstanceId && params.decision) {
      try {
        await supabase
          .from("round_instances")
          .update({
            status: params.decision,
            reviewer_cutoff: params.reviewerCutoff,
          })
          .eq("id", params.roundInstanceId);
      } catch (riUpdateErr) {
        console.warn("Could not pre-update round instance status before advance:", riUpdateErr);
      }
    }
    await decideApplication({
      applicationId: appId,
      action: params.decision === "failed" ? "reject" : "advance",
    });
    return;
  }
  const decision =
    params.decision ??
    (params.score != null && params.score >= params.reviewerCutoff ? "passed" : "failed");

  const { error } = await supabase
    .from("round_instances")
    .update({
      status: decision,
      reviewer_cutoff: params.reviewerCutoff,
    })
    .eq("id", params.roundInstanceId);

  if (error) throw error;

  if (params.accountId) {
    try {
      await callWorkflow("round-review", {
        body: {
          round_instance_id: params.roundInstanceId,
          reviewer_cutoff: params.reviewerCutoff,
          decision,
          campaign_id: params.campaignId,
          candidate_id: params.candidateId,
          round_number: params.roundNumber,
          number_of_rounds: params.numberOfRounds,
          score: params.score,
          account_id: params.accountId,
        },
        accessToken: params.accessToken,
      });
    } catch (wfErr) {
      console.warn("n8n round-review notification skipped or failed:", wfErr);
    }
  }
}

export async function updateCampaignStatus(
  campaignId: string,
  newStatus: "open" | "closed",
  accountId?: string,
  accessToken?: string,
): Promise<void> {
  const supabase = supabaseBrowser();
  const { error } = await supabase
    .from("campaigns")
    .update({ status: newStatus })
    .eq("id", campaignId);
  if (error) throw error;

  if (accountId) {
    try {
      await callWorkflow("campaigns", {
        body: {
          action: "update",
          account_id: accountId,
          campaign_id: campaignId,
          status: newStatus,
        },
        accessToken,
      });
    } catch (wfErr) {
      console.warn("n8n campaign status update notification skipped or failed:", wfErr);
    }
  }
}

export async function extendCampaignClosingDate(
  campaignId: string,
  closingDate: string,
  accessToken?: string,
): Promise<CampaignsRow> {
  const token =
    accessToken ??
    (supabaseBrowser()
      ? (await supabaseBrowser().auth.getSession()).data.session?.access_token
      : undefined);

  const res = await fetch(`/api/campaigns/${campaignId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ closing_date: closingDate }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Failed to extend closing date (${res.status})`);
  }
  return data.campaign as CampaignsRow;
}

export async function deleteCampaign(
  campaignId: string,
  accountId?: string,
  accessToken?: string,
): Promise<void> {
  const token =
    accessToken ??
    (supabaseBrowser()
      ? (await supabaseBrowser().auth.getSession()).data.session?.access_token
      : undefined);

  const res = await fetch(`/api/campaigns/${campaignId}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ accountId }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || data.message || `Failed to delete campaign (${res.status})`);
  }
}

export async function removeCandidateFromCampaign(params: {
  campaignId: string;
  candidateId: string;
  applicationId?: string;
  accessToken?: string;
}): Promise<void> {
  const token =
    params.accessToken ??
    (supabaseBrowser()
      ? (await supabaseBrowser().auth.getSession()).data.session?.access_token
      : undefined);

  const res = await fetch("/api/applications/remove", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      campaignId: params.campaignId,
      candidateId: params.candidateId,
      applicationId: params.applicationId,
    }),
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || data.message || `Failed to remove candidate (${res.status})`);
  }
}

export async function requestVerificationDocuments(params: {
  applicationId: string;
  campaignId: string;
  documents: string[];
  customMessage?: string;
  accessToken?: string;
}): Promise<{ success: boolean; requested_documents: unknown[]; documents_status: string }> {
  const token =
    params.accessToken ??
    (supabaseBrowser()
      ? (await supabaseBrowser().auth.getSession()).data.session?.access_token
      : undefined);

  const res = await fetch("/api/documents/request", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      application_id: params.applicationId,
      campaign_id: params.campaignId,
      documents: params.documents,
      custom_message: params.customMessage,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Failed to request documents (${res.status})`);
  }
  return data;
}

export async function verifyApplicationDocument(params: {
  applicationId: string;
  documentName: string;
  status: "verified" | "pending" | "rejected";
  notes?: string;
  accessToken?: string;
}): Promise<{ success: boolean; requested_documents: unknown[]; documents_status: string }> {
  const token =
    params.accessToken ??
    (supabaseBrowser()
      ? (await supabaseBrowser().auth.getSession()).data.session?.access_token
      : undefined);

  const res = await fetch("/api/documents/verify", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      application_id: params.applicationId,
      document_name: params.documentName,
      status: params.status,
      notes: params.notes,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Failed to verify document (${res.status})`);
  }
  return data;
}
