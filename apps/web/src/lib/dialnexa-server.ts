import crypto from "node:crypto";
import { TIER_LIMITS, type Tier } from "@scalepods/core";
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_DIALNEXA_API_KEY } from "./dialnexa";

/**
 * Resolves the workspace's DialNexa API key from encrypted `dialnexa_credentials`
 * (using the exact AES-256-GCM format as n8n Flow 21), falling back to env/default key.
 */
export async function resolveWorkspaceDialnexaApiKey(accountId?: string | null): Promise<string> {
  const fallback = process.env.DIALNEXA_API_KEY || DEFAULT_DIALNEXA_API_KEY;
  if (!accountId || !/^[0-9a-f-]{36}$/i.test(accountId)) return fallback;

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) return fallback;

    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: row } = await admin
      .from("dialnexa_credentials")
      .select("api_key_ciphertext, api_key_iv, api_key_tag")
      .eq("account_id", accountId)
      .maybeSingle();

    if (!row?.api_key_ciphertext || !row?.api_key_iv || !row?.api_key_tag) {
      return fallback;
    }

    const rawEncKey = (
      process.env.TELEPHONY_ENCRYPTION_KEY || "scalepods-dialnexa-32byte-key!!"
    ).trim();
    const keyBytes = /^[0-9a-f]{64}$/i.test(rawEncKey)
      ? Buffer.from(rawEncKey, "hex")
      : crypto.createHash("sha256").update(rawEncKey, "utf8").digest();

    const iv = Buffer.from(row.api_key_iv, "hex");
    const ct = Buffer.from(row.api_key_ciphertext, "hex");
    const tag = Buffer.from(row.api_key_tag, "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", keyBytes, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
    return decrypted || fallback;
  } catch {
    return fallback;
  }
}

export interface VoiceCallLimitCheckResult {
  allowed: boolean;
  tier: Tier;
  limit: number | null;
  currentCount: number;
  error?: string;
}

const VALID_VOICE_TIERS = new Set<Tier>(["free", "basic", "growth", "enterprise"]);

/**
 * Enforces the monthly AI voice call cap (e.g. 100 on Basic, 200 on Growth,
 * 0 on Free, unlimited on Enterprise) regardless of whether the workspace uses
 * ScalePods' DialNexa line or its own connected DialNexa account.
 */
export async function checkMonthlyVoiceCallLimit(
  accountId?: string | null,
): Promise<VoiceCallLimitCheckResult | null> {
  if (!accountId || !/^[0-9a-f-]{36}$/i.test(accountId)) return null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;

  try {
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: acc } = await admin
      .from("accounts")
      .select("tier")
      .eq("id", accountId)
      .maybeSingle();

    const rawTier = String(acc?.tier || "free").toLowerCase() as Tier;
    const tier: Tier = VALID_VOICE_TIERS.has(rawTier) ? rawTier : "free";
    const limits = TIER_LIMITS[tier];
    const limit = limits.aiVoiceScreening;

    if (limit === null) {
      return { allowed: true, tier, limit: null, currentCount: 0 };
    }

    if (limit === 0) {
      return {
        allowed: false,
        tier,
        limit: 0,
        currentCount: 0,
        error: `AI voice calls are not included on the ${limits.label} plan. Please upgrade to Basic or higher.`,
      };
    }

    const now = new Date();
    const startOfMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    ).toISOString();

    const { count, error: countErr } = await admin
      .from("outreach_log")
      .select("id", { count: "exact", head: true })
      .eq("account_id", accountId)
      .eq("channel", "voice_call")
      .gte("sent_at", startOfMonth);

    if (countErr) {
      console.warn("[checkMonthlyVoiceCallLimit] Failed to count outreach_log:", countErr);
      return null;
    }

    const currentCount = count ?? 0;
    if (currentCount >= limit) {
      return {
        allowed: false,
        tier,
        limit,
        currentCount,
        error: `Monthly AI voice call limit reached (${limit} calls/month on the ${limits.label} plan).`,
      };
    }

    return { allowed: true, tier, limit, currentCount };
  } catch (err) {
    console.warn("[checkMonthlyVoiceCallLimit] Error checking voice call limit:", err);
    return null;
  }
}
