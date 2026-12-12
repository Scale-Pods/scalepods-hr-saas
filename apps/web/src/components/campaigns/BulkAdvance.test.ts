import { describe, expect, it } from "vitest";
import type { ViewCandidate } from "@/features/campaigns/api";
import { getEligibleBulkAdvanceCandidates } from "@/features/campaigns/round-completion";

describe("getEligibleBulkAdvanceCandidates", () => {
  const makeCandidate = (overrides: Partial<ViewCandidate> = {}): ViewCandidate => ({
    application_id: "app-1",
    candidate_id: "cand-1",
    name: "Test Candidate",
    email: "cand@example.com",
    phone: null,
    current_stage: "Resume Screening",
    current_round_number: null,
    status: "active",
    decision: null,
    interview_status: null,
    latest_score: 75,
    resume_score: 75,
    ai_interview_score: null,
    ...overrides,
  });

  it("selects Resume Screening candidates meeting score >= threshold and sorts descending", () => {
    const candidates = [
      makeCandidate({ application_id: "a1", candidate_id: "c1", resume_score: 69 }),
      makeCandidate({ application_id: "a2", candidate_id: "c2", resume_score: 70 }),
      makeCandidate({ application_id: "a3", candidate_id: "c3", resume_score: 92 }),
      makeCandidate({ application_id: "a4", candidate_id: "c4", resume_score: null }),
    ];

    const res = getEligibleBulkAdvanceCandidates(candidates, {
      stageKey: "needs_review",
      threshold: 70,
    });

    expect(res.eligible.map((e) => e.candidate.application_id)).toEqual(["a3", "a2"]);
    expect(res.skippedBelowThreshold).toBe(1);
    expect(res.skippedNotReady).toBe(1);
  });

  it("ignores rejected, on_hold, and candidates in other stages", () => {
    const candidates = [
      makeCandidate({ application_id: "a1", status: "rejected", resume_score: 95 }),
      makeCandidate({ application_id: "a2", status: "on_hold", resume_score: 95 }),
      makeCandidate({
        application_id: "a3",
        current_stage: "Round 1",
        current_round_number: 1,
        resume_score: 95,
      }),
      makeCandidate({ application_id: "a4", status: "active", resume_score: 80 }),
    ];

    const res = getEligibleBulkAdvanceCandidates(candidates, {
      stageKey: "needs_review",
      threshold: 75,
    });

    expect(res.eligible.map((e) => e.candidate.application_id)).toEqual(["a4"]);
    expect(res.skippedBelowThreshold).toBe(0);
    expect(res.skippedNotReady).toBe(0);
  });

  it("requires completed round status and round score for round stages", () => {
    const candidates = [
      makeCandidate({
        application_id: "a1",
        current_stage: "Round 1",
        current_round_number: 1,
        round_instance_id: "ri-1",
        interview_status: "incomplete",
        decision: "incomplete",
        resume_score: 90,
        ai_interview_score: 85,
      }),
      makeCandidate({
        application_id: "a2",
        current_stage: "Round 1",
        current_round_number: 1,
        round_instance_id: "ri-2",
        interview_status: "evaluated",
        decision: "completed",
        ai_interview_score: 82,
      }),
      makeCandidate({
        application_id: "a3",
        current_stage: "Round 1",
        current_round_number: 1,
        round_instance_id: "ri-3",
        interview_status: "evaluated",
        decision: "completed",
        ai_interview_score: 65,
      }),
    ];

    const res = getEligibleBulkAdvanceCandidates(candidates, {
      stageKey: "round_1",
      threshold: 75,
    });

    expect(res.eligible.map((e) => e.candidate.application_id)).toEqual(["a2"]);
    expect(res.skippedBelowThreshold).toBe(1);
    expect(res.skippedNotReady).toBe(1);
  });

  it("allows advancing incomplete round candidates by resume_score when includeIncomplete is enabled", () => {
    const candidates = [
      makeCandidate({
        application_id: "a1",
        current_stage: "Round 1",
        current_round_number: 1,
        round_instance_id: "ri-1",
        interview_status: "not_started",
        decision: "pending",
        ai_interview_score: null,
        resume_score: 84,
      }),
      makeCandidate({
        application_id: "a2",
        current_stage: "Round 1",
        current_round_number: 1,
        round_instance_id: "ri-2",
        interview_status: "not_started",
        decision: "pending",
        ai_interview_score: null,
        resume_score: 62,
      }),
      makeCandidate({
        application_id: "a3",
        current_stage: "Round 1",
        current_round_number: 1,
        round_instance_id: "ri-3",
        interview_status: "evaluated",
        decision: "completed",
        ai_interview_score: 90,
        resume_score: 78,
      }),
    ];

    const res = getEligibleBulkAdvanceCandidates(candidates, {
      stageKey: "round_1",
      threshold: 75,
      scoreBasis: "resume",
      includeIncomplete: true,
    });

    expect(res.eligible.map((e) => e.candidate.application_id)).toEqual(["a1", "a3"]);
    expect(res.eligible[0].needsOverride).toBe(true);
    expect(res.eligible[1].needsOverride).toBe(false);
    expect(res.skippedBelowThreshold).toBe(1);
    expect(res.skippedNotReady).toBe(0);
  });
});
