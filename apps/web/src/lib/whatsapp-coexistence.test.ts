import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  processSmbAppStateSync,
  processSmbHistorySync,
  processSmbMessageEchoes,
  triggerSmbAppDataSync,
} from "./whatsapp-coexistence";

function makeMockSupabase(options: { existingWamid?: boolean } = {}) {
  const inserts: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];

  const client = {
    from: (table: string) => {
      if (table === "account_channel_integrations") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({
                        data: {
                          id: "int-1",
                          account_id: "acc-1",
                          metadata: { coexistence: { contacts_synced: 0, history_synced: 0 } },
                        },
                      }),
                    }),
                  }),
                }),
              }),
            }),
          }),
          update: (payload: Record<string, unknown>) => {
            updates.push(payload);
            return { eq: async () => ({ error: null }) };
          },
        };
      }
      if (table === "outreach_log") {
        return {
          select: () => ({
            eq: () => ({
              limit: () => ({
                maybeSingle: async () => ({
                  data: options.existingWamid ? { id: "existing-1" } : null,
                }),
              }),
            }),
          }),
          insert: async (payload: Record<string, unknown>) => {
            inserts.push(payload);
            return { error: null };
          },
        };
      }
      if (table === "candidates") {
        return {
          select: () => ({
            eq: () => ({
              ilike: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: { id: "cand-1" } }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "applications") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({ data: { id: "app-1" } }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      return {};
    },
  } as unknown as SupabaseClient;

  return { client, inserts, updates };
}

describe("whatsapp-coexistence", () => {
  it("triggers Meta smb_app_data sync", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ request_id: "req_1" }), { status: 200 }));

    const res = await triggerSmbAppDataSync({
      phoneNumberId: "12345",
      accessToken: "tok",
      syncType: "history",
    });

    expect(res.request_id).toBe("req_1");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it("logs smb_message_echoes from WhatsApp Business mobile app into outreach_log", async () => {
    const { client, inserts } = makeMockSupabase();
    const res = await processSmbMessageEchoes(client, {
      phoneNumberId: "12345",
      echoes: [
        {
          id: "wamid.echo1",
          to: "919876543210",
          timestamp: "1730000000",
          type: "text",
          text: { body: "Sent from my phone!" },
        },
      ],
    });

    expect(res.stored).toBe(1);
    expect(inserts[0]?.stage).toBe("mobile_app_echo");
    expect(inserts[0]?.message_body).toBe("Sent from my phone!");
  });

  it("processes smb_app_state_sync contacts and history batches", async () => {
    const { client, updates, inserts } = makeMockSupabase();
    const stateRes = await processSmbAppStateSync(client, {
      phoneNumberId: "12345",
      events: [
        {
          type: "contact",
          action: "add",
          contact: { phone_number: "919876543210", full_name: "Aarav Sharma" },
        },
      ],
    });
    expect(stateRes.synced).toBe(1);
    expect(updates.length).toBe(1);

    const histRes = await processSmbHistorySync(client, {
      phoneNumberId: "12345",
      historyItems: [
        {
          metadata: { progress: 100 },
          threads: [
            {
              id: "919876543210",
              messages: [
                {
                  id: "wamid.hist1",
                  from: "919876543210",
                  timestamp: "1730000000",
                  type: "text",
                  text: { body: "Historical message" },
                },
              ],
            },
          ],
        },
      ],
    });
    expect(histRes.imported).toBe(1);
    expect(inserts[0]?.message_body).toBe("Historical message");
  });
});
