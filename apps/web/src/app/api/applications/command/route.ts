import {
  applicationDecisionSchema,
  type DialnexaVoiceConfig,
  updateApplicationContactSchema,
} from "@scalepods/core";
import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { checkMonthlyVoiceCallLimit } from "@/lib/dialnexa-server";
import { callN8nGateway } from "@/lib/n8n-gateway";

export const dynamic = "force-dynamic";

function getAuthClient() {
  const env = getEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false },
  });
}

function getAdminSupabaseClient() {
  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || !("operation" in body)) {
      return NextResponse.json({ error: "An application command is required." }, { status: 400 });
    }

    const command = body as Record<string, unknown>;
    let payload: Record<string, unknown>;
    if (command.operation === "decision") {
      const parsed = applicationDecisionSchema.safeParse(command);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Validation failed", details: parsed.error.flatten() },
          { status: 400 },
        );
      }
      payload = { operation: "decision", ...parsed.data };
    } else if (command.operation === "update_contact") {
      const parsed = updateApplicationContactSchema.safeParse(command);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Validation failed", details: parsed.error.flatten() },
          { status: 400 },
        );
      }
      payload = { operation: "update_contact", ...parsed.data };
    } else {
      return NextResponse.json({ error: "Unsupported application command." }, { status: 400 });
    }

    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const {
      data: { user },
      error: authError,
    } = await getAuthClient().auth.getUser(token);
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Pre-flight normalization for advance decisions:
    // If a candidate's round instance status is "passed" or "awaiting_review", normalize it to
    // "completed" so the database state machine constraint in decide_application allows advancing
    const adminSupabase = getAdminSupabaseClient();

    if (
      payload.operation === "decision" &&
      payload.action === "advance" &&
      payload.application_id
    ) {
      try {
        const { data: appRow } = await adminSupabase
          .from("applications")
          .select("id, candidate_id, campaign_id, account_id, current_stage, current_round_number")
          .eq("id", payload.application_id)
          .maybeSingle();

        const bypassDocVerification = Boolean(payload.bypass_document_verification);
        const cleanOverrideReason =
          typeof payload.override_reason === "string" ? payload.override_reason.trim() : "";

        // 1. If currently in document verification stage, verify all documents before advancing to offer stage (unless bypassed)
        if (appRow && appRow.current_stage === "document_verification") {
          const { data: fullApp } = await adminSupabase
            .from("applications")
            .select("documents_status, requested_documents")
            .eq("id", appRow.id)
            .maybeSingle();

          const reqDocs = (
            Array.isArray(fullApp?.requested_documents) ? fullApp.requested_documents : []
          ) as Array<{ name?: string; status?: string } | string>;

          const allVerified =
            fullApp?.documents_status === "verified" ||
            (reqDocs.length > 0 &&
              reqDocs.every((d) => (typeof d === "string" ? false : d.status === "verified")));

          if (!allVerified && !bypassDocVerification) {
            return NextResponse.json(
              {
                error:
                  "Cannot advance candidate: All required documents must be checked and verified first.",
                code: "DOCUMENTS_NOT_VERIFIED",
              },
              { status: 400 },
            );
          }

          await adminSupabase
            .from("applications")
            .update({
              current_stage: "offer",
              current_round_number: null,
              status: "offer_ready",
            })
            .eq("id", appRow.id);

          if (!allVerified && bypassDocVerification) {
            await adminSupabase.from("decision_ledger").insert({
              application_id: appRow.id,
              round_instance_id: null,
              stage: "document_verification",
              score: null,
              rationale: cleanOverrideReason
                ? `BYPASSED DOCUMENT VERIFICATION: ${cleanOverrideReason}`
                : "BYPASSED DOCUMENT VERIFICATION: Advanced directly to Offer",
            });
          }

          return NextResponse.json({
            success: true,
            application_id: appRow.id,
            status: "offer_ready",
            stage: "offer",
            bypassed_document_verification: !allVerified && bypassDocVerification,
          });
        }

        // 2. If in resume screening stage, verify resume match score exists before advancing to Round 1
        if (appRow && (appRow.current_stage === "needs_review" || !appRow.current_stage)) {
          const { data: scData } = await adminSupabase
            .from("scorecards")
            .select("id, overall_score")
            .eq("application_id", appRow.id)
            .not("overall_score", "is", null)
            .limit(1)
            .maybeSingle();

          const { data: dlData } = await adminSupabase
            .from("decision_ledger")
            .select("id, score")
            .eq("application_id", appRow.id)
            .not("score", "is", null)
            .limit(1)
            .maybeSingle();

          if (!scData && !dlData) {
            return NextResponse.json(
              {
                error:
                  "Cannot advance candidate: An AI resume screening score is required before moving to Round 1.",
                code: "SCORE_REQUIRED",
              },
              { status: 400 },
            );
          }
        }

        // 3. If in round stage, verify that the current round is actually completed before advancing
        if (appRow && appRow.current_stage === "round" && appRow.current_round_number != null) {
          // Look up current round instance: try by application_id first, fallback to candidate_id + campaign_id
          let { data: currentRound } = await adminSupabase
            .from("round_instances")
            .select("id, status, round_type, application_id")
            .eq("application_id", appRow.id)
            .eq("round_number", appRow.current_round_number)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (!currentRound && appRow.candidate_id && appRow.campaign_id) {
            const { data: fallbackRi } = await adminSupabase
              .from("round_instances")
              .select("id, status, round_type, application_id")
              .eq("candidate_id", appRow.candidate_id)
              .eq("campaign_id", appRow.campaign_id)
              .eq("round_number", appRow.current_round_number)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (fallbackRi) {
              currentRound = fallbackRi;
              // Link application_id so decide_application stored procedure can locate it
              if (!fallbackRi.application_id) {
                await adminSupabase
                  .from("round_instances")
                  .update({ application_id: appRow.id })
                  .eq("id", fallbackRi.id);
              }
            }
          }

          const roundStatus = (currentRound?.status || "").toLowerCase();
          const isCompletedStatus =
            roundStatus === "completed" ||
            roundStatus === "passed" ||
            roundStatus === "evaluated" ||
            roundStatus === "reviewed";

          let isActuallyCompleted = isCompletedStatus;

          if (!isActuallyCompleted && currentRound?.id) {
            // Check A: Scorecards (by round_instance_id)
            const { data: scData } = await adminSupabase
              .from("scorecards")
              .select("id, overall_score")
              .eq("round_instance_id", currentRound.id)
              .maybeSingle();
            if (scData && scData.overall_score != null) {
              isActuallyCompleted = true;
            }

            // Check B: Interview sessions (by round_instance_id)
            if (!isActuallyCompleted) {
              const { data: sessData } = await adminSupabase
                .from("interview_sessions")
                .select("id, status")
                .eq("round_instance_id", currentRound.id)
                .order("created_at", { ascending: false })
                .limit(1)
                .maybeSingle();

              if (
                sessData &&
                (sessData.status === "completed" || sessData.status === "evaluated")
              ) {
                isActuallyCompleted = true;
              } else if (sessData?.id) {
                // Check if scorecard exists by session_id
                const { data: scBySess } = await adminSupabase
                  .from("scorecards")
                  .select("id, overall_score")
                  .eq("session_id", sessData.id)
                  .maybeSingle();
                if (scBySess && scBySess.overall_score != null) {
                  isActuallyCompleted = true;
                }
              }
            }

            // Check C: Human interview feedback
            if (!isActuallyCompleted && currentRound.round_type === "human_interview") {
              const { data: fbData } = await adminSupabase
                .from("interviewer_feedback")
                .select("id")
                .eq("round_instance_id", currentRound.id)
                .maybeSingle();
              if (fbData) isActuallyCompleted = true;
            }

            // Check D: Assignment submissions
            if (!isActuallyCompleted && currentRound.round_type === "assignment") {
              const { data: subData } = await adminSupabase
                .from("assignment_submissions")
                .select("id")
                .eq("round_instance_id", currentRound.id)
                .maybeSingle();
              if (subData) isActuallyCompleted = true;
            }

            // Check E: Decision Ledger strictly for this round instance
            if (!isActuallyCompleted) {
              const { data: dlEntries } = await adminSupabase
                .from("decision_ledger")
                .select("id, stage, score, round_instance_id")
                .eq("round_instance_id", currentRound.id)
                .limit(5);

              if (dlEntries && dlEntries.length > 0) {
                const hasValidEntry = dlEntries.some((d) => d.score != null);
                if (hasValidEntry) {
                  isActuallyCompleted = true;
                }
              }
            }

            // Check F: Outreach Log strictly for this voice round instance with completed status
            if (!isActuallyCompleted && currentRound.round_type === "ai_voice_call") {
              const { data: callOutreach } = await adminSupabase
                .from("outreach_log")
                .select("id, delivery_state, status, channel")
                .eq("round_instance_id", currentRound.id)
                .eq("channel", "voice_call")
                .limit(5);

              const hasConnectedCall = callOutreach?.some((o) => o.status === "completed");
              if (hasConnectedCall) {
                isActuallyCompleted = true;
              }
            }
          }

          if (!isActuallyCompleted) {
            return NextResponse.json(
              {
                error: "Cannot advance candidate: The current round must be completed first.",
                code: "ROUND_NOT_COMPLETED",
              },
              { status: 400 },
            );
          }

          // Check that an evaluation score specifically exists for this current round before advancing
          let roundScorecard = null;
          if (currentRound?.id) {
            const { data } = await adminSupabase
              .from("scorecards")
              .select("id, overall_score")
              .eq("round_instance_id", currentRound.id)
              .not("overall_score", "is", null)
              .limit(1)
              .maybeSingle();
            roundScorecard = data;
          }

          let roundDl = null;
          if (currentRound?.id) {
            const { data } = await adminSupabase
              .from("decision_ledger")
              .select("id, score")
              .eq("round_instance_id", currentRound.id)
              .not("score", "is", null)
              .limit(1)
              .maybeSingle();
            roundDl = data;
          }

          if (!roundDl && appRow.current_round_number != null) {
            const { data } = await adminSupabase
              .from("decision_ledger")
              .select("id, score")
              .eq("application_id", appRow.id)
              .neq("stage", "resume_screening")
              .neq("stage", "needs_review")
              .neq("score_type", "resume")
              .not("score", "is", null)
              .limit(1)
              .maybeSingle();
            roundDl = data;
          }

          const hasRoundScore =
            (roundScorecard && roundScorecard.overall_score != null) ||
            (roundDl && roundDl.score != null);

          if (!hasRoundScore) {
            return NextResponse.json(
              {
                error:
                  "Cannot advance candidate: Round evaluation score is required before moving to the next stage.",
                code: "ROUND_SCORE_REQUIRED",
              },
              { status: 400 },
            );
          }

          // Ensure round_instances row exists with application_id and status "completed"
          // so Postgres stored procedure decide_application allows advancing without throwing round_not_ready!
          if (currentRound?.id) {
            await adminSupabase
              .from("round_instances")
              .update({ status: "completed", application_id: appRow.id })
              .eq("id", currentRound.id);
          }

          const { data: campaignRow } = await adminSupabase
            .from("campaigns")
            .select("number_of_rounds")
            .eq("id", appRow.campaign_id)
            .maybeSingle();

          const totalRounds = campaignRow?.number_of_rounds || 1;
          if (appRow.current_round_number >= totalRounds) {
            // Past final interview round: Advance to Document Verification, or directly to Offer if bypassed
            if (bypassDocVerification) {
              await adminSupabase
                .from("applications")
                .update({
                  current_stage: "offer",
                  current_round_number: null,
                  status: "offer_ready",
                })
                .eq("id", appRow.id);

              await adminSupabase.from("decision_ledger").insert({
                application_id: appRow.id,
                round_instance_id: null,
                stage: "document_verification",
                score: null,
                rationale: cleanOverrideReason
                  ? `BYPASSED DOCUMENT VERIFICATION: ${cleanOverrideReason}`
                  : "BYPASSED DOCUMENT VERIFICATION: Advanced directly to Offer from final round",
              });

              return NextResponse.json({
                success: true,
                application_id: appRow.id,
                status: "offer_ready",
                stage: "offer",
                bypassed_document_verification: true,
              });
            }

            await adminSupabase
              .from("applications")
              .update({
                current_stage: "document_verification",
                current_round_number: null,
                status: "active",
              })
              .eq("id", appRow.id);

            return NextResponse.json({
              success: true,
              application_id: appRow.id,
              status: "active",
              stage: "document_verification",
            });
          }
        }
      } catch (normErr) {
        console.warn("[api/applications/command] Normalization warning:", normErr);
      }
    }

    // Pre-sync DialNexa agent configuration BEFORE calling n8n automation gateway.
    // When an application advances into an ai_voice_call round, n8n immediately triggers the DialNexa call.
    // Syncing beforehand guarantees DialNexa is ALREADY published with the active campaign's prompt,
    // questions, role title, and discussion topics before n8n places the outbound phone call.
    if (
      payload.operation === "decision" &&
      payload.action === "advance" &&
      payload.application_id
    ) {
      try {
        const { data: advanceApp } = await adminSupabase
          .from("applications")
          .select(
            "id, campaign_id, current_round_number, current_stage, candidate_name, candidate_phone, campaigns(id, name, jd_text, voice_call_config, number_of_rounds)",
          )
          .eq("id", payload.application_id as string)
          .maybeSingle();

        if (advanceApp?.campaign_id) {
          const camp = Array.isArray(advanceApp.campaigns)
            ? advanceApp.campaigns[0]
            : advanceApp.campaigns;
          const nextRoundNum =
            advanceApp.current_stage === "needs_review"
              ? 1
              : (advanceApp.current_round_number || 0) + 1;

          // Check if the next round is an ai_voice_call
          const { data: nextRoundDef } = await adminSupabase
            .from("campaign_rounds")
            .select("round_type, questions, evaluation_criteria")
            .eq("campaign_id", advanceApp.campaign_id)
            .eq("round_number", nextRoundNum)
            .maybeSingle();

          const isVoiceRound =
            nextRoundDef?.round_type === "ai_voice_call" ||
            (!nextRoundDef && Boolean(camp?.voice_call_config));

          const voiceConfig = camp?.voice_call_config as Record<string, unknown> | null;
          if (isVoiceRound && voiceConfig) {
            const { syncDialnexaAgentConfig } = await import("@/lib/dialnexa");
            const syncRes = await syncDialnexaAgentConfig({
              agent_id: (voiceConfig.agent_id as string) || undefined,
              voice: (voiceConfig.voice as string) || (voiceConfig.voice_id as string),
              voice_id: (voiceConfig.voice_id as string) || undefined,
              voice_speed: voiceConfig.voice_speed as number,
              voice_pitch: voiceConfig.voice_pitch as number,
              voice_temperature: voiceConfig.voice_temperature as number,
              prompt: voiceConfig.prompt as string,
              first_message: voiceConfig.first_message as string,
              response_eagerness: voiceConfig.response_eagerness as number,
              responsiveness: voiceConfig.responsiveness as number,
              interruption_sensitivity: voiceConfig.interruption_sensitivity as number,
              max_duration_seconds: voiceConfig.max_duration_seconds as number,
              end_call_on_silence_sec: voiceConfig.end_call_on_silence_sec as number,
              ambient_noise: voiceConfig.ambient_noise as boolean,
              candidate_name: advanceApp.candidate_name || undefined,
              role_title: camp?.name || "Open Position",
              company_name: "ScalePods",
              job_description: camp?.jd_text || undefined,
              questions:
                Array.isArray(voiceConfig.topics) && voiceConfig.topics.length > 0
                  ? (voiceConfig.topics as Array<{ text?: string }>)
                      .map((t) => t?.text || "")
                      .filter(Boolean)
                  : Array.isArray(nextRoundDef?.questions)
                    ? (nextRoundDef.questions as string[])
                    : undefined,
              evaluation_criteria:
                Array.isArray(voiceConfig.topics) && voiceConfig.topics.length > 0
                  ? undefined
                  : Array.isArray(nextRoundDef?.evaluation_criteria)
                    ? (nextRoundDef.evaluation_criteria as string[])
                    : undefined,
              outbound_from_number:
                (voiceConfig.outbound_from_number as string) ||
                (voiceConfig.from_phone_number as string) ||
                (voiceConfig.from_number as string),
            });

            if (syncRes.version_number) {
              const updatedConfig = {
                ...voiceConfig,
                ...(syncRes.outbound_from_number
                  ? { outbound_from_number: syncRes.outbound_from_number }
                  : {}),
                ...(syncRes.phone_number_id ? { phone_number_id: syncRes.phone_number_id } : {}),
              };
              await adminSupabase
                .from("campaigns")
                .update({ voice_call_config: updatedConfig })
                .eq("id", advanceApp.campaign_id);

              payload = {
                ...payload,
                voice_call_config: updatedConfig,
                role_title: camp?.name || "Open Position",
              };
            }
          }
        }
      } catch (preSyncErr) {
        console.warn("[api/applications/command] Pre-sync DialNexa agent warning:", preSyncErr);
      }
    }

    // 1. Attempt dispatch to n8n automation gateway
    let n8nSuccess = false;
    let n8nResult: unknown = null;
    let n8nStatus = 200;

    try {
      const { response, payload: result } = await callN8nGateway(
        "hiring/application-command",
        token,
        payload,
      );
      if (response.ok) {
        n8nSuccess = true;
        n8nResult = result;
        n8nStatus = response.status;
      } else {
        console.warn(
          "[api/applications/command] n8n returned error status:",
          response.status,
          result,
        );
      }
    } catch (n8nErr) {
      console.warn("[api/applications/command] n8n gateway unreachable:", n8nErr);
    }

    if (n8nSuccess) {
      const n8nRecord = (n8nResult as Record<string, unknown>) || {};
      const n8nInner =
        n8nRecord.result && typeof n8nRecord.result === "object"
          ? (n8nRecord.result as Record<string, unknown>)
          : n8nRecord;
      const n8nStage = n8nInner.stage ?? n8nRecord.stage;
      const n8nRoundInstanceId = (n8nInner.round_instance_id ?? n8nRecord.round_instance_id) as
        | string
        | undefined;
      if (
        payload.operation === "decision" &&
        payload.action === "advance" &&
        payload.application_id &&
        n8nStage === "round"
      ) {
        await triggerImmediateVoiceCallIfEligible(
          adminSupabase,
          payload.application_id as string,
          n8nRoundInstanceId,
          token,
        );
      }
      return NextResponse.json(n8nResult, { status: n8nStatus });
    }

    // 2. Resilient fallback: Direct Supabase RPC execution
    console.log("[api/applications/command] Executing command via direct Supabase RPC fallback...");

    if (payload.operation === "decision") {
      const { data: rpcData, error: rpcErr } = await adminSupabase.rpc("decide_application", {
        p_application_id: payload.application_id,
        p_action: payload.action,
        p_rejection_reason: payload.rejection_reason ?? null,
        p_confirm_rejection: Boolean(payload.confirm_rejection),
      });

      if (rpcErr) {
        console.error("[api/applications/command] RPC decide_application error:", rpcErr);
        return NextResponse.json(
          { error: rpcErr.message || "Failed to update application" },
          { status: 400 },
        );
      }

      const rpcRecord = (rpcData as Record<string, unknown>) || {};
      const rpcInner =
        rpcRecord.result && typeof rpcRecord.result === "object"
          ? (rpcRecord.result as Record<string, unknown>)
          : rpcRecord;
      const rpcStage = rpcInner.stage ?? rpcRecord.stage;
      const rpcRoundInstanceId = (rpcInner.round_instance_id ?? rpcRecord.round_instance_id) as
        | string
        | undefined;

      // Only trigger an AI voice screening call if the application advanced INTO an active round stage
      if (payload.action === "advance" && payload.application_id && rpcStage === "round") {
        await triggerImmediateVoiceCallIfEligible(
          adminSupabase,
          payload.application_id as string,
          rpcRoundInstanceId,
          token,
        );
      }

      return NextResponse.json({ success: true, ...rpcData });
    } else if (payload.operation === "update_contact") {
      const { data: rpcData, error: rpcErr } = await adminSupabase.rpc(
        "update_application_contact",
        {
          p_application_id: payload.application_id,
          p_candidate_name: payload.candidate_name,
          p_candidate_email: payload.candidate_email,
          p_candidate_phone: payload.candidate_phone ?? null,
          p_whatsapp_opt_in: payload.whatsapp_opt_in !== false,
        },
      );

      if (rpcErr) {
        console.error("[api/applications/command] RPC update_application_contact error:", rpcErr);
        return NextResponse.json(
          { error: rpcErr.message || "Failed to update contact" },
          { status: 400 },
        );
      }

      return NextResponse.json({ success: true, ...rpcData });
    }

    return NextResponse.json({ error: "Unsupported application command" }, { status: 400 });
  } catch (error) {
    console.error("[api/applications/command] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Application command failed" },
      { status: 502 },
    );
  }
}

