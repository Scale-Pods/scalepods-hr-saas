import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "@/env";

export function getInsightsAdminEmails(): string[] {
  const env = getEnv();
  const raw = env.INSIGHTS_ADMIN_EMAILS || process.env.INSIGHTS_ADMIN_EMAILS || "";
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isInsightsAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const admins = getInsightsAdminEmails();
  if (admins.length === 0) return false;
  return admins.includes(email.trim().toLowerCase());
}

export function getAnalyticsServiceClient(): SupabaseClient | null {
  const env = getEnv();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return null;

  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Resolves auth.users UUIDs for INSIGHTS_ADMIN_EMAILS so their events are excluded
 * from analytics aggregations even if they happened to be recorded earlier.
 */
export async function getExcludedAdminUserIds(serviceClient: SupabaseClient): Promise<string[]> {
  const admins = new Set(getInsightsAdminEmails());
  if (admins.size === 0) return [];

  try {
    const { data, error } = await serviceClient.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (error || !data?.users) return [];
    return data.users.filter((u) => u.email && admins.has(u.email.toLowerCase())).map((u) => u.id);
  } catch {
    return [];
  }
}
