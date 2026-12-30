import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetUser, mockCallN8nGateway, mockFrom } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockCallN8nGateway: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  })),
}));

vi.mock("@/lib/n8n-gateway", () => ({
  callN8nGateway: mockCallN8nGateway,
}));

import { POST } from "./route";

describe("POST /api/applications/bulk-command", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: "acc-1" } }, error: null });
    mockCallN8nGateway.mockResolvedValue({ response: { ok: true }, payload: {} });
  });

  it("returns 400 when override_incomplete is true without an override_reason", async () => {
    const req = new NextRequest("http://localhost/api/applications/bulk-command", {
      method: "POST",
      headers: { authorization: "Bearer tok-1" },
      body: JSON.stringify({
        application_ids: ["app-1"],
        override_incomplete: true,
        override_reason: "   ",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: string };
    expect(json.error).toMatch(/override reason/i);
  });

  it("silently skips incomplete & intermediate rounds, cancels outbox notifications, and notifies only destination round", async () => {
    const outboxUpdate = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        in: vi.fn().mockResolvedValue({ error: null }),
      }),
    });
    const roundUpdates: Array<Record<string, unknown>> = [];
    const roundInserts: Array<Record<string, unknown>> = [];
    const ledgerInserts: Array<Record<string, unknown>> = [];
    const appUpdates: Array<Record<string, unknown>> = [];

    mockFrom.mockImplementation((table: string) => {
      if (table === "applications") {
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "app-1",
                    candidate_id: "cand-1",
                    campaign_id: "camp-1",
                    account_id: "acc-1",
                    current_stage: "round",
                    current_round_number: 1,
                    status: "active",
                    campaigns: { id: "camp-1", number_of_rounds: 3 },
                  },
                ],
                error: null,
              }),
            }),
          }),
          update: vi.fn((vals: Record<string, unknown>) => {
            appUpdates.push(vals);
            return { eq: vi.fn().mockResolvedValue({ error: null }) };
          }),
        };
      }
      if (table === "round_instances") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi
                      .fn()
                      .mockResolvedValue({ data: { id: "ri-1", status: "pending" } }),
                  }),
                }),
                maybeSingle: vi.fn().mockResolvedValue({ data: null }),
              }),
            }),
          }),
          update: vi.fn((vals: Record<string, unknown>) => {
            roundUpdates.push(vals);
            return { eq: vi.fn().mockResolvedValue({ error: null }) };
          }),
          insert: vi.fn((vals: Record<string, unknown>) => {
            roundInserts.push(vals);
            return Promise.resolve({ error: null });
          }),
        };
      }
      if (table === "scorecards") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null }),
            }),
          }),
        };
      }
      if (table === "workflow_outbox") {
        return { update: outboxUpdate };
      }
      if (table === "decision_ledger") {
        return {
          insert: vi.fn((vals: Record<string, unknown>) => {
            ledgerInserts.push(vals);
            return Promise.resolve({ error: null });
          }),
        };
      }
      if (table === "audit_logs") {
        return { insert: vi.fn().mockResolvedValue({ error: null }) };
      }
      return {};
    });

    const req = new NextRequest("http://localhost/api/applications/bulk-command", {
      method: "POST",
      headers: { authorization: "Bearer tok-1" },
      body: JSON.stringify({
        application_ids: ["app-1"],
        target_stage: "round_3",
        override_incomplete: true,
        override_reason: "Resume score >= 80; skip AI & Round 2",
        suppress_skipped_notifications: true,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { succeeded: number; overridden: number };
    expect(json.succeeded).toBe(1);
    expect(json.overridden).toBe(1);

    expect(outboxUpdate).toHaveBeenCalledWith({ status: "cancelled" });
    expect(roundUpdates).toContainEqual({ status: "skipped" });
    expect(roundInserts).toContainEqual(
      expect.objectContaining({ round_number: 2, status: "skipped" }),
    );
    expect(ledgerInserts).toContainEqual(
      expect.objectContaining({
        application_id: "app-1",
        score: null,
        rationale: "BULK OVERRIDE (Silent Skip): Resume score >= 80; skip AI & Round 2",
      }),
    );
    expect(appUpdates).toContainEqual({
      current_stage: "round",
      current_round_number: 3,
      status: "active",
    });
    expect(mockCallN8nGateway).toHaveBeenCalledTimes(1);
    expect(mockCallN8nGateway).toHaveBeenCalledWith(
      "round-advance",
      "tok-1",
      expect.objectContaining({
        round_number: 3,
        suppress_previous_round_notifications: true,
      }),
    );
  });

  it("creates round_instance and enqueues workflow_outbox when n8n round-advance is unavailable", async () => {
    mockCallN8nGateway.mockResolvedValueOnce({ response: { ok: false, status: 404 }, payload: {} });

    const outboxUpserts: Array<Record<string, unknown>> = [];
    const roundInserts: Array<Record<string, unknown>> = [];

    mockFrom.mockImplementation((table: string) => {
      if (table === "applications") {
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "app-1",
                    candidate_id: "cand-1",
                    campaign_id: "camp-1",
                    account_id: "acc-1",
                    current_stage: "round",
                    current_round_number: 1,
                    status: "active",
                    campaigns: { id: "camp-1", number_of_rounds: 3 },
                  },
                ],
                error: null,
              }),
            }),
          }),
          update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
        };
      }
      if (table === "campaign_rounds") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    round_type: "human_interview",
                    assignment_deadline_hours: null,
                    brief_text: null,
                  },
                }),
              }),
            }),
          }),
        };
      }
      if (table === "round_instances") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({ data: null }),
                  }),
                }),
              }),
            }),
          }),
          update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
          insert: vi.fn((vals: Record<string, unknown>) => {
            roundInserts.push(vals);
            return {
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({ data: { id: "ri-new-2" }, error: null }),
              }),
            };
          }),
        };
      }
      if (table === "scorecards") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              maybeSingle: vi.fn().mockResolvedValue({ data: null }),
            }),
          }),
        };
      }
      if (table === "workflow_outbox") {
        return {
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ error: null }),
            }),
          }),
          upsert: vi.fn((vals: Record<string, unknown>) => {
            outboxUpserts.push(vals);
            return Promise.resolve({ error: null });
          }),
        };
      }
      if (table === "decision_ledger" || table === "audit_logs") {
        return { insert: vi.fn().mockResolvedValue({ error: null }) };
      }
      return {};
    });

    const req = new NextRequest("http://localhost/api/applications/bulk-command", {
      method: "POST",
      headers: { authorization: "Bearer tok-1" },
      body: JSON.stringify({
        application_ids: ["app-1"],
        target_stage: "round_2",
        override_incomplete: true,
        override_reason: "Resume score >= 85",
        suppress_skipped_notifications: true,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { succeeded: number };
    expect(json.succeeded).toBe(1);

    expect(roundInserts).toContainEqual(
      expect.objectContaining({
        account_id: "acc-1",
        application_id: "app-1",
        round_number: 2,
        round_type: "human_interview",
        status: "pending",
      }),
    );
    expect(outboxUpserts).toContainEqual(
      expect.objectContaining({
        account_id: "acc-1",
        application_id: "app-1",
        round_instance_id: "ri-new-2",
        event_type: "round_invitation",
        idempotency_key: "application:app-1:round:2:round_invitation",
      }),
    );
  });

  it("advances directly to offer when target_stage is offer (bypassing document_verification)", async () => {
    const appUpdates: Array<Record<string, unknown>> = [];
    const ledgerInserts: Array<Record<string, unknown>> = [];

    mockFrom.mockImplementation((table: string) => {
      if (table === "applications") {
        return {
          select: vi.fn().mockReturnValue({
            in: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: "app-1",
                    candidate_id: "cand-1",
                    campaign_id: "camp-1",
                    account_id: "acc-1",
                    current_stage: "round",
                    current_round_number: 2,
                    status: "active",
                    campaigns: { id: "camp-1", number_of_rounds: 2 },
                  },
                ],
                error: null,
              }),
            }),
          }),
          update: vi.fn((vals: Record<string, unknown>) => {
            appUpdates.push(vals);
            return { eq: vi.fn().mockResolvedValue({ error: null }) };
          }),
        };
      }
      if (table === "round_instances") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({
                    maybeSingle: vi
                      .fn()
                      .mockResolvedValue({ data: { id: "ri-2", status: "completed" } }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "workflow_outbox") {
        return {
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ error: null }),
            }),
          }),
        };
      }
      if (table === "decision_ledger") {
        return {
          insert: vi.fn((vals: Record<string, unknown>) => {
            ledgerInserts.push(vals);
            return Promise.resolve({ error: null });
          }),
        };
      }
      if (table === "audit_logs") {
        return { insert: vi.fn().mockResolvedValue({ error: null }) };
      }
      return {};
    });

    const req = new NextRequest("http://localhost/api/applications/bulk-command", {
      method: "POST",
      headers: { authorization: "Bearer tok-1" },
      body: JSON.stringify({
        application_ids: ["app-1"],
        target_stage: "offer",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { succeeded: number; overridden: number };
    expect(json.succeeded).toBe(1);
    expect(json.overridden).toBe(1);

    expect(appUpdates).toContainEqual({
      current_stage: "offer",
      current_round_number: null,
      status: "offer_ready",
    });
    expect(ledgerInserts).toContainEqual(
      expect.objectContaining({
        application_id: "app-1",
        stage: "document_verification",
        score: null,
      }),
    );
  });
});
