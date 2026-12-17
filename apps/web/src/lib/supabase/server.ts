import type { Database } from "@scalepods/core";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getEnv } from "@/env";

export type SupabaseServerClient = ReturnType<typeof createServerClient<Database>>;

/**
 * RLS-scoped server client bound to Next.js cookies. Server Components read
 * initial data directly through this (no client-side waterfall on first paint).
 */
export async function supabaseServer(): Promise<SupabaseServerClient> {
  const cookieStore = await cookies();
  const env = getEnv();

  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component. Safe to ignore: middleware
            // refreshes the session cookie on every request.
          }
        },
      },
    },
  );
}

/**
 * Resolves the authenticated Supabase user and an RLS-scoped client from either
 * an explicit `Authorization: Bearer <token>` header or Next.js session cookies.
 */
export async function requireAuthenticatedSupabase(
  req: Request,
): Promise<{ user: User; supabase: SupabaseClient } | { errorResponse: NextResponse }> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  const env = getEnv();

  if (token) {
    const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const {
      data: { user },
    } = await client.auth.getUser(token);
    if (!user) {
      return { errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    return { user, supabase: client };
  }

  try {
    const serverClient = await supabaseServer();
    const {
      data: { user },
    } = await serverClient.auth.getUser();
    if (!user) {
      return { errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    return { user, supabase: serverClient as unknown as SupabaseClient };
  } catch {
    return { errorResponse: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
}
