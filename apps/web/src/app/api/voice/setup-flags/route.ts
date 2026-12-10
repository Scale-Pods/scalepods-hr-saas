import { NextResponse } from "next/server";
import { resolveTelephonyAuth } from "@/lib/telephony-auth";
import {
  clearVoiceSetupStatusCache,
  isImpersonatedSession,
  readWorkspaceVoiceSetupFlags,
  writeWorkspaceVoiceSetupFlags,
} from "@/lib/voice/setup/server";
import type { SetupFlags } from "@/lib/voice/setup/types";

const ALLOWED_FLAG_KEYS = new Set<keyof SetupFlags>([
  "dialnexaAccountCreated",
  "dialnexaApiKeyAdded",
  "phoneNumberConfigured",
  "shareNumberEnabled",
  "agentTested",
  "agentPhoneLinked",
  "campaignReviewed",
]);

export async function GET(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const flags = await readWorkspaceVoiceSetupFlags(authResult.auth.user.id);
    return NextResponse.json({ flags });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const { user, accessToken } = authResult.auth;
    if (isImpersonatedSession(user, accessToken)) {
      return NextResponse.json(
        { error: "Impersonated sessions cannot update workspace setup flags." },
        { status: 403 },
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const rawFlags = (body.flags && typeof body.flags === "object" ? body.flags : body) as Record<
      string,
      unknown
    >;

    const patch: Partial<SetupFlags> = {};
    for (const [key, val] of Object.entries(rawFlags)) {
      if (ALLOWED_FLAG_KEYS.has(key as keyof SetupFlags) && typeof val === "boolean") {
        patch[key as keyof SetupFlags] = val;
      }
    }

    const flags = await writeWorkspaceVoiceSetupFlags(user.id, patch);
    clearVoiceSetupStatusCache(user.id);
    return NextResponse.json({ flags });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
