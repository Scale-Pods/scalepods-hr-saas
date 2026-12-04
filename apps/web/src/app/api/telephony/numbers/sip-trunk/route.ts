import { NextResponse } from "next/server";
import { forwardTelephonyToN8n } from "@/lib/telephony-auth";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      phone_number?: string;
      termination_uri?: string;
      auth_mode?: "credentials" | "ip";
      sip_trunk_username?: string;
      sip_trunk_password?: string;
      nickname?: string;
    };

    const phoneNumber = typeof body?.phone_number === "string" ? body.phone_number.trim() : "";
    const terminationUri =
      typeof body?.termination_uri === "string" ? body.termination_uri.trim() : "";
    const authMode = body?.auth_mode === "ip" ? "ip" : "credentials";

    if (!phoneNumber || !terminationUri) {
      return NextResponse.json(
        { error: "phone_number and termination_uri are required" },
        { status: 400 },
      );
    }

    if (authMode === "credentials" && (!body?.sip_trunk_username || !body?.sip_trunk_password)) {
      return NextResponse.json(
        { error: "sip_trunk_username and sip_trunk_password are required for credential auth" },
        { status: 400 },
      );
    }

    return await forwardTelephonyToN8n(req, "telephony/numbers/sip-trunk", {
      phone_number: phoneNumber,
      termination_uri: terminationUri,
      auth_mode: authMode,
      sip_trunk_username: body?.sip_trunk_username || "",
      sip_trunk_password: body?.sip_trunk_password || "",
      nickname: body?.nickname || "",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
