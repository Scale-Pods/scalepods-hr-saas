"use client";

import type { CampaignRoundsRow, CampaignsRow } from "@scalepods/core";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  HelpCircle,
  LayoutGrid,
  List,
  Loader2,
  Pause,
  Play,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  UserX,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  decideApplication,
  removeCandidateFromCampaign,
  type ViewCandidate,
  verifyApplicationDocument,
} from "@/features/campaigns/api";
import {
  type BulkAdvanceStageKey,
  getCandidateStageColumnId,
  getEligibleBulkAdvanceCandidates,
  isCandidateRoundCompleted,
} from "@/features/campaigns/round-completion";
import { cn } from "@/lib/utils";
import { PrepareOfferModal } from "./PrepareOfferModal";
import { RequestDocumentsModal } from "./RequestDocumentsModal";
import { ViewOfferLetterModal } from "./ViewOfferLetterModal";

const PREDEFINED_REJECTION_REASONS = [
  "Skills mismatch with job requirements",
  "Experience level below role expectations",
  "Compensation expectation misaligned",
  "Assessment score below required standard",
  "Interviewer feedback decision",
  "Interview no-show",
  "Other",
];

export interface PipelineBoardProps {
  campaign: CampaignsRow;
  rounds: CampaignRoundsRow[];
  candidates: ViewCandidate[];
  recruiterEmail: string;
  accessToken?: string;
  onRefresh: () => void;
}

function getRoundMeta(
  cand: ViewCandidate,
  rounds: CampaignRoundsRow[],
): {
  type: string;
  shortLabel: string;
  badgePrefix: string;
  notStartedLabel: string;
} {
  const roundNum = cand.current_round_number || cand.round_number || 1;
  const candRound = rounds.find((r) => r.round_number === roundNum);
  const roundType = cand.round_type || candRound?.round_type;

  switch (roundType) {
    case "ai_voice_call":
      return {
        type: "ai_voice_call",
        shortLabel: "Voice Call",
        badgePrefix: "AI Voice Call",
        notStartedLabel: "Initiated",
      };
    case "human_interview":
      return {
        type: "human_interview",
        shortLabel: "Human Interview",
        badgePrefix: "Human Interview",
        notStartedLabel: "Invited",
      };
    case "assignment":
      return {
        type: "assignment",
        shortLabel: "Assignment",
        badgePrefix: "Assignment",
        notStartedLabel: "Assigned",
      };
    default:
      return {
        type: "ai_interview",
        shortLabel: "Interview",
        badgePrefix: "AI Interview",
        notStartedLabel: "Invited",
      };
  }
}

