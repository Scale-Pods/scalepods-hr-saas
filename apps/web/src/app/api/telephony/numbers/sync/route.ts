import { NextResponse } from "next/server";
import { forwardTelephonyToN8n } from "@/lib/telephony-auth";

export async function POST(req: Request) {
  try {
    return await forwardTelephonyToN8n(req, "telephony/numbers/sync", {});
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
