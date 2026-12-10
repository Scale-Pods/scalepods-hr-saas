import { NextResponse } from "next/server";
import { resolveTelephonyAuth } from "@/lib/telephony-auth";
import {
  isImpersonatedSession,
  readUserVoiceGuide,
  recordVoiceGuideEvent,
  writeUserVoiceGuide,
} from "@/lib/voice/setup/server";
import type { VoiceGuideState } from "@/lib/voice/setup/types";

export async function POST(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const { user, accessToken } = authResult.auth;
    if (isImpersonatedSession(user, accessToken)) {
      return NextResponse.json(
        { error: "Impersonated sessions cannot restart voice guide." },
        { status: 403 },
      );
    }

    const { state: existingState, userMetadata } = await readUserVoiceGuide(user);
    const currentStatus = existingState?.status ?? "done";

    if (currentStatus !== "done" && currentStatus !== "skipped") {
      return NextResponse.json(
        { error: "Guide can only be restarted when status is done or skipped." },
        { status: 409 },
      );
    }

    const nextState: VoiceGuideState = {
      status: "active",
      stepId: "welcome",
      maxStepId: "welcome",
    };

    await writeUserVoiceGuide(user.id, userMetadata, nextState);
    await recordVoiceGuideEvent({
      userId: user.id,
      workspaceId: user.id,
      stepId: "welcome",
      event: "restarted",
      isImpersonated: false,
    });

    return NextResponse.json({
      show: true,
      ...nextState,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
