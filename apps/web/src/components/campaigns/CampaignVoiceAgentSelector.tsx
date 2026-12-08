"use client";

import { type DialnexaVoiceConfig, getDialnexaVoiceName } from "@scalepods/core";
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  Loader2,
  PhoneCall,
  RefreshCw,
  Volume2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DIALNEXA_VOICE_ID_MAP } from "@/lib/dialnexa";
import { cn } from "@/lib/utils";

interface AgentListItem {
  id: string;
  title: string;
  pipeline_type?: "Cascaded" | "Speech_To_Speech";
  voice_id?: string;
  prompt_text?: string;
  welcome_message?: string;
  current_version_number?: number;
  response_eagerness?: number;
  responsiveness?: number;
  interruption_sensitivity?: number;
  max_call_duration_sec?: number;
  ambient_noise?: boolean;
  outbound_phone_numbers?: Array<{ id?: string; phone_number?: string; country_iso?: string }>;
  campaigns: Array<{ id: string; name: string }>;
}

interface WorkspaceNumber {
  id: string;
  phone_number: string;
  dialnexa_phone_number_id: string;
  source_type: string;
  friendly_name?: string | null;
}

function matchVoiceKey(voiceId?: string): string | undefined {
  if (!voiceId) return undefined;
  return Object.entries(DIALNEXA_VOICE_ID_MAP).find(([, vid]) => vid === voiceId)?.[0];
}

export interface CampaignVoiceAgentSelectorProps {
  value: DialnexaVoiceConfig;
  onChange: (value: DialnexaVoiceConfig) => void;
  jobTitle?: string;
  jobDescription?: string;
}

