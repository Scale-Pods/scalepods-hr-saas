"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  ExternalLink,
  Eye,
  EyeOff,
  GripHorizontal,
  HelpCircle,
  LifeBuoy,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  X,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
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
import { useSession } from "@/features/auth/hooks";
import { cn } from "@/lib/utils";
import { setGuideStep } from "@/lib/voice/setup/bus";
import {
  getVoiceGuideStep,
  getVoiceGuideStepIndex,
  VOICE_GUIDE_BASE_PATH,
  VOICE_GUIDE_STEPS,
} from "@/lib/voice/setup/steps";
import type { Live, SetupFlags, Step, VoiceGuideStatus } from "@/lib/voice/setup/types";

interface GuideResponse {
  show: boolean;
  status: VoiceGuideStatus;
  stepId: string;
  maxStepId: string;
  name?: string;
  impersonated?: boolean;
}

export interface VoiceGuideContextValue {
  active: boolean;
  paused: boolean;
  status: VoiceGuideStatus;
  stepId: string;
  maxStepId: string;
  impersonated: boolean;
  highlight: string | null;
  isLocked: (href: string) => boolean;
  openSetupGuide: () => Promise<void>;
  restartGuide: () => Promise<void>;
}

const VoiceGuideContext = createContext<VoiceGuideContextValue>({
  active: false,
  paused: false,
  status: "done",
  stepId: "welcome",
  maxStepId: "welcome",
  impersonated: false,
  highlight: null,
  isLocked: () => false,
  openSetupGuide: async () => {},
  restartGuide: async () => {},
});

export function useVoiceGuide(): VoiceGuideContextValue {
  return useContext(VoiceGuideContext);
}

function isStepComplete(step: Step, live: Live | null): boolean {
  if (step.modal) return true;
  if (step.phase === "Tour") return true;
  if (!live) {
    return !step.check && !step.checks && !step.confirm && !step.confirms;
  }

  if (step.check && !step.check(live)) return false;

  if (step.checks) {
    for (const c of step.checks) {
      const res = c.ok(live);
      if (res === false) return false;
      // null means API cannot detect; requires confirm checkbox if present
      if (res === null && step.flag && !live.flags[step.flag]) return false;
    }
  }

  if (step.confirm && step.flag && !live.flags[step.flag]) {
    return false;
  }

  if (step.confirms) {
    for (const c of step.confirms) {
      const autoOk = c.auto ? c.auto(live) : false;
      if (!autoOk && !live.flags[c.flag]) return false;
    }
  }

  return true;
}

function stepHasChecksOrConfirms(step: Step): boolean {
  return Boolean(step.check || step.checks || step.confirm || step.confirms);
}

const NON_MODAL_STEPS = VOICE_GUIDE_STEPS.filter((s) => !s.modal);

