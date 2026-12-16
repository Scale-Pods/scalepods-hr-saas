import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { chunkKnowledgeText } from "./tenant-knowledge";
import {
  DEFAULT_WHATSAPP_AGENT_SETTINGS,
  maybeAutoReplyWhatsApp,
  normalizeWhatsAppAgentSettings,
} from "./whatsapp-reply-agent";

function createMockSupabase(accountSettings: unknown) {
  return {
    from: (table: string) => {
      if (table === "accounts") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  company_name: "Acme Corp",
                  name: "Recruiter",
                  email: "hr@acme.com",
                  timezone: "UTC",
                  whatsapp_agent_settings: accountSettings,
                },
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table query: ${table}`);
    },
  } as unknown as SupabaseClient;
}

describe("normalizeWhatsAppAgentSettings", () => {
  it("defaults to enabled=false (manual only) when input is missing or invalid", () => {
    expect(normalizeWhatsAppAgentSettings(null)).toEqual(DEFAULT_WHATSAPP_AGENT_SETTINGS);
    expect(normalizeWhatsAppAgentSettings(undefined).enabled).toBe(false);
    expect(normalizeWhatsAppAgentSettings([]).enabled).toBe(false);
  });

  it("normalizes valid fields and falls back on invalid tone", () => {
    const res = normalizeWhatsAppAgentSettings({
      enabled: true,
      auto_reply_tone: "invalid_tone",
      share_salary_details: true,
      custom_instructions: "Remote only",
      escalate_to_human_on_uncertain: false,
    });
    expect(res).toEqual({
      enabled: true,
      auto_reply_tone: "professional",
      share_salary_details: true,
      custom_instructions: "Remote only",
      escalate_to_human_on_uncertain: false,
    });
  });
});

describe("maybeAutoReplyWhatsApp", () => {
  const baseInput = {
    accountId: "acc-1",
    candidateId: "cand-1",
    applicationId: "app-1",
    roundInstanceId: null,
    inboundWamid: "wamid.1",
    fromDigits: "919876543210",
    inboundText: "What is the interview process?",
    isOptOut: false,
    messageType: "text",
  };

  it("never replies when message is an opt-out keyword", async () => {
    const mockDb = createMockSupabase({ enabled: true });
    const res = await maybeAutoReplyWhatsApp(mockDb, {
      ...baseInput,
      inboundText: "STOP",
      isOptOut: true,
    });
    expect(res).toEqual({ replied: false, reason: "opt_out" });
  });

  it("never replies when agent is disabled (manual-only default)", async () => {
    const mockDb = createMockSupabase({ enabled: false });
    const res = await maybeAutoReplyWhatsApp(mockDb, baseInput);
    expect(res).toEqual({ replied: false, reason: "agent_disabled" });
  });

  it("skips unsupported media-only placeholders", async () => {
    const mockDb = createMockSupabase({ enabled: true });
    const res = await maybeAutoReplyWhatsApp(mockDb, {
      ...baseInput,
      inboundText: "[sticker message]",
      messageType: "sticker",
    });
    expect(res).toEqual({ replied: false, reason: "empty_or_unsupported_message" });
  });
});

describe("chunkKnowledgeText", () => {
  it("returns empty array for blank input and splits long text with overlap", () => {
    expect(chunkKnowledgeText("   \n  ")).toEqual([]);
    const longText = Array.from(
      { length: 40 },
      (_, i) => `Sentence number ${i + 1} about company policy.`,
    ).join(" ");
    const chunks = chunkKnowledgeText(longText, 300, 50);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.length <= 320)).toBe(true);
  });
});
