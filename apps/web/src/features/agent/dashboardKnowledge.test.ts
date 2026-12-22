import { describe, expect, it } from "vitest";
import { getScalePodsDashboardAnswer } from "./dashboardKnowledge";
import { buildDialnexaKnowledgeSummary, DIALNEXA_SETTINGS_HELP } from "./dialnexaSettingsHelp";

describe("DialNexa settings help & dashboard knowledge", () => {
  it("provides a two-sentence explanation for every DialNexa setting", () => {
    const entries = Object.values(DIALNEXA_SETTINGS_HELP);
    expect(entries.length).toBeGreaterThan(30);

    for (const entry of entries) {
      const sentences = entry.description
        .split(/\.(?:\s|$)/)
        .map((s) => s.trim())
        .filter(Boolean);
      expect(sentences.length, `${entry.key} should have 2 sentences`).toBe(2);
    }
  });

  it("answers specific DialNexa setting questions in the dashboard chatbot", () => {
    const res = getScalePodsDashboardAnswer("What does Response Eagerness do?");
    expect(res.reply).toContain("Response Eagerness");
    expect(res.reply).toContain(DIALNEXA_SETTINGS_HELP.response_eagerness.description);
  });

  it("answers general DialNexa configuration and custom voice agent questions with the Settings workflow", () => {
    const res = getScalePodsDashboardAnswer("how do i create a custom voice agent?");
    expect(res.reply).toContain("Create & Connect a DialNexa Account");
    expect(res.reply).toContain("Settings -> Voice Agents");
    expect(res.reply).toContain("LLM Settings");
    expect(res.reply).toContain("Post-Call Analysis");
    expect(buildDialnexaKnowledgeSummary()).toContain("Voicemail Detection");
  });

  it("answers WhatsApp Dashboard, replies, and template questions", () => {
    const res = getScalePodsDashboardAnswer("where do i see whatsapp replies and edit templates?");
    expect(res.reply).toContain("/whatsapp");
    expect(res.reply).toContain("Overview & Replies");
    expect(res.actionButtons?.some((b) => b.href === "/whatsapp")).toBe(true);
  });
});
