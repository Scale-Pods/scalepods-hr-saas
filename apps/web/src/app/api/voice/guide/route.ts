import { NextResponse } from "next/server";
import { resolveTelephonyAuth } from "@/lib/telephony-auth";
import {
  isImpersonatedSession,
  isValidStepId,
  readUserVoiceGuide,
  recordVoiceGuideEvent,
  writeUserVoiceGuide,
} from "@/lib/voice/setup/server";
import { getVoiceGuideStep } from "@/lib/voice/setup/steps";
import type {
  VoiceGuideEventType,
  VoiceGuideState,
  VoiceGuideStatus,
} from "@/lib/voice/setup/types";

const ALLOWED_EVENTS = new Set<VoiceGuideEventType>([
  "step_viewed",
  "step_completed",
  "step_skipped",
  "paused",
  "resumed",
  "skipped",
  "done",
]);

function extractFirstName(userMetadata: Record<string, unknown>, email?: string): string {
  const fullName =
    (typeof userMetadata.full_name === "string" && userMetadata.full_name.trim()) ||
    (typeof userMetadata.name === "string" && userMetadata.name.trim()) ||
    "";
  if (fullName) {
    return fullName.split(/\s+/)[0];
  }
  if (email) {
    return email.split("@")[0];
  }
  return "there";
}

function isAllowedTransition(from: VoiceGuideStatus, to: VoiceGuideStatus): boolean {
  if (from === to) return true;
  if (from === "done" || from === "skipped") return false;
  if (from === "active") return to === "paused" || to === "done" || to === "skipped";
  if (from === "paused") return to === "active" || to === "done" || to === "skipped";
  return false;
}

export async function GET(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const { user, accessToken } = authResult.auth;
    const { state, userMetadata } = await readUserVoiceGuide(user);
    const name = extractFirstName(userMetadata, user.email);

    if (isImpersonatedSession(user, accessToken)) {
      return NextResponse.json({
        show: false,
        status: "done" as VoiceGuideStatus,
        stepId: "welcome",
        maxStepId: "welcome",
        name,
        impersonated: true,
      });
    }

    // Existing accounts with no key count as done
    if (!state) {
      return NextResponse.json({
        show: false,
        status: "done" as VoiceGuideStatus,
        stepId: "welcome",
        maxStepId: "welcome",
        name,
        impersonated: false,
      });
    }

    return NextResponse.json({
      show: state.status === "active",
      status: state.status,
      stepId: state.stepId,
      maxStepId: state.maxStepId,
      name,
      impersonated: false,
    });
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
        { error: "Impersonated sessions cannot modify voice guide state." },
        { status: 403 },
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      stepId?: unknown;
      maxStepId?: unknown;
      status?: unknown;
      event?: unknown;
      eventStepId?: unknown;
    };

    if (body.stepId !== undefined && !isValidStepId(body.stepId)) {
      return NextResponse.json({ error: "Invalid stepId format." }, { status: 400 });
    }
    if (body.maxStepId !== undefined && !isValidStepId(body.maxStepId)) {
      return NextResponse.json({ error: "Invalid maxStepId format." }, { status: 400 });
    }
    if (body.eventStepId !== undefined && !isValidStepId(body.eventStepId)) {
      return NextResponse.json({ error: "Invalid eventStepId format." }, { status: 400 });
    }

    const validStatuses: VoiceGuideStatus[] = ["active", "paused", "done", "skipped"];
    if (body.status !== undefined && !validStatuses.includes(body.status as VoiceGuideStatus)) {
      return NextResponse.json({ error: "Invalid status value." }, { status: 400 });
    }

    const { state: existingState, userMetadata } = await readUserVoiceGuide(user);
    const current: VoiceGuideState = existingState ?? {
      status: "done",
      stepId: "welcome",
      maxStepId: "welcome",
    };

    // done and skipped are final for PATCH: ignore further PATCHes once set
    if (current.status === "done" || current.status === "skipped") {
      return NextResponse.json({
        show: false,
        ...current,
        name: extractFirstName(userMetadata, user.email),
        ignored: true,
      });
    }

    const nextStatus: VoiceGuideStatus = (body.status as VoiceGuideStatus) ?? current.status;
    if (!isAllowedTransition(current.status, nextStatus)) {
      return NextResponse.json(
        { error: `Status transition from ${current.status} to ${nextStatus} is not allowed.` },
        { status: 400 },
      );
    }

    const nextStepId =
      body.stepId !== undefined ? getVoiceGuideStep(body.stepId).id : current.stepId;
    const nextMaxStepId =
      body.maxStepId !== undefined ? getVoiceGuideStep(body.maxStepId).id : current.maxStepId;

    const nextState: VoiceGuideState = {
      status: nextStatus,
      stepId: nextStepId,
      maxStepId: nextMaxStepId,
    };

    await writeUserVoiceGuide(user.id, userMetadata, nextState);

    // Record analytics event on the server inside the same handler
    if (typeof body.event === "string" && ALLOWED_EVENTS.has(body.event as VoiceGuideEventType)) {
      await recordVoiceGuideEvent({
        userId: user.id,
        workspaceId: user.id,
        stepId: (body.eventStepId as string) || nextStepId,
        event: body.event as VoiceGuideEventType,
        isImpersonated: false,
      });
    } else if (nextStatus !== current.status) {
      const statusEvent: VoiceGuideEventType | null =
        nextStatus === "paused"
          ? "paused"
          : nextStatus === "active" && current.status === "paused"
            ? "resumed"
            : nextStatus === "done"
              ? "done"
              : nextStatus === "skipped"
                ? "skipped"
                : null;
      if (statusEvent) {
        await recordVoiceGuideEvent({
          userId: user.id,
          workspaceId: user.id,
          stepId: nextStepId,
          event: statusEvent,
          isImpersonated: false,
        });
      }
    }

    return NextResponse.json({
      show: nextState.status === "active",
      ...nextState,
      name: extractFirstName(userMetadata, user.email),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
