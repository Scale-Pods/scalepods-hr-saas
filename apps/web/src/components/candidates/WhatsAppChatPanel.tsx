"use client";

import { formatDateTime } from "@scalepods/core";
import {
  AlertCircle,
  Bot,
  Check,
  CheckCheck,
  Clock,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { showErrorToast, showToast } from "@/components/shared/TierLimitToast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { accessToken } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface WhatsAppThreadMessage {
  id: string;
  sent_at: string;
  stage: string;
  channel?: string;
  direction?: "outbound" | "inbound" | null;
  message_type?: string | null;
  delivery_state: string;
  fallback_used: boolean;
  message_body?: string | null;
  metadata?: Record<string, unknown> | null;
}

function isInboundMessage(m: WhatsAppThreadMessage): boolean {
  return (
    m.direction === "inbound" ||
    m.delivery_state === "received" ||
    m.stage === "candidate_reply" ||
    m.stage === "candidate_quick_reply"
  );
}

function computeClientWindow(messages: WhatsAppThreadMessage[]): WhatsAppWindowInfo {
  const lastInbound = [...messages].reverse().find(isInboundMessage);
  if (!lastInbound?.sent_at) {
    return { windowOpen: false, lastInboundAt: null, windowExpiresAt: null, remainingMs: 0 };
  }
  const inboundMs = new Date(lastInbound.sent_at).getTime();
  if (Number.isNaN(inboundMs)) {
    return { windowOpen: false, lastInboundAt: null, windowExpiresAt: null, remainingMs: 0 };
  }
  const expiresMs = inboundMs + 24 * 60 * 60 * 1000;
  const remainingMs = Math.max(0, expiresMs - Date.now());
  return {
    windowOpen: remainingMs > 0,
    lastInboundAt: lastInbound.sent_at,
    windowExpiresAt: new Date(expiresMs).toISOString(),
    remainingMs,
  };
}

interface WhatsAppWindowInfo {
  windowOpen: boolean;
  lastInboundAt: string | null;
  windowExpiresAt: string | null;
  remainingMs: number;
}

