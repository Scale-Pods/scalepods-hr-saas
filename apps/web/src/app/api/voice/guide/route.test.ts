import type { User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockResolveTelephonyAuth = vi.fn();
const mockReadUserVoiceGuide = vi.fn();
const mockWriteUserVoiceGuide = vi.fn();
const mockRecordVoiceGuideEvent = vi.fn();
const mockWriteWorkspaceVoiceSetupFlags = vi.fn();

vi.mock("@/lib/telephony-auth", () => ({
  resolveTelephonyAuth: (...args: unknown[]) => mockResolveTelephonyAuth(...args),
}));

vi.mock("@/lib/voice/setup/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/voice/setup/server")>(
    "@/lib/voice/setup/server",
  );
  return {
    ...actual,
    readUserVoiceGuide: (...args: unknown[]) => mockReadUserVoiceGuide(...args),
    writeUserVoiceGuide: (...args: unknown[]) => mockWriteUserVoiceGuide(...args),
    recordVoiceGuideEvent: (...args: unknown[]) => mockRecordVoiceGuideEvent(...args),
    writeWorkspaceVoiceSetupFlags: (...args: unknown[]) =>
      mockWriteWorkspaceVoiceSetupFlags(...args),
  };
});

import { POST as restartPost } from "@/app/api/voice/guide/restart/route";
import { GET, PATCH } from "@/app/api/voice/guide/route";
import { PATCH as patchFlags } from "@/app/api/voice/setup-flags/route";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-123",
    email: "alice@example.com",
    app_metadata: {},
    user_metadata: { name: "Alice" },
    aud: "authenticated",
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  } as User;
}

describe("Voice Guide API Routes (Impersonation & Security)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET returns show: false and impersonated: true for impersonated sessions", async () => {
    const impersonatedUser = makeUser({
      app_metadata: { impersonated: true },
      user_metadata: {
        name: "Alice",
        voice_guide: { status: "active", stepId: "setup-1", maxStepId: "setup-1" },
      },
    });
    mockResolveTelephonyAuth.mockResolvedValue({
      auth: { user: impersonatedUser, accessToken: "tok" },
    });
    mockReadUserVoiceGuide.mockResolvedValue({
      state: { status: "active", stepId: "setup-1", maxStepId: "setup-1" },
      userMetadata: impersonatedUser.user_metadata,
    });

    const res = await GET(new Request("http://localhost/api/voice/guide"));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.show).toBe(false);
    expect(json.impersonated).toBe(true);
  });

  it("GET treats existing users with no voice_guide key as done (show: false)", async () => {
    const existingUser = makeUser({ user_metadata: { name: "Existing" } });
    mockResolveTelephonyAuth.mockResolvedValue({
      auth: { user: existingUser, accessToken: "tok" },
    });
    mockReadUserVoiceGuide.mockResolvedValue({
      state: null,
      userMetadata: { name: "Existing" },
    });

    const res = await GET(new Request("http://localhost/api/voice/guide"));
    const json = await res.json();
    expect(json.show).toBe(false);
    expect(json.status).toBe("done");
  });

  it("PATCH rejects impersonated sessions with 403 and performs no writes", async () => {
    const impersonatedUser = makeUser({ app_metadata: { impersonator_id: "admin-1" } });
    mockResolveTelephonyAuth.mockResolvedValue({
      auth: { user: impersonatedUser, accessToken: "tok" },
    });

    const res = await PATCH(
      new Request("http://localhost/api/voice/guide", {
        method: "PATCH",
        body: JSON.stringify({ stepId: "setup-2", status: "paused" }),
      }),
    );
    expect(res.status).toBe(403);
    expect(mockWriteUserVoiceGuide).not.toHaveBeenCalled();
    expect(mockRecordVoiceGuideEvent).not.toHaveBeenCalled();
  });

  it("PATCH validates stepId format, preserves metadata, and ignores updates once done", async () => {
    const user = makeUser();
    mockResolveTelephonyAuth.mockResolvedValue({ auth: { user, accessToken: "tok" } });
    mockReadUserVoiceGuide.mockResolvedValue({
      state: { status: "active", stepId: "setup-1", maxStepId: "setup-1" },
      userMetadata: { name: "Alice" },
    });

    const badRes = await PATCH(
      new Request("http://localhost/api/voice/guide", {
        method: "PATCH",
        body: JSON.stringify({ stepId: "INVALID_STEP!" }),
      }),
    );
    expect(badRes.status).toBe(400);

    // Scoped strictly to authenticated user.id even if extra userId is sent in body
    await PATCH(
      new Request("http://localhost/api/voice/guide", {
        method: "PATCH",
        body: JSON.stringify({
          userId: "other-user-999",
          stepId: "setup-number",
          maxStepId: "setup-number",
          status: "paused",
        }),
      }),
    );
    expect(mockWriteUserVoiceGuide).toHaveBeenCalledWith(
      "user-123",
      { name: "Alice" },
      { status: "paused", stepId: "setup-number", maxStepId: "setup-number" },
    );

    // Once done, further PATCHes are ignored
    mockWriteUserVoiceGuide.mockClear();
    mockReadUserVoiceGuide.mockResolvedValue({
      state: { status: "done", stepId: "done", maxStepId: "done" },
      userMetadata: { name: "Alice" },
    });
    const ignoredRes = await PATCH(
      new Request("http://localhost/api/voice/guide", {
        method: "PATCH",
        body: JSON.stringify({ status: "active", stepId: "welcome" }),
      }),
    );
    const ignoredJson = await ignoredRes.json();
    expect(ignoredJson.ignored).toBe(true);
    expect(mockWriteUserVoiceGuide).not.toHaveBeenCalled();
  });

  it("POST /restart rejects impersonated sessions (403) and restarts done/skipped guides", async () => {
    const impersonatedUser = makeUser({ app_metadata: { impersonated: true } });
    mockResolveTelephonyAuth.mockResolvedValue({
      auth: { user: impersonatedUser, accessToken: "tok" },
    });
    const impRes = await restartPost(
      new Request("http://localhost/api/voice/guide/restart", { method: "POST" }),
    );
    expect(impRes.status).toBe(403);
    expect(mockWriteUserVoiceGuide).not.toHaveBeenCalled();

    const user = makeUser();
    mockResolveTelephonyAuth.mockResolvedValue({ auth: { user, accessToken: "tok" } });
    mockReadUserVoiceGuide.mockResolvedValue({
      state: { status: "done", stepId: "done", maxStepId: "done" },
      userMetadata: { name: "Alice" },
    });
    const okRes = await restartPost(
      new Request("http://localhost/api/voice/guide/restart", { method: "POST" }),
    );
    expect(okRes.status).toBe(200);
    expect(mockWriteUserVoiceGuide).toHaveBeenCalledWith(
      "user-123",
      { name: "Alice" },
      { status: "active", stepId: "welcome", maxStepId: "welcome" },
    );
    expect(mockRecordVoiceGuideEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-123", event: "restarted" }),
    );
  });

  it("PATCH /setup-flags rejects impersonated sessions with 403", async () => {
    const impersonatedUser = makeUser({ app_metadata: { impersonated: true } });
    mockResolveTelephonyAuth.mockResolvedValue({
      auth: { user: impersonatedUser, accessToken: "tok" },
    });

    const res = await patchFlags(
      new Request("http://localhost/api/voice/setup-flags", {
        method: "PATCH",
        body: JSON.stringify({ dialnexaAccountCreated: true }),
      }),
    );
    expect(res.status).toBe(403);
    expect(mockWriteWorkspaceVoiceSetupFlags).not.toHaveBeenCalled();
  });
});