export function CampaignVoiceAgentSelector({
  value,
  onChange,
  jobTitle,
  jobDescription,
}: CampaignVoiceAgentSelectorProps) {
  const [agents, setAgents] = useState<AgentListItem[]>([]);
  const [numbers, setNumbers] = useState<WorkspaceNumber[]>([]);
  const [telephonyConnected, setTelephonyConnected] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);

  const [testPhoneNumber, setTestPhoneNumber] = useState("+91");
  const [testCandidateName, setTestCandidateName] = useState("Alex Morgan");
  const [isTesting, setIsTesting] = useState(false);

  const selectedAgentId = value.agent_id || "";

  const isFetchingRef = useRef(false);

  const loadWorkspaceAgents = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setLoading(true);
    try {
      const [agentsRes, statusRes] = await Promise.all([
        fetch("/api/telephony/agents", { cache: "no-store" }).catch(() => null),
        fetch("/api/telephony/status", { cache: "no-store" }).catch(() => null),
      ]);
      if (agentsRes?.ok) {
        const data = (await agentsRes.json().catch(() => null)) as {
          agents?: AgentListItem[];
        } | null;
        if (Array.isArray(data?.agents)) {
          setAgents(data.agents);
        }
      }
      if (statusRes?.ok) {
        const sData = (await statusRes.json().catch(() => null)) as {
          connected?: boolean;
          phone_numbers?: WorkspaceNumber[];
        } | null;
        if (sData) {
          setTelephonyConnected(Boolean(sData.connected));
          if (Array.isArray(sData.phone_numbers)) {
            setNumbers(sData.phone_numbers);
          }
        }
      }
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceAgents();
  }, [loadWorkspaceAgents]);

  useEffect(() => {
    const onFocus = () => {
      void loadWorkspaceAgents();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadWorkspaceAgents]);

  const handleSelectAgent = async (agentId: string) => {
    if (!agentId) {
      onChange({
        ...value,
        agent_id: undefined,
        agent_title: undefined,
        agent_version_number: undefined,
      });
      return;
    }
    setLoadingDetailId(agentId);
    try {
      let picked = agents.find((a) => a.id === agentId);
      const res = await fetch(`/api/telephony/agents?agentId=${encodeURIComponent(agentId)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as { agent?: AgentListItem } | null;
        if (json?.agent) {
          picked = { ...json.agent, campaigns: picked?.campaigns ?? [] };
        }
      }
      if (!picked) return;

      const voiceKey = matchVoiceKey(picked.voice_id);
      const attachedNum = picked.outbound_phone_numbers?.[0];
      const matchedWorkspaceNum = numbers.find(
        (n) =>
          (attachedNum?.id && n.dialnexa_phone_number_id === attachedNum.id) ||
          (attachedNum?.phone_number && n.phone_number === attachedNum.phone_number),
      );

      onChange({
        ...value,
        agent_id: picked.id,
        agent_title: picked.title || value.agent_title,
        ...(picked.pipeline_type ? { pipeline_type: picked.pipeline_type } : {}),
        ...(picked.current_version_number !== undefined
          ? { agent_version_number: picked.current_version_number }
          : {}),
        ...(picked.voice_id ? { voice_id: picked.voice_id } : {}),
        ...(voiceKey ? { voice: voiceKey } : {}),
        ...(picked.prompt_text ? { prompt: picked.prompt_text } : {}),
        ...(picked.welcome_message ? { first_message: picked.welcome_message } : {}),
        ...(picked.response_eagerness !== undefined
          ? { response_eagerness: picked.response_eagerness }
          : {}),
        ...(picked.responsiveness !== undefined ? { responsiveness: picked.responsiveness } : {}),
        ...(picked.interruption_sensitivity !== undefined
          ? { interruption_sensitivity: picked.interruption_sensitivity }
          : {}),
        ...(picked.max_call_duration_sec !== undefined
          ? { max_duration_seconds: picked.max_call_duration_sec }
          : {}),
        ...(picked.ambient_noise !== undefined ? { ambient_noise: picked.ambient_noise } : {}),
        ...(matchedWorkspaceNum
          ? {
              phone_number_row_id: matchedWorkspaceNum.id,
              phone_number_id: matchedWorkspaceNum.dialnexa_phone_number_id,
              outbound_from_number: matchedWorkspaceNum.phone_number,
              from_phone_number: matchedWorkspaceNum.phone_number,
              from_number: matchedWorkspaceNum.phone_number,
            }
          : attachedNum?.phone_number
            ? {
                phone_number_id: attachedNum.id || value.phone_number_id,
                outbound_from_number: attachedNum.phone_number,
                from_phone_number: attachedNum.phone_number,
                from_number: attachedNum.phone_number,
              }
            : {}),
      });
      toast.success(`Selected voice agent "${picked.title}"`);
    } catch {
      onChange({ ...value, agent_id: agentId });
    } finally {
      setLoadingDetailId(null);
    }
  };

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId),
    [agents, selectedAgentId],
  );

  const handleQuickTestCall = async () => {
    if (!selectedAgentId) {
      toast.error("Please select a voice agent first.");
      return;
    }
    if (!testPhoneNumber || testPhoneNumber.trim().length < 8) {
      toast.error("Please enter a valid phone number with country code (e.g. +919876543210).");
      return;
    }
    setIsTesting(true);
    try {
      const res = await fetch("/api/voice-screen/test-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone_number: testPhoneNumber.trim(),
          agent_id: selectedAgentId,
          agent_title: value.agent_title,
          candidate_name: testCandidateName.trim() || "Alex Morgan",
          role_title: jobTitle || value.agent_title || "ScalePods Voice Agent Test",
          job_description: jobDescription || "",
          prompt: value.prompt,
          first_message: value.first_message,
          phone_number_id: value.phone_number_id || undefined,
          from_phone_number: value.outbound_from_number || value.from_phone_number || undefined,
          voice_call_config: value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        toast.error(data.error || "Failed to place test call.");
        return;
      }
      toast.success(`Outbound test call dispatched to ${testPhoneNumber.trim()}!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to dispatch test call.");
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Bot className="h-4 w-4 text-primary" />
            <span>Select Voice AI Agent</span>
          </h4>
          <p className="text-xs text-muted-foreground mt-0.5">
            Choose an agent you created and customized in Settings to run voice calls for this
            campaign.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => void loadWorkspaceAgents()}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
          <a
            href="/settings?section=voice-agents#voice-agents"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-3 text-xs font-medium text-primary hover:bg-primary/15"
          >
            <span>Manage Agents in Settings</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Loading / Empty / Connection States */}
      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-background/60 p-4 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Loading your DialNexa voice agents...
        </div>
      ) : telephonyConnected === false ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2">
          <p className="text-xs font-semibold text-amber-200">DialNexa Account Not Connected</p>
          <p className="text-xs text-amber-200/80">
            Connect your DialNexa API key and create a customized Voice AI Agent in Settings first,
            then click Refresh above to select it here.
          </p>
          <a
            href="/settings?section=voice-agents#voice-agents"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-100 underline"
          >
            Open Settings → Voice AI Agents <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      ) : agents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background/60 p-5 text-center space-y-2.5">
          <Bot className="mx-auto h-6 w-6 text-primary" />
          <p className="text-sm font-semibold text-foreground">No Voice Agents Found</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Create and customize a voice agent in Settings (prompt, voice tone, LLM, and caller ID),
            then click <strong>Refresh</strong> to assign it to this campaign.
          </p>
          <div className="flex justify-center gap-2 pt-1">
            <a
              href="/settings?section=voice-agents#voice-agents"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              Create Agent in Settings <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Select Dropdown (agent details card renders below only once selected) */}
          <div>
            <label
              htmlFor="campaign-select-voice-agent"
              className="mb-1.5 block text-xs font-medium text-muted-foreground"
            >
              DialNexa Agent for this Campaign
            </label>
            <div className="flex items-center gap-2">
              <select
                id="campaign-select-voice-agent"
                aria-label="Select DialNexa Voice Agent"
                value={selectedAgentId}
                disabled={Boolean(loadingDetailId)}
                onChange={(e) => void handleSelectAgent(e.target.value)}
                className="h-9 flex-1 rounded-md border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="">Choose a voice agent…</option>
                {agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.title} ({ag.id.slice(0, 14)}…)
                    {ag.campaigns.length > 0 ? ` · Used in ${ag.campaigns.length} campaign(s)` : ""}
                  </option>
                ))}
              </select>
              {loadingDetailId && (
                <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Selected Agent Summary + Caller ID + Optional Test Call (only shown when an agent is selected) */}
      {selectedAgentId && (
        <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                <span className="text-xs font-semibold text-foreground">
                  {value.agent_title || selectedAgent?.title || selectedAgentId}
                </span>
                <Badge variant="secondary" className="font-mono text-[10px]">
                  {selectedAgentId}
                </Badge>
                {(value.voice_id || selectedAgent?.voice_id) && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Volume2 className="h-3 w-3 text-cyan-500" />
                    {getDialnexaVoiceName(
                      matchVoiceKey(value.voice_id || selectedAgent?.voice_id) ||
                        value.voice_id ||
                        selectedAgent?.voice_id,
                    )}
                  </span>
                )}
                {(value.agent_version_number ?? selectedAgent?.current_version_number) !==
                  undefined && (
                  <span className="text-[10px] text-muted-foreground">
                    · v{value.agent_version_number ?? selectedAgent?.current_version_number}
                  </span>
                )}
                {(value.pipeline_type || selectedAgent?.pipeline_type) && (
                  <Badge variant="outline" className="text-[10px]">
                    {(value.pipeline_type || selectedAgent?.pipeline_type) === "Speech_To_Speech"
                      ? "Speech-to-Speech"
                      : value.pipeline_type || selectedAgent?.pipeline_type}
                  </Badge>
                )}
                {(selectedAgent?.outbound_phone_numbers?.[0]?.phone_number ||
                  value.outbound_from_number) && (
                  <Badge variant="outline" className="font-mono text-[10px]">
                    <PhoneCall className="mr-1 h-2.5 w-2.5 text-emerald-500" />
                    {selectedAgent?.outbound_phone_numbers?.[0]?.phone_number ||
                      value.outbound_from_number}
                  </Badge>
                )}
              </div>
              {value.first_message && (
                <p className="text-[11px] text-muted-foreground italic line-clamp-1">
                  &ldquo;{value.first_message}&rdquo;
                </p>
              )}
              {(value.prompt || selectedAgent?.prompt_text) && (
                <p className="text-[11px] text-muted-foreground line-clamp-2">
                  {value.prompt || selectedAgent?.prompt_text}
                </p>
              )}
            </div>
            <a
              href="/settings?section=voice-agents#voice-agents"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] font-medium text-primary hover:underline shrink-0"
            >
              Edit in Settings →
            </a>
          </div>

          {/* Optional Quick Test Call */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-border/50">
            <Input
              type="text"
              value={testCandidateName}
              onChange={(e) => setTestCandidateName(e.target.value)}
              placeholder="Candidate Name"
              aria-label="Wizard test call candidate name"
              className="h-8 text-xs sm:w-40"
            />
            <Input
              type="tel"
              value={testPhoneNumber}
              onChange={(e) => setTestPhoneNumber(e.target.value)}
              placeholder="+91 98765 43210"
              aria-label="Wizard test call phone number"
              className="h-8 text-xs flex-1"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isTesting}
              onClick={() => void handleQuickTestCall()}
              className="h-8 gap-1.5 text-xs shrink-0"
            >
              {isTesting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PhoneCall className="h-3.5 w-3.5 text-emerald-500" />
              )}
              {isTesting ? "Calling..." : "Test Call"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
