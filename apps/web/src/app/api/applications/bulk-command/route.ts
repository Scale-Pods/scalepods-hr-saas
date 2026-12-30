import { createClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/env";
import { callN8nGateway } from "@/lib/n8n-gateway";

export const dynamic = "force-dynamic";

const bulkAdvanceSchema = z.object({
  application_ids: z.array(z.string().min(1)).min(1).max(200),
  target_stage: z
    .string()
    .regex(/^(next|document_verification|offer|round_[1-9]\d*)$/)
    .optional()
    .default("next"),
  override_incomplete: z.boolean().optional().default(false),
  override_reason: z.string().max(500).optional(),
  suppress_skipped_notifications: z.boolean().optional().default(true),
});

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

const COMPLETED_STATUSES = new Set(["completed", "passed", "evaluated", "reviewed"]);

interface AppRow {
  id: string;
  candidate_id: string;
  campaign_id: string;
  account_id: string;
  current_stage: string | null;
  current_round_number: number | null;
  status: string | null;
  campaigns?:
    | { id?: string; number_of_rounds?: number | null }
    | Array<{ id?: string; number_of_rounds?: number | null }>
    | null;
}

function getCampaignRoundsCount(app: AppRow): number {
  const camp = Array.isArray(app.campaigns) ? app.campaigns[0] : app.campaigns;
  return camp?.number_of_rounds && camp.number_of_rounds > 0 ? camp.number_of_rounds : 1;
}

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const {
      data: { user },
      error: authErr,
    } = await getAuthClient().auth.getUser(token);
    if (authErr || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rawBody: unknown = await req.json().catch(() => null);
    const parsed = bulkAdvanceSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const {
      application_ids,
      target_stage,
      override_incomplete,
      override_reason,
      suppress_skipped_notifications,
    } = parsed.data;

    const cleanReason = (override_reason ?? "").trim();
    if (override_incomplete && !cleanReason) {
      return NextResponse.json(
        { error: "An override reason is required when bypassing incomplete rounds." },
        { status: 400 },
      );
    }

    const adminSupabase = getAdminSupabaseClient();
    const uniqueAppIds = Array.from(new Set(application_ids));

    const { data: apps, error: appsErr } = await adminSupabase
      .from("applications")
      .select(
        "id, candidate_id, campaign_id, account_id, current_stage, current_round_number, status, campaigns(id, number_of_rounds)",
      )
      .in("id", uniqueAppIds)
      .eq("account_id", user.id);

    if (appsErr) {
      return NextResponse.json({ error: appsErr.message }, { status: 500 });
    }

    const appMap = new Map<string, AppRow>();
    for (const row of (apps ?? []) as AppRow[]) {
      appMap.set(row.id, row);
    }

    const results: Array<{
      application_id: string;
      status: "advanced" | "failed";
      overridden?: boolean;
      error?: string;
    }> = [];

    let succeeded = 0;
    let overriddenCount = 0;

    for (const appId of uniqueAppIds) {
      const app = appMap.get(appId);
      if (!app) {
        results.push({
          application_id: appId,
          status: "failed",
          error: "Application not found or not owned by workspace.",
        });
        continue;
      }

      try {
        const totalRounds = getCampaignRoundsCount(app);
        const isInRound = app.current_stage === "round" && app.current_round_number != null;
        const currentRoundNum = isInRound ? (app.current_round_number as number) : 0;

        // Resolve destination stage / round number
        let destStage: "round" | "document_verification" | "offer" = "round";
        let destRoundNum: number | null = null;

        if (target_stage === "offer") {
          destStage = "offer";
        } else if (target_stage === "document_verification") {
          destStage = "document_verification";
        } else if (target_stage.startsWith("round_")) {
          const parsedNum = Number(target_stage.slice("round_".length));
          if (!Number.isFinite(parsedNum) || parsedNum <= currentRoundNum) {
            results.push({
              application_id: appId,
              status: "failed",
              error: `Candidate is already at or past ${target_stage}.`,
            });
            continue;
          }
          if (parsedNum > totalRounds) {
            destStage = "document_verification";
          } else {
            destRoundNum = parsedNum;
          }
        } else {
          // "next"
          if (!isInRound) {
            destRoundNum = 1;
          } else if (currentRoundNum >= totalRounds) {
            destStage = "document_verification";
          } else {
            destRoundNum = currentRoundNum + 1;
          }
        }

        // Check whether current round is complete
        let currentRoundRow: { id: string; status: string | null } | null = null;
        let currentRoundCompleted = !isInRound;
        if (isInRound && currentRoundNum > 0) {
          const { data: ri } = await adminSupabase
            .from("round_instances")
            .select("id, status")
            .eq("application_id", app.id)
            .eq("round_number", currentRoundNum)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          currentRoundRow = ri ?? null;
          if (ri?.status && COMPLETED_STATUSES.has(ri.status.toLowerCase())) {
            currentRoundCompleted = true;
          } else if (ri?.id) {
            const { data: sc } = await adminSupabase
              .from("scorecards")
              .select("id, overall_score")
              .eq("round_instance_id", ri.id)
              .maybeSingle();
            if (sc && sc.overall_score != null) currentRoundCompleted = true;
          }
        }

        const isSkippingIntermediate =
          destStage === "offer"
            ? true
            : destStage === "document_verification"
              ? currentRoundNum < totalRounds
              : (destRoundNum ?? 1) > currentRoundNum + 1;

        const needsOverride = !currentRoundCompleted || isSkippingIntermediate;
        if (!currentRoundCompleted && !override_incomplete) {
          results.push({
            application_id: appId,
            status: "failed",
            error: "Current round is incomplete. Enable Bulk Override to advance.",
          });
          continue;
        }

        // 1. Suppress pending notifications for skipped/overridden rounds
        if (needsOverride && suppress_skipped_notifications) {
          try {
            await adminSupabase
              .from("workflow_outbox")
              .update({ status: "cancelled" })
              .eq("application_id", app.id)
              .in("status", ["pending", "queued", "scheduled"]);
          } catch {
            // Non-fatal if outbox has no matching pending rows
          }
        }

        // 2. Mark current incomplete round as skipped (never fabricate a score)
        if (!currentRoundCompleted) {
          if (currentRoundRow?.id) {
            await adminSupabase
              .from("round_instances")
              .update({ status: "skipped" })
              .eq("id", currentRoundRow.id);
          }
          await adminSupabase.from("decision_ledger").insert({
            application_id: app.id,
            round_instance_id: currentRoundRow?.id ?? null,
            stage: isInRound ? `round_${currentRoundNum}` : "resume_screening",
            score: null,
            rationale: `BULK OVERRIDE (Silent Skip): ${cleanReason || "Advanced based on prior score"}`,
          });
        }

        // 3. Mark any intermediate skipped rounds as skipped without firing n8n/outbox
        const lastSkippedRound =
          destStage === "document_verification" || destStage === "offer"
            ? totalRounds
            : (destRoundNum ?? 1) - 1;
        for (let r = currentRoundNum + 1; r <= lastSkippedRound; r++) {
          const { data: existingInter } = await adminSupabase
            .from("round_instances")
            .select("id")
            .eq("application_id", app.id)
            .eq("round_number", r)
            .maybeSingle();
          if (existingInter?.id) {
            await adminSupabase
              .from("round_instances")
              .update({ status: "skipped" })
              .eq("id", existingInter.id);
          } else {
            await adminSupabase.from("round_instances").insert({
              application_id: app.id,
              campaign_id: app.campaign_id,
              candidate_id: app.candidate_id,
              round_number: r,
              status: "skipped",
            });
          }
        }

        // 4. Advance to destination stage/round & trigger ONLY destination round's notifications
        if (destStage === "offer") {
          await adminSupabase
            .from("applications")
            .update({
              current_stage: "offer",
              current_round_number: null,
              status: "offer_ready",
            })
            .eq("id", app.id);

          await adminSupabase.from("decision_ledger").insert({
            application_id: app.id,
            round_instance_id: null,
            stage: "document_verification",
            score: null,
            rationale: `BULK OVERRIDE (Bypassed Document Verification): ${cleanReason || "Advanced directly to Offer"}`,
          });
        } else if (destStage === "document_verification") {
          await adminSupabase
            .from("applications")
            .update({
              current_stage: "document_verification",
              current_round_number: null,
              status: "active",
            })
            .eq("id", app.id);
        } else if (destRoundNum != null) {
          await adminSupabase
            .from("applications")
            .update({
              current_stage: "round",
              current_round_number: destRoundNum,
              status: "active",
            })
            .eq("id", app.id);

          let n8nDispatched = false;
          try {
            const { response } = await callN8nGateway("round-advance", token, {
              account_id: app.account_id,
              campaign_id: app.campaign_id,
              candidate_id: app.candidate_id,
              application_id: app.id,
              round_number: destRoundNum,
              suppress_previous_round_notifications: suppress_skipped_notifications,
            });
            n8nDispatched = response.ok;
          } catch {
            n8nDispatched = false;
          }

          if (!n8nDispatched) {
            const { data: destRoundCfg } = await adminSupabase
              .from("campaign_rounds")
              .select("round_type, assignment_deadline_hours, brief_text")
              .eq("campaign_id", app.campaign_id)
              .eq("round_number", destRoundNum)
              .maybeSingle();

            const roundType = destRoundCfg?.round_type ?? "human_interview";
            const deadlineAt =
              roundType === "assignment"
                ? new Date(
                    Date.now() + (destRoundCfg?.assignment_deadline_hours ?? 48) * 3600_000,
                  ).toISOString()
                : null;

            const { data: existingDestRi } = await adminSupabase
              .from("round_instances")
              .select("id")
              .eq("application_id", app.id)
              .eq("round_number", destRoundNum)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();

            let destRoundInstanceId = existingDestRi?.id ?? null;
            if (destRoundInstanceId) {
              const { error: riUpdateErr } = await adminSupabase
                .from("round_instances")
                .update({
                  account_id: app.account_id,
                  round_type: roundType,
                  status: "pending",
                  deadline_at: deadlineAt,
                })
                .eq("id", destRoundInstanceId);
              if (riUpdateErr) throw new Error(riUpdateErr.message);
            } else {
              const { data: insertedRi, error: riInsertErr } = await adminSupabase
                .from("round_instances")
                .insert({
                  account_id: app.account_id,
                  application_id: app.id,
                  campaign_id: app.campaign_id,
                  candidate_id: app.candidate_id,
                  round_number: destRoundNum,
                  round_type: roundType,
                  status: "pending",
                  deadline_at: deadlineAt,
                })
                .select("id")
                .single();
              if (riInsertErr || !insertedRi?.id) {
                throw new Error(riInsertErr?.message || "Failed to create destination round.");
              }
              destRoundInstanceId = insertedRi.id;
            }

            if (roundType === "assignment" && destRoundInstanceId) {
              const { data: existingAssign } = await adminSupabase
                .from("assignments")
                .select("id")
                .eq("round_instance_id", destRoundInstanceId)
                .maybeSingle();
              if (!existingAssign?.id) {
                await adminSupabase.from("assignments").insert({
                  account_id: app.account_id,
                  application_id: app.id,
                  round_instance_id: destRoundInstanceId,
                  brief_text: destRoundCfg?.brief_text ?? null,
                  deadline_at: deadlineAt,
                });
              }
            }

            const eventType =
              roundType === "ai_voice_call" ? "voice_call_ready" : "round_invitation";
            const idempotencyKey = `application:${app.id}:round:${destRoundNum}:${eventType}`;
            const { error: outboxErr } = await adminSupabase.from("workflow_outbox").upsert(
              {
                account_id: app.account_id,
                application_id: app.id,
                round_instance_id: destRoundInstanceId,
                event_type: eventType,
                idempotency_key: idempotencyKey,
                payload: {
                  campaign_id: app.campaign_id,
                  round_number: destRoundNum,
                  round_type: roundType,
                },
              },
              { onConflict: "idempotency_key", ignoreDuplicates: true },
            );
            if (outboxErr) throw new Error(outboxErr.message);
          }
        }

        succeeded += 1;
        if (needsOverride) overriddenCount += 1;
        results.push({
          application_id: appId,
          status: "advanced",
          overridden: needsOverride,
        });
      } catch (err) {
        results.push({
          application_id: appId,
          status: "failed",
          error: err instanceof Error ? err.message : "Failed to advance candidate.",
        });
      }
    }

    // 5. Record batch audit entry
    try {
      await adminSupabase.from("audit_logs").insert({
        account_id: user.id,
        action: "applications.bulk_advance",
        resource_type: "application",
        details: {
          total: uniqueAppIds.length,
          succeeded,
          overridden: overriddenCount,
          target_stage,
          override_incomplete,
          override_reason: cleanReason || null,
          suppress_skipped_notifications,
        },
      });
    } catch {
      // Non-fatal audit write
    }

    return NextResponse.json({
      success: succeeded > 0 || results.length === 0,
      total: uniqueAppIds.length,
      succeeded,
      overridden: overriddenCount,
      failedCount: results.filter((r) => r.status === "failed").length,
      results,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Bulk advance failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
