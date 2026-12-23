"use client";

import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Rocket,
  Save,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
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
import type { WhatsAppFlowSummary } from "@/lib/whatsapp-flows";

interface WhatsAppFlowDetailModalProps {
  flow: WhatsAppFlowSummary | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  authHeaders: Record<string, string>;
  onUpdated: () => void;
}

export function flowStatusBadgeClass(status: string): string {
  switch (status) {
    case "PUBLISHED":
      return "border-emerald-500/40 bg-emerald-500/10 text-emerald-400";
    case "DRAFT":
      return "border-amber-500/40 bg-amber-500/10 text-amber-400";
    case "DEPRECATED":
    case "BLOCKED":
    case "THROTTLED":
      return "border-rose-500/40 bg-rose-500/10 text-rose-400";
    default:
      return "border-border text-muted-foreground";
  }
}

export function WhatsAppFlowDetailModal({
  flow,
  open,
  onOpenChange,
  authHeaders,
  onUpdated,
}: WhatsAppFlowDetailModalProps) {
  const [detail, setDetail] = useState<WhatsAppFlowSummary | null>(flow);
  const [flowJsonText, setFlowJsonText] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [endpointInput, setEndpointInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [savingJson, setSavingJson] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"delete" | "deprecate" | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const syncFormFields = useCallback(
    (nextFlow: WhatsAppFlowSummary | null, nextJson: Record<string, unknown> | null) => {
      setDetail(nextFlow);
      setNameInput(nextFlow?.name || "");
      setEndpointInput(nextFlow?.endpoint_uri || "");
      setFlowJsonText(nextJson ? JSON.stringify(nextJson, null, 2) : "");
    },
    [],
  );

  const loadDetails = useCallback(
    async (flowId: string) => {
      setLoading(true);
      try {
        const res = await fetch(`/api/integrations/whatsapp/flows/${encodeURIComponent(flowId)}`, {
          headers: authHeaders,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to load Flow details.");
        syncFormFields(data.flow || flow, data.flowJson || null);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load Flow details.");
      } finally {
        setLoading(false);
      }
    },
    [authHeaders, flow, syncFormFields],
  );

  useEffect(() => {
    if (open && flow?.id) {
      setDetail(flow);
      setNameInput(flow.name);
      setEndpointInput(flow.endpoint_uri || "");
      setConfirmAction(null);
      void loadDetails(flow.id);
    }
  }, [open, flow, loadDetails]);

  if (!detail) return null;

  const isDraft = detail.status === "DRAFT";
  const isPublished = detail.status === "PUBLISHED";

  const handleCopyId = async () => {
    await navigator.clipboard.writeText(detail.id).catch(() => {});
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1500);
  };

  const handleSaveMetadata = async () => {
    setSavingMeta(true);
    try {
      const res = await fetch(`/api/integrations/whatsapp/flows/${encodeURIComponent(detail.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          name: nameInput.trim(),
          endpointUri: endpointInput.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update Flow metadata.");
      syncFormFields(data.flow || detail, data.flowJson || null);
      toast.success("Flow metadata updated.");
      onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update Flow metadata.");
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSaveJson = async () => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(flowJsonText) as Record<string, unknown>;
    } catch {
      toast.error("Invalid JSON syntax. Please fix the Flow JSON before saving.");
      return;
    }

    setSavingJson(true);
    try {
      const res = await fetch(`/api/integrations/whatsapp/flows/${encodeURIComponent(detail.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ flowJson: parsed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to upload Flow JSON.");
      syncFormFields(data.flow || detail, data.flowJson || parsed);
      if (Array.isArray(data.validation_errors) && data.validation_errors.length > 0) {
        toast.warning(`Flow JSON saved with ${data.validation_errors.length} validation error(s).`);
      } else {
        toast.success("Flow JSON saved and validated.");
      }
      onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload Flow JSON.");
    } finally {
      setSavingJson(false);
    }
  };

  const handleLifecycleAction = async (action: "publish" | "deprecate" | "refresh_preview") => {
    setActing(action);
    try {
      const res = await fetch(`/api/integrations/whatsapp/flows/${encodeURIComponent(detail.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to ${action} Flow.`);
      syncFormFields(data.flow || detail, data.flowJson || null);
      setConfirmAction(null);
      if (action === "publish") toast.success("WhatsApp Flow published!");
      else if (action === "deprecate") toast.success("WhatsApp Flow deprecated.");
      else toast.success("Preview URL regenerated.");
      onUpdated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Failed to ${action} Flow.`);
    } finally {
      setActing(null);
    }
  };

  const handleDelete = async () => {
    setActing("delete");
    try {
      const res = await fetch(`/api/integrations/whatsapp/flows/${encodeURIComponent(detail.id)}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete Flow.");
      toast.success("Draft Flow deleted.");
      onUpdated();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete Flow.");
    } finally {
      setActing(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <DialogTitle className="text-base">{detail.name}</DialogTitle>
            <Badge
              variant="outline"
              className={`text-[10px] ${flowStatusBadgeClass(detail.status)}`}
            >
              {detail.status}
            </Badge>
            {detail.json_version && (
              <Badge variant="secondary" className="text-[10px]">
                JSON v{detail.json_version}
              </Badge>
            )}
            {detail.data_api_version && (
              <Badge variant="secondary" className="text-[10px]">
                Data API v{detail.data_api_version}
              </Badge>
            )}
          </div>
          <DialogDescription className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono">ID: {detail.id}</span>
            <button
              type="button"
              onClick={() => void handleCopyId()}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] border border-border/60 hover:bg-muted"
            >
              {copiedId ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copiedId ? "Copied" : "Copy ID"}</span>
            </button>
            {detail.categories && detail.categories.length > 0 && (
              <span className="text-muted-foreground">
                Categories: {detail.categories.join(", ")}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Loading latest Flow details & assets from Meta...</span>
          </div>
        )}

        <div className="space-y-4">
          {/* Interactive Preview */}
          <div className="rounded-lg border border-border/60 bg-background/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-foreground">Interactive Meta Preview</div>
              <div className="text-[11px] text-muted-foreground">
                {detail.preview?.expires_at
                  ? `Expires ${new Date(detail.preview.expires_at).toLocaleString()}`
                  : "Test how this Flow renders inside WhatsApp."}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1"
                disabled={acting !== null}
                onClick={() => void handleLifecycleAction("refresh_preview")}
              >
                {acting === "refresh_preview" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Regenerate</span>
              </Button>
              {detail.preview?.preview_url && (
                <Button asChild size="sm" className="h-8 text-xs gap-1">
                  <a href={detail.preview.preview_url} target="_blank" rel="noopener noreferrer">
                    <span>Open Preview</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </Button>
              )}
            </div>
          </div>

          {/* Validation Errors */}
          {detail.validation_errors && detail.validation_errors.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Meta Validation Errors ({detail.validation_errors.length})</span>
              </div>
              <ul className="space-y-1 text-[11px] text-amber-200/90 list-disc pl-4">
                {detail.validation_errors.map((err) => (
                  <li
                    key={`${err.error ?? err.error_type ?? "err"}-${err.message ?? ""}-${err.line_start ?? ""}`}
                  >
                    <span className="font-medium">{err.error || err.error_type || "Error"}:</span>{" "}
                    {err.message || JSON.stringify(err)}
                    {typeof err.line_start === "number" && ` (line ${err.line_start})`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Health Status */}
          {detail.health_status?.can_send_message && (
            <div className="rounded-lg border border-border/60 bg-background/50 p-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">Meta Health Status</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  {detail.health_status.can_send_message === "AVAILABLE" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  <span>{detail.health_status.can_send_message}</span>
                </span>
              </div>
              {detail.health_status.entities?.map((entity, idx) =>
                entity.errors && entity.errors.length > 0 ? (
                  <div key={`${entity.id || idx}`} className="text-[11px] text-amber-300 pt-1">
                    {entity.errors.map((e, eIdx) => (
                      <div key={`${e.error_code ?? "err"}-${e.error_description ?? eIdx}`}>
                        [{e.error_code}] {e.error_description}
                        {e.possible_solution ? ` — ${e.possible_solution}` : ""}
                      </div>
                    ))}
                  </div>
                ) : null,
              )}
            </div>
          )}

          {/* Metadata & Endpoint */}
          <div className="rounded-lg border border-border/60 bg-background/50 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground">Flow Settings</span>
              {isDraft && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  disabled={savingMeta}
                  onClick={() => void handleSaveMetadata()}
                >
                  {savingMeta ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Save className="h-3 w-3" />
                  )}
                  <span>Save Settings</span>
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Flow Name</span>
                <input
                  type="text"
                  value={nameInput}
                  disabled={!isDraft}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground disabled:opacity-60"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground">Data Exchange Endpoint URI (optional)</span>
                <input
                  type="url"
                  value={endpointInput}
                  disabled={!isDraft}
                  placeholder="https://your-domain.com/api/webhooks/whatsapp-flow"
                  onChange={(e) => setEndpointInput(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground disabled:opacity-60"
                />
              </label>
            </div>
          </div>

          {/* Flow JSON */}
          <div className="rounded-lg border border-border/60 bg-background/50 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-foreground">Flow JSON (`flow.json`)</div>
                <div className="text-[11px] text-muted-foreground">
                  {isDraft
                    ? "Editable while in DRAFT. Saving uploads directly to Meta and validates."
                    : "Read-only because this Flow is no longer in DRAFT."}
                </div>
              </div>
              {isDraft && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  disabled={savingJson || !flowJsonText.trim()}
                  onClick={() => void handleSaveJson()}
                >
                  {savingJson ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Save className="h-3 w-3" />
                  )}
                  <span>Save Flow JSON</span>
                </Button>
              )}
            </div>
            <textarea
              value={flowJsonText}
              readOnly={!isDraft}
              onChange={(e) => setFlowJsonText(e.target.value)}
              rows={12}
              spellCheck={false}
              placeholder={loading ? "Loading flow.json..." : "No flow.json asset found."}
              className="w-full rounded-md border border-border bg-background p-2.5 font-mono text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row sm:justify-between gap-2 pt-2">
          <div className="flex items-center gap-2">
            {isDraft &&
              (confirmAction === "delete" ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-400">Delete this draft?</span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={acting !== null}
                    onClick={() => void handleDelete()}
                  >
                    {acting === "delete" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "Confirm"
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setConfirmAction(null)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1 text-rose-400 hover:text-rose-300"
                  disabled={acting !== null}
                  onClick={() => setConfirmAction("delete")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Draft</span>
                </Button>
              ))}

            {isPublished &&
              (confirmAction === "deprecate" ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-400">Deprecate permanently?</span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={acting !== null}
                    onClick={() => void handleLifecycleAction("deprecate")}
                  >
                    {acting === "deprecate" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "Confirm"
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setConfirmAction(null)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1 text-rose-400 hover:text-rose-300"
                  disabled={acting !== null}
                  onClick={() => setConfirmAction("deprecate")}
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>Deprecate Flow</span>
                </Button>
              ))}
          </div>

          <div className="flex items-center gap-2">
            {isDraft && (
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs gap-1"
                disabled={acting !== null}
                onClick={() => void handleLifecycleAction("publish")}
              >
                {acting === "publish" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Rocket className="h-3.5 w-3.5" />
                )}
                <span>Publish Flow</span>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
