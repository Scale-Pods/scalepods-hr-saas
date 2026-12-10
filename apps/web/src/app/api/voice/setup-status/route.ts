import { NextResponse } from "next/server";
import { resolveTelephonyAuth } from "@/lib/telephony-auth";
import { getCachedVoiceSetupStatus } from "@/lib/voice/setup/server";

export async function GET(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const url = new URL(req.url);
    const fresh = url.searchParams.get("fresh") === "1";
    const status = await getCachedVoiceSetupStatus(authResult.auth.user.id, { fresh });
    return NextResponse.json(status);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
