"use client";

import { canUseCustomIntegration, type Tier } from "@scalepods/core";
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ExternalLink,
  FileText,
  HelpCircle,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  Radio,
  RefreshCw,
  Trash2,
  Unlink,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DialnexaTelephonySettings } from "@/components/settings/DialnexaTelephonySettings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { VoiceSetupGuideButton } from "@/components/voice/guide/voice-guide";
import type { AccountChannelIntegrationsSummary } from "@/lib/channel-integrations";
import { useGuideStep } from "@/lib/voice/setup/bus";
import { getMetaBillingHubUrl } from "@/lib/whatsapp-payment";
import {
  DEFAULT_WHATSAPP_AGENT_SETTINGS,
  type WhatsAppAgentSettings,
  type WhatsAppAgentTone,
} from "@/lib/whatsapp-reply-agent";
import { extractTemplateVariableCount } from "@/lib/whatsapp-templates";

declare global {
  interface Window {
    fbAsyncInit?: () => void;
    FB?: {
      init: (options: Record<string, unknown>) => void;
      login: (
        callback: (response: {
          authResponse?: { code?: string; accessToken?: string };
          status?: string;
        }) => void,
        options: Record<string, unknown>,
      ) => void;
    };
  }
}

export function ChannelIntegrationsManager({
  accountId: _accountId,
  accessToken,
  tier = "free",
}: {
  accountId?: string;
  accessToken?: string;
  tier?: Tier;
}) {
  const canConnectEmail = canUseCustomIntegration(tier, "email");
  const canConnectWhatsApp = canUseCustomIntegration(tier, "whatsapp");
  const canConnectVoice = canUseCustomIntegration(tier, "voice");
  const [loading, setLoading] = useState(true);
  const [connectingEmail, setConnectingEmail] = useState(false);
  const [disconnectingEmail, setDisconnectingEmail] = useState(false);
  const [connectingWhatsApp, setConnectingWhatsApp] = useState(false);
  const [disconnectingWhatsApp, setDisconnectingWhatsApp] = useState(false);
  const [syncingTemplates, setSyncingTemplates] = useState(false);
  const [refreshingTemplates, setRefreshingTemplates] = useState(false);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [showPaymentDetails, setShowPaymentDetails] = useState(false);
  const [showTemplateList, setShowTemplateList] = useState(false);
  const [showCreateTemplate, setShowCreateTemplate] = useState(false);
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState<"UTILITY" | "MARKETING">("UTILITY");
  const [customLanguage, setCustomLanguage] = useState("en");
  const [customStage, setCustomStage] = useState("");
  const [customBody, setCustomBody] = useState(
    "Hi {{1}}, we have an update regarding the {{2}} role at {{3}}. Please check here: {{4}}. Thank you.",
  );
  const [customExamples, setCustomExamples] = useState<string[]>([
    "Aarav",
    "Senior Backend Engineer",
    "Acme Corp",
    "https://scalepods.tech/book/123",
  ]);
  const [showVoiceSetup, setShowVoiceSetup] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<{
    connected: boolean;
    numbersCount: number;
    agentsCount?: number;
  }>({ connected: false, numbersCount: 0 });
  const voiceSectionRef = useRef<HTMLDivElement | null>(null);
  const guideStep = useGuideStep();

  useEffect(() => {
    if (!canConnectVoice) return;
    if (guideStep === "setup-1" || guideStep === "setup-2" || guideStep === "setup-3") {
      setShowVoiceSetup(true);
      setTimeout(() => {
        voiceSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    }
  }, [guideStep, canConnectVoice]);

  useEffect(() => {
    if (!canConnectVoice || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("section") === "voice-agents" || window.location.hash === "#voice-agents") {
      setShowVoiceSetup(true);
      setTimeout(() => {
        voiceSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 200);
    }
  }, [canConnectVoice]);
  const [metaConfig, setMetaConfig] = useState<{
    app_id?: string;
    config_id?: string;
    graph_version?: string;
  } | null>(null);
  const [fbSdkReady, setFbSdkReady] = useState(false);
  const waSessionInfoRef = useRef<{
    waba_id?: string;
    phone_number_id?: string;
    business_id?: string;
  }>({});

  const [integrations, setIntegrations] = useState<AccountChannelIntegrationsSummary>({
    email: { connected: false },
    whatsapp: { connected: false },
    whatsapp_agent: { ...DEFAULT_WHATSAPP_AGENT_SETTINGS },
    fallbacks: {
      email: "info@scalepods.tech",
      whatsapp: "+91 77385 58481",
      voice: "+91 22 6423 3051",
    },
  });
  const [waAgentSettings, setWaAgentSettings] = useState<WhatsAppAgentSettings>({
    ...DEFAULT_WHATSAPP_AGENT_SETTINGS,
  });
  const [savingWaAgent, setSavingWaAgent] = useState(false);
  const [showWaAgentConfig, setShowWaAgentConfig] = useState(false);
  const [knowledgeDocs, setKnowledgeDocs] = useState<
    Array<{
      id: string;
      filename: string;
      chunk_count: number;
      created_at: string;
    }>
  >([]);
  const [uploadingKnowledgeDoc, setUploadingKnowledgeDoc] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const [res, voiceRes, docsRes] = await Promise.all([
        fetch("/api/integrations/status", { headers }),
        fetch("/api/telephony/status", { headers }).catch(() => null),
        fetch("/api/integrations/whatsapp/knowledge", { headers }).catch(() => null),
      ]);
      if (res.ok) {
        const data = await res.json();
        setIntegrations(data);
        if (data.whatsapp_agent) {
          setWaAgentSettings(data.whatsapp_agent);
        }
      }
      if (docsRes?.ok) {
        const kData = await docsRes.json();
        if (Array.isArray(kData.docs)) {
          setKnowledgeDocs(kData.docs);
        }
      }
      if (voiceRes?.ok) {
        const vData = await voiceRes.json();
        setVoiceStatus({
          connected: Boolean(vData.connected),
          numbersCount: Array.isArray(vData.phone_numbers) ? vData.phone_numbers.length : 0,
        });
      }
    } catch (err) {
      console.warn("[ChannelIntegrations] Failed to load status:", err);
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  const saveWaAgentSettings = useCallback(
    async (patch: Partial<WhatsAppAgentSettings>, successMsg?: string) => {
      const previous = waAgentSettings;
      const optimistic = { ...waAgentSettings, ...patch };
      setWaAgentSettings(optimistic);
      setSavingWaAgent(true);
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        const res = await fetch("/api/integrations/whatsapp/agent-settings", {
          method: "PATCH",
          headers,
          body: JSON.stringify(patch),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Failed to save WhatsApp Reply Agent settings.");
        }
        const data = await res.json();
        if (data.settings) {
          setWaAgentSettings(data.settings);
        }
        toast.success(successMsg || "WhatsApp Reply Agent settings saved.");
      } catch (err) {
        setWaAgentSettings(previous);
        toast.error(err instanceof Error ? err.message : "Failed to save settings.");
      } finally {
        setSavingWaAgent(false);
      }
    },
    [accessToken, waAgentSettings],
  );

  const handleUploadKnowledgeDoc = useCallback(
    async (file: File) => {
      setUploadingKnowledgeDoc(true);
      try {
        const headers: Record<string, string> = {};
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/integrations/whatsapp/knowledge", {
          method: "POST",
          headers,
          body: fd,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to upload knowledge document.");
        }
        if (data.doc) {
          setKnowledgeDocs((prev) => [data.doc, ...prev]);
        }
        toast.success(`Indexed "${file.name}" (${data.doc?.chunk_count || 0} chunks).`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to upload knowledge document.");
      } finally {
        setUploadingKnowledgeDoc(false);
      }
    },
    [accessToken],
  );

  const handleDeleteKnowledgeDoc = useCallback(
    async (docId: string) => {
      try {
        const headers: Record<string, string> = {};
        if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
        const res = await fetch(
          `/api/integrations/whatsapp/knowledge?id=${encodeURIComponent(docId)}`,
          {
            method: "DELETE",
            headers,
          },
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Failed to delete document.");
        }
        setKnowledgeDocs((prev) => prev.filter((d) => d.id !== docId));
        toast.success("Knowledge document removed.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to remove document.");
      }
    },
    [accessToken],
  );

  // Load Meta App Config & Facebook JS SDK
  useEffect(() => {
    if (!canConnectWhatsApp) return;
    async function fetchMetaConfig() {
      try {
        const res = await fetch("/api/integrations/whatsapp/config");
        if (res.ok) {
          const data = await res.json();
          setMetaConfig(data);
        }
      } catch {}
    }
    void fetchMetaConfig();
  }, [canConnectWhatsApp]);

  useEffect(() => {
    if (!metaConfig?.app_id || typeof window === "undefined") return;

    const initSdk = () => {
      if (!window.FB) return;
      window.FB.init({
        appId: metaConfig.app_id,
        autoLogAppEvents: true,
        xfbml: true,
        version: metaConfig.graph_version || "v27.0",
      });
      setFbSdkReady(true);
    };

    if (window.FB) {
      initSdk();
      return;
    }

    window.fbAsyncInit = initSdk;

    if (!document.getElementById("facebook-jssdk")) {
      const script = document.createElement("script");
      script.id = "facebook-jssdk";
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      document.body.appendChild(script);
    }
  }, [metaConfig?.app_id, metaConfig?.graph_version]);

  const didLoadRef = useRef(false);

  useEffect(() => {
    if (didLoadRef.current) return;
    didLoadRef.current = true;
    void loadStatus();
  }, [loadStatus]);

  const finalizeWhatsAppSignup = useCallback(
    async (code: string) => {
      try {
        // Allow postMessage session info a brief moment to settle if FB.login callback fired first
        if (!waSessionInfoRef.current.waba_id && !waSessionInfoRef.current.phone_number_id) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }

        const { waba_id, phone_number_id, business_id } = waSessionInfoRef.current;
        const res = await fetch("/api/integrations/whatsapp/embedded-signup", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({ code, waba_id, phone_number_id, business_id }),
        });

        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          const summary = data.templates_summary;
          if (summary && typeof summary.total === "number") {
            toast.success(
              `WhatsApp connected! Templates synced (${summary.approved}/${summary.total} approved, ${summary.pending} pending).`,
            );
          } else {
            toast.success("WhatsApp Business Account connected successfully!");
          }
          waSessionInfoRef.current = {};
          void loadStatus();
        } else {
          const err = await res.json().catch(() => ({}));
          toast.error(err.error || "Failed to finalize WhatsApp connection.");
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to finalize WhatsApp connection.");
      } finally {
        setConnectingWhatsApp(false);
      }
    },
    [accessToken, loadStatus],
  );

  // Listen for Meta Embedded Signup Session Info v3 postMessage events
  useEffect(() => {
    const handleMetaMessage = (event: MessageEvent) => {
      try {
        const originUrl = new URL(event.origin);
        const host = originUrl.hostname.toLowerCase();
        if (
          host !== "www.facebook.com" &&
          host !== "web.facebook.com" &&
          host !== "business.facebook.com" &&
          !host.endsWith(".facebook.com")
        ) {
          return;
        }
      } catch {
        return;
      }

      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (data?.type !== "WA_EMBEDDED_SIGNUP") return;

        if (
          data.event === "FINISH" ||
          data.event === "FINISH_ONLY_WABA" ||
          data.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING"
        ) {
          waSessionInfoRef.current = {
            waba_id: data.data?.waba_id || waSessionInfoRef.current.waba_id,
            phone_number_id: data.data?.phone_number_id || waSessionInfoRef.current.phone_number_id,
            business_id: data.data?.business_id || waSessionInfoRef.current.business_id,
          };
        } else if (data.data?.waba_id || data.data?.phone_number_id || data.data?.business_id) {
          waSessionInfoRef.current = {
            waba_id: data.data?.waba_id || waSessionInfoRef.current.waba_id,
            phone_number_id: data.data?.phone_number_id || waSessionInfoRef.current.phone_number_id,
            business_id: data.data?.business_id || waSessionInfoRef.current.business_id,
          };
        } else if (data.event === "CANCEL") {
          setConnectingWhatsApp(false);
        } else if (data.event === "ERROR") {
          toast.error(data.data?.error_message || "WhatsApp signup encountered an error.");
          setConnectingWhatsApp(false);
        }
      } catch {}
    };

    window.addEventListener("message", handleMetaMessage);
    return () => window.removeEventListener("message", handleMetaMessage);
  }, []);

  // 1. Connect Email via Google OAuth2
  const handleConnectEmail = async () => {
    setConnectingEmail(true);
    try {
      const res = await fetch("/api/integrations/email/authorize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      });

      const data = await res.json();
      if (!res.ok || !data.authorization_url) {
        throw new Error(data.error || "Failed to initiate Google authorization.");
      }

      // Redirect recruiter to Google's OAuth consent screen
      window.location.assign(data.authorization_url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to connect email.");
      setConnectingEmail(false);
    }
  };

  // 2. Disconnect Email
  const handleDisconnectEmail = async () => {
    setDisconnectingEmail(true);
    try {
      const res = await fetch("/api/integrations/email", {
        method: "DELETE",
        headers: {
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to disconnect email.");
      }

      toast.success(
        "Email disconnected. Outgoing emails now fall back to ScalePods (info@scalepods.tech with your Reply-To).",
      );
      void loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not disconnect email.");
    } finally {
      setDisconnectingEmail(false);
    }
  };

  // 3. Connect WhatsApp via Meta Embedded Signup v4 (Facebook JS SDK)
  const handleConnectWhatsApp = () => {
    const appId = metaConfig?.app_id;
    const configId = metaConfig?.config_id;

    if (!appId || !configId) {
      toast.info(
        "Meta Embedded Signup is not configured in environment. Please set META_APP_ID and META_CONFIG_ID.",
      );
      return;
    }

    if (!fbSdkReady || !window.FB) {
      toast.info("Meta SDK is still loading. Please try again in a moment.");
      return;
    }

    setConnectingWhatsApp(true);
    waSessionInfoRef.current = {};

    window.FB.login(
      (response) => {
        const code = response?.authResponse?.code;
        if (!code) {
          setConnectingWhatsApp(false);
          return;
        }
        void finalizeWhatsAppSignup(code);
      },
      {
        config_id: configId,
        response_type: "code",
        override_default_response_type: true,
        extras: {
          version: "v4",
          setup: {},
        },
      },
    );
  };

  // 4. Disconnect WhatsApp
  const handleDisconnectWhatsApp = async () => {
    setDisconnectingWhatsApp(true);
    try {
      const res = await fetch("/api/integrations/whatsapp", {
        method: "DELETE",
        headers: {
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to disconnect WhatsApp.");
      }

      toast.success(
        "WhatsApp disconnected. Future candidate messages will send via ScalePods fallback.",
      );
      void loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not disconnect WhatsApp.");
    } finally {
      setDisconnectingWhatsApp(false);
    }
  };

  const handleWhatsAppTemplateSync = async (method: "GET" | "POST") => {
    const isProvision = method === "POST";
    if (isProvision) setSyncingTemplates(true);
    else setRefreshingTemplates(true);

    try {
      const res = await fetch("/api/integrations/whatsapp/templates", {
        method,
        headers: {
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to sync WhatsApp templates.");
      }

      if (isProvision) {
        toast.success(
          data.created_count > 0
            ? `Submitted ${data.created_count} template(s) to Meta (${data.summary?.approved ?? 0}/${data.summary?.total ?? 12} approved).`
            : `Templates up to date (${data.summary?.approved ?? 0}/${data.summary?.total ?? 12} approved).`,
        );
      } else {
        toast.success(
          `Template statuses refreshed (${data.summary?.approved ?? 0}/${data.summary?.total ?? 12} approved).`,
        );
      }

      setIntegrations((prev) => ({
        ...prev,
        whatsapp: {
          ...prev.whatsapp,
          templates_synced_at: data.synced_at,
          templates_summary: data.summary,
          templates: data.templates,
        },
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to sync WhatsApp templates.");
    } finally {
      if (isProvision) setSyncingTemplates(false);
      else setRefreshingTemplates(false);
    }
  };

  const handleVerifyWhatsAppPayment = async () => {
    setVerifyingPayment(true);
    try {
      const res = await fetch("/api/integrations/whatsapp/payment", {
        method: "GET",
        headers: {
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to verify WhatsApp payment setup.");
      }

      if (data.payment) {
        setIntegrations((prev) => ({
          ...prev,
          whatsapp: {
            ...prev.whatsapp,
            payment: data.payment,
          },
        }));
      }

      if (data.payment?.has_payment_method) {
        toast.success("WhatsApp payment method verified on your WABA!");
      } else {
        toast.info(
          "WABA verified, but Meta didn't return a billing activity event. If you've already added a card in Meta Billing Hub, click Confirm Payment Added.",
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to verify WhatsApp payment setup.");
    } finally {
      setVerifyingPayment(false);
    }
  };

  const handleConfirmWhatsAppPayment = async () => {
    setVerifyingPayment(true);
    try {
      const res = await fetch("/api/integrations/whatsapp/payment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ confirmed: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to confirm WhatsApp payment setup.");
      }

      if (data.payment) {
        setIntegrations((prev) => ({
          ...prev,
          whatsapp: {
            ...prev.whatsapp,
            payment: data.payment,
          },
        }));
      }

      toast.success("WhatsApp payment setup confirmed!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to confirm WhatsApp payment setup.");
    } finally {
      setVerifyingPayment(false);
    }
  };

  const handleCreateCustomTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingTemplate(true);
    try {
      const varCount = extractTemplateVariableCount(customBody);
      const res = await fetch("/api/integrations/whatsapp/templates", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          action: "create",
          name: customName.trim().toLowerCase(),
          category: customCategory,
          language: customLanguage.trim() || "en",
          ...(customStage ? { stage: customStage } : {}),
          bodyText: customBody,
          exampleValues: customExamples.slice(0, varCount),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit custom template.");
      }

      toast.success(`Template "${data.template?.name}" submitted to Meta for approval!`);
      setCustomName("");
      setCustomStage("");
      setShowCreateTemplate(false);
      setShowTemplateList(true);
      setIntegrations((prev) => ({
        ...prev,
        whatsapp: {
          ...prev.whatsapp,
          templates_synced_at: data.synced_at,
          templates_summary: data.summary,
          templates: data.templates,
        },
      }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit custom template.");
    } finally {
      setCreatingTemplate(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground p-4">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading channel sending identities...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ── 1. EMAIL CHANNEL (OAuth2 + ScalePods Fallback) ── */}
      <div className="rounded-xl border border-border/60 bg-card p-4 transition-all">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-500 border border-sky-500/20">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-semibold text-foreground">Email Sending Channel</h4>
                {integrations.email.connected ? (
                  <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 gap-1 text-[11px] font-medium">
                    <CheckCircle2 className="h-3 w-3" />
                    Connected via Google
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground gap-1 text-[11px]">
                    <Radio className="h-2.5 w-2.5 text-amber-500 animate-pulse" />
                    ScalePods Fallback
                  </Badge>
                )}
                {!canConnectEmail && (
                  <Badge variant="secondary" className="gap-1 text-[11px]">
                    <Lock className="h-2.5 w-2.5" />
                    Basic+ Plan
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                {integrations.email.connected && canConnectEmail ? (
                  <>
                    Sending all candidate invites, reminders, and offer letters directly from{" "}
                    <strong className="text-foreground">{integrations.email.sender_email}</strong>.
                    Candidate replies will arrive directly in your personal inbox.
                  </>
                ) : (
                  <>
                    Currently sending via{" "}
                    <strong className="text-foreground">{integrations.fallbacks.email}</strong> with
                    your account email set as the <code>Reply-To</code> header.{" "}
                    {canConnectEmail
                      ? "Connect your Google account to send directly from your personal or work email."
                      : "Upgrade to the Basic plan or higher to connect your own Google email."}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            {integrations.email.connected ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs text-rose-500 border-rose-500/20 hover:bg-rose-500/10 hover:text-rose-600"
                onClick={handleDisconnectEmail}
                disabled={disconnectingEmail}
              >
                {disconnectingEmail ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Unlink className="h-3.5 w-3.5" />
                )}
                <span>Disconnect</span>
              </Button>
            ) : !canConnectEmail ? (
              <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
                <Link href="/billing?upgrade=basic">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Upgrade to Basic</span>
                </Link>
              </Button>
            ) : (
              <Button
                size="sm"
                className="h-8 gap-1.5 text-xs bg-primary hover:bg-primary/90 text-white shadow-xs"
                onClick={handleConnectEmail}
                disabled={connectingEmail}
              >
                {connectingEmail ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ExternalLink className="h-3.5 w-3.5" />
                )}
                <span>Connect Google Email</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* ── 2. WHATSAPP CHANNEL (Meta Embedded Signup + ScalePods Fallback) ── */}
      <div className="rounded-xl border border-border/60 bg-card p-4 transition-all">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              <MessageSquare className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-semibold text-foreground">WhatsApp Business Channel</h4>
                {integrations.whatsapp.connected ? (
                  <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 gap-1 text-[11px] font-medium">
                    <CheckCircle2 className="h-3 w-3" />
                    Verified Business Number
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground gap-1 text-[11px]">
                    <Radio className="h-2.5 w-2.5 text-amber-500 animate-pulse" />
                    ScalePods Fallback
                  </Badge>
                )}
                {!canConnectWhatsApp && (
                  <Badge variant="secondary" className="gap-1 text-[11px]">
                    <Lock className="h-2.5 w-2.5" />
                    Growth+ Plan
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                {integrations.whatsapp.connected && canConnectWhatsApp ? (
                  <>
                    Sending official candidate outreach, reminders, and links from your company
                    number{" "}
                    <strong className="text-foreground">
                      {integrations.whatsapp.phone_number}
                    </strong>{" "}
                    (WABA ID: {integrations.whatsapp.waba_id}).
                  </>
                ) : (
                  <>
                    Currently sending automated notifications through the ScalePods managed line (
                    <strong className="text-foreground">{integrations.fallbacks.whatsapp}</strong>
                    ).{" "}
                    {canConnectWhatsApp
                      ? "Connect your WhatsApp Business number via Meta Embedded Signup to use your company line."
                      : "Upgrade to Growth or Enterprise to connect your own WhatsApp Business number."}
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
              <Link href="/guide/whatsapp-setup" target="_blank" rel="noopener noreferrer">
                <HelpCircle className="h-3.5 w-3.5" />
                <span>Setup Guide</span>
              </Link>
            </Button>
            {integrations.whatsapp.connected ? (
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs text-rose-500 border-rose-500/20 hover:bg-rose-500/10 hover:text-rose-600"
                onClick={handleDisconnectWhatsApp}
                disabled={disconnectingWhatsApp}
              >
                {disconnectingWhatsApp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Unlink className="h-3.5 w-3.5" />
                )}
                <span>Disconnect</span>
              </Button>
            ) : !canConnectWhatsApp ? (
              <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
                <Link href="/billing?upgrade=growth">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Upgrade to Growth</span>
                </Link>
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-xs border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 shadow-xs"
                onClick={handleConnectWhatsApp}
                disabled={connectingWhatsApp}
              >
                {connectingWhatsApp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ExternalLink className="h-3.5 w-3.5" />
                )}
                <span>Connect WhatsApp Business</span>
              </Button>
            )}
          </div>
        </div>

        {integrations.whatsapp.connected && canConnectWhatsApp && (
          <div className="mt-3 pt-3 border-t border-border/50 space-y-3">
            {/* WABA Payment & Billing Setup */}
            <div className="rounded-lg border border-border/50 bg-background/40 p-2.5 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <CreditCard className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="font-medium text-foreground">WABA Payment &amp; Billing:</span>
                  {integrations.whatsapp.payment?.has_payment_method ? (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-[11px]"
                    >
                      Payment Method Active
                    </Badge>
                  ) : integrations.whatsapp.payment ? (
                    <Badge
                      variant="outline"
                      className="border-amber-500/30 bg-amber-500/10 text-amber-500 text-[11px]"
                    >
                      No Payment Method
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground text-[11px]">
                      Not Verified
                    </Badge>
                  )}
                  {integrations.whatsapp.payment?.primary_funding_id && (
                    <span className="text-[11px] font-mono text-muted-foreground">
                      Funding ID: {integrations.whatsapp.payment.primary_funding_id}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-xs gap-1">
                    <a
                      href={getMetaBillingHubUrl({
                        businessId:
                          integrations.whatsapp.business_id ||
                          integrations.whatsapp.payment?.business_id,
                        wabaId: integrations.whatsapp.waba_id,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>
                        {integrations.whatsapp.payment?.has_payment_method
                          ? "Meta Billing Hub"
                          : "Add Payment Method"}
                      </span>
                    </a>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                    onClick={handleVerifyWhatsAppPayment}
                    disabled={verifyingPayment}
                  >
                    <RefreshCw className={`h-3 w-3 ${verifyingPayment ? "animate-spin" : ""}`} />
                    <span>Verify Setup</span>
                  </Button>
                  {!integrations.whatsapp.payment?.has_payment_method && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 text-xs gap-1 border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10 hover:text-emerald-400"
                      onClick={handleConfirmWhatsAppPayment}
                      disabled={verifyingPayment}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Confirm Payment Added</span>
                    </Button>
                  )}
                  {integrations.whatsapp.payment &&
                    (integrations.whatsapp.payment.waba_name ||
                      integrations.whatsapp.payment.account_review_status ||
                      integrations.whatsapp.payment.business_verification_status ||
                      integrations.whatsapp.payment.billing_activity_event ||
                      integrations.whatsapp.payment.verification_method ||
                      integrations.whatsapp.payment.primary_funding_id ||
                      integrations.whatsapp.payment.payment_configuration ||
                      integrations.whatsapp.payment.payment_configurations.length > 0) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs gap-1 text-muted-foreground"
                        onClick={() => setShowPaymentDetails((v) => !v)}
                      >
                        <span>{showPaymentDetails ? "Hide" : "Details"}</span>
                        {showPaymentDetails ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </Button>
                    )}
                </div>
              </div>

              {!integrations.whatsapp.payment?.has_payment_method && (
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Select your business and WhatsApp Account (WABA ID:{" "}
                  <span className="font-mono text-foreground">{integrations.whatsapp.waba_id}</span>
                  ) in Meta Billing Hub to add a payment method manually, then click{" "}
                  <strong className="text-foreground">Verify Setup</strong> or{" "}
                  <strong className="text-foreground">Confirm Payment Added</strong>.
                </p>
              )}

              {showPaymentDetails && integrations.whatsapp.payment && (
                <div className="rounded-md border border-border/50 bg-background/60 p-2 text-[11px] space-y-1.5">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                    {integrations.whatsapp.payment.waba_name && (
                      <span>
                        WABA Name:{" "}
                        <strong className="text-foreground">
                          {integrations.whatsapp.payment.waba_name}
                        </strong>
                      </span>
                    )}
                    {integrations.whatsapp.payment.account_review_status && (
                      <span>
                        Account Review:{" "}
                        <strong className="text-foreground">
                          {integrations.whatsapp.payment.account_review_status}
                        </strong>
                      </span>
                    )}
                    {integrations.whatsapp.payment.business_verification_status && (
                      <span>
                        Business Verification:{" "}
                        <strong className="text-foreground">
                          {integrations.whatsapp.payment.business_verification_status}
                        </strong>
                      </span>
                    )}
                    {integrations.whatsapp.payment.billing_activity_event && (
                      <span>
                        Billing Event:{" "}
                        <code className="text-foreground">
                          {integrations.whatsapp.payment.billing_activity_event}
                        </code>
                      </span>
                    )}
                    {integrations.whatsapp.payment.verification_method && (
                      <span>
                        Verified Via:{" "}
                        <strong className="text-foreground">
                          {integrations.whatsapp.payment.verification_method === "meta_activities"
                            ? "Meta Billing Activity"
                            : "Manual Confirmation"}
                        </strong>
                      </span>
                    )}
                    {integrations.whatsapp.payment.primary_funding_id && (
                      <span>
                        Primary Funding ID:{" "}
                        <code className="text-foreground">
                          {integrations.whatsapp.payment.primary_funding_id}
                        </code>
                      </span>
                    )}
                  </div>
                  {integrations.whatsapp.payment.payment_configuration && (
                    <div className="text-muted-foreground">
                      Payment Configuration:{" "}
                      <code className="text-foreground">
                        {typeof integrations.whatsapp.payment.payment_configuration === "string"
                          ? integrations.whatsapp.payment.payment_configuration
                          : JSON.stringify(integrations.whatsapp.payment.payment_configuration)}
                      </code>
                    </div>
                  )}
                  {integrations.whatsapp.payment.payment_configurations.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {integrations.whatsapp.payment.payment_configurations.map((cfg) => (
                        <div
                          key={
                            cfg.configuration_name ||
                            cfg.provider_mid ||
                            cfg.provider_name ||
                            JSON.stringify(cfg)
                          }
                          className="rounded border border-border/40 bg-background/70 px-2 py-1 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-foreground truncate">
                              {cfg.configuration_name || cfg.provider_name || "Payment Config"}
                            </div>
                            {cfg.provider_mid && (
                              <div className="text-[10px] font-mono text-muted-foreground truncate">
                                MID: {cfg.provider_mid}
                              </div>
                            )}
                          </div>
                          {cfg.status && (
                            <Badge variant="outline" className="text-[10px] shrink-0">
                              {cfg.status}
                            </Badge>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-foreground">Meta Message Templates:</span>
                {integrations.whatsapp.templates_summary ? (
                  <>
                    <Badge
                      variant="outline"
                      className={
                        integrations.whatsapp.templates_summary.approved ===
                        integrations.whatsapp.templates_summary.total
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-[11px]"
                          : integrations.whatsapp.templates_summary.rejected > 0
                            ? "border-rose-500/30 bg-rose-500/10 text-rose-500 text-[11px]"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-500 text-[11px]"
                      }
                    >
                      {integrations.whatsapp.templates_summary.approved}/
                      {integrations.whatsapp.templates_summary.total} Approved
                    </Badge>
                    {integrations.whatsapp.templates_summary.pending > 0 && (
                      <span className="text-muted-foreground">
                        {integrations.whatsapp.templates_summary.pending} pending Meta review
                      </span>
                    )}
                    {integrations.whatsapp.templates_summary.missing > 0 && (
                      <span className="text-amber-500">
                        {integrations.whatsapp.templates_summary.missing} missing
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-muted-foreground">Not synced yet</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                  onClick={() => handleWhatsAppTemplateSync("GET")}
                  disabled={refreshingTemplates || syncingTemplates}
                >
                  <RefreshCw className={`h-3 w-3 ${refreshingTemplates ? "animate-spin" : ""}`} />
                  <span>Refresh</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs gap-1"
                  onClick={() => handleWhatsAppTemplateSync("POST")}
                  disabled={syncingTemplates || refreshingTemplates}
                >
                  {syncingTemplates ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                  )}
                  <span>Sync Templates</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs gap-1"
                  onClick={() => setShowCreateTemplate((v) => !v)}
                >
                  <Plus className="h-3 w-3" />
                  <span>New Template</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs gap-1 text-muted-foreground"
                  onClick={() => setShowTemplateList((v) => !v)}
                >
                  <span>{showTemplateList ? "Hide" : "Details"}</span>
                  {showTemplateList ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </Button>
              </div>
            </div>

            {showCreateTemplate && (
              <form
                onSubmit={handleCreateCustomTemplate}
                className="rounded-lg border border-border/60 bg-background/60 p-3 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-semibold text-foreground">
                    Create & Submit Custom Meta Template
                  </h5>
                  <span className="text-[11px] text-muted-foreground">
                    Variables: {"{{1}}"} first name, {"{{2}}"} role, {"{{3}}"} company, {"{{4}}"}{" "}
                    link/time
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label
                      htmlFor="wa-custom-name"
                      className="block text-[11px] text-muted-foreground mb-1"
                    >
                      Template Name (lowercase_underscores)
                    </label>
                    <input
                      id="wa-custom-name"
                      type="text"
                      required
                      pattern="[a-z0-9_]+"
                      placeholder="e.g. custom_invite_v1"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs font-mono text-foreground"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="wa-custom-category"
                      className="block text-[11px] text-muted-foreground mb-1"
                    >
                      Category
                    </label>
                    <select
                      id="wa-custom-category"
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value as "UTILITY" | "MARKETING")}
                      className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                    >
                      <option value="UTILITY">UTILITY</option>
                      <option value="MARKETING">MARKETING</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="wa-custom-language"
                      className="block text-[11px] text-muted-foreground mb-1"
                    >
                      Language Code
                    </label>
                    <select
                      id="wa-custom-language"
                      value={customLanguage}
                      onChange={(e) => setCustomLanguage(e.target.value)}
                      className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                    >
                      <option value="en">en (English — Recommended)</option>
                      <option value="en_US">en_US (English US)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="wa-custom-stage"
                    className="block text-[11px] text-muted-foreground mb-1"
                  >
                    Assign to Hiring Stage (optional — overrides default ScalePods template once
                    approved)
                  </label>
                  <select
                    id="wa-custom-stage"
                    value={customStage}
                    onChange={(e) => setCustomStage(e.target.value)}
                    className="w-full h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
                  >
                    <option value="">None (Standalone template)</option>
                    <option value="interview_invite">Interview Invite</option>
                    <option value="booking_reminder_day1">Booking Reminder (Day 1)</option>
                    <option value="booking_reminder_day3">Booking Reminder (Day 3)</option>
                    <option value="booking_final_notice">Booking Final Notice</option>
                    <option value="pre_interview_24h">Pre-Interview (24h Reminder)</option>
                    <option value="interview_link_today">Interview Link Today</option>
                    <option value="assignment_issued">Assignment Issued</option>
                    <option value="assignment_reminder_24h">Assignment Reminder (24h)</option>
                    <option value="ai_interview_invite">AI Interview Invite</option>
                    <option value="ai_interview_reminder_day1">
                      AI Interview Reminder (Day 1)
                    </option>
                    <option value="ai_interview_reminder_day3">
                      AI Interview Reminder (Day 3)
                    </option>
                    <option value="ai_interview_final_notice">AI Interview Final Notice</option>
                    <option value="result_next_round">Result: Next Round</option>
                    <option value="result_not_selected">Result: Not Selected</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wa-custom-body"
                    className="block text-[11px] text-muted-foreground mb-1"
                  >
                    Message Body (cannot start or end with a {"{{variable}}"})
                  </label>
                  <textarea
                    id="wa-custom-body"
                    required
                    rows={3}
                    value={customBody}
                    onChange={(e) => setCustomBody(e.target.value)}
                    className="w-full rounded-md border border-border bg-background p-2.5 text-xs text-foreground"
                  />
                </div>

                {extractTemplateVariableCount(customBody) > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {Array.from(
                      { length: extractTemplateVariableCount(customBody) },
                      (_, i) => i + 1,
                    ).map((varNum) => (
                      <div key={`wa-var-${varNum}`}>
                        <label
                          htmlFor={`wa-custom-example-${varNum}`}
                          className="block text-[11px] text-muted-foreground mb-1"
                        >
                          Sample for {`{{${varNum}}}`}
                        </label>
                        <input
                          id={`wa-custom-example-${varNum}`}
                          type="text"
                          required
                          value={customExamples[varNum - 1] || ""}
                          onChange={(e) => {
                            const next = [...customExamples];
                            next[varNum - 1] = e.target.value;
                            setCustomExamples(next);
                          }}
                          className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setShowCreateTemplate(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    disabled={creatingTemplate}
                  >
                    {creatingTemplate && <Loader2 className="h-3 w-3 animate-spin" />}
                    <span>Submit for Approval</span>
                  </Button>
                </div>
              </form>
            )}

            {showTemplateList && integrations.whatsapp.templates && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                {integrations.whatsapp.templates.map((tmpl) => (
                  <div
                    key={tmpl.name}
                    className="rounded-md border border-border/50 bg-background/50 px-2.5 py-1.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[11px] text-foreground truncate">
                          {tmpl.name}
                        </span>
                        {tmpl.is_custom && (
                          <Badge
                            variant="outline"
                            className="text-[9px] px-1 py-0 border-indigo-500/30 text-indigo-400 shrink-0"
                          >
                            Custom
                          </Badge>
                        )}
                      </div>
                      <Badge
                        variant="outline"
                        className={
                          tmpl.status === "APPROVED"
                            ? "border-emerald-500/30 text-emerald-500 text-[10px] shrink-0"
                            : tmpl.status === "PENDING"
                              ? "border-amber-500/30 text-amber-500 text-[10px] shrink-0"
                              : tmpl.status === "REJECTED" || tmpl.status === "ERROR"
                                ? "border-rose-500/30 text-rose-500 text-[10px] shrink-0"
                                : "border-border text-muted-foreground text-[10px] shrink-0"
                        }
                      >
                        {tmpl.status}
                      </Badge>
                    </div>
                    {(tmpl.status === "ERROR" || tmpl.status === "REJECTED") &&
                      (tmpl.error || tmpl.rejected_reason) && (
                        <p className="text-[10px] text-rose-400 break-words leading-snug">
                          {tmpl.rejected_reason || tmpl.error}
                        </p>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* WhatsApp AI Reply Agent (Optional Auto-Reply, defaults to Manual Only) */}
        <div className="mt-3 pt-3 border-t border-border/50 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border/50 bg-background/40 p-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-violet-500/10 text-violet-500 border border-violet-500/20">
                <Bot className="h-3.5 w-3.5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    WhatsApp AI Reply Agent
                  </span>
                  <Badge
                    variant="outline"
                    className={
                      waAgentSettings.enabled
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500 text-[10px]"
                        : "text-muted-foreground text-[10px]"
                    }
                  >
                    {waAgentSettings.enabled ? "Auto-Reply On" : "Manual Only"}
                  </Badge>
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground leading-relaxed">
                  {waAgentSettings.enabled
                    ? "Automatically answers candidate WhatsApp replies using your job description, live round status, and company FAQ within Meta's 24-hour window."
                    : "Off by default. Recruiters reply manually from the candidate WhatsApp chat panel."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                onClick={() => setShowWaAgentConfig((v) => !v)}
              >
                {showWaAgentConfig ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                <span>Configure</span>
              </Button>
              <Switch
                checked={waAgentSettings.enabled}
                disabled={savingWaAgent}
                aria-label="Toggle WhatsApp AI Reply Agent"
                onCheckedChange={(checked) => {
                  if (checked) setShowWaAgentConfig(true);
                  void saveWaAgentSettings(
                    { enabled: checked },
                    checked
                      ? "WhatsApp AI Reply Agent enabled."
                      : "WhatsApp AI Reply Agent disabled (manual replies only).",
                  );
                }}
              />
            </div>
          </div>

          {showWaAgentConfig && (
            <div className="rounded-lg border border-border/50 bg-background/30 p-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div className="space-y-1.5">
                  <label
                    htmlFor="wa-agent-tone"
                    className="block text-[11px] font-medium text-foreground"
                  >
                    Reply Tone
                  </label>
                  <select
                    id="wa-agent-tone"
                    value={waAgentSettings.auto_reply_tone}
                    onChange={(e) =>
                      setWaAgentSettings((prev) => ({
                        ...prev,
                        auto_reply_tone: e.target.value as WhatsAppAgentTone,
                      }))
                    }
                    className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
                  >
                    <option value="professional">Professional</option>
                    <option value="friendly">Friendly</option>
                    <option value="concise">Concise</option>
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-2">
                  <label
                    htmlFor="wa-agent-share-salary"
                    className="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-background/50 px-2.5 py-1.5 cursor-pointer"
                  >
                    <span className="text-[11px] text-foreground">
                      Allow sharing job salary range
                    </span>
                    <Switch
                      id="wa-agent-share-salary"
                      checked={waAgentSettings.share_salary_details}
                      onCheckedChange={(checked) =>
                        setWaAgentSettings((prev) => ({
                          ...prev,
                          share_salary_details: checked,
                        }))
                      }
                    />
                  </label>
                  <label
                    htmlFor="wa-agent-escalate-human"
                    className="flex items-center justify-between gap-2 rounded-md border border-border/50 bg-background/50 px-2.5 py-1.5 cursor-pointer"
                  >
                    <span className="text-[11px] text-foreground">
                      Hand off to human when unsure
                    </span>
                    <Switch
                      id="wa-agent-escalate-human"
                      checked={waAgentSettings.escalate_to_human_on_uncertain}
                      onCheckedChange={(checked) =>
                        setWaAgentSettings((prev) => ({
                          ...prev,
                          escalate_to_human_on_uncertain: checked,
                        }))
                      }
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label
                  htmlFor="wa-agent-custom-instructions"
                  className="block text-[11px] font-medium text-foreground"
                >
                  Company FAQ &amp; Custom Instructions
                </label>
                <Textarea
                  id="wa-agent-custom-instructions"
                  rows={3}
                  maxLength={4000}
                  value={waAgentSettings.custom_instructions}
                  onChange={(e) =>
                    setWaAgentSettings((prev) => ({
                      ...prev,
                      custom_instructions: e.target.value,
                    }))
                  }
                  placeholder="e.g. Office address: Indiranagar, Bengaluru. Hybrid 3 days/week. Never quote exact CTC on WhatsApp; say HR will discuss compensation."
                  className="text-xs resize-y min-h-[72px]"
                />
                <p className="text-[10px] text-muted-foreground">
                  The agent automatically reads each job&apos;s JD, location, interview rounds, and
                  the candidate&apos;s live status. Add company-wide FAQs or rules here.
                </p>
              </div>

              <div className="space-y-2 pt-1 border-t border-border/40">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-medium text-foreground">
                      Company Handbook &amp; FAQ Documents (pgvector RAG)
                    </span>
                    <p className="text-[10px] text-muted-foreground">
                      Upload .txt, .md, .csv, or .docx files. Snippets are embedded via n8n and
                      retrieved per candidate question.
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 text-[11px] font-medium hover:bg-muted/50">
                    {uploadingKnowledgeDoc ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Upload className="h-3 w-3" />
                    )}
                    <span>{uploadingKnowledgeDoc ? "Indexing..." : "Upload Doc"}</span>
                    <input
                      type="file"
                      accept=".txt,.md,.csv,.docx"
                      className="hidden"
                      disabled={uploadingKnowledgeDoc}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) void handleUploadKnowledgeDoc(file);
                      }}
                    />
                  </label>
                </div>

                {knowledgeDocs.length > 0 && (
                  <div className="space-y-1">
                    {knowledgeDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-border/40 bg-background/50 px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate text-[11px] font-medium text-foreground">
                            {doc.filename}
                          </span>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            ({doc.chunk_count} chunks)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteKnowledgeDoc(doc.id)}
                          className="text-muted-foreground hover:text-rose-500 p-0.5"
                          aria-label={`Delete ${doc.filename}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-3 text-xs gap-1.5"
                  disabled={savingWaAgent}
                  onClick={() =>
                    void saveWaAgentSettings({
                      auto_reply_tone: waAgentSettings.auto_reply_tone,
                      share_salary_details: waAgentSettings.share_salary_details,
                      escalate_to_human_on_uncertain:
                        waAgentSettings.escalate_to_human_on_uncertain,
                      custom_instructions: waAgentSettings.custom_instructions,
                    })
                  }
                >
                  {savingWaAgent && <Loader2 className="h-3 w-3 animate-spin" />}
                  <span>Save Agent Settings</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── 3. VOICE LINE CHANNEL (Telephony / DialNexa) ── */}
      <div
        ref={voiceSectionRef}
        id="voice-agents"
        data-guide="tour-2 setup-1 setup-account setup-number setup-share-number setup-api-key"
        className="rounded-xl border border-border/60 bg-card/50 p-4 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <Phone className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-semibold text-foreground">
                  AI Voice Calling (DialNexa)
                </h4>
                {voiceStatus.connected && canConnectVoice ? (
                  <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 gap-1 text-[11px] font-medium">
                    <CheckCircle2 className="h-3 w-3" />
                    Connected
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground gap-1 text-[11px]">
                    Not Connected
                  </Badge>
                )}
                {!canConnectVoice && (
                  <Badge variant="secondary" className="gap-1 text-[11px]">
                    <Lock className="h-2.5 w-2.5" />
                    Growth+ Plan
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                {voiceStatus.connected && canConnectVoice ? (
                  <>
                    Your DialNexa account is connected ({voiceStatus.numbersCount} phone{" "}
                    {voiceStatus.numbersCount === 1 ? "number" : "numbers"}
                    {typeof voiceStatus.agentsCount === "number"
                      ? `, ${voiceStatus.agentsCount} voice ${
                          voiceStatus.agentsCount === 1 ? "agent" : "agents"
                        }`
                      : ""}
                    ). Create &amp; customize voice agents here and pick one during campaign
                    creation.
                  </>
                ) : canConnectVoice ? (
                  <>
                    Connect your DialNexa account to manage phone numbers and create customized AI
                    voice screening agents.
                  </>
                ) : (
                  <>
                    Upgrade to Growth or Enterprise to connect your own DialNexa account, phone
                    numbers, and custom AI voice agents.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
            {canConnectVoice ? (
              <>
                <VoiceSetupGuideButton />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-xs"
                  onClick={() => setShowVoiceSetup((prev) => !prev)}
                >
                  {showVoiceSetup
                    ? "Hide Setup"
                    : voiceStatus.connected
                      ? "Manage Agents & Numbers"
                      : "Connect DialNexa"}
                </Button>
              </>
            ) : (
              <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
                <Link href="/billing?upgrade=growth">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Upgrade to Growth</span>
                </Link>
              </Button>
            )}
          </div>
        </div>

        {showVoiceSetup && canConnectVoice && (
          <div className="border-t border-border/50 pt-4">
            <DialnexaTelephonySettings
              accessToken={accessToken}
              onStatusChange={(connected, numbersCount) =>
                setVoiceStatus((prev) =>
                  prev.connected === connected && prev.numbersCount === numbersCount
                    ? prev
                    : { ...prev, connected, numbersCount },
                )
              }
              onAgentsChange={(agentsCount) =>
                setVoiceStatus((prev) =>
                  prev.agentsCount === agentsCount ? prev : { ...prev, agentsCount },
                )
              }
            />
          </div>
        )}
      </div>

      <div className="rounded-lg bg-muted/30 border border-border/40 p-3 text-xs text-muted-foreground flex items-center gap-2">
        <HelpCircle className="h-4 w-4 text-primary shrink-0" />
        <span>
          <strong>Zero daily configuration:</strong> Once you connect your email or WhatsApp account
          here, all campaigns and candidate workflows will automatically dispatch from your
          identities without any additional daily setup.
        </span>
      </div>
    </div>
  );
}
