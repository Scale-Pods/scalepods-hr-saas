"use client";

import { canUseCustomIntegration, formatDateTime, type Tier } from "@scalepods/core";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { WhatsAppChatPanel } from "@/components/candidates/WhatsAppChatPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  flowStatusBadgeClass,
  WhatsAppFlowDetailModal,
} from "@/components/whatsapp/WhatsAppFlowDetailModal";
import {
  clearAssistantPageContext,
  recordAssistantError,
  setAssistantPageContext,
} from "@/features/agent/assistantContext";
import type { AccountChannelIntegrationsSummary } from "@/lib/channel-integrations";
import type { CoexistenceState } from "@/lib/whatsapp-coexistence";
import type { WhatsAppFlowSummary } from "@/lib/whatsapp-flows";
import {
  WHATSAPP_BUSINESS_VERTICALS,
  type WhatsAppBusinessProfile,
  type WhatsAppPhoneHealth,
} from "@/lib/whatsapp-profile";
import {
  extractTemplateVariableCount,
  WHATSAPP_TEMPLATE_LANGUAGES,
  type WhatsAppTemplateButtonInput,
  type WhatsAppTemplateHeaderFormat,
  type WhatsAppTemplateStatusRecord,
} from "@/lib/whatsapp-templates";

type DashboardTab = "overview" | "templates" | "profile" | "flows";

interface AnalyticsMessageRow {
  id: string;
  candidate_id: string | null;
  application_id: string | null;
  direction: "inbound" | "outbound";
  stage: string;
  message_type: string | null;
  delivery_state: string;
  message_body: string | null;
  sent_at: string;
  candidate_name: string | null;
  candidate_phone: string | null;
}

interface AnalyticsPayload {
  days: number;
  start_date: string;
  end_date: string;
  local: {
    outbound: number;
    inbound: number;
    delivered: number;
    read: number;
    failed: number;
  };
  recent_messages: AnalyticsMessageRow[];
}

function isoDateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86400000);
  return d.toISOString().slice(0, 10);
}

