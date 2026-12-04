import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { resolveTelephonyAuth } from "@/lib/telephony-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const supabase = await supabaseServer();
    const accountId = authResult.auth.user.id;

    const [{ data: connection, error: connErr }, { data: numbers, error: numErr }] =
      await Promise.all([
        supabase
          .from("telephony_connections")
          .select(
            "account_id, dialnexa_org_id, key_hint, kyc_confirmed, status, created_at, updated_at",
          )
          .eq("account_id", accountId)
          .maybeSingle(),
        supabase
          .from("phone_numbers")
          .select(
            "id, account_id, provider, phone_number, dialnexa_phone_number_id, country_iso, source_type, monthly_cost_cents, status, created_at",
          )
          .eq("account_id", accountId)
          .order("created_at", { ascending: false }),
      ]);

    if (connErr) {
      return NextResponse.json({ error: connErr.message }, { status: 500 });
    }
    if (numErr) {
      return NextResponse.json({ error: numErr.message }, { status: 500 });
    }

    return NextResponse.json({
      connected: Boolean(connection && connection.status === "connected"),
      connection: connection || null,
      phone_numbers: numbers || [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