interface WhatsAppThreadResponse {
  candidate_id: string;
  candidate_phone: string | null;
  whatsapp_opt_in: boolean;
  whatsapp_agent_enabled?: boolean;
  messages: WhatsAppThreadMessage[];
  window: WhatsAppWindowInfo;
  approved_templates?: Array<{ name: string; language: string; category?: string }>;
  sender: {
    is_fallback: boolean;
    phone_number: string;
    phone_number_id: string;
  };
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return "0m";
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${minutes}m left`;
}

function DeliveryTicks({ state }: { state: string }) {
  const s = state.toLowerCase();
  if (s === "read") {
    return <CheckCheck className="h-3.5 w-3.5 text-sky-400" aria-label="Read" />;
  }
  if (s === "delivered") {
    return <CheckCheck className="h-3.5 w-3.5 text-muted-foreground" aria-label="Delivered" />;
  }
  if (s === "failed" || s === "bounced") {
    return <AlertCircle className="h-3.5 w-3.5 text-destructive" aria-label="Failed" />;
  }
  return <Check className="h-3.5 w-3.5 text-muted-foreground" aria-label="Sent" />;
}

export function WhatsAppChatPanel({
  candidateId,
  applicationId,
  candidatePhone,
  initialOutreach = [],
}: {
  candidateId: string;
  applicationId?: string | null;
  candidatePhone?: string | null;
  initialOutreach?: WhatsAppThreadMessage[];
}) {
  const [thread, setThread] = useState<WhatsAppThreadResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendingAttachment, setSendingAttachment] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [templateParams, setTemplateParams] = useState("");
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const fetchThread = useCallback(async () => {
    try {
      const token = await accessToken();
      const res = await fetch(`/api/candidates/${candidateId}/whatsapp/send`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        setFetchError(errJson.error || `Failed to load WhatsApp thread (${res.status})`);
        return;
      }
      const data = (await res.json()) as WhatsAppThreadResponse;
      setFetchError(null);
      setThread(data);
    } catch {
      setFetchError("Network error loading WhatsApp thread");
    } finally {
      setLoading(false);
    }
  }, [candidateId]);

  useEffect(() => {
    void fetchThread();
  }, [fetchThread]);

  const fallbackMessages = initialOutreach.filter((m) => !m.channel || m.channel === "whatsapp");
  const messages = thread?.messages?.length ? thread.messages : fallbackMessages;
  const effectiveWindow = thread?.window?.windowOpen
    ? thread.window
    : computeClientWindow(messages);
  const messageCount = messages.length;

  useEffect(() => {
    if (messageCount > 0 && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messageCount]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const token = await accessToken();
      const res = await fetch(`/api/candidates/${candidateId}/whatsapp/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: text,
          application_id: applicationId ?? null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: WhatsAppThreadMessage;
        window?: WhatsAppWindowInfo;
      };
      if (!res.ok) {
        showErrorToast(json.error || "Failed to send WhatsApp reply");
        return;
      }
      setDraft("");
      if (json.message) {
        setThread((prev) =>
          prev
            ? {
                ...prev,
                messages: [...prev.messages, json.message as WhatsAppThreadMessage],
                window: json.window ?? prev.window,
              }
            : prev,
        );
      } else {
        await fetchThread();
      }
      showToast("WhatsApp reply sent", { kind: "success" });
    } catch {
      showErrorToast("Network error sending WhatsApp message");
    } finally {
      setSending(false);
    }
  };

  const handleSendAttachment = async (file: File) => {
    if (sendingAttachment) return;
    setSendingAttachment(true);
    try {
      const token = await accessToken();
      const fd = new FormData();
      fd.append("file", file);
      if (draft.trim()) fd.append("caption", draft.trim());
      if (applicationId) fd.append("application_id", applicationId);

      const res = await fetch(`/api/candidates/${candidateId}/whatsapp/send`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: WhatsAppThreadMessage;
        window?: WhatsAppWindowInfo;
      };
      if (!res.ok) {
        showErrorToast(json.error || "Failed to send attachment");
        return;
      }
      setDraft("");
      if (json.message) {
        setThread((prev) =>
          prev
            ? {
                ...prev,
                messages: [...prev.messages, json.message as WhatsAppThreadMessage],
                window: json.window ?? prev.window,
              }
            : prev,
        );
      } else {
        await fetchThread();
      }
      showToast("WhatsApp attachment sent", { kind: "success" });
    } catch {
      showErrorToast("Network error sending WhatsApp attachment");
    } finally {
      setSendingAttachment(false);
    }
  };

  const handleSendTemplate = async () => {
    if (!selectedTemplate || sending) return;
    setSending(true);
    try {
      const token = await accessToken();
      const tmpl = thread?.approved_templates?.find((t) => t.name === selectedTemplate);
      const bodyParams = templateParams
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch(`/api/candidates/${candidateId}/whatsapp/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          type: "template",
          template_name: selectedTemplate,
          language_code: tmpl?.language || "en",
          body_params: bodyParams.length > 0 ? bodyParams : undefined,
          application_id: applicationId ?? null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: WhatsAppThreadMessage;
      };
      if (!res.ok) {
        showErrorToast(json.error || "Failed to send template");
        return;
      }
      setSelectedTemplate("");
      setTemplateParams("");
      if (json.message) {
        setThread((prev) =>
          prev
            ? { ...prev, messages: [...prev.messages, json.message as WhatsAppThreadMessage] }
            : prev,
        );
      } else {
        await fetchThread();
      }
      showToast("WhatsApp template sent", { kind: "success" });
    } catch {
      showErrorToast("Network error sending WhatsApp template");
    } finally {
      setSending(false);
    }
  };

  if (!candidatePhone && messages.length === 0) {
    return (
      <div className="rounded-xl border border-border/60 bg-muted/20 p-4 text-sm text-muted-foreground flex items-center gap-2">
        <MessageSquare className="h-4 w-4 shrink-0" />
        <span>No phone number on file for WhatsApp messaging.</span>
      </div>
    );
  }

  const windowOpen = effectiveWindow.windowOpen;
  const optOut = thread?.whatsapp_opt_in === false;

  return (
    <div className="space-y-3">
      {/* Status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          {windowOpen ? (
            <Badge
              variant="secondary"
              className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1"
            >
              <Clock className="h-3 w-3" />
              24h reply window open · {formatRemaining(effectiveWindow.remainingMs)}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground gap-1">
              <Clock className="h-3 w-3" />
              24h reply window closed
            </Badge>
          )}
          {thread?.sender && (
            <span className="text-muted-foreground">
              Line:{" "}
              <span className="font-medium text-foreground">{thread.sender.phone_number}</span>
              {thread.sender.is_fallback ? " (ScalePods fallback)" : " (Connected WABA)"}
            </span>
          )}
          <Badge
            variant="outline"
            className={cn(
              "gap-1 text-[11px]",
              thread?.whatsapp_agent_enabled
                ? "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-300"
                : "text-muted-foreground",
            )}
          >
            <Bot className="h-3 w-3" />
            {thread?.whatsapp_agent_enabled ? "Auto-Reply On" : "Manual Only"}
          </Badge>
          {optOut && (
            <Badge variant="destructive" className="text-[11px]">
              Candidate opted out
            </Badge>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs gap-1"
          onClick={() => void fetchThread()}
          disabled={loading}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {/* Error banner */}
      {fetchError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive flex items-center gap-2">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{fetchError}</span>
        </div>
      )}

      {/* Thread */}
      <div
        ref={scrollRef}
        className="max-h-80 min-h-[140px] overflow-y-auto rounded-xl border border-border/60 bg-muted/15 p-3 space-y-2.5"
      >
        {loading && messages.length === 0 ? (
          <div className="flex items-center justify-center py-8 text-xs text-muted-foreground gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading WhatsApp thread...
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center text-xs text-muted-foreground">
            <MessageSquare className="h-5 w-5 mb-1.5 opacity-60" />
            <p>No WhatsApp messages yet.</p>
            <p className="mt-0.5 opacity-80">
              When the candidate replies to an invite or reminder, their messages appear here.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isInbound = isInboundMessage(m);
            const isAiAutoReply =
              !isInbound &&
              (m.stage === "ai_auto_reply" || m.metadata?.sent_by === "whatsapp_reply_agent");
            const needsHumanReview = Boolean(m.metadata?.needs_human_review);
            const attachment = m.metadata?.attachment as
              | { filename?: string; path?: string }
              | undefined;
            const quickReply = m.metadata?.quick_reply_payload as string | undefined;

            return (
              <div
                key={m.id}
                className={cn("flex flex-col", isInbound ? "items-start" : "items-end")}
              >
                <div
                  className={cn(
                    "max-w-[82%] rounded-2xl px-3.5 py-2 text-sm shadow-xs border",
                    isInbound
                      ? "bg-card border-border/70 text-foreground rounded-tl-sm"
                      : isAiAutoReply
                        ? "bg-violet-500/10 border-violet-500/25 text-foreground rounded-tr-sm"
                        : "bg-emerald-600/10 border-emerald-500/25 text-foreground rounded-tr-sm",
                  )}
                >
                  {isAiAutoReply && (
                    <div className="mb-1 flex items-center gap-1.5 text-[10px] font-medium text-violet-600 dark:text-violet-300">
                      <Bot className="h-3 w-3" />
                      <span>AI Auto-Reply</span>
                      {needsHumanReview && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] text-amber-600 dark:text-amber-300">
                          Needs Recruiter Follow-up
                        </span>
                      )}
                    </div>
                  )}
                  {quickReply && (
                    <div className="mb-1 text-[11px] font-medium text-primary">
                      Quick reply: {quickReply}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap break-words leading-relaxed">
                    {m.message_body || `[${m.message_type || "message"}]`}
                  </p>
                  {attachment?.filename && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1 text-xs text-muted-foreground">
                      <FileText className="h-3.5 w-3.5" />
                      <span>{attachment.filename}</span>
                    </div>
                  )}
                  <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-muted-foreground">
                    <span>{formatDateTime(m.sent_at)}</span>
                    {!isInbound && <DeliveryTicks state={m.delivery_state} />}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Composer */}
      {!windowOpen && !optOut && (thread?.approved_templates?.length ?? 0) > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5 space-y-2">
          <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
            24h window closed — send an approved Meta template to re-engage:
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTemplate}
              onChange={(e) => setSelectedTemplate(e.target.value)}
              className="h-8 flex-1 min-w-44 rounded-md border border-border bg-background px-2 text-xs"
            >
              <option value="">Select approved template...</option>
              {thread?.approved_templates?.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name} ({t.language})
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Variables (pipe-separated, e.g. Aarav | SWE | Acme)"
              value={templateParams}
              onChange={(e) => setTemplateParams(e.target.value)}
              className="h-8 flex-1 min-w-48 rounded-md border border-border bg-background px-2.5 text-xs"
            />
            <Button
              type="button"
              size="sm"
              className="h-8 px-3 text-xs gap-1"
              disabled={!selectedTemplate || sending}
              onClick={() => void handleSendTemplate()}
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Send Template</span>
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-stretch gap-2">
        <label
          className={cn(
            "inline-flex items-center justify-center rounded-xl border border-border/70 bg-background px-3 cursor-pointer hover:bg-muted/40 transition-colors shrink-0",
            (!windowOpen || optOut || sendingAttachment) && "opacity-50 pointer-events-none",
          )}
          title="Attach image or document"
        >
          {sendingAttachment ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <Paperclip className="h-4 w-4 text-muted-foreground" />
          )}
          <input
            type="file"
            className="hidden"
            accept="image/*,application/pdf,video/mp4,audio/*"
            disabled={!windowOpen || optOut || sendingAttachment}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSendAttachment(f);
              e.currentTarget.value = "";
            }}
          />
        </label>
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={
            optOut
              ? "Candidate opted out of WhatsApp messages."
              : windowOpen
                ? "Write a WhatsApp reply... (Enter to send)"
                : "24h window closed — use an approved template above or wait for reply"
          }
          disabled={!windowOpen || optOut || sending}
          rows={2}
          className="min-h-[44px] resize-none rounded-xl text-sm"
        />
        <Button
          type="button"
          onClick={() => void handleSend()}
          disabled={!windowOpen || optOut || sending || !draft.trim()}
          className="h-auto min-h-[44px] px-5 rounded-xl gap-1.5 shrink-0"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Send
        </Button>
      </div>
    </div>
  );
}
