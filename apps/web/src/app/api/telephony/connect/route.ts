import { NextResponse } from "next/server";
import { forwardTelephonyToN8n } from "@/lib/telephony-auth";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { api_key?: string };
    const apiKey = typeof body?.api_key === "string" ? body.api_key.trim() : "";

    if (!apiKey) {
      return NextResponse.json({ error: "DialNexa API key is required" }, { status: 400 });
    }

    return await forwardTelephonyToN8n(req, "telephony/connect", {
      api_key: apiKey,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
