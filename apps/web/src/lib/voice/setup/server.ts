import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { getEnv } from "@/env";
import { getVoiceGuideStep } from "./steps";
import type {
  Live,
  SetupFlags,
  VoiceGuideEventType,
  VoiceGuideState,
  VoiceGuideStatus,
} from "./types";

export const STEP_ID_REGEX = /^[a-z0-9-]{1,40}$/;

export function isValidStepId(id: unknown): id is string {
  return typeof id === "string" && STEP_ID_REGEX.test(id);
}

/**
 * Returns true if the authenticated session is an admin/developer impersonation session.
 */
export function isImpersonatedSession(user: User, accessToken?: string): boolean {
  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  const userMeta = (user.user_metadata ?? {}) as Record<string, unknown>;
  if (
    appMeta.impersonated === true ||
    appMeta.impersonating === true ||
    appMeta.impersonated_by ||
    appMeta.impersonator_id ||
    userMeta.impersonated === true
  ) {
    return true;
  }

  if (accessToken && accessToken.includes(".")) {
    try {
      const parts = accessToken.split(".");
      if (parts.length >= 2) {
        const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
        const decoded = JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as Record<
          string,
          unknown
        >;
        if (
          decoded.impersonated === true ||
          decoded.impersonating === true ||
          decoded.impersonator_id ||
          decoded.act
        ) {
          return true;
        }
      }
    } catch {
      // Ignore malformed JWT payloads
    }
  }

  return false;
}

export function getVoiceAdminClient(): SupabaseClient | null {
  const env = getEnv();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return null;
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });
}

export function parseVoiceGuideMetadata(
  userMetadata: Record<string, unknown> | undefined | null,
): VoiceGuideState | null {
  const raw = userMetadata?.voice_guide;
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const validStatuses: VoiceGuideStatus[] = ["active", "paused", "done", "skipped"];
  const status: VoiceGuideStatus = validStatuses.includes(obj.status as VoiceGuideStatus)
    ? (obj.status as VoiceGuideStatus)
    : "done";
  const stepId = getVoiceGuideStep(typeof obj.stepId === "string" ? obj.stepId : undefined).id;
  const maxStepId = getVoiceGuideStep(
    typeof obj.maxStepId === "string" ? obj.maxStepId : stepId,
  ).id;

  return { status, stepId, maxStepId };
}

export async function readUserVoiceGuide(
  user: User,
  adminClient: SupabaseClient | null = getVoiceAdminClient(),
): Promise<{ state: VoiceGuideState | null; userMetadata: Record<string, unknown> }> {
  if (adminClient) {
    try {
      const { data } = await adminClient.auth.admin.getUserById(user.id);
      if (data?.user) {
        const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
        return { state: parseVoiceGuideMetadata(meta), userMetadata: meta };
      }
    } catch {
      // Fall back to JWT user_metadata
    }
  }
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  return { state: parseVoiceGuideMetadata(meta), userMetadata: meta };
}

export async function writeUserVoiceGuide(
  userId: string,
  existingUserMetadata: Record<string, unknown>,
  nextState: VoiceGuideState,
  adminClient: SupabaseClient | null = getVoiceAdminClient(),
): Promise<VoiceGuideState> {
  if (!adminClient) {
    throw new Error("Server configuration missing SUPABASE_SERVICE_ROLE_KEY");
  }
  const mergedMetadata = {
    ...existingUserMetadata,
    voice_guide: nextState,
  };
  const { error } = await adminClient.auth.admin.updateUserById(userId, {
    user_metadata: mergedMetadata,
  });
  if (error) {
    throw error;
  }
  return nextState;
}

export async function recordVoiceGuideEvent(
  params: {
    userId: string;
    workspaceId: string;
    stepId: string;
    event: VoiceGuideEventType;
    isImpersonated: boolean;
  },
  adminClient: SupabaseClient | null = getVoiceAdminClient(),
): Promise<void> {
  if (params.isImpersonated || !adminClient) return;
  try {
    await adminClient.from("voice_guide_events").insert({
      user_id: params.userId,
      workspace_id: params.workspaceId,
      step_id: params.stepId,
      event: params.event,
    });
  } catch {
    // Non-fatal analytics write
  }
}

