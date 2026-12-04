import { NextResponse } from "next/server";
import { forwardTelephonyToN8n } from "@/lib/telephony-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const country_iso = (searchParams.get("country_iso") || "IN").toUpperCase();
    const type = searchParams.get("type") || "local";
    const region = (searchParams.get("region") || "").trim();

    return await forwardTelephonyToN8n(req, "telephony/numbers/search", {
      country_iso,
      type,
      ...(region ? { region } : {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