export function PipelineBoard({
  campaign,
  rounds,
  candidates,
  recruiterEmail,
  accessToken,
  onRefresh,
}: PipelineBoardProps) {
  const _router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") as "active" | "on_hold" | "rejected" | "all" | null;
  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [filterTab, setFilterTab] = useState<"active" | "on_hold" | "rejected" | "all">(() => {
    if (initialTab && ["active", "on_hold", "rejected", "all"].includes(initialTab)) {
      return initialTab;
    }
    return "active";
  });

  const handleTabChange = (tab: "active" | "on_hold" | "rejected" | "all") => {
    setFilterTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState(null, "", url.toString());
    }
  };
  const [searchQuery, setSearchQuery] = useState("");

  // Single advance confirmation dialog state
  const [advancingCandidate, setAdvancingCandidate] = useState<ViewCandidate | null>(null);
  const [bypassDocVerification, setBypassDocVerification] = useState(false);

  // Rejection confirmation dialog state
  const [rejectingCandidate, setRejectingCandidate] = useState<ViewCandidate | null>(null);
  const [selectedReason, setSelectedReason] = useState(PREDEFINED_REJECTION_REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);

  // Offer modal state
  const [offerCandidate, setOfferCandidate] = useState<ViewCandidate | null>(null);
  const [viewingOfferCandidate, setViewingOfferCandidate] = useState<ViewCandidate | null>(null);
  const [viewingOfferData, setViewingOfferData] = useState<unknown | null>(null);

  // Document Verification modal state
  const [requestDocsCandidate, setRequestDocsCandidate] = useState<ViewCandidate | null>(null);
  const [verifyingDocMap, setVerifyingDocMap] = useState<Record<string, boolean>>({});

  // Busy state per candidate
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Bulk advance dialog state
  const [isBulkAdvanceOpen, setIsBulkAdvanceOpen] = useState(false);
  const [bulkStageKey, setBulkStageKey] = useState<BulkAdvanceStageKey>("needs_review");
  const [bulkTargetStage, setBulkTargetStage] = useState<string>("next");
  const [bulkScoreBasis, setBulkScoreBasis] = useState<"stage" | "resume">("stage");
  const [bulkIncludeIncomplete, setBulkIncludeIncomplete] = useState(false);
  const [bulkOverrideReason, setBulkOverrideReason] = useState("");
  const [bulkSuppressNotifications, setBulkSuppressNotifications] = useState(true);
  const [bulkThresholdInput, setBulkThresholdInput] = useState("70");
  const [isBulkAdvancing, setIsBulkAdvancing] = useState(false);
  const [isBulkAdvanceConfirmOpen, setIsBulkAdvanceConfirmOpen] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);

  const isJobClosed = campaign.status === "closed" || campaign.status === "off";

  // Filter candidates by tab and search
  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) => {
      const matchesSearch =
        !searchQuery.trim() ||
        (c.name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.email.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      if (filterTab === "active") {
        return c.status !== "rejected" && c.status !== "on_hold";
      }
      if (filterTab === "on_hold") {
        return c.status === "on_hold";
      }
      if (filterTab === "rejected") {
        return c.status === "rejected";
      }
      return true;
    });
  }, [candidates, filterTab, searchQuery]);

  // Define Kanban columns
  const columns = useMemo(() => {
    const cols = [
      {
        id: "needs_review",
        title: "Resume Screening",
        description: "AI score against the job description; recruiter decides",
        stage: "needs_review",
        roundNumber: null as number | null,
      },
    ];

    const sortedRounds = [...rounds].sort((a, b) => a.round_number - b.round_number);
    for (const r of sortedRounds) {
      const typeLabel =
        r.round_type === "ai_interview"
          ? "AI Video Interview"
          : r.round_type === "human_interview"
            ? "Human Interview"
            : r.round_type === "assignment"
              ? "Take-Home Assignment"
              : "AI Voice Call";

      cols.push({
        id: `round_${r.round_number}`,
        title: `Round ${r.round_number}`,
        description: typeLabel,
        stage: "round",
        roundNumber: r.round_number,
      });
    }

    cols.push({
      id: "document_verification",
      title: "Document Verification",
      description: "Candidate credential review & background checks",
      stage: "document_verification",
      roundNumber: null,
    });

    cols.push({
      id: "offer",
      title: "Offers",
      description: "Ready & dispatched agreements",
      stage: "offer",
      roundNumber: null,
    });

    return cols;
  }, [rounds]);

  // Group candidates into columns
  const candidatesByColumn = useMemo(() => {
    const map: Record<string, ViewCandidate[]> = {};
    for (const col of columns) {
      map[col.id] = [];
    }

    for (const cand of filteredCandidates) {
      const colId = getCandidateStageColumnId(cand);
      if (map[colId]) {
        map[colId].push(cand);
      } else if (colId.startsWith("round_") && map.round_1) {
        map.round_1.push(cand);
      } else if (map.needs_review) {
        map.needs_review.push(cand);
      }
    }
    return map;
  }, [filteredCandidates, columns]);

  // Bulk advance stage options (Resume Screening + configured rounds)
  const bulkStageOptions = useMemo(() => {
    const activeCandidates = candidates.filter(
      (c) => c.status !== "rejected" && c.status !== "on_hold",
    );
    const countsByStage: Record<string, number> = {};
    for (const c of activeCandidates) {
      const colId = getCandidateStageColumnId(c);
      countsByStage[colId] = (countsByStage[colId] ?? 0) + 1;
    }

    const opts: Array<{
      key: BulkAdvanceStageKey;
      label: string;
      count: number;
      defaultThreshold: number;
    }> = [
      {
        key: "needs_review",
        label: "Resume Screening",
        count: countsByStage.needs_review ?? 0,
        defaultThreshold: 70,
      },
    ];

    const sortedRounds = [...rounds].sort((a, b) => a.round_number - b.round_number);
    for (const r of sortedRounds) {
      const key: BulkAdvanceStageKey = `round_${r.round_number}`;
      opts.push({
        key,
        label: `Round ${r.round_number}`,
        count: countsByStage[key] ?? 0,
        defaultThreshold: r.cutoff_score ?? 70,
      });
    }
    return opts;
  }, [candidates, rounds]);

  const bulkTargetOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: "next", label: "Next Stage (Default)" },
    ];
    const currentRoundNum =
      bulkStageKey === "needs_review" ? 0 : Number(bulkStageKey.replace("round_", ""));
    const sortedRounds = [...rounds].sort((a, b) => a.round_number - b.round_number);
    for (const r of sortedRounds) {
      if (r.round_number > currentRoundNum) {
        opts.push({
          value: `round_${r.round_number}`,
          label: `Round ${r.round_number}${r.round_number > currentRoundNum + 1 ? " (Skip intermediate)" : ""}`,
        });
      }
    }
    opts.push({ value: "document_verification", label: "Document Verification" });
    opts.push({ value: "offer", label: "Offer (Skip Document Verification)" });
    return opts;
  }, [rounds, bulkStageKey]);

  const parsedBulkThreshold = useMemo(() => {
    const num = Number(bulkThresholdInput);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(100, num));
  }, [bulkThresholdInput]);

  const bulkEligibility = useMemo(
    () =>
      getEligibleBulkAdvanceCandidates(candidates, {
        stageKey: bulkStageKey,
        threshold: parsedBulkThreshold,
        scoreBasis: bulkStageKey === "needs_review" ? "stage" : bulkScoreBasis,
        includeIncomplete: bulkStageKey === "needs_review" ? false : bulkIncludeIncomplete,
      }),
    [candidates, bulkStageKey, parsedBulkThreshold, bulkScoreBasis, bulkIncludeIncomplete],
  );

  const bulkOverrideCount = useMemo(
    () => bulkEligibility.eligible.filter((e) => e.needsOverride).length,
    [bulkEligibility.eligible],
  );

  const openBulkAdvanceModal = () => {
    const firstWithCandidates = bulkStageOptions.find((o) => o.count > 0) ?? bulkStageOptions[0];
    if (firstWithCandidates) {
      setBulkStageKey(firstWithCandidates.key);
      setBulkThresholdInput(String(firstWithCandidates.defaultThreshold));
    }
    setBulkTargetStage("next");
    setBulkScoreBasis("stage");
    setBulkIncludeIncomplete(false);
    setBulkOverrideReason("");
    setBulkSuppressNotifications(true);
    setBulkProgress(null);
    setIsBulkAdvanceConfirmOpen(false);
    setIsBulkAdvanceOpen(true);
  };

  const handleBulkStageChange = (nextKey: BulkAdvanceStageKey) => {
    setBulkStageKey(nextKey);
    setBulkTargetStage("next");
    if (nextKey === "needs_review") {
      setBulkScoreBasis("stage");
      setBulkIncludeIncomplete(false);
    }
    const opt = bulkStageOptions.find((o) => o.key === nextKey);
    if (opt) {
      setBulkThresholdInput(String(opt.defaultThreshold));
    }
  };

  const requestBulkAdvanceConfirmation = () => {
    if (isJobClosed || isBulkAdvancing) return;
    if (bulkEligibility.eligible.length === 0) return;

    const needsOverride = bulkOverrideCount > 0;
    const cleanReason = bulkOverrideReason.trim();
    if (needsOverride && !cleanReason) {
      showErrorToast("Please enter an override reason for advancing incomplete candidates.");
      return;
    }

    setIsBulkAdvanceConfirmOpen(true);
  };

  const handleConfirmBulkAdvance = async () => {
    if (isJobClosed || isBulkAdvancing) return;
    const targets = bulkEligibility.eligible;
    if (targets.length === 0) return;

    const needsOverride = bulkOverrideCount > 0;
    const cleanReason = bulkOverrideReason.trim();
    if (needsOverride && !cleanReason) {
      showErrorToast("Please enter an override reason for advancing incomplete candidates.");
      return;
    }

    setIsBulkAdvancing(true);
    setBulkProgress({ done: 0, total: targets.length });

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const res = await fetch("/api/applications/bulk-command", {
        method: "POST",
        headers,
        body: JSON.stringify({
          application_ids: targets.map(({ candidate }) => candidate.application_id as string),
          target_stage: bulkTargetStage,
          override_incomplete: bulkIncludeIncomplete,
          override_reason: cleanReason || undefined,
          suppress_skipped_notifications: bulkSuppressNotifications,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        succeeded?: number;
        overridden?: number;
        failedCount?: number;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || "Bulk advance failed.");
      }

      const succeeded = data.succeeded ?? 0;
      const failed = data.failedCount ?? 0;
      const overridden = data.overridden ?? 0;

      setIsBulkAdvanceOpen(false);
      if (succeeded > 0 && failed === 0) {
        showToast(
          `Advanced ${succeeded} candidate${succeeded === 1 ? "" : "s"}${
            overridden > 0 ? ` (${overridden} via silent override)` : ""
          }.`,
        );
      } else if (succeeded > 0 && failed > 0) {
        showErrorToast(
          `Advanced ${succeeded} candidate${succeeded === 1 ? "" : "s"}, but ${failed} could not be advanced.`,
        );
      } else {
        showErrorToast(`Failed to advance ${failed || targets.length} candidate(s).`);
      }

      onRefresh();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Bulk advance failed.");
    } finally {
      setIsBulkAdvancing(false);
      setBulkProgress(null);
    }
  };

  const isCandidateDocsVerified = (cand: ViewCandidate): boolean => {
    if (cand.documents_status === "verified") return true;
    const docs = cand.requested_documents;
    return Boolean(
      Array.isArray(docs) &&
        docs.length > 0 &&
        docs.every((d) => (typeof d === "string" ? false : d.status === "verified")),
    );
  };

  const canCandidateAdvance = (cand: ViewCandidate): boolean => {
    const stage = (cand.current_stage || "").toLowerCase();
    const isRound =
      cand.current_round_number != null || Boolean(cand.round_number) || stage.includes("round");

    if (!isRound) {
      // In Resume Screening: must have an evaluated resume score
      return cand.resume_score != null;
    }

    // In an assessment/interview round: must have completed the round
    return isCandidateRoundCompleted(cand);
  };

  // Action handlers
  const requestAdvanceConfirmation = (cand: ViewCandidate, bypassDoc = false) => {
    if (!cand.application_id) {
      showErrorToast("Cannot advance legacy record without application entity.");
      return;
    }
    if (isJobClosed) {
      showErrorToast("This job is closed. Reopen the job to take hiring actions.");
      return;
    }

    const isDocStage =
      cand.current_stage === "document_verification" ||
      cand.current_stage === "Document Verification" ||
      cand.status === "document_verification" ||
      cand.status === "documents_requested" ||
      cand.status === "documents_verified";

    if (isDocStage && !isCandidateDocsVerified(cand) && !bypassDoc) {
      const hasDocs = cand.requested_documents && cand.requested_documents.length > 0;
      showErrorToast(
        hasDocs
          ? "Cannot advance candidate: Please click 'Check' on all required documents to verify them first."
          : "Cannot advance candidate: Please request and verify required documents first.",
      );
      return;
    }

    const isRound =
      cand.current_round_number != null ||
      Boolean(cand.round_number) ||
      (cand.current_stage || "").toLowerCase().includes("round");

    if (!isDocStage) {
      if (isRound && !isCandidateRoundCompleted(cand)) {
        showErrorToast("Cannot advance candidate: The current round must be completed first.");
        return;
      }
      if (!isRound && cand.resume_score == null) {
        showErrorToast(
          "Cannot advance candidate: AI resume screening score is required before moving to Round 1.",
        );
        return;
      }
    }

    setBypassDocVerification(bypassDoc);
    setAdvancingCandidate(cand);
  };

  const confirmSingleAdvance = async () => {
    const cand = advancingCandidate;
    if (!cand?.application_id) return;

    setActionBusyId(cand.application_id);
    try {
      await decideApplication({
        applicationId: cand.application_id,
        action: "advance",
        bypassDocumentVerification: bypassDocVerification,
      });
      setAdvancingCandidate(null);
      setBypassDocVerification(false);
      showToast(
        bypassDocVerification
          ? `Advanced ${cand.name || cand.email} directly to Offer (document verification bypassed).`
          : `Advanced ${cand.name || cand.email} to next stage.`,
      );
      onRefresh();
    } catch (err) {
      showErrorToast(err);
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleDocVerification = async (
    cand: ViewCandidate,
    docName: string,
    currentStatus: string,
  ) => {
    if (!cand.application_id) return;
    const nextStatus = currentStatus === "verified" ? "pending" : "verified";
    const key = `${cand.application_id}_${docName}`;
    setVerifyingDocMap((prev) => ({ ...prev, [key]: true }));
    try {
      await verifyApplicationDocument({
        applicationId: cand.application_id,
        documentName: docName,
        status: nextStatus,
        accessToken,
      });
      showToast(
        nextStatus === "verified"
          ? `Verified "${docName}" for ${cand.name || cand.email}`
          : `Marked "${docName}" as pending`,
        { kind: "success" },
      );
      onRefresh();
    } catch (err) {
      showErrorToast(err);
    } finally {
      setVerifyingDocMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleHoldToggle = async (cand: ViewCandidate) => {
    if (!cand.application_id) return;
    if (isJobClosed) {
      showErrorToast("This job is closed. Reopen the job to take hiring actions.");
      return;
    }

    const action = cand.status === "on_hold" ? "resume" : "hold";
    setActionBusyId(cand.application_id);
    try {
      await decideApplication({
        applicationId: cand.application_id,
        action,
      });
      showToast(
        action === "hold"
          ? `Placed ${cand.name || cand.email} on hold.`
          : `Resumed hiring for ${cand.name || cand.email}.`,
      );
      onRefresh();
    } catch (err) {
      showErrorToast(err);
    } finally {
      setActionBusyId(null);
    }
  };

  const confirmRejection = async () => {
    if (!rejectingCandidate?.application_id) return;
    setIsRejecting(true);
    const reason =
      selectedReason === "Other" ? customReason.trim() || "Unspecified" : selectedReason;

    try {
      await decideApplication({
        applicationId: rejectingCandidate.application_id,
        action: "reject",
        rejectionReason: reason,
      });
      showToast(`Application for ${rejectingCandidate.name || rejectingCandidate.email} rejected.`);
      setRejectingCandidate(null);
      onRefresh();
    } catch (err) {
      showErrorToast(err);
    } finally {
      setIsRejecting(false);
    }
  };

  const [candidateToRemove, setCandidateToRemove] = useState<ViewCandidate | null>(null);
  const [isRemovingCandidate, setIsRemovingCandidate] = useState(false);

  const confirmRemoveCandidate = async () => {
    if (!candidateToRemove) return;
    setIsRemovingCandidate(true);
    try {
      await removeCandidateFromCampaign({
        campaignId: campaign.id,
        candidateId: candidateToRemove.candidate_id,
        applicationId: candidateToRemove.application_id,
        accessToken,
      });
      showToast(
        `Removed ${candidateToRemove.name || candidateToRemove.email} from ${campaign.name}.`,
        { kind: "success" },
      );
      setCandidateToRemove(null);
      onRefresh();
    } catch (err) {
      showErrorToast(
        err instanceof Error ? err.message : "Failed to remove candidate from campaign.",
      );
    } finally {
      setIsRemovingCandidate(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Filter Tabs */}
          <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-border/80 bg-muted/30 p-1">
            <button
              type="button"
              onClick={() => handleTabChange("active")}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap",
                filterTab === "active"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Active Pipeline (
              {candidates.filter((c) => c.status !== "rejected" && c.status !== "on_hold").length})
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("on_hold")}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap",
                filterTab === "on_hold"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              On Hold ({candidates.filter((c) => c.status === "on_hold").length})
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("rejected")}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap",
                filterTab === "rejected"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Rejected ({candidates.filter((c) => c.status === "rejected").length})
            </button>
            <button
              type="button"
              onClick={() => handleTabChange("all")}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap",
                filterTab === "all"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              All ({candidates.length})
            </button>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search candidate name or email..."
              className="h-8 pl-8 text-xs w-full"
            />
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-start w-full sm:w-auto gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isJobClosed || candidates.length === 0}
            onClick={openBulkAdvanceModal}
            className="h-8 gap-1.5 rounded-lg text-xs font-semibold border-primary/30 text-primary hover:bg-primary/10"
          >
            <TrendingUp className="h-3.5 w-3.5" />
            <span>Bulk Advance</span>
          </Button>

          {/* View Mode Switcher */}
          <div className="inline-flex rounded-lg border border-border/80 bg-muted/30 p-1">
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              title="Kanban Board View (Default)"
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "kanban"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              title="Table View"
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "table"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <List className="h-3.5 w-3.5" />
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>

      {isJobClosed && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            <strong>Closed Job Notice:</strong> Hiring actions (advance, hold, reject, and offers)
            are frozen while this job is closed. Reopen the job above to make decisions.
          </span>
        </div>
      )}

      {/* Kanban Board View */}
      {viewMode === "kanban" ? (
        <div className="flex gap-4 overflow-x-auto pb-4 pt-1">
          {columns.map((col) => {
            const colCandidates = candidatesByColumn[col.id] || [];
            return (
              <div
                key={col.id}
                className="flex flex-col w-80 shrink-0 rounded-2xl border border-border/70 bg-muted/15 shadow-2xs overflow-hidden"
              >
                {/* Column Header */}
                <div className="p-3.5 border-b border-border/60 bg-muted/30">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground tracking-tight">
                      {col.title}
                    </span>
                    <Badge
                      variant="secondary"
                      className="text-[10px] font-mono font-semibold h-5 px-1.5"
                    >
                      {colCandidates.length}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                    {col.description}
                  </p>
                </div>

                {/* Column Cards Container */}
                <div className="p-2.5 space-y-2.5 flex-1 min-h-[400px] overflow-y-auto max-h-[calc(100vh-320px)]">
                  {colCandidates.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-32 rounded-xl border border-dashed border-border/60 p-4 text-center text-[11px] text-muted-foreground">
                      <span>No candidates in stage</span>
                    </div>
                  ) : (
                    colCandidates.map((cand) => {
                      const isBusy = actionBusyId === cand.application_id;
                      const isDocumentVerificationStage = col.stage === "document_verification";
                      const isOfferStage = col.stage === "offer";
                      const isOfferSent = cand.status === "offer_sent";
                      const roundMeta = getRoundMeta(cand, rounds);

                      return (
                        <div
                          key={cand.application_id || cand.candidate_id}
                          className={cn(
                            "group rounded-xl border p-3.5 transition-all shadow-xs",
                            cand.status === "on_hold"
                              ? "border-amber-500/30 bg-amber-500/5 dark:bg-amber-950/10"
                              : cand.status === "rejected"
                                ? "border-rose-500/30 bg-rose-500/5 dark:bg-rose-950/10 opacity-75"
                                : "border-border/80 bg-card hover:border-primary/40 hover:shadow-sm",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <Link
                                href={`/candidates/${cand.candidate_id}?campaignId=${campaign.id}&tab=${filterTab}`}
                                className="font-semibold text-xs text-foreground hover:text-primary transition-colors block truncate"
                              >
                                {cand.name || "Unnamed Candidate"}
                              </Link>
                              <span className="text-[11px] text-muted-foreground truncate block">
                                {cand.email}
                              </span>
                            </div>

                            {/* Score Pills */}
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              {cand.ai_interview_score != null ? (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] font-mono font-bold",
                                    cand.ai_interview_score >= 70
                                      ? "border-blue-500/30 text-blue-600 bg-blue-500/10 dark:text-blue-400"
                                      : cand.ai_interview_score >= 50
                                        ? "border-amber-500/30 text-amber-600 bg-amber-500/10 dark:text-amber-400"
                                        : "border-rose-500/30 text-rose-600 bg-rose-500/10 dark:text-rose-400",
                                  )}
                                >
                                  {roundMeta.shortLabel}: {cand.ai_interview_score}/100
                                </Badge>
                              ) : null}

                              {cand.resume_score != null ? (
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] font-mono font-bold",
                                    cand.resume_score >= 70
                                      ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10 dark:text-emerald-400"
                                      : cand.resume_score >= 50
                                        ? "border-amber-500/30 text-amber-600 bg-amber-500/10 dark:text-amber-400"
                                        : "border-rose-500/30 text-rose-600 bg-rose-500/10 dark:text-rose-400",
                                  )}
                                >
                                  Resume: {cand.resume_score}/100
                                </Badge>
                              ) : (
                                cand.ai_interview_score == null && (
                                  <span className="text-[10px] text-muted-foreground shrink-0 font-mono">
                                    unscored
                                  </span>
                                )
                              )}
                            </div>
                          </div>

                          {cand.current_stage === "Resume Screening" && cand.score_rationale && (
                            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground line-clamp-3">
                              {cand.score_rationale}
                            </p>
                          )}

                          {/* Score Highlight Box */}
                          {cand.current_stage === "Resume Screening" &&
                            cand.resume_score != null && (
                              <div className="mt-2.5 flex items-center justify-between rounded-lg bg-muted/40 px-2.5 py-1.5 border border-border/60">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                  Resume Match Score:
                                </span>
                                <span className="text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400">
                                  {cand.resume_score}/100
                                </span>
                              </div>
                            )}

                          {cand.current_stage !== "Resume Screening" &&
                            cand.current_stage !== "Document Verification" &&
                            !isDocumentVerificationStage &&
                            !isOfferStage && (
                              <div className="mt-2.5 flex items-center justify-between rounded-lg bg-muted/40 px-2.5 py-1.5 border border-border/60">
                                <span className="text-[11px] font-medium text-muted-foreground">
                                  {cand.current_stage} Score:
                                </span>
                                <span className="text-xs font-bold font-mono text-primary">
                                  {cand.ai_interview_score != null
                                    ? `${cand.ai_interview_score}/100`
                                    : cand.interview_status === "incomplete"
                                      ? "Ended Early"
                                      : roundMeta.type === "ai_voice_call"
                                        ? "Awaiting Call"
                                        : "Awaiting Score"}
                                </span>
                              </div>
                            )}

                          {/* Status and Reason */}
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {/* Round Stage Status Badge */}
                            {cand.interview_status === "evaluated" && (
                              <Badge
                                variant="outline"
                                className="border-emerald-500/40 text-emerald-600 bg-emerald-500/10 text-[10px] gap-1 px-1.5 py-0.5 font-semibold"
                              >
                                <CheckCircle2 className="h-2.5 w-2.5 text-emerald-500" />
                                {roundMeta.badgePrefix}: Evaluated (
                                {cand.ai_interview_score != null
                                  ? `${cand.ai_interview_score}/100`
                                  : "Scored"}
                                )
                              </Badge>
                            )}
                            {cand.interview_status === "in_progress" && (
                              <Badge
                                variant="outline"
                                className="border-amber-500/40 text-amber-600 bg-amber-500/10 text-[10px] gap-1 px-1.5 py-0.5 animate-pulse"
                              >
                                <Clock className="h-2.5 w-2.5 animate-spin" />
                                {roundMeta.badgePrefix}: In Progress
                              </Badge>
                            )}
                            {cand.interview_status === "incomplete" && (
                              <Badge
                                variant="outline"
                                className="border-rose-500/40 text-rose-600 bg-rose-500/10 text-[10px] gap-1 px-1.5 py-0.5 font-semibold"
                              >
                                <AlertCircle className="h-2.5 w-2.5 text-rose-500" />
                                {roundMeta.badgePrefix}: Ended Early{" "}
                                {cand.answers_count
                                  ? `(${cand.answers_count} answered)`
                                  : "(Incomplete)"}
                              </Badge>
                            )}
                            {cand.interview_status === "completed" && (
                              <Badge
                                variant="outline"
                                className="border-blue-500/40 text-blue-600 bg-blue-500/10 text-[10px] gap-1 px-1.5 py-0.5"
                              >
                                <Sparkles className="h-2.5 w-2.5" />
                                {roundMeta.badgePrefix}: Evaluating
                              </Badge>
                            )}
                            {cand.interview_status === "not_started" &&
                              Boolean(cand.round_instance_id) && (
                                <Badge
                                  variant="outline"
                                  className="border-border text-muted-foreground bg-muted/20 text-[10px] gap-1 px-1.5 py-0.5"
                                >
                                  <Clock className="h-2.5 w-2.5" />
                                  {roundMeta.badgePrefix}: {roundMeta.notStartedLabel}
                                </Badge>
                              )}

                            {cand.status === "on_hold" && (
                              <Badge
                                variant="outline"
                                className="border-amber-500/40 text-amber-600 bg-amber-500/10 text-[10px] gap-1 px-1.5 py-0"
                              >
                                <Pause className="h-2.5 w-2.5" />
                                On Hold
                              </Badge>
                            )}
                            {cand.status === "rejected" && (
                              <Badge
                                variant="outline"
                                className="border-rose-500/40 text-rose-600 bg-rose-500/10 text-[10px] gap-1 px-1.5 py-0"
                              >
                                <XCircle className="h-2.5 w-2.5" />
                                Rejected
                              </Badge>
                            )}
                            {cand.status === "incomplete" &&
                              cand.interview_status !== "incomplete" && (
                                <Badge
                                  variant="outline"
                                  className="border-purple-500/40 text-purple-600 bg-purple-500/10 text-[10px] gap-1 px-1.5 py-0"
                                >
                                  <HelpCircle className="h-2.5 w-2.5" />
                                  Incomplete
                                </Badge>
                              )}
                            {isOfferSent && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setViewingOfferCandidate(cand);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-emerald-500/40 text-emerald-600 bg-emerald-500/10 hover:bg-emerald-500/20 text-[10px] font-semibold transition-colors cursor-pointer group shadow-2xs"
                                title="Click to view sent offer letter"
                              >
                                <FileSignature className="h-2.5 w-2.5" />
                                <span>Offer Sent</span>
                                <Eye className="h-2.5 w-2.5 opacity-60 group-hover:opacity-100 transition-opacity" />
                              </button>
                            )}
                            {cand.decision === "no_show" && (
                              <Badge
                                variant="outline"
                                className="border-rose-500/40 text-rose-600 bg-rose-500/10 text-[10px] gap-1 px-1.5 py-0"
                              >
                                No-Show Reported
                              </Badge>
                            )}

                            {/* Document Verification Stage Badges */}
                            {isDocumentVerificationStage &&
                              (cand.documents_status === "verified" ? (
                                <Badge
                                  variant="outline"
                                  className="border-emerald-500/50 text-emerald-600 bg-emerald-500/10 text-[10px] gap-1 px-2 py-0.5 font-semibold"
                                >
                                  <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                                  All Documents Verified
                                </Badge>
                              ) : cand.documents_status === "partially_verified" ? (
                                <Badge
                                  variant="outline"
                                  className="border-amber-500/50 text-amber-600 bg-amber-500/10 text-[10px] gap-1 px-2 py-0.5 font-semibold"
                                >
                                  <Clock className="h-3 w-3 text-amber-500" />
                                  Verification In Progress
                                </Badge>
                              ) : cand.documents_status === "requested" ? (
                                <Badge
                                  variant="outline"
                                  className="border-blue-500/50 text-blue-600 bg-blue-500/10 text-[10px] gap-1 px-2 py-0.5 font-semibold"
                                >
                                  <Clock className="h-3 w-3 text-blue-500" />
                                  Documents Requested
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="border-border text-muted-foreground bg-muted/20 text-[10px] gap-1 px-2 py-0.5"
                                >
                                  Pending Document Request
                                </Badge>
                              ))}
                          </div>

                          {/* Document Verification Checklist Box */}
                          {isDocumentVerificationStage && (
                            <div className="mt-2.5 rounded-lg border border-border/70 bg-muted/30 p-2.5 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-semibold text-foreground flex items-center gap-1">
                                  <FileCheck2 className="h-3 w-3 text-primary" />
                                  Required Documents
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setRequestDocsCandidate(cand)}
                                  className="text-[10px] text-primary hover:underline font-medium cursor-pointer"
                                >
                                  {cand.requested_documents && cand.requested_documents.length > 0
                                    ? "Edit / Add"
                                    : "Configure"}
                                </button>
                              </div>

                              {cand.requested_documents && cand.requested_documents.length > 0 ? (
                                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                                  {cand.requested_documents.map((doc) => {
                                    const docName = typeof doc === "string" ? doc : doc.name;
                                    const docStatus =
                                      typeof doc === "string" ? "pending" : doc.status || "pending";
                                    const isVerified = docStatus === "verified";
                                    const isChecking =
                                      verifyingDocMap[`${cand.application_id}_${docName}`];
                                    const itemKey =
                                      typeof doc === "string" ? doc : doc.id || doc.name;

                                    return (
                                      <div
                                        key={itemKey}
                                        className={cn(
                                          "flex items-center justify-between p-1.5 rounded-md border text-[11px] transition-colors",
                                          isVerified
                                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                                            : "bg-card border-border/60 text-muted-foreground",
                                        )}
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0 pr-1">
                                          <span className="truncate" title={docName}>
                                            {docName}
                                          </span>
                                        </div>
                                        <button
                                          type="button"
                                          disabled={isChecking || isJobClosed}
                                          onClick={() =>
                                            handleToggleDocVerification(cand, docName, docStatus)
                                          }
                                          className={cn(
                                            "px-1.5 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 transition-all",
                                            isVerified
                                              ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-2xs"
                                              : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground border border-border/60",
                                          )}
                                          title={
                                            isVerified
                                              ? "Click to mark pending"
                                              : "Click to mark verified"
                                          }
                                        >
                                          {isChecking ? (
                                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                          ) : isVerified ? (
                                            <>
                                              <CheckCircle2 className="h-2.5 w-2.5" />
                                              <span>Verified</span>
                                            </>
                                          ) : (
                                            <span>Check</span>
                                          )}
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="py-2 text-center">
                                  <p className="text-[11px] text-muted-foreground mb-2">
                                    No documents requested yet.
                                  </p>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setRequestDocsCandidate(cand)}
                                    className="h-6 text-[10px] font-semibold gap-1 text-primary border-primary/30 hover:bg-primary/10 cursor-pointer w-full"
                                  >
                                    <FileText className="h-3 w-3" />
                                    Request Documents
                                  </Button>
                                </div>
                              )}
                            </div>
                          )}

                          {cand.rejection_reason && (
                            <p className="mt-1.5 text-[10px] text-rose-500 italic truncate">
                              Reason: {cand.rejection_reason}
                            </p>
                          )}

                          {/* Action Buttons Row */}
                          <div className="mt-3 pt-2.5 border-t border-border/50 flex items-center justify-between gap-1.5">
                            <Link
                              href={`/candidates/${cand.candidate_id}?campaignId=${campaign.id}&tab=${filterTab}`}
                              className="text-[11px] font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1 shrink-0"
                            >
                              <Eye className="h-3 w-3" />
                              View
                            </Link>

                            <div className="flex items-center gap-1 shrink-0">
                              {/* Remove Candidate Button */}
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isBusy || isJobClosed}
                                onClick={() => setCandidateToRemove(cand)}
                                className="h-6 w-6 p-0 text-[10px] text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 shrink-0"
                                title="Remove candidate from campaign"
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>

                              {/* Hold/Resume Button */}
                              {cand.status !== "rejected" && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={isBusy || isJobClosed}
                                  onClick={() => handleHoldToggle(cand)}
                                  className="h-6 w-6 p-0 text-[10px] text-muted-foreground hover:text-foreground shrink-0"
                                  title={
                                    cand.status === "on_hold" ? "Resume hiring" : "Put on hold"
                                  }
                                >
                                  {cand.status === "on_hold" ? (
                                    <Play className="h-3 w-3 text-emerald-500" />
                                  ) : (
                                    <Pause className="h-3 w-3" />
                                  )}
                                </Button>
                              )}

                              {/* Reject Button */}
                              {cand.status !== "rejected" && (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={isBusy || isJobClosed}
                                  onClick={() => setRejectingCandidate(cand)}
                                  className="h-6 w-6 p-0 text-[10px] text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 shrink-0"
                                  title="Reject candidate"
                                >
                                  <XCircle className="h-3 w-3" />
                                </Button>
                              )}

                              {/* Advance or Offer Button */}
                              {cand.status !== "rejected" &&
                                cand.status !== "on_hold" &&
                                (isDocumentVerificationStage ? (
                                  (() => {
                                    const docsVerified = isCandidateDocsVerified(cand);
                                    return (
                                      <div className="flex items-center gap-1 shrink-0">
                                        {!docsVerified && (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            disabled={isBusy || isJobClosed}
                                            onClick={() => requestAdvanceConfirmation(cand, true)}
                                            className="h-6 px-2 text-[10px] font-semibold border-amber-500/40 text-amber-600 hover:bg-amber-500/10 shrink-0 whitespace-nowrap cursor-pointer"
                                            title="Bypass document verification and advance directly to Offer"
                                          >
                                            Skip Docs
                                          </Button>
                                        )}
                                        <Button
                                          size="sm"
                                          disabled={isBusy || isJobClosed || !docsVerified}
                                          onClick={() => requestAdvanceConfirmation(cand)}
                                          className={cn(
                                            "h-6 px-2.5 text-[10px] font-semibold gap-1 shadow-2xs shrink-0 whitespace-nowrap",
                                            docsVerified
                                              ? "bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                              : "opacity-40 cursor-not-allowed bg-muted text-muted-foreground",
                                          )}
                                          title={
                                            !docsVerified
                                              ? "All required documents must be checked and verified before advancing to Offer stage"
                                              : "Advance candidate to Offers stage"
                                          }
                                        >
                                          {isBusy ? (
                                            <Loader2 className="h-3 w-3 animate-spin" />
                                          ) : (
                                            <ArrowRight className="h-3 w-3" />
                                          )}
                                          Advance
                                        </Button>
                                      </div>
                                    );
                                  })()
                                ) : isOfferStage ? (
                                  !isOfferSent ? (
                                    <Button
                                      size="sm"
                                      disabled={isBusy || isJobClosed}
                                      onClick={() => setOfferCandidate(cand)}
                                      className="h-6 px-2.5 text-[10px] font-semibold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 whitespace-nowrap"
                                    >
                                      <FileSignature className="h-3 w-3" />
                                      Send Offer
                                    </Button>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setViewingOfferCandidate(cand)}
                                      className="h-6 px-2.5 text-[10px] font-semibold gap-1 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10 cursor-pointer shrink-0 whitespace-nowrap"
                                    >
                                      <Eye className="h-3 w-3" />
                                      View Offer
                                    </Button>
                                  )
                                ) : (
                                  (() => {
                                    const canAdvance = canCandidateAdvance(cand);
                                    const isRound =
                                      cand.current_round_number != null ||
                                      Boolean(cand.round_number) ||
                                      (cand.current_stage || "").toLowerCase().includes("round");
                                    return (
                                      <Button
                                        size="sm"
                                        disabled={isBusy || isJobClosed || !canAdvance}
                                        onClick={() => requestAdvanceConfirmation(cand)}
                                        className={cn(
                                          "h-6 px-2.5 text-[10px] font-semibold gap-1 shrink-0 whitespace-nowrap",
                                          canAdvance
                                            ? "bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
                                            : "opacity-40 cursor-not-allowed bg-muted text-muted-foreground",
                                        )}
                                        title={
                                          !canAdvance
                                            ? isRound
                                              ? "Candidate cannot be advanced without completing the round"
                                              : "Resume screening score is required before advancing"
                                            : "Advance candidate to next stage"
                                        }
                                      >
                                        {isBusy ? (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                          <ArrowRight className="h-3 w-3" />
                                        )}
                                        Advance
                                      </Button>
                                    );
                                  })()
                                ))}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="rounded-2xl border border-border/70 overflow-hidden bg-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/30">
                <TableHead className="text-xs font-semibold">Candidate</TableHead>
                <TableHead className="text-xs font-semibold">Stage</TableHead>
                <TableHead className="text-xs font-semibold text-right">Latest Score</TableHead>
                <TableHead className="text-xs font-semibold text-center">Status</TableHead>
                <TableHead className="text-xs font-semibold text-right">Hiring Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredCandidates.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                    No candidates found for this filter.
                  </TableCell>
                </TableRow>
              ) : (
                filteredCandidates.map((cand) => {
                  const isBusy = actionBusyId === cand.application_id;
                  const isDocumentVerificationStage =
                    cand.current_stage === "document_verification" ||
                    cand.current_stage === "Document Verification" ||
                    cand.status === "document_verification" ||
                    cand.status === "documents_requested" ||
                    cand.status === "documents_verified";
                  const isOfferStage =
                    cand.current_stage === "offer" ||
                    cand.status === "offer_ready" ||
                    cand.status === "offer_sent";
                  const isOfferSent = cand.status === "offer_sent";

                  return (
                    <TableRow
                      key={cand.application_id || cand.candidate_id}
                      className="hover:bg-muted/15"
                    >
                      <TableCell>
                        <Link
                          href={`/candidates/${cand.candidate_id}?campaignId=${campaign.id}&tab=${filterTab}`}
                          className="font-medium text-xs text-foreground hover:text-primary transition-colors block"
                        >
                          {cand.name || "Unnamed"}
                        </Link>
                        <span className="text-[11px] text-muted-foreground block">
                          {cand.email}
                        </span>
                      </TableCell>

                      <TableCell className="text-xs text-muted-foreground">
                        {cand.current_stage || "Resume Screening"}
                      </TableCell>

                      <TableCell className="text-right tabular-nums text-xs font-mono font-bold text-foreground">
                        {cand.latest_score != null ? `${cand.latest_score}/100` : "—"}
                      </TableCell>

                      <TableCell className="text-center">
                        {cand.status === "offer_sent" ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewingOfferCandidate(cand);
                            }}
                            className="border-emerald-500/30 text-emerald-600 bg-emerald-500/10 hover:bg-emerald-500/20 inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border cursor-pointer transition-colors"
                            title="Click to view sent offer letter"
                          >
                            <FileSignature className="h-2.5 w-2.5" />
                            <span>Offer Sent</span>
                            <Eye className="h-2.5 w-2.5 opacity-70" />
                          </button>
                        ) : isDocumentVerificationStage ? (
                          <div className="inline-flex items-center gap-1.5 justify-center">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] font-semibold px-2 py-0.5 inline-flex items-center gap-1",
                                cand.documents_status === "verified"
                                  ? "border-emerald-500/40 text-emerald-600 bg-emerald-500/10"
                                  : cand.documents_status === "partially_verified"
                                    ? "border-amber-500/40 text-amber-600 bg-amber-500/10"
                                    : "border-blue-500/40 text-blue-600 bg-blue-500/10",
                              )}
                            >
                              {cand.documents_status === "verified" ? (
                                <>
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                  <span>Docs Verified</span>
                                </>
                              ) : cand.documents_status === "partially_verified" ? (
                                <>
                                  <Clock className="h-2.5 w-2.5" />
                                  <span>In Verification</span>
                                </>
                              ) : (
                                <>
                                  <Clock className="h-2.5 w-2.5" />
                                  <span>Docs Requested</span>
                                </>
                              )}
                            </Badge>
                          </div>
                        ) : (
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] capitalize font-medium px-2 py-0.5",
                              cand.status === "on_hold"
                                ? "border-amber-500/30 text-amber-600 bg-amber-500/10"
                                : cand.status === "rejected"
                                  ? "border-rose-500/30 text-rose-600 bg-rose-500/10"
                                  : "border-border text-foreground bg-muted/20",
                            )}
                          >
                            {cand.status?.replace(/_/g, " ") || "Active"}
                          </Badge>
                        )}
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Remove Candidate Button */}
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isBusy || isJobClosed}
                            onClick={() => setCandidateToRemove(cand)}
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                            title="Remove candidate from campaign"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>

                          {cand.status !== "rejected" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusy || isJobClosed}
                              onClick={() => handleHoldToggle(cand)}
                              className="h-7 px-2 text-xs"
                            >
                              {cand.status === "on_hold" ? "Resume" : "Hold"}
                            </Button>
                          )}

                          {cand.status !== "rejected" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusy || isJobClosed}
                              onClick={() => setRejectingCandidate(cand)}
                              className="h-7 px-2 text-xs text-rose-500 hover:text-rose-600 hover:bg-rose-500/10"
                            >
                              Reject
                            </Button>
                          )}

                          {cand.status !== "rejected" &&
                            cand.status !== "on_hold" &&
                            (isDocumentVerificationStage ? (
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy || isJobClosed}
                                  onClick={() => setRequestDocsCandidate(cand)}
                                  className="h-7 px-2 text-xs font-semibold gap-1 text-primary border-primary/40 hover:bg-primary/10 cursor-pointer"
                                  title="Configure & request documents"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  {cand.requested_documents && cand.requested_documents.length > 0
                                    ? "Docs"
                                    : "Request Docs"}
                                </Button>
                                {(() => {
                                  const docsVerified = isCandidateDocsVerified(cand);
                                  return (
                                    <>
                                      {!docsVerified && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          disabled={isBusy || isJobClosed}
                                          onClick={() => requestAdvanceConfirmation(cand, true)}
                                          className="h-7 px-2 text-xs font-semibold border-amber-500/40 text-amber-600 hover:bg-amber-500/10 cursor-pointer"
                                          title="Bypass document verification and advance directly to Offer"
                                        >
                                          Skip Docs
                                        </Button>
                                      )}
                                      <Button
                                        size="sm"
                                        disabled={isBusy || isJobClosed || !docsVerified}
                                        onClick={() => requestAdvanceConfirmation(cand)}
                                        className={cn(
                                          "h-7 px-2.5 text-xs font-semibold gap-1",
                                          docsVerified
                                            ? "bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                            : "opacity-40 cursor-not-allowed bg-muted text-muted-foreground",
                                        )}
                                        title={
                                          !docsVerified
                                            ? "All required documents must be checked and verified before advancing to Offer stage"
                                            : "Advance candidate to Offers stage"
                                        }
                                      >
                                        {isBusy ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <ArrowRight className="h-3.5 w-3.5" />
                                        )}
                                        Advance to Offer
                                      </Button>
                                    </>
                                  );
                                })()}
                              </div>
                            ) : isOfferStage ? (
                              !isOfferSent ? (
                                <Button
                                  size="sm"
                                  disabled={isBusy || isJobClosed}
                                  onClick={() => setOfferCandidate(cand)}
                                  className="h-7 px-2.5 text-xs font-semibold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                >
                                  <FileSignature className="h-3.5 w-3.5" />
                                  Send Offer
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setViewingOfferCandidate(cand)}
                                  className="h-7 px-2.5 text-xs font-semibold gap-1 text-emerald-600 border-emerald-500/40 hover:bg-emerald-500/10 cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  View Offer
                                </Button>
                              )
                            ) : (
                              (() => {
                                const canAdvance = canCandidateAdvance(cand);
                                const isRound =
                                  cand.current_round_number != null ||
                                  Boolean(cand.round_number) ||
                                  (cand.current_stage || "").toLowerCase().includes("round");
                                return (
                                  <Button
                                    size="sm"
                                    disabled={isBusy || isJobClosed || !canAdvance}
                                    onClick={() => requestAdvanceConfirmation(cand)}
                                    className={cn(
                                      "h-7 px-2.5 text-xs font-semibold gap-1",
                                      canAdvance
                                        ? "bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
                                        : "opacity-40 cursor-not-allowed bg-muted text-muted-foreground",
                                    )}
                                    title={
                                      !canAdvance
                                        ? isRound
                                          ? "Candidate cannot be advanced without completing the round"
                                          : "Resume screening score is required before advancing"
                                        : "Advance candidate to next stage"
                                    }
                                  >
                                    {isBusy ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <ArrowRight className="h-3.5 w-3.5" />
                                    )}
                                    Advance
                                  </Button>
                                );
                              })()
                            ))}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Rejection Confirmation Modal */}
      <AlertDialog
        open={!!rejectingCandidate}
        onOpenChange={(open) => !open && setRejectingCandidate(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-rose-600">
              <UserX className="h-5 w-5" />
              Confirm Candidate Rejection
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to reject{" "}
              <strong>{rejectingCandidate?.name || rejectingCandidate?.email}</strong>? This
              decision is <strong>final</strong> and cannot be undone. An official notification will
              be dispatched to the candidate.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <span className="font-semibold text-foreground block">Optional Rejection Reason:</span>
            <div className="space-y-1.5">
              {PREDEFINED_REJECTION_REASONS.map((reason) => (
                <label
                  key={reason}
                  className="flex items-center gap-2 rounded-lg border border-border/60 p-2 cursor-pointer hover:bg-muted/20"
                >
                  <input
                    type="radio"
                    name="rejection-reason"
                    checked={selectedReason === reason}
                    onChange={() => setSelectedReason(reason)}
                    className="accent-primary"
                  />
                  <span>{reason}</span>
                </label>
              ))}
            </div>

            {selectedReason === "Other" && (
              <Input
                placeholder="Enter custom rejection rationale..."
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                className="text-xs mt-2"
              />
            )}
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRejecting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isRejecting}
              onClick={confirmRejection}
              className="gap-1.5"
            >
              {isRejecting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <XCircle className="h-4 w-4" />
              )}
              {isRejecting ? "Rejecting..." : "Confirm Final Rejection"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Remove Candidate Confirmation Modal */}
      <AlertDialog
        open={!!candidateToRemove}
        onOpenChange={(open) => !open && setCandidateToRemove(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-rose-600">
              <Trash2 className="h-5 w-5" />
              Remove Candidate from Campaign?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove{" "}
              <strong>{candidateToRemove?.name || candidateToRemove?.email}</strong> from{" "}
              <strong>{campaign.name}</strong>?
              <br />
              <br />
              This will permanently delete this candidate&apos;s application, interview sessions,
              and evaluation progress for this campaign.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRemovingCandidate}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isRemovingCandidate}
              onClick={confirmRemoveCandidate}
              className="gap-1.5"
            >
              {isRemovingCandidate ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              {isRemovingCandidate ? "Removing..." : "Remove Candidate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Prepare & Send Offer Modal */}
      {offerCandidate && (
        <PrepareOfferModal
          open={!!offerCandidate}
          onOpenChange={(open) => !open && setOfferCandidate(null)}
          candidate={offerCandidate}
          campaign={campaign}
          recruiterEmail={recruiterEmail}
          accessToken={accessToken}
          onComplete={onRefresh}
          onViewOffer={(cand, offerData) => {
            setViewingOfferCandidate(cand);
            setViewingOfferData(offerData || null);
          }}
        />
      )}

      {/* View Sent Offer Letter Modal */}
      {viewingOfferCandidate && (
        <ViewOfferLetterModal
          open={!!viewingOfferCandidate}
          onOpenChange={(open) => {
            if (!open) {
              setViewingOfferCandidate(null);
              setViewingOfferData(null);
            }
          }}
          candidate={viewingOfferCandidate}
          campaignId={campaign.id}
          initialOffer={
            viewingOfferData as Parameters<typeof ViewOfferLetterModal>[0]["initialOffer"]
          }
        />
      )}

      {/* Bulk Advance by Score Threshold Modal */}
      <Dialog
        open={isBulkAdvanceOpen}
        onOpenChange={(open) => {
          if (!isBulkAdvancing) setIsBulkAdvanceOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" />
              Bulk Advance by Score Threshold
            </DialogTitle>
            <DialogDescription>
              Advance all active candidates in a stage whose completed stage score meets or exceeds
              your minimum threshold.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto space-y-3.5 py-1 pr-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="bulk-advance-stage"
                  className="text-xs font-semibold text-muted-foreground"
                >
                  Source Stage
                </label>
                <select
                  id="bulk-advance-stage"
                  value={bulkStageKey}
                  disabled={isBulkAdvancing}
                  onChange={(e) => handleBulkStageChange(e.target.value as BulkAdvanceStageKey)}
                  className="flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                >
                  {bulkStageOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="bulk-advance-target"
                  className="text-xs font-semibold text-muted-foreground"
                >
                  Target Stage
                </label>
                <select
                  id="bulk-advance-target"
                  value={bulkTargetStage}
                  disabled={isBulkAdvancing}
                  onChange={(e) => setBulkTargetStage(e.target.value)}
                  className="flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                >
                  {bulkTargetOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {bulkStageKey !== "needs_review" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="bulk-score-basis"
                    className="text-xs font-semibold text-muted-foreground"
                  >
                    Filter Score By
                  </label>
                  <select
                    id="bulk-score-basis"
                    value={bulkScoreBasis}
                    disabled={isBulkAdvancing}
                    onChange={(e) => setBulkScoreBasis(e.target.value as "stage" | "resume")}
                    className="flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1.5 text-sm font-medium text-foreground shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                  >
                    <option value="stage">Current Round Score</option>
                    <option value="resume">Resume Screening Score</option>
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="bulk-advance-threshold"
                  className="text-xs font-semibold text-muted-foreground"
                >
                  Minimum Score (0 – 100)
                </label>
                <Input
                  id="bulk-advance-threshold"
                  type="number"
                  min={0}
                  max={100}
                  value={bulkThresholdInput}
                  disabled={isBulkAdvancing}
                  onChange={(e) => setBulkThresholdInput(e.target.value)}
                  className="h-9 text-sm font-medium"
                />
              </div>
            </div>

            {bulkStageKey !== "needs_review" && (
              <div className="space-y-2.5 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkIncludeIncomplete}
                    disabled={isBulkAdvancing}
                    onChange={(e) => setBulkIncludeIncomplete(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-primary"
                  />
                  <span>
                    <span className="font-semibold text-foreground">
                      Bypass incomplete round requirement (Bulk Override)
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      Include candidates who have not completed this round and advance them based on{" "}
                      {bulkScoreBasis === "resume" ? "Resume Score" : "available score"}.
                    </span>
                  </span>
                </label>

                {(bulkIncludeIncomplete || bulkTargetStage !== "next") && (
                  <>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkSuppressNotifications}
                        disabled={isBulkAdvancing}
                        onChange={(e) => setBulkSuppressNotifications(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 accent-primary"
                      />
                      <span className="text-[11px] text-muted-foreground">
                        <strong className="text-foreground">Silent skip:</strong> cancel pending
                        reminders &amp; do not send candidate notifications for skipped rounds
                      </span>
                    </label>

                    {bulkOverrideCount > 0 && (
                      <div className="space-y-1">
                        <label
                          htmlFor="bulk-override-reason"
                          className="text-[11px] font-semibold text-foreground"
                        >
                          Override Reason *
                        </label>
                        <Input
                          id="bulk-override-reason"
                          value={bulkOverrideReason}
                          disabled={isBulkAdvancing}
                          onChange={(e) => setBulkOverrideReason(e.target.value)}
                          placeholder="e.g. Advancing based on resume score >= 70; AI interview skipped"
                          className="h-8 text-xs"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Live Match Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                <span className="font-semibold text-foreground">
                  {bulkEligibility.eligible.length} candidate
                  {bulkEligibility.eligible.length === 1 ? "" : "s"} will be advanced
                  {bulkOverrideCount > 0 ? ` (${bulkOverrideCount} override)` : ""}
                </span>
              </div>
              <div className="text-muted-foreground">
                {bulkEligibility.skippedBelowThreshold} below {parsedBulkThreshold} ·{" "}
                {bulkEligibility.skippedNotReady} pending/incomplete
              </div>
            </div>

            {/* Matching Candidates Preview */}
            <div className="max-h-44 overflow-y-auto rounded-xl border border-border/70 divide-y divide-border/50">
              {bulkEligibility.eligible.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  No eligible candidates in this stage currently score {parsedBulkThreshold} or
                  above.
                </div>
              ) : (
                bulkEligibility.eligible.map(({ candidate, score, needsOverride }) => (
                  <div
                    key={candidate.application_id || candidate.candidate_id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">
                        {candidate.name || candidate.email}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {candidate.email}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {needsOverride && (
                        <Badge
                          variant="outline"
                          className="text-[10px] border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        >
                          Override
                        </Badge>
                      )}
                      <Badge
                        variant="secondary"
                        className="font-mono text-[11px] bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                      >
                        {score}/100
                      </Badge>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <DialogFooter className="shrink-0 pt-2 border-t border-border/50">
            <Button
              type="button"
              variant="outline"
              disabled={isBulkAdvancing}
              onClick={() => setIsBulkAdvanceOpen(false)}
              className="rounded-xl text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                isBulkAdvancing ||
                bulkEligibility.eligible.length === 0 ||
                (bulkOverrideCount > 0 && !bulkOverrideReason.trim())
              }
              onClick={requestBulkAdvanceConfirmation}
              className="rounded-xl text-xs gap-1.5"
            >
              {isBulkAdvancing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {bulkProgress
                    ? `Advancing ${bulkProgress.done}/${bulkProgress.total}...`
                    : "Advancing..."}
                </>
              ) : (
                <>
                  <ArrowRight className="h-3.5 w-3.5" />
                  Advance {bulkEligibility.eligible.length} Candidate
                  {bulkEligibility.eligible.length === 1 ? "" : "s"}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Single Candidate Advance Confirmation Modal */}
      <AlertDialog
        open={!!advancingCandidate}
        onOpenChange={(open) => {
          if (!open && actionBusyId !== advancingCandidate?.application_id) {
            setAdvancingCandidate(null);
            setBypassDocVerification(false);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ArrowRight className="h-5 w-5 text-primary" />
              Confirm Candidate Advancement
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want{" "}
              <strong>{advancingCandidate?.name || advancingCandidate?.email}</strong> to advance to{" "}
              {bypassDocVerification
                ? "the Offer stage (bypassing Document Verification)"
                : "the next stage"}
              ?
            </AlertDialogDescription>
          </AlertDialogHeader>

          {(() => {
            if (!advancingCandidate) return null;
            const isDocStage =
              advancingCandidate.current_stage === "document_verification" ||
              advancingCandidate.current_stage === "Document Verification" ||
              advancingCandidate.status === "document_verification" ||
              advancingCandidate.status === "documents_requested" ||
              advancingCandidate.status === "documents_verified";
            const totalRounds = Math.max(rounds.length, campaign.number_of_rounds || 1);
            const currentRoundNum =
              advancingCandidate.current_round_number ?? advancingCandidate.round_number ?? 0;
            const isFinalRound = !isDocStage && currentRoundNum >= totalRounds;

            if (isDocStage && bypassDocVerification) {
              return (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  Document verification is incomplete. Proceeding will bypass document verification
                  and move this candidate directly to <strong>Offer</strong>.
                </div>
              );
            }

            if (isFinalRound) {
              return (
                <label className="flex items-start gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bypassDocVerification}
                    disabled={actionBusyId === advancingCandidate.application_id}
                    onChange={(e) => setBypassDocVerification(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-primary"
                  />
                  <span>
                    <span className="font-semibold text-foreground">
                      Bypass Document Verification
                    </span>
                    <span className="block text-[11px] text-muted-foreground">
                      Skip Document Verification and move directly to the Offer stage.
                    </span>
                  </span>
                </label>
              );
            }

            return null;
          })()}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionBusyId === advancingCandidate?.application_id}>
              Exit
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={actionBusyId === advancingCandidate?.application_id}
              onClick={(e) => {
                e.preventDefault();
                void confirmSingleAdvance();
              }}
              className="gap-1.5"
            >
              {actionBusyId === advancingCandidate?.application_id ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Advancing...
                </>
              ) : (
                <>
                  <ArrowRight className="h-4 w-4" />
                  Proceed
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Advance Confirmation Modal */}
      <AlertDialog
        open={isBulkAdvanceConfirmOpen}
        onOpenChange={(open) => {
          if (!isBulkAdvancing) setIsBulkAdvanceConfirmOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-primary" />
              Confirm Bulk Advancement
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want{" "}
              <strong>
                {bulkEligibility.eligible.length} candidate
                {bulkEligibility.eligible.length === 1 ? "" : "s"}
              </strong>{" "}
              to advance{bulkTargetStage === "next" ? " to the next stage" : ""}?
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBulkAdvancing}>Exit</AlertDialogCancel>
            <AlertDialogAction
              disabled={isBulkAdvancing}
              onClick={(e) => {
                e.preventDefault();
                setIsBulkAdvanceConfirmOpen(false);
                void handleConfirmBulkAdvance();
              }}
              className="gap-1.5"
            >
              <ArrowRight className="h-4 w-4" />
              Proceed
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Request Verification Documents Modal */}
      {requestDocsCandidate && (
        <RequestDocumentsModal
          open={!!requestDocsCandidate}
          onOpenChange={(open) => !open && setRequestDocsCandidate(null)}
          candidate={requestDocsCandidate}
          campaign={campaign}
          accessToken={accessToken}
          onComplete={onRefresh}
        />
      )}
    </div>
  );
}
