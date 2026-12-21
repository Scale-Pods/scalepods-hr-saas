"use client";

import {
  DEFAULT_DIALNEXA_CONFIG,
  DIALNEXA_VOICES,
  type DialnexaVoiceConfig,
  type Json,
  type RoundType,
  TIER_LIMITS,
  type Tier,
} from "@scalepods/core";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Flame,
  Loader2,
  MapPin,
  Mic,
  Pencil,
  PhoneCall,
  PhoneOff,
  Settings2,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PipelineBoard } from "@/components/campaigns/PipelineBoard";
import { RoundStepper } from "@/components/campaigns/RoundStepper";

const DialnexaConfigEditor = dynamic(
  () => import("@/components/campaigns/DialnexaConfigEditor").then((m) => m.DialnexaConfigEditor),
  { ssr: false },
);
const ResumeUploader = dynamic(
  () => import("@/components/campaigns/ResumeUploader").then((m) => m.ResumeUploader),
  { ssr: false },
);

import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";
import { showErrorToast, showToast } from "@/components/shared/TierLimitToast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAccount } from "@/features/account/hooks";
import { useSession } from "@/features/auth/hooks";
import { deleteCampaign, reviewCandidateRound, type ViewCandidate } from "@/features/campaigns/api";
import {
  campaignsKey,
  useCampaignDetail,
  useExtendCampaignClosingDate,
  useToggleCampaignStatus,
} from "@/features/campaigns/hooks";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { callWorkflow } from "@/lib/webhooks";