export function WhatsAppDashboard({
  accessToken,
  tier = "free",
}: {
  accessToken?: string;
  tier?: Tier;
}) {
  const canConnectWhatsApp = canUseCustomIntegration(tier, "whatsapp");
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [integrations, setIntegrations] = useState<AccountChannelIntegrationsSummary | null>(null);

  // Overview & Date Filter state
  const [startDate, setStartDate] = useState(() => isoDateDaysAgo(30));
  const [endDate, setEndDate] = useState(() => isoDateDaysAgo(0));
  const [directionFilter, setDirectionFilter] = useState<"all" | "inbound" | "outbound" | "failed">(
    "all",
  );
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [activeChatCandidate, setActiveChatCandidate] = useState<{
    candidateId: string;
    name: string;
    phone: string | null;
  } | null>(null);

  // Templates state
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateStatusFilter, setTemplateStatusFilter] = useState<string>("ALL");
  const [syncingTemplates, setSyncingTemplates] = useState(false);
  const [refreshingTemplates, setRefreshingTemplates] = useState(false);
  const [showBuilder, setShowBuilder] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  const [deletingTemplateName, setDeletingTemplateName] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState<"UTILITY" | "MARKETING" | "AUTHENTICATION">(
    "UTILITY",
  );
  const [customLanguage, setCustomLanguage] = useState("en");
  const [customStage, setCustomStage] = useState("");
  const [customHeaderFormat, setCustomHeaderFormat] =
    useState<WhatsAppTemplateHeaderFormat>("NONE");
  const [customHeaderText, setCustomHeaderText] = useState("");
  const [customHeaderExample, setCustomHeaderExample] = useState("");
  const [customHeaderMediaHandle, setCustomHeaderMediaHandle] = useState("");
  const [customHeaderFileName, setCustomHeaderFileName] = useState("");
  const [uploadingSampleMedia, setUploadingSampleMedia] = useState(false);
  const [customBody, setCustomBody] = useState(
    "Hi {{1}}, we have an update regarding the {{2}} role at {{3}}. Please check here: {{4}}. Thank you.",
  );
  const [customExamples, setCustomExamples] = useState<string[]>([
    "Aarav",
    "Senior Backend Engineer",
    "Acme Corp",
    "https://scalepods.tech/book/123",
  ]);
  const [customFooter, setCustomFooter] = useState("");
  const [customButtons, setCustomButtons] = useState<WhatsAppTemplateButtonInput[]>([]);
  const [authCodeExpiryMinutes, setAuthCodeExpiryMinutes] = useState(10);

  // Profile & Health state
  const [health, setHealth] = useState<WhatsAppPhoneHealth | null>(null);
  const [profile, setProfile] = useState<WhatsAppBusinessProfile>({});
  const [alerts, setAlerts] = useState<
    Array<{ field?: string; event?: string; received_at?: string }>
  >([]);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  // Flows state
  const [flows, setFlows] = useState<WhatsAppFlowSummary[]>([]);
  const [loadingFlows, setLoadingFlows] = useState(false);
  const [creatingFlow, setCreatingFlow] = useState<string | null>(null);
  const [selectedFlow, setSelectedFlow] = useState<WhatsAppFlowSummary | null>(null);

  // Coexistence state
  const [coexistence, setCoexistence] = useState<CoexistenceState | null>(null);
  const [syncingCoexistence, setSyncingCoexistence] = useState(false);

  const authHeaders = useMemo(() => {
    const h: Record<string, string> = {};
    if (accessToken) h.Authorization = `Bearer ${accessToken}`;
    return h;
  }, [accessToken]);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch("/api/integrations/status", { headers: authHeaders });
      if (res.ok) {
        const data = (await res.json()) as AccountChannelIntegrationsSummary;
        setIntegrations(data);
      }
    } finally {
      setLoadingStatus(false);
    }
  }, [authHeaders]);

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const url = new URL("/api/integrations/whatsapp/analytics", window.location.origin);
      url.searchParams.set("startDate", startDate);
      url.searchParams.set("endDate", endDate);
      url.searchParams.set("direction", directionFilter);
      const res = await fetch(url.toString(), { headers: authHeaders });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAnalytics(data);
      }
    } finally {
      setLoadingAnalytics(false);
    }
  }, [authHeaders, directionFilter, endDate, startDate]);

  const loadProfile = useCallback(async () => {
    setLoadingProfile(true);
    try {
      const res = await fetch("/api/integrations/whatsapp/profile", { headers: authHeaders });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.health) setHealth(data.health);
        if (data.profile) setProfile(data.profile);
        if (Array.isArray(data.account_alerts)) setAlerts(data.account_alerts);
      }
    } finally {
      setLoadingProfile(false);
    }
  }, [authHeaders]);

  const loadFlows = useCallback(async () => {
    setLoadingFlows(true);
    try {
      const res = await fetch("/api/integrations/whatsapp/flows", { headers: authHeaders });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.flows)) {
        setFlows(data.flows);
      }
    } finally {
      setLoadingFlows(false);
    }
  }, [authHeaders]);

  const loadCoexistence = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/whatsapp/coexistence/sync", {
        headers: authHeaders,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.coexistence) {
        setCoexistence(data.coexistence);
      }
    } catch {}
  }, [authHeaders]);

  const handleTriggerCoexistenceSync = async (
    syncType: "smb_app_state_sync" | "history" | "both",
  ) => {
    setSyncingCoexistence(true);
    try {
      const res = await fetch("/api/integrations/whatsapp/coexistence/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ sync_type: syncType }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to start Coexistence sync.");
      if (data.coexistence) setCoexistence(data.coexistence);
      toast.success("Requested contacts & chat history sync from WhatsApp Business App!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Coexistence sync failed.");
    } finally {
      setSyncingCoexistence(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (canConnectWhatsApp) {
      void loadAnalytics();
    }
  }, [canConnectWhatsApp, loadAnalytics]);

  useEffect(() => {
    if (activeTab === "profile" && integrations?.whatsapp.connected && !health) {
      void loadProfile();
      void loadCoexistence();
    }
    if (activeTab === "flows" && integrations?.whatsapp.connected && flows.length === 0) {
      void loadFlows();
    }
  }, [
    activeTab,
    flows.length,
    health,
    integrations?.whatsapp.connected,
    loadCoexistence,
    loadFlows,
    loadProfile,
  ]);

  const handleSyncTemplates = async (method: "GET" | "POST") => {
    if (method === "POST") setSyncingTemplates(true);
    else setRefreshingTemplates(true);
    try {
      const res = await fetch("/api/integrations/whatsapp/templates", {
        method,
        headers: authHeaders,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to sync templates.");
      setIntegrations((prev) =>
        prev
          ? {
              ...prev,
              whatsapp: {
                ...prev.whatsapp,
                templates_synced_at: data.synced_at,
                templates_summary: data.summary,
                templates: data.templates,
              },
            }
          : prev,
      );
      toast.success(
        method === "POST"
          ? `Templates synced (${data.summary?.approved ?? 0}/${data.summary?.total ?? 14} approved).`
          : "Template statuses refreshed.",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to sync templates.";
      recordAssistantError(msg, "whatsapp:templates");
      toast.error(msg);
    } finally {
      setSyncingTemplates(false);
      setRefreshingTemplates(false);
    }
  };

  const resetTemplateForm = () => {
    setEditingTemplateId(null);
    setCustomName("");
    setCustomCategory("UTILITY");
    setCustomLanguage("en");
    setCustomStage("");
    setCustomHeaderFormat("NONE");
    setCustomHeaderText("");
    setCustomHeaderExample("");
    setCustomHeaderMediaHandle("");
    setCustomHeaderFileName("");
    setCustomBody(
      "Hi {{1}}, we have an update regarding the {{2}} role at {{3}}. Please check here: {{4}}. Thank you.",
    );
    setCustomExamples([
      "Aarav",
      "Senior Backend Engineer",
      "Acme Corp",
      "https://scalepods.tech/book/123",
    ]);
    setCustomFooter("");
    setCustomButtons([]);
  };

  const handleStartEditTemplate = (tmpl: WhatsAppTemplateStatusRecord) => {
    setEditingTemplateId(tmpl.meta_id || null);
    setCustomName(tmpl.name);
    setCustomCategory(
      tmpl.category === "MARKETING" || tmpl.category === "AUTHENTICATION"
        ? tmpl.category
        : "UTILITY",
    );
    setCustomLanguage(tmpl.language || "en");
    const comps = (tmpl.components || []) as Array<Record<string, unknown>>;
    const headerComp = comps.find((c) => c.type === "HEADER");
    if (headerComp && typeof headerComp.format === "string") {
      const fmt = headerComp.format as WhatsAppTemplateHeaderFormat;
      setCustomHeaderFormat(fmt);
      setCustomHeaderText(fmt === "TEXT" ? String(headerComp.text || "") : "");
    } else {
      setCustomHeaderFormat("NONE");
      setCustomHeaderText("");
    }
    const bodyComp = comps.find((c) => c.type === "BODY");
    if (bodyComp && typeof bodyComp.text === "string") {
      setCustomBody(bodyComp.text);
    }
    const footerComp = comps.find((c) => c.type === "FOOTER");
    setCustomFooter(footerComp && typeof footerComp.text === "string" ? footerComp.text : "");
    setCustomButtons([]);
    setShowBuilder(true);
  };

  const handleUploadSample = async (file: File) => {
    setUploadingSampleMedia(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/integrations/whatsapp/templates/upload", {
        method: "POST",
        headers: authHeaders,
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.header_handle) throw new Error(data.error || "Upload failed.");
      setCustomHeaderMediaHandle(data.header_handle);
      setCustomHeaderFileName(file.name);
      toast.success(`Uploaded "${file.name}" to Meta.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sample media upload failed.");
    } finally {
      setUploadingSampleMedia(false);
    }
  };

  const handleSubmitTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingTemplate(true);
    try {
      const varCount = extractTemplateVariableCount(customBody);
      const headerPayload =
        customHeaderFormat === "NONE"
          ? undefined
          : {
              format: customHeaderFormat,
              ...(customHeaderFormat === "TEXT"
                ? { text: customHeaderText, exampleText: customHeaderExample }
                : { mediaHandle: customHeaderMediaHandle }),
            };
      const isEdit = Boolean(editingTemplateId);
      const res = await fetch("/api/integrations/whatsapp/templates", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          ...(isEdit ? { templateId: editingTemplateId } : { action: "create" }),
          name: customName.trim().toLowerCase(),
          category: customCategory,
          language: customLanguage.trim() || "en",
          ...(customStage && !isEdit ? { stage: customStage } : {}),
          header: headerPayload,
          bodyText: customBody,
          exampleValues: customExamples.slice(0, varCount),
          footerText: customFooter.trim() || undefined,
          buttons: customButtons.length > 0 ? customButtons : undefined,
          ...(customCategory === "AUTHENTICATION"
            ? { addSecurityRecommendation: true, codeExpirationMinutes: authCodeExpiryMinutes }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to submit template.");
      toast.success(
        isEdit
          ? `Template "${data.template?.name}" updated and re-submitted to Meta!`
          : `Template "${data.template?.name}" submitted to Meta for approval!`,
      );
      resetTemplateForm();
      setShowBuilder(false);
      setIntegrations((prev) =>
        prev
          ? {
              ...prev,
              whatsapp: {
                ...prev.whatsapp,
                templates_synced_at: data.synced_at,
                templates_summary: data.summary,
                templates: data.templates,
              },
            }
          : prev,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit template.");
    } finally {
      setCreatingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (name: string, metaId?: string) => {
    setDeletingTemplateName(name);
    try {
      const url = new URL("/api/integrations/whatsapp/templates", window.location.origin);
      url.searchParams.set("name", name);
      if (metaId) url.searchParams.set("hsmId", metaId);
      const res = await fetch(url.toString(), { method: "DELETE", headers: authHeaders });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete template.");
      toast.success(`Template "${name}" deleted.`);
      setIntegrations((prev) =>
        prev
          ? {
              ...prev,
              whatsapp: {
                ...prev.whatsapp,
                templates_synced_at: data.synced_at,
                templates_summary: data.summary,
                templates: data.templates,
              },
            }
          : prev,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete template.");
    } finally {
      setDeletingTemplateName(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/integrations/whatsapp/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify(profile),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save Business Profile.");
      if (data.health) setHealth(data.health);
      if (data.profile) setProfile(data.profile);
      toast.success("WhatsApp Business Profile updated!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save Business Profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreatePresetFlow = async (preset: "screening" | "slot_picker") => {
    setCreatingFlow(preset);
    try {
      const res = await fetch("/api/integrations/whatsapp/flows", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ preset }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to create Flow.");
      if (data.flow?.publish_error) {
        toast.warning(`Created Flow (${data.flow.id}) as DRAFT: ${data.flow.publish_error}`);
      } else {
        toast.success(`Created WhatsApp Flow (${data.flow?.id || "ok"})!`);
      }
      void loadFlows();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create Flow.";
      recordAssistantError(msg, "whatsapp:flows");
      toast.error(msg);
    } finally {
      setCreatingFlow(null);
    }
  };

  const filteredTemplates = useMemo(() => {
    const list = integrations?.whatsapp.templates || [];
    return list.filter((t) => {
      if (templateStatusFilter !== "ALL" && t.status !== templateStatusFilter) return false;
      if (
        templateSearch.trim() &&
        !t.name.toLowerCase().includes(templateSearch.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [integrations?.whatsapp.templates, templateSearch, templateStatusFilter]);

  useEffect(() => {
    setAssistantPageContext("whatsapp_dashboard", {
      active_tab: activeTab,
      tier,
      can_connect_whatsapp: canConnectWhatsApp,
      connected: Boolean(integrations?.whatsapp.connected),
      phone_number: integrations?.whatsapp.phone_number ?? null,
      waba_id: integrations?.whatsapp.waba_id ?? null,
      templates_summary: integrations?.whatsapp.templates_summary ?? null,
      flagged_templates: (integrations?.whatsapp.templates || [])
        .filter((t) => t.status === "REJECTED" || t.status === "PAUSED")
        .map((t) => ({ name: t.name, status: t.status })),
      flows_count: flows.length,
      flows: flows.map((f) => ({
        id: f.id,
        name: f.name,
        status: f.status,
        validation_errors_count: f.validation_errors?.length ?? 0,
        validation_errors: f.validation_errors?.slice(0, 3),
        health_can_send: f.health_status?.can_send_message ?? null,
      })),
      selected_flow: selectedFlow
        ? {
            id: selectedFlow.id,
            name: selectedFlow.name,
            status: selectedFlow.status,
            validation_errors: selectedFlow.validation_errors?.slice(0, 5),
          }
        : null,
      phone_health: health
        ? {
            quality_rating: health.quality_rating,
            messaging_limit_tier: health.messaging_limit_tier,
            name_status: health.name_status,
            code_verification_status: health.code_verification_status,
          }
        : null,
      coexistence_enabled: coexistence?.enabled ?? false,
    });
  }, [
    activeTab,
    canConnectWhatsApp,
    coexistence?.enabled,
    flows,
    health,
    integrations?.whatsapp.connected,
    integrations?.whatsapp.phone_number,
    integrations?.whatsapp.templates,
    integrations?.whatsapp.templates_summary,
    integrations?.whatsapp.waba_id,
    selectedFlow,
    tier,
  ]);

  useEffect(() => {
    return () => clearAssistantPageContext("whatsapp_dashboard");
  }, []);

  if (loadingStatus) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading WhatsApp Business Dashboard...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-border/60 bg-card p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-semibold text-foreground">
                WhatsApp Business Dashboard
              </h1>
              {integrations?.whatsapp.connected ? (
                <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 gap-1 text-[11px]">
                  <CheckCircle2 className="h-3 w-3" />
                  Connected ({integrations.whatsapp.phone_number})
                </Badge>
              ) : (
                <Badge variant="outline" className="text-[11px] text-muted-foreground">
                  Using ScalePods Fallback ({integrations?.fallbacks.whatsapp})
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              View candidate replies by date, create or edit Meta templates, monitor number health,
              and manage WhatsApp Flows.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
            <Link href="/guide/whatsapp-setup" target="_blank" rel="noopener noreferrer">
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Setup &amp; Usage Guide</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
            <Link href="/settings">
              <Settings className="h-3.5 w-3.5" />
              <span>Connection &amp; Billing</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 pb-2">
        {[
          { id: "overview" as const, label: "Overview & Replies" },
          {
            id: "templates" as const,
            label: `Templates (${integrations?.whatsapp.templates_summary?.approved ?? 0}/${integrations?.whatsapp.templates_summary?.total ?? 14})`,
          },
          { id: "profile" as const, label: "Number Health & Profile" },
          { id: "flows" as const, label: "WhatsApp Flows" },
        ].map((tab) => (
          <Button
            key={tab.id}
            type="button"
            variant={activeTab === tab.id ? "default" : "ghost"}
            size="sm"
            className="h-8 text-xs"
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW & REPLIES */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          {/* Date & Direction Filters */}
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border/60 bg-card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  const today = isoDateDaysAgo(0);
                  setStartDate(today);
                  setEndDate(today);
                }}
              >
                Today
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setStartDate(isoDateDaysAgo(7));
                  setEndDate(isoDateDaysAgo(0));
                }}
              >
                Last 7 Days
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setStartDate(isoDateDaysAgo(30));
                  setEndDate(isoDateDaysAgo(0));
                }}
              >
                Last 30 Days
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">From</span>
                <DatePicker
                  id="wa-filter-start"
                  value={startDate}
                  onChange={setStartDate}
                  className="h-8 w-36 rounded-lg text-xs"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">To</span>
                <DatePicker
                  id="wa-filter-end"
                  value={endDate}
                  onChange={setEndDate}
                  className="h-8 w-36 rounded-lg text-xs"
                />
              </div>
              <Select
                value={directionFilter}
                onValueChange={(v) =>
                  setDirectionFilter(v as "all" | "inbound" | "outbound" | "failed")
                }
              >
                <SelectTrigger size="sm" className="w-44 rounded-lg text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Messages</SelectItem>
                  <SelectItem value="inbound">Candidate Replies Only</SelectItem>
                  <SelectItem value="outbound">Outbound Only</SelectItem>
                  <SelectItem value="failed">Failed Only</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1"
                onClick={() => void loadAnalytics()}
                disabled={loadingAnalytics}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAnalytics ? "animate-spin" : ""}`} />
                <span>Apply</span>
              </Button>
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: "Sent", value: analytics?.local.outbound ?? 0, tone: "text-foreground" },
              {
                label: "Delivered",
                value: analytics?.local.delivered ?? 0,
                tone: "text-emerald-500",
              },
              { label: "Read", value: analytics?.local.read ?? 0, tone: "text-sky-500" },
              {
                label: "Candidate Replies",
                value: analytics?.local.inbound ?? 0,
                tone: "text-indigo-400",
              },
              { label: "Failed", value: analytics?.local.failed ?? 0, tone: "text-rose-500" },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-border/60 bg-card p-3.5 space-y-1"
              >
                <div className="text-[11px] text-muted-foreground">{kpi.label}</div>
                <div className={`text-2xl font-semibold ${kpi.tone}`}>{kpi.value}</div>
              </div>
            ))}
          </div>

          {/* Message & Replies Feed */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div
              className={`rounded-xl border border-border/60 bg-card p-4 space-y-3 ${activeChatCandidate ? "lg:col-span-2" : "lg:col-span-3"}`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  Messages &amp; Candidate Replies ({analytics?.recent_messages.length ?? 0})
                </h2>
                <span className="text-[11px] text-muted-foreground">
                  {startDate} → {endDate}
                </span>
              </div>

              {loadingAnalytics && !analytics ? (
                <div className="flex items-center gap-2 py-8 text-xs text-muted-foreground justify-center">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading messages...</span>
                </div>
              ) : (analytics?.recent_messages.length ?? 0) === 0 ? (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  No WhatsApp messages found in this date range.
                </div>
              ) : (
                <div className="divide-y divide-border/50 max-h-[520px] overflow-y-auto">
                  {analytics?.recent_messages.map((msg) => (
                    <div
                      key={msg.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {msg.direction === "inbound" ? (
                            <Badge className="bg-indigo-500/15 text-indigo-400 border-indigo-500/30 gap-1 text-[10px]">
                              <ArrowDownLeft className="h-3 w-3" />
                              Candidate Reply
                            </Badge>
                          ) : msg.stage === "mobile_app_echo" ? (
                            <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 gap-1 text-[10px]">
                              <ArrowUpRight className="h-3 w-3" />
                              Mobile App Echo
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="gap-1 text-[10px]">
                              <ArrowUpRight className="h-3 w-3" />
                              Outbound ({msg.delivery_state})
                            </Badge>
                          )}
                          <span className="text-xs font-medium text-foreground">
                            {msg.candidate_name || msg.candidate_phone || "Unknown Candidate"}
                          </span>
                          {msg.candidate_phone && (
                            <span className="text-[11px] font-mono text-muted-foreground">
                              {msg.candidate_phone}
                            </span>
                          )}
                          <span className="text-[11px] text-muted-foreground">
                            · {formatDateTime(msg.sent_at)}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                          {msg.message_body || `[${msg.message_type || msg.stage}]`}
                        </p>
                      </div>
                      {msg.candidate_id && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            onClick={() =>
                              setActiveChatCandidate({
                                candidateId: msg.candidate_id as string,
                                name: msg.candidate_name || "Candidate",
                                phone: msg.candidate_phone,
                              })
                            }
                          >
                            Reply Here
                          </Button>
                          <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
                            <Link href={`/candidates/${msg.candidate_id}`}>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {activeChatCandidate && (
              <div className="rounded-xl border border-border/60 bg-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      {activeChatCandidate.name}
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      {activeChatCandidate.phone || "WhatsApp Thread"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setActiveChatCandidate(null)}
                  >
                    Close
                  </Button>
                </div>
                <WhatsAppChatPanel
                  candidateId={activeChatCandidate.candidateId}
                  candidatePhone={activeChatCandidate.phone}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TEMPLATES */}
      {activeTab === "templates" && (
        <div className="space-y-4">
          {!integrations?.whatsapp.connected ? (
            <div className="rounded-xl border border-border/60 bg-card p-6 text-center text-xs text-muted-foreground space-y-2">
              <p>Connect your WhatsApp Business Account in Settings to manage Meta templates.</p>
              <Button asChild size="sm" variant="outline">
                <Link href="/settings">Go to Settings</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-card p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Search templates..."
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    className="h-8 w-56 rounded-md border border-border bg-background px-2.5 text-xs"
                  />
                  <Select value={templateStatusFilter} onValueChange={setTemplateStatusFilter}>
                    <SelectTrigger size="sm" className="w-36 rounded-lg text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All Statuses</SelectItem>
                      <SelectItem value="APPROVED">Approved</SelectItem>
                      <SelectItem value="PENDING">Pending</SelectItem>
                      <SelectItem value="REJECTED">Rejected</SelectItem>
                      <SelectItem value="MISSING">Missing</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs gap-1"
                    onClick={() => void handleSyncTemplates("GET")}
                    disabled={refreshingTemplates || syncingTemplates}
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshingTemplates ? "animate-spin" : ""}`}
                    />
                    <span>Refresh</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs gap-1"
                    onClick={() => void handleSyncTemplates("POST")}
                    disabled={syncingTemplates || refreshingTemplates}
                  >
                    {syncingTemplates ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    )}
                    <span>Sync Missing</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs gap-1"
                    onClick={() => {
                      resetTemplateForm();
                      setShowBuilder((v) => !v);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Template</span>
                  </Button>
                </div>
              </div>

              {showBuilder && (
                <form
                  onSubmit={handleSubmitTemplate}
                  className="rounded-xl border border-border/60 bg-card p-4 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-foreground">
                      {editingTemplateId
                        ? `Edit Meta Template (${customName})`
                        : "Create & Submit Custom Meta Template"}
                    </h2>
                    <span className="text-[11px] text-muted-foreground">
                      Variables: {"{{1}}"} first name, {"{{2}}"} role, {"{{3}}"} company, {"{{4}}"}{" "}
                      link/time
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="lg:col-span-2 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label
                            htmlFor="wa-dash-name"
                            className="block text-[11px] text-muted-foreground mb-1"
                          >
                            Template Name
                          </label>
                          <input
                            id="wa-dash-name"
                            type="text"
                            required
                            disabled={Boolean(editingTemplateId)}
                            pattern="[a-z0-9_]+"
                            value={customName}
                            onChange={(e) => setCustomName(e.target.value)}
                            className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs font-mono disabled:opacity-60"
                          />
                        </div>
                        <div>
                          <span className="block text-[11px] text-muted-foreground mb-1">
                            Category
                          </span>
                          <Select
                            value={customCategory}
                            onValueChange={(v) =>
                              setCustomCategory(v as "UTILITY" | "MARKETING" | "AUTHENTICATION")
                            }
                          >
                            <SelectTrigger size="sm" className="rounded-lg text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <TooltipProvider delayDuration={120}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <SelectItem value="UTILITY">UTILITY</SelectItem>
                                  </TooltipTrigger>
                                  <TooltipContent
                                    side="right"
                                    sideOffset={14}
                                    className="z-[70] max-w-xs bg-popover text-popover-foreground border border-border shadow-xl rounded-xl p-2.5 leading-relaxed"
                                  >
                                    Transactional updates tied to an active application, such as
                                    interview invites, slot reminders, or status changes. Lower Meta
                                    per-message rate than Marketing.
                                  </TooltipContent>
                                </Tooltip>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <SelectItem value="MARKETING">MARKETING</SelectItem>
                                  </TooltipTrigger>
                                  <TooltipContent
                                    side="right"
                                    sideOffset={14}
                                    className="z-[70] max-w-xs bg-popover text-popover-foreground border border-border shadow-xl rounded-xl p-2.5 leading-relaxed"
                                  >
                                    Promotional outreach, talent-pool re-engagement, or new-role
                                    announcements not tied to an active stage. Use when inviting
                                    past applicants to new jobs.
                                  </TooltipContent>
                                </Tooltip>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <SelectItem value="AUTHENTICATION">
                                      AUTHENTICATION (OTP)
                                    </SelectItem>
                                  </TooltipTrigger>
                                  <TooltipContent
                                    side="right"
                                    sideOffset={14}
                                    className="z-[70] max-w-xs bg-popover text-popover-foreground border border-border shadow-xl rounded-xl p-2.5 leading-relaxed"
                                  >
                                    One-time passcodes and verification codes using Meta&apos;s
                                    fixed security copy and a Copy Code button. Use for candidate
                                    login or phone verification.
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <span className="block text-[11px] text-muted-foreground mb-1">
                            Language
                          </span>
                          <Select
                            disabled={Boolean(editingTemplateId)}
                            value={customLanguage}
                            onValueChange={setCustomLanguage}
                          >
                            <SelectTrigger size="sm" className="rounded-lg text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {WHATSAPP_TEMPLATE_LANGUAGES.map((l) => (
                                <SelectItem key={l.code} value={l.code}>
                                  {l.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {!editingTemplateId && (
                        <div>
                          <span className="block text-[11px] text-muted-foreground mb-1">
                            Assign to Hiring Stage (optional)
                          </span>
                          <Select
                            value={customStage || "__none__"}
                            onValueChange={(v) => setCustomStage(v === "__none__" ? "" : v)}
                          >
                            <SelectTrigger size="sm" className="rounded-lg text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__none__">None (Standalone template)</SelectItem>
                              <SelectItem value="interview_invite">Interview Invite</SelectItem>
                              <SelectItem value="booking_reminder_day1">
                                Booking Reminder (Day 1)
                              </SelectItem>
                              <SelectItem value="booking_reminder_day3">
                                Booking Reminder (Day 3)
                              </SelectItem>
                              <SelectItem value="booking_final_notice">
                                Booking Final Notice
                              </SelectItem>
                              <SelectItem value="pre_interview_24h">
                                Pre-Interview (24h Reminder)
                              </SelectItem>
                              <SelectItem value="interview_link_today">
                                Interview Link Today
                              </SelectItem>
                              <SelectItem value="assignment_issued">Assignment Issued</SelectItem>
                              <SelectItem value="assignment_reminder_24h">
                                Assignment Reminder (24h)
                              </SelectItem>
                              <SelectItem value="ai_interview_invite">
                                AI Interview Invite
                              </SelectItem>
                              <SelectItem value="result_next_round">Result: Next Round</SelectItem>
                              <SelectItem value="result_not_selected">
                                Result: Not Selected
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      {customCategory === "AUTHENTICATION" ? (
                        <div className="rounded-md border border-border/50 bg-background/40 p-2.5 text-xs space-y-2">
                          <p className="text-muted-foreground">
                            Meta auto-generates verified OTP copy and a Copy Code button.
                          </p>
                          <div className="flex items-center gap-2">
                            <label htmlFor="wa-dash-otp-exp" className="text-muted-foreground">
                              Code expiration (minutes):
                            </label>
                            <input
                              id="wa-dash-otp-exp"
                              type="number"
                              min={1}
                              max={90}
                              value={authCodeExpiryMinutes}
                              onChange={(e) =>
                                setAuthCodeExpiryMinutes(Number(e.target.value) || 10)
                              }
                              className="w-20 h-7 rounded-md border border-border bg-background px-2 text-xs"
                            />
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <span className="block text-[11px] text-muted-foreground mb-1">
                                Header
                              </span>
                              <Select
                                value={customHeaderFormat}
                                onValueChange={(v) =>
                                  setCustomHeaderFormat(v as WhatsAppTemplateHeaderFormat)
                                }
                              >
                                <SelectTrigger size="sm" className="rounded-lg text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <TooltipProvider delayDuration={120}>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <SelectItem value="NONE">None</SelectItem>
                                      </TooltipTrigger>
                                      <TooltipContent
                                        side="right"
                                        sideOffset={14}
                                        className="z-[70] max-w-xs bg-popover text-popover-foreground border border-border shadow-xl rounded-xl p-2.5 leading-relaxed"
                                      >
                                        Standard text-only message with no top banner or media
                                        attachment. Best for fast, lightweight reminders and
                                        updates.
                                      </TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <SelectItem value="TEXT">Text</SelectItem>
                                      </TooltipTrigger>
                                      <TooltipContent
                                        side="right"
                                        sideOffset={14}
                                        className="z-[70] max-w-xs bg-popover text-popover-foreground border border-border shadow-xl rounded-xl p-2.5 leading-relaxed"
                                      >
                                        Bold title line (up to 60 characters) displayed above the
                                        message body. Use to highlight the company name or round
                                        title.
                                      </TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <SelectItem value="IMAGE">Image</SelectItem>
                                      </TooltipTrigger>
                                      <TooltipContent
                                        side="right"
                                        sideOffset={14}
                                        className="z-[70] max-w-xs bg-popover text-popover-foreground border border-border shadow-xl rounded-xl p-2.5 leading-relaxed"
                                      >
                                        Displays a PNG or JPEG banner above the message (requires a
                                        sample upload for Meta review). Use for branded welcome
                                        cards or event invites.
                                      </TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <SelectItem value="VIDEO">Video</SelectItem>
                                      </TooltipTrigger>
                                      <TooltipContent
                                        side="right"
                                        sideOffset={14}
                                        className="z-[70] max-w-xs bg-popover text-popover-foreground border border-border shadow-xl rounded-xl p-2.5 leading-relaxed"
                                      >
                                        Plays an MP4 video clip at the top of the message (requires
                                        a sample upload for Meta review). Use for short recruiter
                                        intros or AI interview guides.
                                      </TooltipContent>
                                    </Tooltip>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <SelectItem value="DOCUMENT">Document (PDF)</SelectItem>
                                      </TooltipTrigger>
                                      <TooltipContent
                                        side="right"
                                        sideOffset={14}
                                        className="z-[70] max-w-xs bg-popover text-popover-foreground border border-border shadow-xl rounded-xl p-2.5 leading-relaxed"
                                      >
                                        Attaches a downloadable PDF above the message (requires a
                                        sample upload for Meta review). Use for Job Descriptions,
                                        assignment briefs, or guides.
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                </SelectContent>
                              </Select>
                            </div>
                            {customHeaderFormat === "TEXT" && (
                              <>
                                <div>
                                  <label
                                    htmlFor="wa-dash-hdr-txt"
                                    className="block text-[11px] text-muted-foreground mb-1"
                                  >
                                    Header Text
                                  </label>
                                  <input
                                    id="wa-dash-hdr-txt"
                                    type="text"
                                    maxLength={60}
                                    value={customHeaderText}
                                    onChange={(e) => setCustomHeaderText(e.target.value)}
                                    className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                                  />
                                </div>
                                {extractTemplateVariableCount(customHeaderText) > 0 && (
                                  <div>
                                    <label
                                      htmlFor="wa-dash-hdr-ex"
                                      className="block text-[11px] text-muted-foreground mb-1"
                                    >
                                      Header Sample
                                    </label>
                                    <input
                                      id="wa-dash-hdr-ex"
                                      type="text"
                                      value={customHeaderExample}
                                      onChange={(e) => setCustomHeaderExample(e.target.value)}
                                      className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                                    />
                                  </div>
                                )}
                              </>
                            )}
                            {(customHeaderFormat === "IMAGE" ||
                              customHeaderFormat === "VIDEO" ||
                              customHeaderFormat === "DOCUMENT") && (
                              <div className="sm:col-span-2 flex items-end gap-2">
                                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs hover:bg-muted/50">
                                  {uploadingSampleMedia ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Upload className="h-3 w-3" />
                                  )}
                                  <span>{customHeaderFileName || "Upload sample file"}</span>
                                  <input
                                    type="file"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) void handleUploadSample(f);
                                    }}
                                  />
                                </label>
                                {customHeaderMediaHandle && (
                                  <Badge
                                    variant="outline"
                                    className="border-emerald-500/30 text-emerald-500 text-[10px]"
                                  >
                                    Uploaded
                                  </Badge>
                                )}
                              </div>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="wa-dash-body"
                              className="block text-[11px] text-muted-foreground mb-1"
                            >
                              Message Body
                            </label>
                            <textarea
                              id="wa-dash-body"
                              required
                              maxLength={1024}
                              rows={4}
                              value={customBody}
                              onChange={(e) => setCustomBody(e.target.value)}
                              className="w-full rounded-md border border-border bg-background p-2.5 text-xs"
                            />
                          </div>

                          {extractTemplateVariableCount(customBody) > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {Array.from(
                                { length: extractTemplateVariableCount(customBody) },
                                (_, i) => i + 1,
                              ).map((varNum) => (
                                <div key={`dash-var-${varNum}`}>
                                  <label
                                    htmlFor={`wa-dash-ex-${varNum}`}
                                    className="block text-[11px] text-muted-foreground mb-1"
                                  >
                                    Sample for {`{{${varNum}}}`}
                                  </label>
                                  <input
                                    id={`wa-dash-ex-${varNum}`}
                                    type="text"
                                    required
                                    value={customExamples[varNum - 1] || ""}
                                    onChange={(e) => {
                                      const next = [...customExamples];
                                      next[varNum - 1] = e.target.value;
                                      setCustomExamples(next);
                                    }}
                                    className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                          <div>
                            <label
                              htmlFor="wa-dash-footer"
                              className="block text-[11px] text-muted-foreground mb-1"
                            >
                              Footer (optional)
                            </label>
                            <input
                              id="wa-dash-footer"
                              type="text"
                              maxLength={60}
                              value={customFooter}
                              onChange={(e) => setCustomFooter(e.target.value)}
                              className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    {/* Live Preview */}
                    <div className="rounded-lg border border-border/50 bg-emerald-950/20 p-3 space-y-2">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        Live WhatsApp Preview
                      </div>
                      <div className="rounded-lg bg-card border border-border/60 p-3 text-xs space-y-1.5">
                        {customCategory !== "AUTHENTICATION" &&
                          customHeaderFormat === "TEXT" &&
                          customHeaderText && (
                            <div className="font-semibold">
                              {customHeaderText.replace("{{1}}", customHeaderExample || "{{1}}")}
                            </div>
                          )}
                        <div className="whitespace-pre-wrap leading-relaxed">
                          {customCategory === "AUTHENTICATION"
                            ? "123456 is your verification code."
                            : customBody.replace(/\{\{(\d+)\}\}/g, (_, n) => {
                                const idx = Number(n) - 1;
                                return customExamples[idx]?.trim() || `{{${n}}}`;
                              })}
                        </div>
                        {customFooter && (
                          <div className="text-[10px] text-muted-foreground">{customFooter}</div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        resetTemplateForm();
                        setShowBuilder(false);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={creatingTemplate}>
                      {creatingTemplate && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
                      {editingTemplateId ? "Save & Re-submit" : "Submit for Approval"}
                    </Button>
                  </div>
                </form>
              )}

              {/* Template Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredTemplates.map((tmpl) => (
                  <div
                    key={tmpl.name}
                    className="rounded-xl border border-border/60 bg-card p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-medium text-foreground truncate">
                          {tmpl.name}
                        </span>
                        {tmpl.is_custom && (
                          <Badge
                            variant="outline"
                            className="text-[10px] border-indigo-500/30 text-indigo-400"
                          >
                            Custom
                          </Badge>
                        )}
                        <Badge variant="outline" className="text-[10px] text-muted-foreground">
                          {tmpl.category || "UTILITY"} · {tmpl.language}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge
                          variant="outline"
                          className={
                            tmpl.status === "APPROVED"
                              ? "border-emerald-500/30 text-emerald-500 text-[10px]"
                              : tmpl.status === "PENDING"
                                ? "border-amber-500/30 text-amber-500 text-[10px]"
                                : "border-rose-500/30 text-rose-500 text-[10px]"
                          }
                        >
                          {tmpl.status}
                        </Badge>
                        {tmpl.meta_id && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => handleStartEditTemplate(tmpl)}
                          >
                            Edit
                          </Button>
                        )}
                        {tmpl.is_custom && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0 text-muted-foreground hover:text-rose-500"
                            disabled={deletingTemplateName === tmpl.name}
                            onClick={() => void handleDeleteTemplate(tmpl.name, tmpl.meta_id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                    {tmpl.rejected_reason && (
                      <p className="text-[11px] text-rose-400">{tmpl.rejected_reason}</p>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: NUMBER HEALTH & PROFILE */}
      {activeTab === "profile" && (
        <div className="space-y-4">
          {/* Coexistence (WhatsApp Business App + Cloud API) */}
          <div className="rounded-xl border border-border/60 bg-card p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  WhatsApp Business App Coexistence
                </h2>
                {coexistence?.enabled ? (
                  <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 text-[11px]">
                    Enabled ({coexistence.sync_status})
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[11px] text-muted-foreground">
                    Not Linked via Mobile App
                  </Badge>
                )}
              </div>
              {integrations?.whatsapp.connected && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={syncingCoexistence}
                    onClick={() => void handleTriggerCoexistenceSync("smb_app_state_sync")}
                  >
                    Sync Contacts
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={syncingCoexistence}
                    onClick={() => void handleTriggerCoexistenceSync("history")}
                  >
                    Sync Chat History
                  </Button>
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              When connected via <strong>Connect Mobile App (Coexistence)</strong> in Settings,
              messages sent from your WhatsApp Business mobile app mirror into ScalePods
              automatically, and contacts/chat history sync via Meta webhooks.
            </p>
            {coexistence?.enabled && (
              <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span>
                  Contacts synced:{" "}
                  <strong className="text-foreground">{coexistence.contacts_synced}</strong>
                </span>
                <span>
                  History messages imported:{" "}
                  <strong className="text-foreground">{coexistence.history_synced}</strong>
                </span>
                {typeof coexistence.history_progress === "number" && (
                  <span>
                    Progress:{" "}
                    <strong className="text-foreground">{coexistence.history_progress}%</strong>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border/60 bg-card p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                <h2 className="text-sm font-semibold text-foreground">
                  Number Health &amp; Business Profile
                </h2>
                {health?.quality_rating && (
                  <Badge
                    variant="outline"
                    className={
                      health.quality_rating === "GREEN"
                        ? "border-emerald-500/30 text-emerald-500 text-[11px]"
                        : "border-amber-500/30 text-amber-500 text-[11px]"
                    }
                  >
                    Quality: {health.quality_rating}
                  </Badge>
                )}
                {health?.messaging_limit_tier && (
                  <Badge variant="outline" className="text-[11px]">
                    Tier: {health.messaging_limit_tier}
                  </Badge>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1"
                onClick={() => void loadProfile()}
                disabled={loadingProfile}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingProfile ? "animate-spin" : ""}`} />
                <span>Refresh from Meta</span>
              </Button>
            </div>

            {alerts.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-400 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Latest Meta Alert: <strong>{alerts[0].field}</strong> ({alerts[0].event})
                </span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="dash-prof-about"
                  className="block text-[11px] text-muted-foreground mb-1"
                >
                  About (max 139 chars)
                </label>
                <input
                  id="dash-prof-about"
                  type="text"
                  maxLength={139}
                  value={profile.about || ""}
                  onChange={(e) => setProfile((p) => ({ ...p, about: e.target.value }))}
                  className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="dash-prof-email"
                  className="block text-[11px] text-muted-foreground mb-1"
                >
                  Contact Email
                </label>
                <input
                  id="dash-prof-email"
                  type="email"
                  value={profile.email || ""}
                  onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
                  className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="dash-prof-desc"
                  className="block text-[11px] text-muted-foreground mb-1"
                >
                  Business Description
                </label>
                <textarea
                  id="dash-prof-desc"
                  rows={3}
                  maxLength={512}
                  value={profile.description || ""}
                  onChange={(e) => setProfile((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-md border border-border bg-background p-2.5 text-xs"
                />
              </div>
              <div>
                <label
                  htmlFor="dash-prof-web"
                  className="block text-[11px] text-muted-foreground mb-1"
                >
                  Website URL
                </label>
                <input
                  id="dash-prof-web"
                  type="url"
                  value={profile.websites?.[0] || ""}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, websites: e.target.value ? [e.target.value] : [] }))
                  }
                  className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs"
                />
              </div>
              <div>
                <span className="block text-[11px] text-muted-foreground mb-1">
                  Industry Vertical
                </span>
                <Select
                  value={profile.vertical || "PROF_SERVICES"}
                  onValueChange={(v) => setProfile((p) => ({ ...p, vertical: v }))}
                >
                  <SelectTrigger size="sm" className="rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {WHATSAPP_BUSINESS_VERTICALS.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" size="sm" disabled={savingProfile}>
                  {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
                  Save Business Profile
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 4: WHATSAPP FLOWS */}
      {activeTab === "flows" && (
        <div className="rounded-xl border border-border/60 bg-card p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Workflow className="h-4 w-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-foreground">
                WhatsApp Flows (In-App Candidate Forms)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1"
                disabled={creatingFlow !== null}
                onClick={() => void handleCreatePresetFlow("screening")}
              >
                {creatingFlow === "screening" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Create Screening Flow</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1"
                disabled={creatingFlow !== null}
                onClick={() => void handleCreatePresetFlow("slot_picker")}
              >
                {creatingFlow === "slot_picker" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Create Slot Picker Flow</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 text-xs gap-1"
                onClick={() => void loadFlows()}
                disabled={loadingFlows}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingFlows ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </Button>
            </div>
          </div>

          {flows.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">
              No WhatsApp Flows found on this WABA yet. Use the buttons above to publish a prebuilt
              HR Flow.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {flows.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFlow(f)}
                  className="text-left rounded-lg border border-border/60 bg-background/50 p-3 flex items-center justify-between gap-2 hover:border-indigo-500/50 hover:bg-background/80 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-foreground truncate">{f.name}</div>
                    <div className="text-[11px] font-mono text-muted-foreground">ID: {f.id}</div>
                    {f.validation_errors && f.validation_errors.length > 0 && (
                      <div className="text-[10px] text-amber-400 mt-0.5">
                        {f.validation_errors.length} validation error(s) — click to inspect
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${flowStatusBadgeClass(f.status)}`}
                    >
                      {f.status}
                    </Badge>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <WhatsAppFlowDetailModal
        flow={selectedFlow}
        open={selectedFlow !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedFlow(null);
        }}
        authHeaders={authHeaders}
        onUpdated={() => void loadFlows()}
      />
    </div>
  );
}
