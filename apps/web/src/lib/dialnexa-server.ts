import crypto from "node:crypto";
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