async function triggerImmediateVoiceCallIfEligible(
  adminSupabase: ReturnType<typeof getAdminSupabaseClient>,
  applicationId: string,
  roundInstanceId?: string | null,
  authToken?: string,
) {
  try {
    const { data: appData } = await adminSupabase
      .from("applications")
      .select(
        "id, account_id, candidate_id, candidate_name, candidate_email, candidate_phone, campaign_id, current_stage, current_round_number, status, campaigns(id, name, voice_call_config)",
      )
      .eq("id", applicationId)
      .maybeSingle();

    const app = appData as {
      id: string;
      account_id: string;
      candidate_id: string;
      candidate_name: string | null;
      candidate_email: string | null;
      candidate_phone: string | null;
      campaign_id: string | null;
      current_stage: string | null;
      current_round_number: number | null;
      status: string;
      campaigns?:
        | { id?: string; name?: string; voice_call_config?: Record<string, unknown> }
        | Array<{ id?: string; name?: string; voice_call_config?: Record<string, unknown> }>;
    } | null;
    if (!app) return;

    // Never trigger a voice call if the application is not in an active round stage (e.g., offer stage, rejected, or completed)
    if (app.current_stage !== "round" || app.status !== "active") {
      return;
    }

    // Resolve candidate phone: check applications table first, then candidates table fallback
    let candidatePhone = app.candidate_phone;
    if (!candidatePhone && app.candidate_id) {
      const { data: candData } = await adminSupabase
        .from("candidates")
        .select("phone, name, email")
        .eq("id", app.candidate_id)
        .maybeSingle();
      if (candData?.phone) {
        candidatePhone = candData.phone;
        await adminSupabase
          .from("applications")
          .update({ candidate_phone: candidatePhone })
          .eq("id", applicationId);
      }
    }

    if (!candidatePhone) {
      console.warn(
        `[api/applications/command] Candidate ${app.candidate_id} has no phone number on file for voice screening.`,
      );
      return;
    }

    // Resolve target round instance ID: use passed ID or query the active pending round for this application
    let targetRiId = roundInstanceId;
    if (!targetRiId) {
      const { data: activeRi } = await adminSupabase
        .from("round_instances")
        .select("id, round_type, status")
        .eq("application_id", applicationId)
        .eq("round_type", "ai_voice_call")
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (activeRi?.id) {
        targetRiId = activeRi.id;
      }
    }

    if (!targetRiId) {
      return;
    }

    // Verify the target round instance exists, is specifically an ai_voice_call, and is currently in "pending" status
    const { data: riData } = await adminSupabase
      .from("round_instances")
      .select("id, round_type, status")
      .eq("id", targetRiId)
      .maybeSingle();

    const ri = riData as { id: string; round_type: string; status: string } | null;
    if (ri?.round_type !== "ai_voice_call" || ri?.status !== "pending") {
      return;
    }

    // Check if an outreach voice call was already dispatched or attempted for this round instance to avoid duplicate calls
    // (Do not treat failed previous attempts as blocking deduplications so transient errors can be safely recovered)
    const { data: existingOutreach } = await adminSupabase
      .from("outreach_log")
      .select("id, delivery_state")
      .eq("application_id", applicationId)
      .eq("round_instance_id", targetRiId)
      .neq("delivery_state", "failed")
      .maybeSingle();

    if (existingOutreach) {
      console.log(
        `[api/applications/command] Voice call already initiated for round instance ${targetRiId} (status: ${existingOutreach.delivery_state}). Skipping duplicate.`,
      );
      return;
    }

    // Resolve account plan tier to respect entitlements
    let planTier = "basic";
    if (app.account_id) {
      const { data: acc } = await adminSupabase
        .from("accounts")
        .select("tier")
        .eq("id", app.account_id)
        .maybeSingle();
      if (acc?.tier) {
        planTier = acc.tier;
      }
    }
    const isEnterprise = String(planTier).toLowerCase() === "enterprise";
    const voiceLimitCheck = await checkMonthlyVoiceCallLimit(app.account_id);
    if (voiceLimitCheck && !voiceLimitCheck.allowed) {
      console.warn(
        `[api/applications/command] Skipping auto voice call for account ${app.account_id}: ${voiceLimitCheck.error}`,
      );
      return;
    }

    const camp = Array.isArray(app.campaigns)
      ? (app.campaigns[0] as {
          id?: string;
          name?: string;
          voice_call_config?: Record<string, unknown>;
        })
      : (app.campaigns as {
          id?: string;
          name?: string;
          voice_call_config?: Record<string, unknown>;
        });
    const voiceConfig = camp?.voice_call_config as DialnexaVoiceConfig | undefined;
    const roleTitle = camp?.name || "Open Position";

    // Fetch round questions & evaluation criteria
    let roundQuestions: string[] = [];
    let roundCriteria: string[] = [];
    if (app.campaign_id && app.current_round_number) {
      const { data: crData } = await adminSupabase
        .from("campaign_rounds")
        .select("questions, evaluation_criteria")
        .eq("campaign_id", app.campaign_id)
        .eq("round_number", app.current_round_number)
        .maybeSingle();
      const cr = crData as { questions?: unknown; evaluation_criteria?: unknown } | null;
      if (Array.isArray(cr?.questions)) roundQuestions = cr.questions as string[];
      if (Array.isArray(cr?.evaluation_criteria))
        roundCriteria = cr.evaluation_criteria as string[];
    }

    // Format phone number to E.164 standard
    const {
      syncDialnexaAgentConfig,
      DEFAULT_DIALNEXA_API_KEY,
      DEFAULT_DIALNEXA_AGENT_ID,
      DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER,
      DEFAULT_DIALNEXA_PHONE_NUMBER_ID,
      formatE164PhoneNumber,
      resolveOutboundFromNumber,
    } = await import("@/lib/dialnexa");

    const phone = formatE164PhoneNumber(candidatePhone, "91");
    let outboundFromNumber = DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER;
    let outboundPhoneNumberId = DEFAULT_DIALNEXA_PHONE_NUMBER_ID;

    // 1. Sync agent config to DialNexa with is_published: true
    if (voiceConfig) {
      try {
        const syncRes = await syncDialnexaAgentConfig({
          agent_id: voiceConfig.agent_id || DEFAULT_DIALNEXA_AGENT_ID,
          voice: (voiceConfig.voice as string) || (voiceConfig.voice_id as string),
          voice_id: (voiceConfig.voice_id as string) || undefined,
          voice_speed: voiceConfig.voice_speed,
          voice_pitch: voiceConfig.voice_pitch,
          voice_temperature: voiceConfig.voice_temperature,
          prompt: voiceConfig.prompt,
          first_message: voiceConfig.first_message,
          response_eagerness: voiceConfig.response_eagerness,
          responsiveness: voiceConfig.responsiveness,
          interruption_sensitivity: voiceConfig.interruption_sensitivity,
          max_duration_seconds: voiceConfig.max_duration_seconds,
          end_call_on_silence_sec: voiceConfig.end_call_on_silence_sec,
          ambient_noise: voiceConfig.ambient_noise,
          candidate_name: app.candidate_name ?? undefined,
          role_title: roleTitle,
          company_name: "ScalePods",
          questions:
            Array.isArray(voiceConfig.topics) && voiceConfig.topics.length > 0
              ? voiceConfig.topics.map((t) => t?.text || "").filter(Boolean)
              : roundQuestions,
          evaluation_criteria:
            Array.isArray(voiceConfig.topics) && voiceConfig.topics.length > 0
              ? undefined
              : roundCriteria,
          outbound_from_number:
            voiceConfig?.outbound_from_number ||
            voiceConfig?.from_phone_number ||
            voiceConfig?.from_number,
        });
        if (syncRes.version_number) {
          if (app.campaign_id) {
            try {
              const updatedConfig = {
                ...voiceConfig,
                ...(syncRes.outbound_from_number
                  ? { outbound_from_number: syncRes.outbound_from_number }
                  : {}),
                ...(syncRes.phone_number_id ? { phone_number_id: syncRes.phone_number_id } : {}),
              };
              await adminSupabase
                .from("campaigns")
                .update({ voice_call_config: updatedConfig })
                .eq("id", app.campaign_id);
            } catch (dbErr) {
              console.warn(
                "[api/applications/command] Failed to update campaign agent_version_number:",
                dbErr,
              );
            }
          }
        }
        if (syncRes.outbound_from_number) {
          outboundFromNumber = syncRes.outbound_from_number;
        }
        if (syncRes.phone_number_id) {
          outboundPhoneNumberId = syncRes.phone_number_id;
        }
      } catch (syncErr) {
        console.warn("[api/applications/command] Failed to sync agent config:", syncErr);
      }
    }

    const resolvedCaller = resolveOutboundFromNumber(
      voiceConfig?.outbound_from_number ||
        voiceConfig?.from_phone_number ||
        voiceConfig?.from_number ||
        outboundFromNumber,
    );
    outboundFromNumber = resolvedCaller.fromNumber;
    if (resolvedCaller.phoneNumberId) {
      outboundPhoneNumberId = resolvedCaller.phoneNumberId;
    }

    // 2. Dispatch to n8n Voice Screening Webhook first
    const n8nBase = (
      process.env.NEXT_PUBLIC_N8N_BASE_URL ||
      process.env.N8N_BASE_URL ||
      "https://n8n.srv1711190.hstgr.cloud"
    )
      .replace(/\/+$/, "")
      .replace(/\/webhook\/?$/, "");

    let callInitiated = false;

    try {
      console.log(
        `[api/applications/command] Triggering voice-screen webhook for candidate ${app.candidate_name || phone}...`,
      );
      const webhookPayload = {
        account_id: app.account_id,
        application_id: app.id,
        candidate_id: app.candidate_id,
        candidate_name: app.candidate_name || "Candidate",
        candidate_phone: phone,
        dynamic_variables: {
          candidate_name: app.candidate_name || "Candidate",
          job_title: roleTitle || "Open Position",
          company_name: "ScalePods",
        },
        from_phone_number: outboundFromNumber,
        from_number: outboundFromNumber,
        from: outboundFromNumber,
        caller_id: outboundFromNumber,
        phone_number_id: outboundPhoneNumberId,
        round_instance_id: targetRiId,
        role_title: roleTitle,
        company_name: "ScalePods",
        voice_call_config: voiceConfig
          ? {
              ...voiceConfig,
              agent_version_number: undefined,
              outbound_from_number: outboundFromNumber,
              from_phone_number: outboundFromNumber,
              from_number: outboundFromNumber,
              caller_id: outboundFromNumber,
              phone_number_id: outboundPhoneNumberId,
            }
          : undefined,
        plan_tier: planTier,
        tier: planTier,
        is_enterprise: isEnterprise,
      };

      const n8nRes = await fetch(`${n8nBase}/webhook/voice-screen`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(webhookPayload),
      });

      if (n8nRes.ok) {
        callInitiated = true;
        console.log(
          `[api/applications/command] Successfully triggered voice-screen webhook for candidate ${app.candidate_name || phone}.`,
        );
      } else {
        const errText = await n8nRes.text().catch(() => "");
        console.warn(
          `[api/applications/command] n8n voice-screen webhook returned non-ok status: ${n8nRes.status} ${errText}`,
        );
      }
    } catch (whErr) {
      console.warn(
        "[api/applications/command] n8n voice-screen webhook unreachable or error:",
        whErr,
      );
    }

    // 3. Fallback: Direct DialNexa API call dispatch if n8n webhook was unreachable or failed
    if (!callInitiated) {
      console.log(
        "[api/applications/command] Initiating direct DialNexa call dispatch fallback...",
      );
      const apiKey = process.env.DIALNEXA_API_KEY || DEFAULT_DIALNEXA_API_KEY;
      const agentId = voiceConfig?.agent_id || DEFAULT_DIALNEXA_AGENT_ID;

      const callRes = await fetch("https://api.dialnexa.com/v1/calls", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone_number: phone,
          agent_id: agentId,
          phone_number_id: outboundPhoneNumberId,
          dynamic_variables: {
            candidate_name: app.candidate_name || "Candidate",
            job_title: roleTitle || "Open Position",
            company_name: "ScalePods",
          },
          metadata: {
            candidate_phone: phone,
            from_phone_number: outboundFromNumber,
            from_number: outboundFromNumber,
            caller_id: outboundFromNumber,
            candidate_name: app.candidate_name || "Candidate",
            company_name: "ScalePods",
            role_title: roleTitle,
            candidate_id: app.candidate_id,
            round_instance_id: targetRiId,
            account_id: app.account_id,
            application_id: app.id,
            campaign_id: app.campaign_id,
            source: "scalepods_advance_trigger",
          },
          notes: {
            candidate_phone: phone,
            from_phone_number: outboundFromNumber,
            from_number: outboundFromNumber,
            caller_id: outboundFromNumber,
            candidate_name: app.candidate_name || "Candidate",
            role_title: roleTitle,
            candidate_id: app.candidate_id,
            round_instance_id: targetRiId,
            account_id: app.account_id,
            campaign_id: app.campaign_id,
          },
        }),
      });

      if (callRes.ok) {
        callInitiated = true;
        console.log(
          `[api/applications/command] Direct DialNexa call initiated successfully for ${app.candidate_name || phone}.`,
        );
      } else {
        const errText = await callRes.text().catch(() => "");
        console.error(
          `[api/applications/command] Direct DialNexa call failed: ${callRes.status} ${errText}`,
        );
      }
    }

    // 4. Mark outbox row as sent/completed and log in outreach_log
    await adminSupabase
      .from("workflow_outbox")
      .update({
        status: "sent",
        available_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      })
      .eq("application_id", app.id)
      .eq("event_type", "voice_call_ready");

    await adminSupabase.from("outreach_log").insert({
      account_id: app.account_id,
      candidate_id: app.candidate_id,
      application_id: app.id,
      round_instance_id: targetRiId,
      stage: "voice_screening_call",
      channel: "voice_call",
      delivery_state: callInitiated ? "attempted" : "failed",
    });
  } catch (err) {
    console.warn("[api/applications/command] Failed to trigger immediate voice call:", err);
  }
}
