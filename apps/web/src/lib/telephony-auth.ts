import { createClient, type User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getEnv } from "@/env";
import { requireIntegrationTier } from "@/lib/channel-integrations";
import { callN8nGateway } from "@/lib/n8n-gateway";
import { supabaseServer } from "@/lib/supabase/server";

export interface TelephonyAuthContext {
  user: User;
  accessToken: string;
}

/**
 * Resolves the authenticated Supabase user and JWT access token from either an
 * explicit Authorization header or Next.js session cookies.
 */
export async function resolveTelephonyAuth(
  req: Request,
  options?: { allowBelowGrowth?: boolean },
): Promise<{ auth: TelephonyAuthContext } | { errorResponse: NextResponse }> {
  let token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  let user: User | null = null;

  if (token) {
    const env = getEnv();
    const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data } = await client.auth.getUser(token);
    user = data.user;
  } else {
    const serverClient = await supabaseServer();
    const { data: userData } = await serverClient.auth.getUser();
    user = userData.user;
    if (user) {
      const { data: sessionData } = await serverClient.auth.getSession();
      token = sessionData.session?.access_token || "";
    }
  }

  if (!user || !token) {
    return {
      errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  if (!options?.allowBelowGrowth) {
    const tierError = await requireIntegrationTier(user.id, "voice");
    if (tierError) {
      return { errorResponse: tierError };
    }
  }

  return { auth: { user, accessToken: token } };
}

/**
 * Forwards an authenticated telephony operation to n8n so all DialNexa API
 * requests and key decryption execute exclusively inside n8n.
 */
export async function forwardTelephonyToN8n(
  req: Request,
  n8nPath: string,
  body: Record<string, unknown>,
): Promise<NextResponse> {
  const authResult = await resolveTelephonyAuth(req);
  if ("errorResponse" in authResult) {
    return authResult.errorResponse;
  }

  const { user, accessToken } = authResult.auth;
  const { response, payload } = await callN8nGateway(n8nPath, accessToken, {
    ...body,
    account_id: user.id,
  });

  if (!response.ok) {
    const errObj =
      payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)
        : { error: String(payload || "n8n telephony request failed") };
    return NextResponse.json(
      {
        error: String(errObj.error || errObj.message || "Telephony workflow error"),
        details: errObj,
      },
      { status: response.status >= 400 ? response.status : 502 },
    );
  }

  return NextResponse.json(payload ?? { success: true });
}