export default function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { account, accountLoading } = useAccount();
  const { data: session } = useSession();

  const { data, isPending, isError } = useCampaignDetail(id);
  const campaign = data?.campaign;
  const rounds = data?.rounds ?? [];
  const candidates = data?.candidates ?? [];
  const roundStatuses = data?.roundStatuses ?? {};

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isEditingClosingDate, setIsEditingClosingDate] = useState(false);
  const [closingDateDraft, setClosingDateDraft] = useState("");
  const extendClosingDate = useExtendCampaignClosingDate();

  // Real-time live data sync: invalidate campaign details when any related interview/round/application data updates
  useEffect(() => {
    if (!id) return;
    const supabase = supabaseBrowser();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const debouncedInvalidate = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["campaigns", "detail", id] });
      }, 300);
    };

    const channel = supabase
      .channel(`campaign-live-sync-${id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "round_instances", filter: `campaign_id=eq.${id}` },
        debouncedInvalidate,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "applications", filter: `campaign_id=eq.${id}` },
        debouncedInvalidate,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "interview_sessions" },
        debouncedInvalidate,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "interview_answers" },
        debouncedInvalidate,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "scorecards" },
        debouncedInvalidate,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "decision_ledger" },
        debouncedInvalidate,
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [id, queryClient]);

  const toggleStatus = useToggleCampaignStatus(
    id,
    campaign?.status ?? "on",
    account?.id,
    session?.access_token,
  );

  const roundTypes: Record<number, RoundType> = useMemo(() => {
    const map: Record<number, RoundType> = {};
    for (const r of rounds) map[r.round_number] = r.round_type;
    return map;
  }, [rounds]);

  const roundInterviewers: Record<number, string> = useMemo(() => {
    const map: Record<number, string> = {};
    for (const r of rounds) {
      if (r.interviewer_email) map[r.round_number] = r.interviewer_email;
    }
    return map;
  }, [rounds]);

  const [bulkCutoff, _setBulkCutoff] = useState<number>(60);
  const [_isBulkSending, setIsBulkSending] = useState(false);

  const [postRoundCutoff, _setPostRoundCutoff] = useState<number>(70);
  const [_isApplyingCutoff, setIsApplyingCutoff] = useState(false);
  const [_reviewingCandidateId, setReviewingCandidateId] = useState<string | null>(null);

  const awaitingReviewCandidates = useMemo(() => {
    return candidates.filter(
      (c) =>
        c.decision === "awaiting_review" ||
        (Boolean(c.round_instance_id) &&
          (c.decision === "completed" || c.decision === "in_progress")),
    );
  }, [candidates]);

  const _handleReviewCandidate = async (
    cand: ViewCandidate,
    decision: "passed" | "failed",
    cutoff: number = postRoundCutoff,
  ) => {
    if (!cand.round_instance_id || !id) return;
    setReviewingCandidateId(cand.candidate_id);
    try {
      await reviewCandidateRound({
        roundInstanceId: cand.round_instance_id,
        reviewerCutoff: cutoff,
        decision,
        campaignId: id,
        candidateId: cand.candidate_id,
        applicationId: cand.application_id,
        roundNumber: cand.round_number || 1,
        numberOfRounds: campaign?.number_of_rounds || 1,
        score: cand.latest_score,
        accountId: account?.id,
        accessToken: session?.access_token,
      });
      showToast(
        `${cand.name || "Candidate"} marked as ${decision === "passed" ? "Passed" : "Rejected"}.`,
        { kind: "success" },
      );
      await queryClient.invalidateQueries({ queryKey: ["campaigns", "detail", id] });
    } catch (err) {
      showErrorToast(err);
    } finally {
      setReviewingCandidateId(null);
    }
  };

  const _handleApplyPostRoundCutoff = async () => {
    if (awaitingReviewCandidates.length === 0 || !id) return;
    setIsApplyingCutoff(true);
    let passedCount = 0;
    let failedCount = 0;
    try {
      for (const cand of awaitingReviewCandidates) {
        if (!cand.round_instance_id) continue;
        const decision = (cand.latest_score ?? 0) >= postRoundCutoff ? "passed" : "failed";
        await reviewCandidateRound({
          roundInstanceId: cand.round_instance_id,
          reviewerCutoff: postRoundCutoff,
          decision,
          campaignId: id,
          candidateId: cand.candidate_id,
          applicationId: cand.application_id,
          roundNumber: cand.round_number || 1,
          numberOfRounds: campaign?.number_of_rounds || 1,
          score: cand.latest_score,
          accountId: account?.id,
          accessToken: session?.access_token,
        });
        if (decision === "passed") passedCount++;
        else failedCount++;
      }
      showToast(
        `Applied threshold (${postRoundCutoff}): ${passedCount} passed, ${failedCount} rejected.`,
        { kind: "success" },
      );
      await queryClient.invalidateQueries({ queryKey: ["campaigns", "detail", id] });
    } catch (err) {
      showErrorToast(err);
    } finally {
      setIsApplyingCutoff(false);
    }
  };

  const currentTier: Tier = (account?.tier as Tier) || "free";
  const tierConfig = TIER_LIMITS[currentTier] ?? TIER_LIMITS.free;
  // If tier is free or voiceScreening is disabled, voice feature is locked
  const isVoiceSupported = currentTier !== "free" && Boolean(tierConfig?.voiceScreening);

  const savedVoiceConfig = campaign?.voice_call_config as unknown as DialnexaVoiceConfig | null;
  const hasVoiceConfig = useMemo(() => {
    if (!savedVoiceConfig) return false;
    if (typeof savedVoiceConfig === "object") {
      return Object.keys(savedVoiceConfig).length > 0;
    }
    return false;
  }, [savedVoiceConfig]);

  const effectiveVoiceConfig: DialnexaVoiceConfig = useMemo(() => {
    if (!savedVoiceConfig) return DEFAULT_DIALNEXA_CONFIG;
    return {
      ...DEFAULT_DIALNEXA_CONFIG,
      ...savedVoiceConfig,
      agent_functions:
        savedVoiceConfig.agent_functions && savedVoiceConfig.agent_functions.length > 0
          ? savedVoiceConfig.agent_functions
          : DEFAULT_DIALNEXA_CONFIG.agent_functions,
      post_call_analysis:
        savedVoiceConfig.post_call_analysis && savedVoiceConfig.post_call_analysis.length > 0
          ? savedVoiceConfig.post_call_analysis
          : DEFAULT_DIALNEXA_CONFIG.post_call_analysis,
    };
  }, [savedVoiceConfig]);

  const [isEditingVoiceConfig, setIsEditingVoiceConfig] = useState(false);
  const [voiceConfigDraft, setVoiceConfigDraft] =
    useState<DialnexaVoiceConfig>(effectiveVoiceConfig);
  const [isSavingVoiceConfig, setIsSavingVoiceConfig] = useState(false);
  const [_callingCandidateId, setCallingCandidateId] = useState<string | null>(null);
  const [isCallingAll, setIsCallingAll] = useState(false);

  useEffect(() => {
    if (!isEditingVoiceConfig) {
      setVoiceConfigDraft(effectiveVoiceConfig);
    }
  }, [effectiveVoiceConfig, isEditingVoiceConfig]);

  const _handleTriggerVoiceCall = async (cand: (typeof candidates)[number]) => {
    if (!isVoiceSupported) {
      showToast(
        "AI Voice Screening is available on Basic, Growth, and Enterprise plans. Please upgrade your plan to use this feature.",
        { kind: "info" },
      );
      router.push("/billing");
      return;
    }
    if (!cand.phone) {
      showToast(`${cand.name || "Candidate"} does not have a phone number on file.`, {
        kind: "info",
      });
      return;
    }
    setCallingCandidateId(cand.candidate_id);
    try {
      const res = await fetch("/api/voice-screen", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          account_id: account?.id,
          plan_tier: account?.tier,
          tier: account?.tier,
          is_enterprise: account?.tier === "enterprise",
          candidate_id: cand.candidate_id,
          candidate_phone: cand.phone,
          candidate_name: cand.name,
          role_title: campaign?.name,
          voice_call_config: effectiveVoiceConfig,
          round_instance_id: cand.round_instance_id || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.message || "Failed to trigger voice call");
      }
      showToast(`AI voice screening call initiated for ${cand.name || cand.phone}!`, {
        kind: "success",
      });
    } catch (err) {
      showErrorToast(err);
    } finally {
      setCallingCandidateId(null);
    }
  };

  const handleTriggerVoiceCallAll = async () => {
    if (!isVoiceSupported) {
      showToast(
        "AI Voice Screening is available on Basic, Growth, and Enterprise plans. Please upgrade your plan to use this feature.",
        { kind: "info" },
      );
      router.push("/billing");
      return;
    }
    if (!hasVoiceConfig) {
      showToast("Voice screening is not enabled for this campaign.", { kind: "info" });
      return;
    }
    const candidatesWithPhone = candidates.filter((c) => !!c.phone);
    if (candidatesWithPhone.length === 0) {
      showToast("No candidates with phone numbers found in this campaign.", { kind: "info" });
      return;
    }

    setIsCallingAll(true);
    let success = 0;
    try {
      for (const cand of candidatesWithPhone) {
        try {
          const res = await fetch("/api/voice-screen", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
            },
            body: JSON.stringify({
              account_id: account?.id,
              plan_tier: account?.tier,
              tier: account?.tier,
              is_enterprise: account?.tier === "enterprise",
              candidate_id: cand.candidate_id,
              candidate_phone: cand.phone,
              candidate_name: cand.name,
              role_title: campaign?.name,
              voice_call_config: effectiveVoiceConfig,
              round_instance_id: cand.round_instance_id || undefined,
            }),
          });
          if (res.ok) success++;
        } catch (callErr) {
          console.warn(`Failed to call ${cand.candidate_id}:`, callErr);
        }
      }

      if (success > 0) {
        showToast(
          `AI voice screening call initiated for ${success} candidate${success === 1 ? "" : "s"}!`,
          { kind: "success" },
        );
      } else {
        showToast("Could not initiate calls. Please check DialNexa settings.", { kind: "info" });
      }
    } catch (err) {
      showErrorToast(err);
    } finally {
      setIsCallingAll(false);
    }
  };

  if (isPending || (accountLoading && !data)) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-60 w-full" />
      </div>
    );
  }

  if (isError || !campaign) {
    return (
      <Card className="py-10 text-center">
        <p className="text-sm text-muted-foreground">Campaign not found.</p>
        <Link
          href="/dashboard"
          className="mt-2 inline-block text-sm font-medium text-primary hover:underline"
        >
          Back to dashboard
        </Link>
      </Card>
    );
  }

  const handleToggle = async () => {
    try {
      await toggleStatus.mutateAsync();
      showToast(campaign?.status === "open" ? "Campaign closed" : "Campaign opened", {
        kind: "success",
      });
    } catch (err) {
      showErrorToast(err);
    }
  };

  const handleDeleteCampaign = async () => {
    if (!id) return;
    setIsDeleting(true);
    try {
      await deleteCampaign(id, account?.id, session?.access_token);
      showToast("Campaign deleted successfully", { kind: "success" });
      await queryClient.invalidateQueries({ queryKey: campaignsKey });
      router.push("/campaigns");
    } catch (err) {
      showErrorToast(err);
      setIsDeleting(false);
      setIsDeleteDialogOpen(false);
    }
  };

  const _handleBulkAdvance = async () => {
    if (!account?.id || !session?.access_token || !campaign) return;

    // Find candidates who scored at least the cutoff in resume screening
    const eligibleCandidates = candidates.filter((c) => {
      const stage = (c.current_stage || "").toLowerCase();
      const isScreeningStage =
        !c.current_stage || stage.includes("resume") || stage.includes("screen") || stage === "—";
      const isPendingDecision = !c.decision || c.decision.toLowerCase() === "pending";
      const hasQualifyingScore = (c.latest_score ?? 0) >= bulkCutoff;

      return hasQualifyingScore && isPendingDecision && isScreeningStage;
    });

    if (eligibleCandidates.length === 0) {
      showToast("No candidates meet this criteria to advance.", { kind: "info" });
      return;
    }

    setIsBulkSending(true);
    try {
      let successCount = 0;
      let voiceCount = 0;
      let lastError: unknown = null;
      for (const c of eligibleCandidates) {
        try {
          await callWorkflow("round-advance", {
            body: {
              account_id: account.id,
              campaign_id: campaign.id,
              candidate_id: c.candidate_id,
              round_number: 1, // Advance to round 1
            },
            accessToken: session.access_token,
          });
          successCount++;

          // Also trigger voice screening call if voice is supported & configured and candidate has phone
          const isVoiceEnabled = isVoiceSupported && Boolean(hasVoiceConfig);
          if (isVoiceEnabled && c.phone) {
            try {
              const vRes = await fetch("/api/voice-screen", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({
                  account_id: account.id,
                  plan_tier: account.tier,
                  tier: account.tier,
                  is_enterprise: account.tier === "enterprise",
                  candidate_id: c.candidate_id,
                  candidate_phone: c.phone,
                  candidate_name: c.name,
                  role_title: campaign.name,
                  voice_call_config: effectiveVoiceConfig,
                  round_instance_id: c.round_instance_id || undefined,
                }),
              });
              if (vRes.ok) voiceCount++;
            } catch (vErr) {
              console.warn(`Voice call trigger failed for candidate ${c.candidate_id}:`, vErr);
            }
          }
        } catch (itemErr) {
          lastError = itemErr;
          console.error(`Failed to advance candidate ${c.candidate_id}:`, itemErr);
        }
      }

      if (successCount > 0) {
        showToast(
          `Successfully dispatched invites for ${successCount} candidate${successCount === 1 ? "" : "s"}${
            voiceCount > 0
              ? ` and placed ${voiceCount} AI voice call${voiceCount === 1 ? "" : "s"}`
              : ""
          }.`,
          { kind: "success" },
        );
        queryClient.invalidateQueries({ queryKey: ["campaigns", "detail", id] });
      } else if (lastError) {
        showErrorToast(lastError);
      }
    } catch (err) {
      showErrorToast(err);
    } finally {
      setIsBulkSending(false);
    }
  };

  const handleSaveVoiceConfig = async (configToSave?: DialnexaVoiceConfig) => {
    if (!id || !campaign) return;
    setIsSavingVoiceConfig(true);
    const targetConfig = configToSave || voiceConfigDraft;
    try {
      let syncedAgentId: string | undefined;
      let publishedVersion: number | undefined;
      let syncedVoiceId: string | undefined;
      let syncedFromNumber: string | undefined;
      let syncedPhoneNumberId: string | undefined;

      try {
        const syncRes = await fetch("/api/voice-screen/sync-agent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
          },
          body: JSON.stringify({
            campaign_id: id,
            phone_number_row_id: targetConfig.phone_number_row_id,
            voice_call_config: targetConfig,
            role_title: campaign.name,
            job_description: campaign.jd_text,
          }),
        });
        const syncData = await syncRes.json().catch(() => ({}));
        if (syncData?.agent_id) {
          syncedAgentId = syncData.agent_id;
        }
        if (syncData?.version_number !== undefined) {
          publishedVersion = Number(syncData.version_number);
        }
        if (syncData?.voice_id) {
          syncedVoiceId = syncData.voice_id;
        }
        if (syncData?.phone_number || syncData?.outbound_from_number) {
          syncedFromNumber = syncData.phone_number || syncData.outbound_from_number;
        }
        if (syncData?.phone_number_id) {
          syncedPhoneNumberId = syncData.phone_number_id;
        }
      } catch (syncErr) {
        console.warn("DialNexa agent direct sync warning:", syncErr);
      }

      const finalConfig: DialnexaVoiceConfig = {
        ...targetConfig,
        ...(syncedAgentId ? { agent_id: syncedAgentId } : {}),
        ...(publishedVersion !== undefined ? { agent_version_number: publishedVersion } : {}),
        ...(syncedVoiceId ? { voice_id: syncedVoiceId } : {}),
        ...(syncedFromNumber ? { outbound_from_number: syncedFromNumber } : {}),
        ...(syncedPhoneNumberId ? { phone_number_id: syncedPhoneNumberId } : {}),
      };

      const supabase = supabaseBrowser();
      const { error } = await supabase
        .from("campaigns")
        .update({
          voice_call_config: finalConfig as unknown as Json,
          ...(syncedAgentId ? { dialnexa_agent_id: syncedAgentId } : {}),
          ...(publishedVersion !== undefined ? { dialnexa_agent_version: publishedVersion } : {}),
          ...(targetConfig.phone_number_row_id
            ? { phone_number_id: targetConfig.phone_number_row_id }
            : {}),
        })
        .eq("id", id);
      if (error) throw error;

      setVoiceConfigDraft(finalConfig);

      if (account?.id) {
        callWorkflow("campaigns", {
          body: {
            action: "update",
            account_id: account.id,
            campaign_id: id,
            voice_call_config: finalConfig,
          },
          accessToken: session?.access_token,
        }).catch((err) => {
          console.warn("n8n campaigns update notification skipped/failed:", err);
        });
      }

      showToast(
        publishedVersion
          ? `DialNexa voice configuration saved & published (v${publishedVersion}) successfully!`
          : "DialNexa voice call configuration updated successfully.",
        { kind: "success" },
      );
      setIsEditingVoiceConfig(false);
      await queryClient.invalidateQueries({ queryKey: ["campaigns", "detail", id] });
    } catch (err) {
      showErrorToast(err);
    } finally {
      setIsSavingVoiceConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      <Link
        href="/campaigns"
        className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> All campaigns
      </Link>

      <PageHeader
        title={campaign.name}
        subtitle={
          campaign.jd_text?.slice(0, 120) +
            (campaign.jd_text && campaign.jd_text.length > 120 ? "…" : "") || "No JD"
        }
        actions={
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-foreground">
              {campaign.status === "open" ? "Open" : "Closed"}
            </span>
            <Switch
              checked={campaign.status === "open"}
              onCheckedChange={handleToggle}
              disabled={toggleStatus.isPending}
              aria-label="Campaign status"
            />
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs font-semibold border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive dark:text-red-400"
              onClick={() => setIsDeleteDialogOpen(true)}
              disabled={isDeleting}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Campaign
            </Button>
          </div>
        }
      />

      {/* Job Specifications & Retention Countdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-primary" /> Location & Arrangement
          </span>
          <p className="text-xs font-semibold text-foreground">
            {campaign.location || "Remote"} · {campaign.work_arrangement || "Full-time"}
          </p>
        </div>

        <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-cyan-500" /> Hiring Dates
            </span>
            {!isEditingClosingDate && (
              <button
                type="button"
                onClick={() => {
                  let defaultNext = campaign.closing_date || "";
                  if (campaign.closing_date) {
                    const [y, m, d] = campaign.closing_date.split("-").map(Number);
                    const next = new Date(y, m - 1, d + 1);
                    defaultNext = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
                  }
                  setClosingDateDraft(defaultNext);
                  setIsEditingClosingDate(true);
                }}
                disabled={campaign.status === "closed"}
                title={
                  campaign.status === "closed"
                    ? "Reopen campaign to extend end date"
                    : "Extend campaign end date"
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed"
              >
                <Pencil className="h-3 w-3" />
                Extend
              </button>
            )}
          </div>
          {isEditingClosingDate ? (
            <div className="space-y-2 pt-0.5">
              <DatePicker
                value={closingDateDraft}
                onChange={setClosingDateDraft}
                minDate={(() => {
                  if (campaign.closing_date) {
                    const [y, m, d] = campaign.closing_date.split("-").map(Number);
                    return new Date(y, m - 1, d + 1);
                  }
                  if (campaign.opening_date) {
                    const [y, m, d] = campaign.opening_date.split("-").map(Number);
                    return new Date(y, m - 1, d);
                  }
                  return new Date();
                })()}
                placeholder="Select new end date"
                className="h-8 w-full text-xs rounded-lg px-2.5"
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] text-muted-foreground truncate">
                  Current: {campaign.opening_date || "Today"} → {campaign.closing_date || "Open"}
                </p>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    className="h-7 px-2.5 text-[11px] gap-1"
                    aria-label="Save new closing date"
                    disabled={
                      extendClosingDate.isPending ||
                      !closingDateDraft ||
                      (Boolean(campaign.closing_date) && closingDateDraft <= campaign.closing_date)
                    }
                    onClick={async () => {
                      try {
                        await extendClosingDate.mutateAsync({
                          campaignId: campaign.id,
                          closingDate: closingDateDraft,
                          accessToken: session?.access_token,
                        });
                        showToast(`Campaign end date extended to ${closingDateDraft}.`, {
                          kind: "success",
                        });
                        setIsEditingClosingDate(false);
                      } catch (err) {
                        showErrorToast(err);
                      }
                    }}
                  >
                    {extendClosingDate.isPending ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Check className="h-3 w-3" />
                    )}
                    Save
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-[11px]"
                    aria-label="Cancel editing closing date"
                    disabled={extendClosingDate.isPending}
                    onClick={() => setIsEditingClosingDate(false)}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs font-semibold text-foreground">
              {campaign.opening_date || "Today"} → {campaign.closing_date || "Open"}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-emerald-500" /> Openings & Capacity
          </span>
          <p className="text-xs font-semibold text-foreground">
            {campaign.number_of_openings === 0 ? (
              <>
                {candidates.filter((c) => c.status === "offer_sent").length} filled
                <span className="text-[10px] text-muted-foreground font-normal ml-1.5">
                  (Continuous / Evergreen)
                </span>
              </>
            ) : (
              <>
                {candidates.filter((c) => c.status === "offer_sent").length} of{" "}
                {campaign.number_of_openings ?? 1} filled
                {candidates.filter((c) => c.status === "offer_sent").length >=
                  (campaign.number_of_openings ?? 1) && (
                  <span className="text-[10px] text-amber-600 font-normal ml-1">
                    (Capacity reached)
                  </span>
                )}
              </>
            )}
          </p>
        </div>

        <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-1">
          <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5">
            <DollarSign className="h-3.5 w-3.5 text-purple-500" /> Compensation Range
          </span>
          <p className="text-xs font-semibold text-foreground">
            {campaign.salary_min != null && campaign.salary_max != null
              ? `${campaign.salary_currency || "$"}${Number(campaign.salary_min).toLocaleString()} - ${Number(campaign.salary_max).toLocaleString()} / ${campaign.salary_period || "yr"}`
              : "Salary not disclosed"}
          </p>
        </div>
      </div>

      {campaign.status === "closed" && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2.5">
          <Clock className="h-4 w-4 shrink-0" />
          <span>
            <strong>Job Closed:</strong> Candidate records will be retained for{" "}
            <strong>{campaign.retention_days_snapshot ?? 30} days</strong> (scheduled through{" "}
            <strong>
              {campaign.retention_purge_at
                ? new Date(campaign.retention_purge_at).toLocaleDateString()
                : "retention period"}
            </strong>
            ). Reopening this job pauses the countdown.
          </span>
        </div>
      )}

      <SectionCard
        title="Round pipeline"
        subtitle="Configure interview stages, evaluation formats, and passing criteria"
      >
        <RoundStepper
          numberOfRounds={campaign.number_of_rounds}
          types={roundTypes}
          statuses={roundStatuses}
          interviewers={roundInterviewers}
        />
      </SectionCard>

      <SectionCard
        title="Upload resumes"
        subtitle="Each file undergoes automated intake, text extraction, and AI scoring against this job description."
      >
        <ResumeUploader
          campaign={campaign}
          accountId={account?.id}
          accessToken={session?.access_token}
          hasVoiceRound={rounds.some((r) => r.round_type === "ai_voice_call")}
          onComplete={() =>
            queryClient.invalidateQueries({ queryKey: ["campaigns", "detail", id] })
          }
        />
      </SectionCard>

      {/* Recruiter Hiring Pipeline: Kanban & Table views */}
      <SectionCard
        title="Candidate Hiring Pipeline"
        subtitle={`${candidates.length} application${candidates.length === 1 ? "" : "s"} across all hiring stages`}
      >
        <PipelineBoard
          campaign={campaign}
          rounds={rounds}
          candidates={candidates}
          recruiterEmail={account?.email || session?.user?.email || "recruiter@scalepods.internal"}
          accessToken={session?.access_token}
          onRefresh={() => queryClient.invalidateQueries({ queryKey: ["campaigns", "detail", id] })}
        />
      </SectionCard>

      {!isVoiceSupported ? (
        <SectionCard
          title="AI Voice Screening"
          subtitle="Conversational AI phone screening for candidate pre-qualification"
          action={
            <Button
              asChild
              size="sm"
              className="gap-1.5 text-xs font-semibold bg-gradient-to-r from-primary to-violet-600 hover:from-primary/90 hover:to-violet-600/90 text-white shadow-sm"
            >
              <Link href="/billing">
                <Zap className="h-3.5 w-3.5 fill-current" />
                Upgrade Plan
              </Link>
            </Button>
          }
        >
          <div className="relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-b from-primary/5 via-card to-card p-6 md:p-8">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary border border-primary/20 shadow-inner">
                  <PhoneCall className="h-6 w-6" />
                </div>
                <div className="space-y-1.5 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-foreground">
                      Available on Basic, Growth & Enterprise Plans
                    </h4>
                    <Badge
                      variant="secondary"
                      className="bg-primary/15 text-primary border border-primary/25 text-[10px] font-semibold tracking-wide uppercase"
                    >
                      Upgrade Required
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    AI Voice Screening is not available on the Free tier. Upgrade your account to
                    conduct automated 2-way conversational phone calls with qualified candidates,
                    evaluate verbal skills, and sync evaluation scorecards before human rounds.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    <Badge
                      variant="outline"
                      className="text-[11px] font-medium text-muted-foreground gap-1 py-0.5 px-2"
                    >
                      <Sparkles className="h-3 w-3 text-amber-500" />
                      Autonomous DialNexa Telephony
                    </Badge>
                    <Badge
                      variant="outline"
                      className="text-[11px] font-medium text-muted-foreground gap-1 py-0.5 px-2"
                    >
                      <Mic className="h-3 w-3 text-primary" />
                      Live Conversational AI
                    </Badge>
                    <Badge
                      variant="outline"
                      className="text-[11px] font-medium text-muted-foreground gap-1 py-0.5 px-2"
                    >
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                      Automated Scoring & Transcripts
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row md:flex-col items-stretch sm:items-center md:items-end gap-2.5 w-full md:w-auto shrink-0 border-t md:border-t-0 pt-4 md:pt-0 border-border/60">
                <Button
                  asChild
                  className="gap-2 font-semibold shadow-md bg-gradient-to-r from-primary to-violet-600 hover:from-primary/90 hover:to-violet-600/90 text-white"
                >
                  <Link href="/billing">
                    <Zap className="h-4 w-4 fill-current" />
                    Upgrade to Unlock Voice
                  </Link>
                </Button>
                <span className="text-[11px] text-muted-foreground text-center md:text-right">
                  Available from Basic plan (20 calls/mo)
                </span>
              </div>
            </div>
          </div>
        </SectionCard>
      ) : !hasVoiceConfig ? (
        <SectionCard
          title="AI Voice Screening"
          subtitle="Conversational AI voice screening was not enabled during campaign creation"
        >
          <div className="flex flex-col items-center justify-center py-8 text-center space-y-3 rounded-xl border border-dashed border-border/80 bg-muted/10 p-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <PhoneOff className="h-6 w-6" />
            </div>
            <div className="max-w-md space-y-1">
              <h4 className="text-sm font-semibold text-foreground">Voice Agent Not Configured</h4>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Voice agent configuration is only available while creating the campaign. This
                campaign was launched without AI phone screening enabled.
              </p>
            </div>
            <Badge variant="outline" className="text-xs text-muted-foreground">
              Configuration only available during campaign creation
            </Badge>
          </div>
        </SectionCard>
      ) : (
        <SectionCard
          title="AI Voice Screening"
          subtitle="Conversational AI voice agent configured for this campaign"
          action={
            !isEditingVoiceConfig ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs font-semibold border-emerald-500/40 text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700 dark:text-emerald-400"
                  disabled={isCallingAll || candidates.filter((c) => !!c.phone).length === 0}
                  onClick={handleTriggerVoiceCallAll}
                >
                  {isCallingAll ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <PhoneCall className="h-3.5 w-3.5" />
                  )}
                  {isCallingAll ? "Calling Candidates..." : "Call Candidates"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs font-semibold"
                  onClick={() => {
                    setVoiceConfigDraft(effectiveVoiceConfig);
                    setIsEditingVoiceConfig(true);
                  }}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Edit Configuration
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs"
                  disabled={isSavingVoiceConfig}
                  onClick={() => {
                    setVoiceConfigDraft(effectiveVoiceConfig);
                    setIsEditingVoiceConfig(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="gap-1.5 text-xs font-semibold"
                  disabled={isSavingVoiceConfig}
                  onClick={() => handleSaveVoiceConfig()}
                >
                  {isSavingVoiceConfig ? "Saving..." : "Save Configuration"}
                </Button>
              </div>
            )
          }
        >
          {isEditingVoiceConfig ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-xs text-primary">
                <span className="font-medium">
                  Editing Voice Agent Configuration — all previous settings loaded below. Make
                  changes and click <strong>Save Configuration</strong> to apply updates.
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    setVoiceConfigDraft(effectiveVoiceConfig);
                    setIsEditingVoiceConfig(false);
                  }}
                >
                  Cancel Edit
                </Button>
              </div>
              <DialnexaConfigEditor
                value={voiceConfigDraft}
                onChange={setVoiceConfigDraft}
                campaignId={id}
                jobTitle={campaign.name}
                jobDescription={campaign.jd_text || ""}
                dialnexaAgentId={campaign.dialnexa_agent_id}
                onSave={handleSaveVoiceConfig}
                isSaving={isSavingVoiceConfig}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card/60 p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <PhoneCall className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        Custom Agent Configured
                      </span>
                      <Badge
                        variant="secondary"
                        className="gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px]"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Active
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Candidates who qualify past resume review receive this automated telephone
                      screen.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="gap-1.5 py-1 px-2.5 text-xs font-medium">
                    <Volume2 className="h-3 w-3 text-cyan-500" />
                    <span>
                      Voice:{" "}
                      {DIALNEXA_VOICES.find((v) => v.id === effectiveVoiceConfig.voice)?.label ||
                        effectiveVoiceConfig.voice}
                    </span>
                  </Badge>
                  <Badge
                    variant="outline"
                    className="gap-1.5 py-1 px-2.5 text-xs font-medium text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/5"
                  >
                    <Flame className="h-3 w-3 text-amber-500" />
                    <span>
                      Eagerness:{" "}
                      {Math.round((effectiveVoiceConfig.response_eagerness ?? 0.1) * 100)}%
                    </span>
                  </Badge>
                  <Badge
                    variant="outline"
                    className="gap-1.5 py-1 px-2.5 text-xs font-medium text-purple-600 dark:text-purple-400 border-purple-500/30 bg-purple-500/5"
                  >
                    <Zap className="h-3 w-3 text-purple-500" />
                    <span>
                      {(effectiveVoiceConfig.agent_functions?.filter((f) => f.enabled) ?? [])
                        .length || 3}{" "}
                      Tools Active
                    </span>
                  </Badge>
                  <Badge
                    variant="outline"
                    className="gap-1.5 py-1 px-2.5 text-xs font-medium text-muted-foreground"
                  >
                    <Clock className="h-3 w-3" />
                    <span>
                      {Math.round((effectiveVoiceConfig.max_duration_seconds || 300) / 60)} min
                      limit
                    </span>
                  </Badge>
                </div>
              </div>

              {effectiveVoiceConfig.first_message && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-emerald-500" />
                    Opening Greeting
                  </span>
                  <div className="rounded-xl border border-border/60 bg-muted/30 p-3 text-xs italic text-foreground">
                    &ldquo;{effectiveVoiceConfig.first_message}&rdquo;
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Prompt & Telephony Instructions
                </span>
                <div className="rounded-xl border border-border/60 bg-muted/20 p-3.5 font-mono text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {effectiveVoiceConfig.prompt}
                </div>
              </div>
            </div>
          )}
        </SectionCard>
      )}

      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Campaign</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &ldquo;{campaign.name}&rdquo;? This action cannot be
              undone. All candidate applications, scores, and round configurations for this campaign
              will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeleting}
              onClick={handleDeleteCampaign}
            >
              {isDeleting ? "Deleting..." : "Delete Campaign"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function _DecisionBadge({ decision }: { decision: string | null }) {
  if (!decision) return <span className="text-xs text-muted-foreground">Pending</span>;
  if (decision === "awaiting_review") {
    return (
      <Badge className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
        Awaiting Review
      </Badge>
    );
  }
  const className =
    decision === "pass" || decision === "passed" || decision === "hired"
      ? "bg-success/15 text-success"
      : decision === "reject" || decision === "failed"
        ? "bg-destructive/15 text-destructive"
        : decision === "no_show"
          ? "bg-warning/15 text-warning"
          : "bg-muted text-muted-foreground";
  return <Badge className={cn("capitalize", className)}>{decision.replace(/_/g, " ")}</Badge>;
}
