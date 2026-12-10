"use client";

import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  KeyRound,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  ShoppingCart,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { DialnexaAgentStudio } from "@/components/settings/DialnexaAgentStudio";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emitVoiceChanged, useGuideStep } from "@/lib/voice/setup/bus";

export interface TelephonyPhoneNumber {
  id: string;
  account_id: string;
  provider: string;
  phone_number: string;
  dialnexa_phone_number_id: string;
  country_iso: string | null;
  number_type: string | null;
  source_type: string;
  status: string;
  friendly_name: string | null;
}

interface TelephonyConnection {
  id: string;
  provider: string;
  dialnexa_org_id: string | null;
  key_hint: string | null;
  status: string;
  last_verified_at: string | null;
}

interface PlivoCandidate {
  phone_number?: string;
  phoneNumber?: string;
  number?: string;
  did?: string;
  msisdn?: string;
  telephony_provider_id?: string;
  telephonyProviderId?: string;
  country_iso?: string;
  countryISO?: string;
  country?: string;
  number_type?: string;
  numberType?: string;
  type?: string;
  monthly_rental_rate?: string | number;
  monthlyRentalRate?: string | number;
  rate?: string | number;
  currency?: string;
  city?: string;
  region?: string;
  restriction_text?: string;
  voice_enabled?: boolean;
}

const COUNTRY_REGIONS: Record<string, string[]> = {
  IN: ["Bangalore", "Mumbai"],
  US: [
    "California",
    "New York",
    "Texas",
    "Florida",
    "Illinois",
    "Washington",
    "Georgia",
    "Arizona",
    "Colorado",
    "Nevada",
    "North Carolina",
    "Michigan",
    "Ohio",
    "Pennsylvania",
  ],
};

function getCandidatePhone(item: PlivoCandidate): string {
  const raw = String(
    item.phone_number || item.phoneNumber || item.number || item.did || item.msisdn || "",
  ).trim();
  if (!raw) return "";
  return raw.startsWith("+") ? raw : `+${raw}`;
}

const DIALNEXA_USD_TO_INR_RATE = 120;

function formatMonthlyRateInr(rate?: string | number, currency?: string): string | null {
  if (rate === undefined || rate === null || rate === "") return null;
  const num = Number(rate);
  if (!Number.isFinite(num) || num <= 0) return null;
  const isAlreadyInr = String(currency || "").toUpperCase() === "INR";
  const inr = isAlreadyInr ? num : num * DIALNEXA_USD_TO_INR_RATE;
  return `₹${inr.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} /mo`;
}

type NumberTab = "existing" | "buy" | "sip";

function formatNumberSource(sourceType?: string): string {
  switch (sourceType) {
    case "purchased_plivo":
      return "Purchased";
    case "sip_trunk":
      return "Custom Provider";
    case "workspace_existing":
    default:
      return "Synced from DialNexa";
  }
}

function formatCountryLabel(countryIso?: string | null): string {
  const val = String(countryIso || "")
    .trim()
    .toUpperCase();
  if (!val) return "Global";
  if (val === "91" || val === "IN") return "India (+91)";
  if (val === "1" || val === "US") return "United States (+1)";
  return /^\d+$/.test(val) ? `+${val}` : val;
}