export async function readWorkspaceVoiceSetupFlags(
  workspaceId: string,
  adminClient: SupabaseClient | null = getVoiceAdminClient(),
): Promise<SetupFlags> {
  if (!adminClient) return {};
  try {
    const { data, error } = await adminClient
      .from("workspace_settings")
      .select("setting_value")
      .eq("account_id", workspaceId)
      .eq("setting_key", "voice.setup")
      .maybeSingle();
    if (!error && data?.setting_value && typeof data.setting_value === "object") {
      return data.setting_value as SetupFlags;
    }
  } catch {
    // Fall back to user_metadata.voice_setup_flags if workspace_settings is not migrated yet
  }
  try {
    const { data: userRes } = await adminClient.auth.admin.getUserById(workspaceId);
    const metaFlags = userRes?.user?.user_metadata?.voice_setup_flags;
    if (metaFlags && typeof metaFlags === "object") {
      return metaFlags as SetupFlags;
    }
  } catch {
    // Ignore fallback failure
  }
  return {};
}

export async function writeWorkspaceVoiceSetupFlags(
  workspaceId: string,
  patch: Partial<SetupFlags>,
  adminClient: SupabaseClient | null = getVoiceAdminClient(),
): Promise<SetupFlags> {
  if (!adminClient) {
    throw new Error("Server configuration missing SUPABASE_SERVICE_ROLE_KEY");
  }
  const current = await readWorkspaceVoiceSetupFlags(workspaceId, adminClient);
  const next: SetupFlags = { ...current, ...patch };
  try {
    const { error } = await adminClient.from("workspace_settings").upsert(
      {
        account_id: workspaceId,
        setting_key: "voice.setup",
        setting_value: next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "account_id,setting_key" },
    );
    if (!error) {
      return next;
    }
  } catch {
    // Fall back to user_metadata.voice_setup_flags if workspace_settings is not migrated yet
  }

  const { data: userRes } = await adminClient.auth.admin.getUserById(workspaceId);
  const existingMeta = (userRes?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const { error: metaErr } = await adminClient.auth.admin.updateUserById(workspaceId, {
    user_metadata: {
      ...existingMeta,
      voice_setup_flags: next,
    },
  });
  if (metaErr) {
    throw metaErr;
  }
  return next;
}

// 4-second server cache & in-flight deduplication per workspace
const CACHE_TTL_MS = 4000;
const statusCache = new Map<string, { expiresAt: number; data: Live }>();
const inFlightRequests = new Map<string, Promise<Live>>();

export function clearVoiceSetupStatusCache(workspaceId?: string): void {
  if (workspaceId) {
    statusCache.delete(workspaceId);
    inFlightRequests.delete(workspaceId);
  } else {
    statusCache.clear();
    inFlightRequests.clear();
  }
}

async function computeLiveSetupStatus(
  workspaceId: string,
  adminClient: SupabaseClient | null,
): Promise<Live> {
  if (!adminClient) {
    return {
      dialnexaConnected: false,
      kycConfirmed: false,
      phoneNumbersCount: 0,
      agentsCount: 0,
      voiceCampaignsCount: 0,
      firstCallPlaced: null,
      flags: {},
    };
  }

  const [connRes, phonesRes, campaignsRes, flags, credRes] = await Promise.all([
    adminClient
      .from("telephony_connections")
      .select("status, kyc_confirmed")
      .eq("account_id", workspaceId)
      .maybeSingle(),
    adminClient
      .from("phone_numbers")
      .select("id", { count: "exact", head: true })
      .eq("account_id", workspaceId)
      .neq("status", "released"),
    adminClient
      .from("campaigns")
      .select("id", { count: "exact", head: true })
      .eq("account_id", workspaceId)
      .not("dialnexa_agent_id", "is", null),
    readWorkspaceVoiceSetupFlags(workspaceId, adminClient),
    adminClient
      .from("dialnexa_credentials")
      .select("account_id")
      .eq("account_id", workspaceId)
      .maybeSingle(),
  ]);

  const dialnexaConnected =
    connRes.data?.status === "connected" || Boolean(credRes.data?.account_id);
  const kycConfirmed = Boolean(connRes.data?.kyc_confirmed);
  let phoneNumbersCount = phonesRes.count ?? 0;
  const voiceCampaignsCount = campaignsRes.count ?? 0;

  let agentsCount = 0;
  if (dialnexaConnected) {
    try {
      const { resolveWorkspaceDialnexaApiKey } = await import("@/lib/dialnexa-server");
      const apiKey = await resolveWorkspaceDialnexaApiKey(workspaceId);
      if (apiKey) {
        const [agentsRes, apiPhonesRes] = await Promise.all([
          fetch("https://api.dialnexa.com/v1/agents", {
            headers: { Authorization: `Bearer ${apiKey}` },
            cache: "no-store",
          }).catch(() => null),
          fetch("https://api.dialnexa.com/v1/organization-phone-numbers?limit=100", {
            headers: { Authorization: `Bearer ${apiKey}` },
            cache: "no-store",
          }).catch(() => null),
        ]);
        if (agentsRes?.ok) {
          const json = (await agentsRes.json().catch(() => null)) as {
            data?: { agents?: unknown[]; items?: unknown[] } | unknown[];
            agents?: unknown[];
          } | null;
          const nestedData = !Array.isArray(json?.data) ? json?.data : undefined;
          const list = Array.isArray(json?.data)
            ? json.data
            : Array.isArray(nestedData?.agents)
              ? nestedData.agents
              : Array.isArray(nestedData?.items)
                ? nestedData.items
                : Array.isArray(json?.agents)
                  ? json.agents
                  : Array.isArray(json)
                    ? json
                    : [];
          agentsCount = list.length;
        }
        if (apiPhonesRes?.ok) {
          const pJson = (await apiPhonesRes.json().catch(() => null)) as {
            data?: { items?: unknown[]; phone_numbers?: unknown[] } | unknown[];
            phone_numbers?: unknown[];
          } | null;
          const nestedPhones = !Array.isArray(pJson?.data) ? pJson?.data : undefined;
          const pList = Array.isArray(pJson?.data)
            ? pJson.data
            : Array.isArray(nestedPhones?.items)
              ? nestedPhones.items
              : Array.isArray(nestedPhones?.phone_numbers)
                ? nestedPhones.phone_numbers
                : Array.isArray(pJson?.phone_numbers)
                  ? pJson.phone_numbers
                  : Array.isArray(pJson)
                    ? pJson
                    : [];
          phoneNumbersCount = Math.max(phoneNumbersCount, pList.length);
        }
      }
    } catch {
      // Non-fatal if DialNexa API is unreachable
    }
  }

  return {
    dialnexaConnected,
    kycConfirmed,
    phoneNumbersCount,
    agentsCount,
    voiceCampaignsCount,
    firstCallPlaced: null,
    flags,
  };
}

export async function getCachedVoiceSetupStatus(
  workspaceId: string,
  options: { fresh?: boolean; adminClient?: SupabaseClient | null } = {},
): Promise<Live> {
  const now = Date.now();
  if (!options.fresh) {
    const cached = statusCache.get(workspaceId);
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }
  }

  const existingInFlight = inFlightRequests.get(workspaceId);
  if (existingInFlight && !options.fresh) {
    return existingInFlight;
  }

  const adminClient =
    options.adminClient !== undefined ? options.adminClient : getVoiceAdminClient();
  const promise = computeLiveSetupStatus(workspaceId, adminClient)
    .then((data) => {
      statusCache.set(workspaceId, { expiresAt: Date.now() + CACHE_TTL_MS, data });
      inFlightRequests.delete(workspaceId);
      return data;
    })
    .catch((err) => {
      inFlightRequests.delete(workspaceId);
      throw err;
    });

  inFlightRequests.set(workspaceId, promise);
  return promise;
}