export function VoiceGuideProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const token = session?.access_token;

  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<VoiceGuideStatus>("done");
  const [stepId, setStepId] = useState<string>("welcome");
  const [maxStepId, setMaxStepId] = useState<string>("welcome");
  const [firstName, setFirstName] = useState<string>("there");
  const [impersonated, setImpersonated] = useState(false);

  const [live, setLive] = useState<Live | null>(null);
  const [checkingLive, setCheckingLive] = useState(false);
  const [savingFlag, setSavingFlag] = useState<string | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [hideOverlay, setHideOverlay] = useState(false);
  const [confirmSkipOpen, setConfirmSkipOpen] = useState(false);

  // In-memory drag offset (never persisted to localStorage/sessionStorage)
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStartRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  // Spotlight bounding rect
  const [spotlightRect, setSpotlightRect] = useState<{
    top: number;
    left: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  } | null>(null);
  const lastViewedRef = useRef<string | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const fetchGuide = useCallback(async () => {
    if (!session?.user) return;
    try {
      const res = await fetch("/api/voice/guide", {
        headers: authHeaders(),
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as GuideResponse | null;
      if (!data) return;
      setStatus(data.status);
      setStepId(data.stepId || "welcome");
      setMaxStepId(data.maxStepId || data.stepId || "welcome");
      if (data.name) setFirstName(data.name);
      setImpersonated(Boolean(data.impersonated));
      setLoaded(true);
    } catch {
      // Ignore transient guide fetch failures
    }
  }, [session?.user, authHeaders]);

  useEffect(() => {
    void fetchGuide();
  }, [fetchGuide]);

  const currentStep = useMemo(() => getVoiceGuideStep(stepId), [stepId]);
  const isWelcomeModal = status === "active" && currentStep.id === "welcome";
  const isDoneModal = status === "active" && currentStep.id === "done";
  const isOnVoiceChannelPage = pathname.startsWith(VOICE_GUIDE_BASE_PATH);

  // Guide is considered actively guiding once started (past welcome) and not paused/done/skipped/impersonated
  const active =
    loaded &&
    !impersonated &&
    status === "active" &&
    currentStep.id !== "welcome" &&
    currentStep.id !== "done";

  const paused = loaded && !impersonated && status === "paused";

  // Publish step to bus so pages can open/scroll to the matching card
  useEffect(() => {
    if (status === "active" && !impersonated) {
      setGuideStep(currentStep.id);
    } else {
      setGuideStep(null);
    }
  }, [status, impersonated, currentStep.id]);

  // Fetch live setup status
  const fetchLiveStatus = useCallback(
    async (fresh = false) => {
      if (!session?.user) return;
      setCheckingLive(true);
      try {
        const res = await fetch(`/api/voice/setup-status${fresh ? "?fresh=1" : ""}`, {
          headers: authHeaders(),
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as Live | null;
        if (data) setLive(data);
      } catch {
        // Ignore transient status failures
      } finally {
        setCheckingLive(false);
      }
    },
    [session?.user, authHeaders],
  );

  // Main refresh trigger: sp:voice-changed custom event
  useEffect(() => {
    const handler = () => {
      void fetchLiveStatus(true);
    };
    window.addEventListener("sp:voice-changed", handler);
    return () => window.removeEventListener("sp:voice-changed", handler);
  }, [fetchLiveStatus]);

  // Initial fetch + fallback 6s polling ONLY while step has check/confirm AND tab is visible
  useEffect(() => {
    if (!active || !stepHasChecksOrConfirms(currentStep)) return;
    void fetchLiveStatus(false);

    let timer: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (timer) clearInterval(timer);
      if (document.visibilityState === "visible") {
        timer = setInterval(() => {
          if (document.visibilityState === "visible") {
            void fetchLiveStatus(false);
          }
        }, 6000);
      }
    };

    startPolling();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void fetchLiveStatus(false);
        startPolling();
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [active, currentStep, fetchLiveStatus]);

  const patchGuide = useCallback(
    async (payload: {
      stepId?: string;
      maxStepId?: string;
      status?: VoiceGuideStatus;
      event?: string;
      eventStepId?: string;
    }) => {
      try {
        const res = await fetch("/api/voice/guide", {
          method: "PATCH",
          headers: authHeaders(),
          body: JSON.stringify(payload),
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as GuideResponse | null;
        if (data) {
          setStatus(data.status);
          if (payload.event !== "step_viewed") {
            setStepId(data.stepId);
          }
          setMaxStepId(data.maxStepId);
        }
      } catch {
        // Ignore transient patch errors
      }
    },
    [authHeaders],
  );

  // Navigate to step's href (+ hash) when active step changes
  useEffect(() => {
    if (!active) return;
    const targetUrl = currentStep.hash
      ? `${currentStep.href}#${currentStep.hash}`
      : currentStep.href;
    if (pathname !== currentStep.href) {
      router.push(targetUrl);
    } else if (
      currentStep.hash &&
      typeof window !== "undefined" &&
      window.location.hash !== `#${currentStep.hash}`
    ) {
      window.location.hash = currentStep.hash;
    }
  }, [active, currentStep.href, currentStep.hash, pathname, router]);

  // Log step_viewed once per step per visit
  useEffect(() => {
    if (!active) return;
    if (lastViewedRef.current === currentStep.id) return;
    lastViewedRef.current = currentStep.id;
    void patchGuide({
      stepId: currentStep.id,
      event: "step_viewed",
      eventStepId: currentStep.id,
    });
  }, [active, currentStep.id, patchGuide]);

  // Compute nav lock: lock sidebar items for pages not reached yet until done/paused
  const isLocked = useCallback(
    (href: string): boolean => {
      if (!active) return false;
      const cleanHref = href.split("#")[0];
      // Help & other non-voice channels remain open
      if (cleanHref.startsWith("/help") || cleanHref.startsWith("/support")) return false;
      const maxIdx = getVoiceGuideStepIndex(maxStepId);
      for (let i = 0; i <= maxIdx; i++) {
        const s = VOICE_GUIDE_STEPS[i];
        if (s.href === cleanHref || s.nav === cleanHref) return false;
      }
      return true;
    },
    [active, maxStepId],
  );

  // URL redirect guard: typing a locked URL redirects back to current step's page
  useEffect(() => {
    if (!active) return;
    if (isLocked(pathname)) {
      const targetUrl = currentStep.hash
        ? `${currentStep.href}#${currentStep.hash}`
        : currentStep.href;
      router.replace(targetUrl);
    }
  }, [active, pathname, isLocked, currentStep.href, currentStep.hash, router]);

  const advanceToStep = useCallback(
    async (targetId: string, event: "step_completed" | "step_skipped" = "step_completed") => {
      const targetStep = getVoiceGuideStep(targetId);
      const currentIdx = getVoiceGuideStepIndex(stepId);
      const maxIdx = getVoiceGuideStepIndex(maxStepId);
      const nextIdx = getVoiceGuideStepIndex(targetStep.id);
      const nextMaxId = nextIdx > maxIdx ? targetStep.id : maxStepId;

      setStepId(targetStep.id);
      setMaxStepId(nextMaxId);
      setHideOverlay(false);
      await patchGuide({
        stepId: targetStep.id,
        maxStepId: nextMaxId,
        event,
        eventStepId: VOICE_GUIDE_STEPS[currentIdx]?.id ?? stepId,
      });
    },
    [stepId, maxStepId, patchGuide],
  );

  const handleNext = useCallback(() => {
    const idx = getVoiceGuideStepIndex(stepId);
    const next = VOICE_GUIDE_STEPS[idx + 1];
    if (next) {
      void advanceToStep(next.id, "step_completed");
    }
  }, [stepId, advanceToStep]);

  const handleBack = useCallback(() => {
    const idx = getVoiceGuideStepIndex(stepId);
    const prev = VOICE_GUIDE_STEPS[idx - 1];
    if (prev && prev.id !== "welcome") {
      setStepId(prev.id);
      setHideOverlay(false);
      void patchGuide({ stepId: prev.id });
    }
  }, [stepId, patchGuide]);

  const handleSkipStep = useCallback(() => {
    const idx = getVoiceGuideStepIndex(stepId);
    const next = VOICE_GUIDE_STEPS[idx + 1];
    if (next) {
      void advanceToStep(next.id, "step_skipped");
    }
  }, [stepId, advanceToStep]);

  const handlePause = useCallback(async () => {
    await patchGuide({ status: "paused", event: "paused", eventStepId: stepId });
  }, [patchGuide, stepId]);

  const handleResume = useCallback(async () => {
    setMinimized(false);
    await patchGuide({ status: "active", event: "resumed", eventStepId: stepId });
  }, [patchGuide, stepId]);

  const handleConfirmSkipTutorial = useCallback(async () => {
    setConfirmSkipOpen(false);
    await patchGuide({ status: "skipped", event: "skipped", eventStepId: stepId });
  }, [patchGuide, stepId]);

  const handleFinish = useCallback(async () => {
    await patchGuide({ status: "done", event: "done", eventStepId: "done" });
  }, [patchGuide]);

  const restartGuide = useCallback(async () => {
    if (impersonated) return;
    try {
      const res = await fetch("/api/voice/guide/restart", {
        method: "POST",
        headers: authHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as GuideResponse | null;
      if (data) {
        setStatus(data.status);
        setStepId(data.stepId);
        setMaxStepId(data.maxStepId);
        setMinimized(false);
        setHideOverlay(false);
        lastViewedRef.current = null;
      }
    } catch {
      // Ignore transient restart error
    }
  }, [impersonated, authHeaders]);

  const openSetupGuide = useCallback(async () => {
    if (impersonated) return;
    if (status === "done" || status === "skipped") {
      await restartGuide();
    } else if (status === "paused") {
      await handleResume();
    } else {
      setMinimized(false);
    }
  }, [impersonated, status, restartGuide, handleResume]);

  const toggleFlag = useCallback(
    async (flag: keyof SetupFlags, value: boolean) => {
      setSavingFlag(flag);
      setLive((prev) => ({
        dialnexaConnected: prev?.dialnexaConnected ?? false,
        kycConfirmed: prev?.kycConfirmed ?? false,
        phoneNumbersCount: prev?.phoneNumbersCount ?? 0,
        agentsCount: prev?.agentsCount ?? 0,
        voiceCampaignsCount: prev?.voiceCampaignsCount ?? 0,
        firstCallPlaced: prev?.firstCallPlaced ?? null,
        flags: { ...(prev?.flags ?? {}), [flag]: value },
      }));
      try {
        const res = await fetch("/api/voice/setup-flags", {
          method: "PATCH",
          headers: authHeaders(),
          body: JSON.stringify({ [flag]: value }),
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as { flags?: SetupFlags } | null;
        if (data?.flags) {
          setLive((prev) => (prev ? { ...prev, flags: data.flags! } : prev));
        }
      } finally {
        setSavingFlag(null);
      }
    },
    [authHeaders],
  );

  const stepReady = useMemo(() => isStepComplete(currentStep, live), [currentStep, live]);

  // Spotlight measurement on [data-guide~="<step.id>"]
  useEffect(() => {
    if (!active || hideOverlay || minimized) {
      setSpotlightRect(null);
      return;
    }

    let rafId: number | null = null;
    const measure = () => {
      const el = document.querySelector(`[data-guide~="${currentStep.id}"]`);
      if (!el) {
        setSpotlightRect((prev) => (prev === null ? prev : null));
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        setSpotlightRect((prev) => (prev === null ? prev : null));
        return;
      }
      setSpotlightRect((prev) => {
        if (
          prev &&
          Math.abs(prev.top - rect.top) < 1 &&
          Math.abs(prev.left - rect.left) < 1 &&
          Math.abs(prev.width - rect.width) < 1 &&
          Math.abs(prev.height - rect.height) < 1
        ) {
          return prev;
        }
        return {
          top: rect.top,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        };
      });
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    measure();
    const observer = new MutationObserver((mutations) => {
      const relevant = mutations.some((m) => {
        const target = m.target instanceof Element ? m.target : m.target.parentElement;
        return target && !target.closest("[data-voice-guide-ui]");
      });
      if (relevant) scheduleMeasure();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("scroll", scheduleMeasure, true);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("scroll", scheduleMeasure, true);
    };
  }, [active, hideOverlay, minimized, currentStep.id]);

  // Drag handlers (in-memory only)
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const s = dragStartRef.current;
      if (!s) return;
      setDragOffset({
        x: s.origX + (e.clientX - s.startX),
        y: s.origY + (e.clientY - s.startY),
      });
    };
    const onMouseUp = () => {
      dragStartRef.current = null;
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  const nonModalIdx = Math.max(
    0,
    NON_MODAL_STEPS.findIndex((s) => s.id === currentStep.id),
  );
  const progressPct = Math.round(((nonModalIdx + 1) / Math.max(1, NON_MODAL_STEPS.length)) * 100);

  // Auto-slide panel to bottom-left if spotlight covers top-right
  const panelCoversSpotlight =
    Boolean(spotlightRect) &&
    spotlightRect!.right > (typeof window !== "undefined" ? window.innerWidth - 420 : 800) &&
    spotlightRect!.top < 420;

  const contextValue = useMemo<VoiceGuideContextValue>(
    () => ({
      active,
      paused,
      status,
      stepId,
      maxStepId,
      impersonated,
      highlight: active ? currentStep.nav || currentStep.href : null,
      isLocked,
      openSetupGuide,
      restartGuide,
    }),
    [
      active,
      paused,
      status,
      stepId,
      maxStepId,
      impersonated,
      currentStep.nav,
      currentStep.href,
      isLocked,
      openSetupGuide,
      restartGuide,
    ],
  );

  const phaseBadgeClass =
    currentStep.phase === "Tour"
      ? "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30"
      : currentStep.phase === "Setup"
        ? "bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/30"
        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30";

  return (
    <VoiceGuideContext.Provider value={contextValue}>
      {children}

      {/* Spotlight Overlay (4-quadrant click blocker leaving target, guide, dialogs, popovers interactive) */}
      {typeof document !== "undefined" &&
        active &&
        !hideOverlay &&
        !minimized &&
        spotlightRect &&
        createPortal(
          <div
            aria-hidden="true"
            data-voice-guide-ui="overlay"
            className="pointer-events-none fixed inset-0 z-40"
          >
            {/* Top */}
            <div
              className="pointer-events-auto fixed left-0 right-0 top-0 bg-slate-950/55 backdrop-blur-[1px]"
              style={{ height: Math.max(0, spotlightRect.top - 6) }}
            />
            {/* Bottom */}
            <div
              className="pointer-events-auto fixed bottom-0 left-0 right-0 bg-slate-950/55 backdrop-blur-[1px]"
              style={{ top: Math.max(0, spotlightRect.bottom + 6) }}
            />
            {/* Left */}
            <div
              className="pointer-events-auto fixed left-0 bg-slate-950/55 backdrop-blur-[1px]"
              style={{
                top: Math.max(0, spotlightRect.top - 6),
                height: spotlightRect.height + 12,
                width: Math.max(0, spotlightRect.left - 6),
              }}
            />
            {/* Right */}
            <div
              className="pointer-events-auto fixed right-0 bg-slate-950/55 backdrop-blur-[1px]"
              style={{
                top: Math.max(0, spotlightRect.top - 6),
                height: spotlightRect.height + 12,
                left: Math.max(0, spotlightRect.right + 6),
              }}
            />
            {/* Highlight ring */}
            <div
              className="pointer-events-none fixed rounded-xl ring-2 ring-primary shadow-[0_0_24px_rgba(37,99,235,0.45)] transition-all duration-200"
              style={{
                top: Math.max(0, spotlightRect.top - 6),
                left: Math.max(0, spotlightRect.left - 6),
                width: spotlightRect.width + 12,
                height: spotlightRect.height + 12,
              }}
            />
          </div>,
          document.body,
        )}

      {/* Welcome Modal (shown on voice channel page /settings when status=active & step=welcome) */}
      {isWelcomeModal && isOnVoiceChannelPage && !impersonated && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Welcome to DialNexa Voice Setup"
          className="fixed inset-0 z-[55] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-5">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-foreground">
                  Hi {firstName}, let&apos;s set up DialNexa Voice
                </h2>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {currentStep.lines.join(" ")}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/30 p-3.5">
              {[
                { label: "1. Overview of the DialNexa voice setup", time: "Start" },
                { label: "2. Create a DialNexa account", time: "1 min" },
                { label: "3. Buy a phone number", time: "1 min" },
                { label: "4. Enable 'Share number with agents' on DialNexa", time: "30 sec" },
                { label: "5. Copy DialNexa API key & paste it here", time: "30 sec" },
                { label: "6. Create & configure an AI voice agent", time: "3 min" },
                { label: "7. Connect the phone number to your agent", time: "30 sec" },
                { label: "8. Use your agent in a campaign", time: "1 min" },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">{row.label}</span>
                  <Badge variant="secondary" className="text-[10px]">
                    {row.time}
                  </Badge>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleConfirmSkipTutorial()}
                className="text-xs text-muted-foreground"
              >
                Skip tutorial, I&apos;ll explore on my own
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void advanceToStep("setup-account", "step_completed")}
                className="gap-1.5 text-xs font-semibold"
              >
                <Play className="h-3.5 w-3.5" />
                Start the guided setup
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Done Modal */}
      {isDoneModal && !impersonated && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="DialNexa Voice Setup Complete"
          className="fixed inset-0 z-[55] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-foreground">{currentStep.title}</h2>
                {currentStep.lines.map((line) => (
                  <p key={line} className="text-xs text-muted-foreground leading-relaxed">
                    {line}
                  </p>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={handleBack}>
                Back
              </Button>
              <Button type="button" size="sm" onClick={() => void handleFinish()}>
                Finish
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Paused "Continue setup" pill */}
      {paused && isOnVoiceChannelPage && (
        <div className="fixed bottom-20 right-5 z-[55]">
          <Button
            type="button"
            size="sm"
            onClick={() => void handleResume()}
            className="gap-1.5 rounded-full shadow-lg"
          >
            <Play className="h-3.5 w-3.5" />
            Continue setup
          </Button>
        </div>
      )}

      {/* Floating Side Guide Panel */}
      {active && (
        <aside
          aria-label="DialNexa Setup Guide"
          data-voice-guide-ui="panel"
          style={{
            transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`,
          }}
          className={cn(
            "fixed z-[55] w-[360px] max-w-[calc(100vw-24px)] rounded-2xl border border-border bg-card/95 shadow-2xl backdrop-blur-md transition-all duration-200",
            panelCoversSpotlight ? "bottom-5 left-5" : "top-20 right-5",
          )}
        >
          {/* Draggable Header */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: draggable guide panel header */}
          <div
            onMouseDown={(e) => {
              dragStartRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: dragOffset.x,
                origY: dragOffset.y,
              };
            }}
            className="flex cursor-grab items-center justify-between gap-2 border-b border-border/70 px-3.5 py-2.5 active:cursor-grabbing"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <Badge variant="outline" className={cn("text-[10px]", phaseBadgeClass)}>
                {currentStep.phase}
              </Badge>
              <span className="text-[11px] font-medium text-muted-foreground">{progressPct}%</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={hideOverlay ? "Show overlay" : "Hide overlay"}
                title={hideOverlay ? "Show spotlight overlay" : "Hide overlay"}
                onClick={() => setHideOverlay((p) => !p)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                {hideOverlay ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                aria-label={minimized ? "Expand setup guide" : "Minimize setup guide"}
                onClick={() => setMinimized((p) => !p)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                {minimized ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="h-1 w-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {!minimized && (
            <div className="p-4 space-y-3 max-h-[calc(100vh-140px)] overflow-y-auto">
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-foreground">{currentStep.title}</h3>
                {currentStep.lines.map((line) => (
                  <p key={line} className="text-xs text-muted-foreground leading-relaxed">
                    {line}
                  </p>
                ))}
              </div>

              {currentStep.callout && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-2.5 space-y-0.5">
                  <p className="text-[11px] font-semibold text-primary">
                    {currentStep.callout.title}
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {currentStep.callout.body}
                  </p>
                </div>
              )}

              {currentStep.links && currentStep.links.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {currentStep.links.map((lnk) => (
                    <a
                      key={lnk.href}
                      href={lnk.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                    >
                      {lnk.label}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              )}

              {/* Live Check Row(s) */}
              {currentStep.check && (
                <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2 text-xs">
                  {currentStep.check(
                    live ?? {
                      dialnexaConnected: false,
                      kycConfirmed: false,
                      phoneNumbersCount: 0,
                      agentsCount: 0,
                      voiceCampaignsCount: 0,
                      firstCallPlaced: null,
                      flags: {},
                    },
                  ) ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                  ) : checkingLive ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <span className="text-foreground">
                    {currentStep.checkLabel || "Checking workspace status..."}
                  </span>
                </div>
              )}

              {currentStep.checks && currentStep.checks.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-border/70 bg-muted/30 p-2.5">
                  {currentStep.checks.map((c) => {
                    const result = live ? c.ok(live) : false;
                    return (
                      <div key={c.label} className="flex items-center gap-2 text-xs">
                        {result === true ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        ) : checkingLive ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
                        ) : result === null ? (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                        ) : (
                          <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span className="text-foreground">{c.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Single confirm checkbox */}
              {currentStep.confirm && currentStep.flag && (
                <label className="flex items-start gap-2 rounded-lg border border-border/70 bg-background/60 p-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(live?.flags?.[currentStep.flag])}
                    disabled={savingFlag === currentStep.flag}
                    onChange={(e) => void toggleFlag(currentStep.flag!, e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 accent-primary"
                  />
                  <span className="text-foreground">{currentStep.confirm}</span>
                </label>
              )}

              {/* Multi-confirm checkboxes */}
              {currentStep.confirms && currentStep.confirms.length > 0 && (
                <div className="space-y-1.5">
                  {currentStep.confirms.map((c) => {
                    const autoDone = live && c.auto ? c.auto(live) : false;
                    const checked = autoDone || Boolean(live?.flags?.[c.flag]);
                    return (
                      <label
                        key={c.flag}
                        className="flex items-start gap-2 rounded-lg border border-border/70 bg-background/60 p-2 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={autoDone || savingFlag === c.flag}
                          onChange={(e) => void toggleFlag(c.flag, e.target.checked)}
                          className="mt-0.5 h-3.5 w-3.5 accent-primary"
                        />
                        <span className="text-foreground">{c.label}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* Support Box */}
              {currentStep.support && (
                <div className="rounded-xl border border-border/70 bg-muted/40 p-2.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <LifeBuoy className="h-3.5 w-3.5 text-primary" />
                    <span>{currentStep.support.title}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{currentStep.support.body}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      window.dispatchEvent(
                        new CustomEvent("sp:open-support", {
                          detail: {
                            subject: currentStep.support!.subject,
                            category: currentStep.support!.category,
                          },
                        }),
                      );
                    }}
                    className="h-7 text-[11px]"
                  >
                    <HelpCircle className="mr-1 h-3 w-3" />
                    Get Help
                  </Button>
                </div>
              )}

              {/* Navigation Footer */}
              <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleBack}
                  disabled={getVoiceGuideStepIndex(stepId) <= 1}
                  className="h-7 text-xs"
                >
                  <ChevronLeft className="mr-0.5 h-3.5 w-3.5" /> Back
                </Button>

                <div className="flex items-center gap-1.5">
                  {currentStep.optional && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={handleSkipStep}
                      className="h-7 text-[11px] text-muted-foreground"
                    >
                      <SkipForward className="mr-1 h-3 w-3" /> Skip this step
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={!stepReady}
                    onClick={handleNext}
                    className="h-7 text-xs font-semibold"
                  >
                    Next <ChevronRight className="ml-0.5 h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {/* Pause / Skip tutorial row */}
              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                <button
                  type="button"
                  onClick={() => void handlePause()}
                  className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                >
                  <Pause className="h-3 w-3" /> Resume later
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSkipOpen(true)}
                  className="inline-flex items-center gap-1 hover:text-rose-500 cursor-pointer"
                >
                  <X className="h-3 w-3" /> Skip tutorial
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Skip Tutorial Confirmation Dialog */}
      <AlertDialog open={confirmSkipOpen} onOpenChange={setConfirmSkipOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Skip DialNexa Setup Guide?</AlertDialogTitle>
            <AlertDialogDescription>
              All pages will be unlocked right away. You can restart the Setup Guide anytime from
              DialNexa Settings or Help &amp; support.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep going</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleConfirmSkipTutorial()}>
              Skip tutorial
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </VoiceGuideContext.Provider>
  );
}

/**
 * Separate Setup Guide button that starts/resumes/restarts the DialNexa Voice Guide.
 */
export function VoiceSetupGuideButton({
  label = "Setup Guide",
  variant = "outline",
  size = "sm",
  className,
}: {
  label?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg";
  className?: string;
}) {
  const { openSetupGuide, impersonated } = useVoiceGuide();
  if (impersonated) return null;
  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      onClick={() => void openSetupGuide()}
      className={cn("gap-1.5", className)}
    >
      <Sparkles className="h-3.5 w-3.5 text-primary" />
      {label}
    </Button>
  );
}

/**
 * Restart guided setup button shown under Help & support when status is done or skipped.
 */
export function VoiceRestartGuideButton() {
  const { status, restartGuide, impersonated } = useVoiceGuide();
  if (impersonated || (status !== "done" && status !== "skipped")) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => void restartGuide()}
      className="gap-1.5 text-xs"
    >
      <RotateCcw className="h-3.5 w-3.5" />
      Restart guided setup
    </Button>
  );
}