export function DialnexaTelephonySettings({
  accessToken,
  onStatusChange,
  onAgentsChange,
}: {
  accessToken?: string;
  onStatusChange?: (connected: boolean, numbersCount: number) => void;
  onAgentsChange?: (agentsCount: number) => void;
}) {
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [connection, setConnection] = useState<TelephonyConnection | null>(null);
  const [numbers, setNumbers] = useState<TelephonyPhoneNumber[]>([]);
  const [showGuide, setShowGuide] = useState(true);
  const [showKeyForm, setShowKeyForm] = useState(false);

  const [apiKeyInput, setApiKeyInput] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [syncingNumbers, setSyncingNumbers] = useState(false);

  const [activeTab, setActiveTab] = useState<NumberTab>("existing");
  const [mainTab, setMainTab] = useState<"agents" | "numbers" | "connection">("agents");
  const guideStep = useGuideStep();

  useEffect(() => {
    if (guideStep === "setup-1") setMainTab("connection");
    else if (guideStep === "setup-2") setMainTab("numbers");
    else if (guideStep === "setup-3") setMainTab("agents");
  }, [guideStep]);

  // Buy Plivo Number state
  const [searchCountry, setSearchCountry] = useState("IN");
  const [searchRegion, setSearchRegion] = useState("Bangalore");
  const [searching, setSearching] = useState(false);
  const [availableNumbers, setAvailableNumbers] = useState<PlivoCandidate[]>([]);
  const [dialnexaRateInr, setDialnexaRateInr] = useState<number | null>(null);
  const [confirmPurchaseItem, setConfirmPurchaseItem] = useState<PlivoCandidate | null>(null);
  const [purchasingPhone, setPurchasingPhone] = useState<string | null>(null);

  // BYO SIP Trunk state
  const [sipPhone, setSipPhone] = useState("");
  const [sipUri, setSipUri] = useState("");
  const [sipAuthMode, setSipAuthMode] = useState<"credentials" | "ip">("credentials");
  const [sipUser, setSipUser] = useState("");
  const [sipPass, setSipPass] = useState("");
  const [sipNickname, setSipNickname] = useState("");
  const [savingSip, setSavingSip] = useState(false);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (accessToken) {
      h.Authorization = `Bearer ${accessToken}`;
    }
    return h;
  }, [accessToken]);

  const didInitialSyncRef = useRef(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/telephony/status", {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        const isConnected = Boolean(data.connected);
        const list = Array.isArray(data.phone_numbers) ? data.phone_numbers : [];
        setConnected(isConnected);
        setConnection(data.connection || null);
        setNumbers(list);
        onStatusChangeRef.current?.(isConnected, list.length);
        if (!isConnected) {
          setShowKeyForm(true);
        }
      }
    } catch {
      // ignore initial load error
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (didInitialSyncRef.current) return;
    didInitialSyncRef.current = true;
    void loadStatus();
  }, [loadStatus]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyInput.trim()) {
      showErrorToast("Please paste your DialNexa key.");
      return;
    }
    setConnecting(true);
    try {
      const res = await fetch("/api/telephony/connect", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ api_key: apiKeyInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        showErrorToast(data.error || "Could not verify your DialNexa key.");
        return;
      }
      setApiKeyInput("");
      setShowKeyForm(false);
      showToast("DialNexa account connected and phone numbers updated.");
      emitVoiceChanged();
      await loadStatus();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Connection failed");
    } finally {
      setConnecting(false);
    }
  };

  const handleSyncNumbers = async () => {
    setSyncingNumbers(true);
    try {
      const res = await fetch("/api/telephony/numbers/sync", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        showErrorToast(data.error || "Failed to sync numbers from DialNexa.");
        return;
      }
      if (Array.isArray(data.numbers)) {
        setNumbers(data.numbers);
        onStatusChangeRef.current?.(true, data.numbers.length);
      } else {
        await loadStatus();
      }
      showToast("Phone numbers refreshed from DialNexa.");
      emitVoiceChanged();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncingNumbers(false);
    }
  };

  const handleSearchNumbers = async () => {
    setSearching(true);
    setAvailableNumbers([]);
    try {
      const params = new URLSearchParams({
        country_iso: searchCountry,
        type: "local",
      });
      if (searchRegion) {
        params.set("region", searchRegion);
      }
      const res = await fetch(`/api/telephony/numbers/search?${params.toString()}`, {
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        showErrorToast(data.error || "Could not search available numbers.");
        return;
      }
      const list = Array.isArray(data.numbers)
        ? data.numbers
        : Array.isArray(data.objects)
          ? data.objects
          : Array.isArray(data.data?.objects)
            ? data.data.objects
            : Array.isArray(data)
              ? data
              : [];
      setAvailableNumbers(list);
      setDialnexaRateInr(
        typeof data.dialnexa_monthly_rate_inr === "number" &&
          Number.isFinite(data.dialnexa_monthly_rate_inr)
          ? data.dialnexa_monthly_rate_inr
          : null,
      );
      if (list.length === 0) {
        showToast("No phone numbers are available for this country and region right now.");
      }
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const handlePurchase = async (item: PlivoCandidate) => {
    const phoneNum = getCandidatePhone(item);
    if (!phoneNum) {
      showErrorToast("Selected number is missing a phone number.");
      return;
    }
    setPurchasingPhone(phoneNum);
    try {
      const rawIso = String(item.country_iso || item.countryISO || "").trim();
      const countryIso = /^[A-Za-z]{2}$/.test(rawIso) ? rawIso.toUpperCase() : searchCountry;
      const res = await fetch("/api/telephony/numbers/purchase", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          phone_number: phoneNum,
          telephony_provider_id:
            item.telephony_provider_id || item.telephonyProviderId || "mh00mke5j83neo",
          country_iso: countryIso,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        showErrorToast(data.error || "Number purchase failed.");
        return;
      }
      showToast(`Purchased ${phoneNum} successfully!`);
      await loadStatus();
      setActiveTab("existing");
      emitVoiceChanged();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Purchase failed");
    } finally {
      setPurchasingPhone(null);
    }
  };

  const handleAddSipTrunk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sipPhone.trim() || !sipUri.trim()) {
      showErrorToast("Phone number and provider server address are required.");
      return;
    }
    setSavingSip(true);
    try {
      const res = await fetch("/api/telephony/numbers/sip-trunk", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          phone_number: sipPhone.trim(),
          termination_uri: sipUri.trim(),
          auth_mode: sipAuthMode,
          sip_trunk_username: sipUser.trim(),
          sip_trunk_password: sipPass.trim(),
          nickname: sipNickname.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        showErrorToast(data.error || "Could not connect your phone number.");
        return;
      }
      showToast(`Phone number ${sipPhone.trim()} connected!`);
      setSipPhone("");
      setSipUri("");
      setSipUser("");
      setSipPass("");
      setSipNickname("");
      await loadStatus();
      setActiveTab("existing");
      emitVoiceChanged();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : "Could not connect your phone number.");
    } finally {
      setSavingSip(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-[var(--text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading DialNexa telephony configuration...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Sub-Tabs when DialNexa is Connected */}
      {connected && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-1">
          <Button
            type="button"
            size="sm"
            variant={mainTab === "agents" ? "default" : "ghost"}
            onClick={() => setMainTab("agents")}
            className="h-8 gap-1.5 text-xs"
          >
            <Bot className="h-3.5 w-3.5" />
            Voice Agents
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mainTab === "numbers" ? "default" : "ghost"}
            onClick={() => setMainTab("numbers")}
            className="h-8 gap-1.5 text-xs"
          >
            <Phone className="h-3.5 w-3.5" />
            Phone Numbers ({numbers.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mainTab === "connection" ? "default" : "ghost"}
            onClick={() => setMainTab("connection")}
            className="h-8 gap-1.5 text-xs"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Account &amp; Key
          </Button>
        </div>
      )}

      {/* Manual Account Setup Guide */}
      {(!connected || mainTab === "connection") && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-4">
          <button
            type="button"
            onClick={() => setShowGuide((prev) => !prev)}
            className="flex w-full items-center justify-between text-left"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                DialNexa Account Setup Guide
              </span>
            </div>
            {showGuide ? (
              <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />
            )}
          </button>

          {showGuide && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface-0)] p-3">
                <div className="text-xs font-semibold text-[var(--accent)]">
                  Step 1 · Create Account
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Create your account on DialNexa and verify your email address.
                </p>
                <a
                  href="https://app.dialnexa.com"
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  Open DialNexa <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface-0)] p-3">
                <div className="text-xs font-semibold text-[var(--accent)]">
                  Step 2 · Add Credits & Countries
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Add balance to your DialNexa wallet and enable the countries you want to call
                  (such as India or the US).
                </p>
              </div>
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface-0)] p-3">
                <div className="text-xs font-semibold text-[var(--accent)]">
                  Step 3 · Complete Verification
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  To buy new India (+91) numbers, submit your business verification documents in
                  DialNexa first.
                </p>
              </div>
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface-0)] p-3">
                <div className="text-xs font-semibold text-[var(--accent)]">
                  Step 4 · Copy Your Key
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  In DialNexa, go to <strong>Settings → API Keys</strong>, create a key, and paste
                  it below.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* API Key Connection Card */}
      {(!connected || mainTab === "connection") && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-0)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-[var(--accent)]" />
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                    DialNexa Account Key
                  </h4>
                  {connected ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" /> Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-400">
                      Not Connected
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {connected && connection?.key_hint
                    ? `Your account key is saved securely (${connection.key_hint}).`
                    : "Paste your DialNexa key below. It is saved securely and never shown again."}
                </p>
              </div>
            </div>

            {connected && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowKeyForm((prev) => !prev)}
              >
                {showKeyForm ? "Cancel" : "Update Key"}
              </Button>
            )}
          </div>

          {(showKeyForm || !connected) && (
            <form onSubmit={handleConnect} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Paste your DialNexa key here"
                autoComplete="off"
                className="flex-1"
              />
              <Button type="submit" disabled={connecting}>
                {connecting ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Key"
                )}
              </Button>
            </form>
          )}
        </div>
      )}

      {/* Phone Number Provisioning (3 Tabs) */}
      {connected && mainTab === "numbers" && (
        <div
          data-guide="setup-2 setup-number"
          className="rounded-lg border border-[var(--border)] bg-[var(--surface-0)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={activeTab === "existing" ? "default" : "ghost"}
                onClick={() => setActiveTab("existing")}
              >
                <Phone className="mr-1.5 h-3.5 w-3.5" />
                My Numbers ({numbers.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={activeTab === "buy" ? "default" : "ghost"}
                onClick={() => setActiveTab("buy")}
              >
                <ShoppingCart className="mr-1.5 h-3.5 w-3.5" />
                Buy New Number
              </Button>
              <Button
                type="button"
                size="sm"
                variant={activeTab === "sip" ? "default" : "ghost"}
                onClick={() => setActiveTab("sip")}
              >
                <Server className="mr-1.5 h-3.5 w-3.5" />
                Use Another Provider
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={syncingNumbers}
              onClick={handleSyncNumbers}
            >
              {syncingNumbers ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              )}
              Refresh Numbers
            </Button>
          </div>

          {/* Tab 1: Existing Numbers */}
          {activeTab === "existing" && (
            <div className="mt-4 space-y-2">
              {numbers.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No phone numbers found in your DialNexa account yet. Buy a new number or connect
                  one from another provider using the tabs above.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">
                  {numbers.map((num) => (
                    <div
                      key={num.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                          {num.phone_number}
                        </span>
                        {num.friendly_name && (
                          <span className="ml-2 text-[var(--text-secondary)]">
                            ({num.friendly_name})
                          </span>
                        )}
                        <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                          {formatCountryLabel(num.country_iso)} ·{" "}
                          {formatNumberSource(num.source_type)}
                        </div>
                      </div>
                      <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium capitalize text-emerald-400">
                        {num.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Buy Plivo Number */}
          {activeTab === "buy" && (
            <div className="mt-4 space-y-4">
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                Make sure your DialNexa wallet has enough balance and business verification is
                approved for the selected country before buying.
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label
                    htmlFor="dialnexa-search-country"
                    className="mb-1 block text-xs text-[var(--text-secondary)]"
                  >
                    Country
                  </label>
                  <select
                    id="dialnexa-search-country"
                    value={searchCountry}
                    onChange={(e) => {
                      const nextCountry = e.target.value;
                      setSearchCountry(nextCountry);
                      setSearchRegion(COUNTRY_REGIONS[nextCountry]?.[0] || "");
                    }}
                    className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    <option value="IN">India (IN)</option>
                    <option value="US">United States (US)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="dialnexa-search-region"
                    className="mb-1 block text-xs text-[var(--text-secondary)]"
                  >
                    Region
                  </label>
                  <select
                    id="dialnexa-search-region"
                    value={searchRegion}
                    onChange={(e) => setSearchRegion(e.target.value)}
                    className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    {(COUNTRY_REGIONS[searchCountry] || []).map((reg) => (
                      <option key={reg} value={reg}>
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>
                <Button type="button" onClick={handleSearchNumbers} disabled={searching}>
                  {searching ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Searching...
                    </>
                  ) : (
                    <>
                      <Search className="mr-1.5 h-3.5 w-3.5" />
                      Search Available Numbers
                    </>
                  )}
                </Button>
              </div>

              {availableNumbers.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    Select a Number
                  </div>
                  <div className="max-h-72 overflow-y-auto rounded-md border border-[var(--border)]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="sticky top-0 border-b border-[var(--border)] bg-[var(--surface-1)] text-[11px] font-medium text-[var(--text-secondary)]">
                        <tr>
                          <th className="px-3 py-2">Number</th>
                          <th className="px-3 py-2">Region</th>
                          <th className="px-3 py-2 text-right">Monthly Rate</th>
                          <th className="px-3 py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {availableNumbers.map((item, idx) => {
                          const phoneNum = getCandidatePhone(item);
                          const regionLabel =
                            item.city ||
                            item.region ||
                            item.country_iso ||
                            item.countryISO ||
                            item.country ||
                            "-";
                          const rateInr =
                            dialnexaRateInr !== null
                              ? `₹${dialnexaRateInr.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} /mo`
                              : formatMonthlyRateInr(
                                  item.monthly_rental_rate ?? item.monthlyRentalRate ?? item.rate,
                                  item.currency,
                                ) || "-";
                          return (
                            <tr
                              key={phoneNum || `cand-${idx}`}
                              className="hover:bg-[var(--surface-1)]/60"
                            >
                              <td className="px-3 py-2.5 font-mono text-sm font-semibold text-[var(--text-primary)]">
                                {phoneNum || "Unknown"}
                              </td>
                              <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                                {regionLabel}
                              </td>
                              <td className="px-3 py-2.5 text-right font-medium text-[var(--text-primary)]">
                                {rateInr}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={purchasingPhone === phoneNum}
                                  onClick={() => setConfirmPurchaseItem(item)}
                                >
                                  {purchasingPhone === phoneNum ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    "Buy Number"
                                  )}
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Monthly charges apply based on the selected number.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: BYO SIP Trunk (Another Provider) */}
          {activeTab === "sip" && (
            <div className="mt-4 space-y-4">
              <div className="rounded-md border border-[var(--border)] bg-[var(--surface-1)] p-3 text-xs text-[var(--text-secondary)]">
                <p className="font-semibold text-[var(--text-primary)]">
                  How to Connect a Number from Another Provider (Twilio, Exotel, Telnyx, Plivo,
                  etc.):
                </p>
                <ol className="mt-1.5 list-inside list-decimal space-y-1">
                  <li>
                    In your phone provider&apos;s dashboard, turn on outbound calling and copy your{" "}
                    <strong>Server Address</strong> (for example:{" "}
                    <code>mytrunk.pstn.twilio.com</code>).
                  </li>
                  <li>
                    Choose how DialNexa should sign in: either create a{" "}
                    <strong>Username &amp; Password</strong> (recommended) or allow DialNexa&apos;s
                    IP address in your provider settings.
                  </li>
                  <li>
                    Make sure your phone number (with country code, e.g. <code>+14155551234</code>)
                    is linked to that setup.
                  </li>
                  <li>Enter those details below to add the number to your DialNexa account.</li>
                </ol>
              </div>

              <form onSubmit={handleAddSipTrunk} className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="dialnexa-sip-phone"
                    className="mb-1 block text-xs text-[var(--text-secondary)]"
                  >
                    Phone Number (with country code) *
                  </label>
                  <Input
                    id="dialnexa-sip-phone"
                    value={sipPhone}
                    onChange={(e) => setSipPhone(e.target.value)}
                    placeholder="+14155551234"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="dialnexa-sip-uri"
                    className="mb-1 block text-xs text-[var(--text-secondary)]"
                  >
                    Provider Server Address *
                  </label>
                  <Input
                    id="dialnexa-sip-uri"
                    value={sipUri}
                    onChange={(e) => setSipUri(e.target.value)}
                    placeholder="your-trunk.pstn.twilio.com"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="dialnexa-sip-auth-mode"
                    className="mb-1 block text-xs text-[var(--text-secondary)]"
                  >
                    Sign-In Method
                  </label>
                  <select
                    id="dialnexa-sip-auth-mode"
                    value={sipAuthMode}
                    onChange={(e) => setSipAuthMode(e.target.value === "ip" ? "ip" : "credentials")}
                    className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    <option value="credentials">Username & Password</option>
                    <option value="ip">IP Allowlist</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="dialnexa-sip-nickname"
                    className="mb-1 block text-xs text-[var(--text-secondary)]"
                  >
                    Label (optional)
                  </label>
                  <Input
                    id="dialnexa-sip-nickname"
                    value={sipNickname}
                    onChange={(e) => setSipNickname(e.target.value)}
                    placeholder="US Recruiting Line"
                  />
                </div>

                {sipAuthMode === "credentials" && (
                  <>
                    <div>
                      <label
                        htmlFor="dialnexa-sip-username"
                        className="mb-1 block text-xs text-[var(--text-secondary)]"
                      >
                        Username *
                      </label>
                      <Input
                        id="dialnexa-sip-username"
                        value={sipUser}
                        onChange={(e) => setSipUser(e.target.value)}
                        placeholder="username"
                        required
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="dialnexa-sip-password"
                        className="mb-1 block text-xs text-[var(--text-secondary)]"
                      >
                        Password *
                      </label>
                      <Input
                        id="dialnexa-sip-password"
                        type="password"
                        value={sipPass}
                        onChange={(e) => setSipPass(e.target.value)}
                        placeholder="••••••••"
                        required
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-2">
                  <Button type="submit" disabled={savingSip}>
                    {savingSip ? (
                      <>
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Connecting Number...
                      </>
                    ) : (
                      <>
                        <Plus className="mr-1.5 h-3.5 w-3.5" />
                        Add Number
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Voice AI Agents Studio (Create & Customize Agents in Settings) */}
      {connected && (
        <div
          id="voice-agents"
          data-guide="setup-3 setup-agent setup-connect-number"
          className={mainTab === "agents" ? "" : "hidden"}
        >
          <DialnexaAgentStudio
            accessToken={accessToken}
            numbers={numbers}
            onAgentsChange={onAgentsChange}
            onGoToPhoneNumbers={() => setMainTab("numbers")}
          />
        </div>
      )}

      {/* Purchase Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(confirmPurchaseItem)}
        onOpenChange={(open) => {
          if (!open) setConfirmPurchaseItem(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Phone Number Purchase</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  You are about to purchase{" "}
                  <strong className="font-mono text-foreground">
                    {confirmPurchaseItem ? getCandidatePhone(confirmPurchaseItem) : ""}
                  </strong>
                  {confirmPurchaseItem?.city || confirmPurchaseItem?.region
                    ? ` (${[confirmPurchaseItem.city, confirmPurchaseItem.region].filter(Boolean).join(", ")})`
                    : ""}
                  .
                </p>
                {confirmPurchaseItem?.restriction_text && (
                  <p className="rounded-md border border-[var(--border)] bg-[var(--surface-1)] p-2.5 text-xs text-[var(--text-secondary)]">
                    {confirmPurchaseItem.restriction_text}
                  </p>
                )}
                {confirmPurchaseItem &&
                  (dialnexaRateInr !== null ||
                    formatMonthlyRateInr(
                      confirmPurchaseItem.monthly_rental_rate ??
                        confirmPurchaseItem.monthlyRentalRate ??
                        confirmPurchaseItem.rate,
                      confirmPurchaseItem.currency,
                    )) && (
                    <p>
                      Monthly recurring charge:{" "}
                      <strong className="text-foreground">
                        {dialnexaRateInr !== null
                          ? `₹${dialnexaRateInr.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} /mo`
                          : formatMonthlyRateInr(
                              confirmPurchaseItem.monthly_rental_rate ??
                                confirmPurchaseItem.monthlyRentalRate ??
                                confirmPurchaseItem.rate,
                              confirmPurchaseItem.currency,
                            )}
                      </strong>
                    </p>
                  )}
                <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                  This action immediately charges your DialNexa wallet and provisions the number in
                  your workspace. Make sure your DialNexa wallet has sufficient balance and Business
                  KYC is approved for this country.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmPurchaseItem) {
                  const target = confirmPurchaseItem;
                  setConfirmPurchaseItem(null);
                  void handlePurchase(target);
                }
              }}
            >
              Confirm &amp; Purchase
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
