import type { ViewCandidate } from "./api";

/**
 * Determines whether a candidate's current round has been completed.
 * Candidates in a round MUST NOT be advanced unless their round is completed.
 *
 * An incomplete interview or round (e.g. status "incomplete", "in_progress", or "not_started")
 * does NOT count as completed.
 * Also, a candidate's resume screening score (latest_score) must NOT be confused with
 * an evaluated round score.
 */
export function isCandidateRoundCompleted(cand: ViewCandidate): boolean {
  const stage = (cand.current_stage || "").toLowerCase();
  const isRound =
    cand.current_round_number != null || Boolean(cand.round_number) || stage.includes("round");

  if (!isRound) return true;

  // Check round decision / status (must NOT include "incomplete")
  const status = (cand.decision || "").toLowerCase();
  if (
    status === "completed" ||
    status === "passed" ||
    status === "awaiting_review" ||
    status === "evaluated" ||
    status === "reviewed"
  ) {
    return true;
  }

  // Check interview status (must NOT include "incomplete")
  if (cand.interview_status === "completed" || cand.interview_status === "evaluated") {
    return true;
  }

  // Check score evaluation strictly for this round (NOT latest_score, which includes resume score)
  if (
    cand.ai_interview_score != null &&
    cand.interview_status !== "not_started" &&
    cand.interview_status !== "in_progress" &&
    cand.interview_status !== "incomplete"
  ) {
    return true;
  }

  return false;
}

export type BulkAdvanceStageKey = "needs_review" | `round_${number}`;

export function getCandidateStageColumnId(cand: ViewCandidate): string {
  if (
    cand.status === "offer_ready" ||
    cand.status === "offer_sent" ||
    cand.current_stage === "offer" ||
    cand.current_stage === "Offer Sent" ||
    cand.current_stage === "Offer Ready"
  ) {
    return "offer";
  }
  if (
    cand.current_stage === "document_verification" ||
    cand.current_stage === "Document Verification" ||
    cand.status === "document_verification" ||
    cand.status === "documents_requested" ||
    cand.status === "documents_verified"
  ) {
    return "document_verification";
  }
  if (
    cand.current_stage === "needs_review" ||
    cand.current_stage === "Resume Screening" ||
    (!cand.round_instance_id && !cand.current_round_number)
  ) {
    return "needs_review";
  }
  const roundNum = cand.current_round_number || cand.round_number || 1;
  return `round_${roundNum}`;
}

export function getCandidateStageScore(
  cand: ViewCandidate,
  stageKey: BulkAdvanceStageKey,
): number | null {
  if (stageKey === "needs_review") {
    return cand.resume_score ?? null;
  }
  return cand.ai_interview_score ?? null;
}

export interface BulkAdvanceEligibilityResult {
  eligible: Array<{ candidate: ViewCandidate; score: number; needsOverride: boolean }>;
  skippedBelowThreshold: number;
  skippedNotReady: number;
}

/**
 * Selects active candidates in `stageKey` who meet `score >= threshold`.
 * By default requires the current round to be completed; when `includeIncomplete`
 * is true, incomplete candidates are also eligible (tagged with `needsOverride: true`),
 * and `scoreBasis: "resume"` allows filtering by `resume_score` at any stage.
 */
export function getEligibleBulkAdvanceCandidates(
  candidates: ViewCandidate[],
  options: {
    stageKey: BulkAdvanceStageKey;
    threshold: number;
    scoreBasis?: "stage" | "resume";
    includeIncomplete?: boolean;
  },
): BulkAdvanceEligibilityResult {
  const { stageKey, threshold, scoreBasis = "stage", includeIncomplete = false } = options;
  const normalizedThreshold = Number.isFinite(threshold) ? threshold : 0;

  const eligible: Array<{ candidate: ViewCandidate; score: number; needsOverride: boolean }> = [];
  let skippedBelowThreshold = 0;
  let skippedNotReady = 0;

  for (const cand of candidates) {
    if (cand.status === "rejected" || cand.status === "on_hold") continue;
    if (getCandidateStageColumnId(cand) !== stageKey) continue;

    if (!cand.application_id) {
      skippedNotReady += 1;
      continue;
    }

    const roundCompleted = stageKey === "needs_review" ? true : isCandidateRoundCompleted(cand);
    if (!roundCompleted && !includeIncomplete) {
      skippedNotReady += 1;
      continue;
    }

    const score =
      scoreBasis === "resume"
        ? (cand.resume_score ?? null)
        : getCandidateStageScore(cand, stageKey);
    const effectiveScore =
      score == null && scoreBasis === "stage" && includeIncomplete
        ? (cand.resume_score ?? null)
        : score;

    if (effectiveScore == null) {
      skippedNotReady += 1;
      continue;
    }

    if (effectiveScore >= normalizedThreshold) {
      eligible.push({
        candidate: cand,
        score: effectiveScore,
        needsOverride: !roundCompleted,
      });
    } else {
      skippedBelowThreshold += 1;
    }
  }

  eligible.sort((a, b) => b.score - a.score);
  return { eligible, skippedBelowThreshold, skippedNotReady };
}
