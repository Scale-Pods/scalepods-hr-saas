import { DEFAULT_DIALNEXA_CONFIG } from "@scalepods/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CampaignVoiceAgentSelector } from "./CampaignVoiceAgentSelector";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

describe("CampaignVoiceAgentSelector", () => {
  it("loads agents created in Settings and updates campaign config when one is selected", async () => {
    const onChange = vi.fn();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/telephony/agents") {
          return {
            ok: true,
            json: async () => ({
              agents: [
                {
                  id: "agent_settings_101",
                  title: "Tech Recruiter Aditi",
                  voice_id: "voice_94226a7ff47a43",
                  prompt_text: "Screen engineers on system design",
                  welcome_message: "Hi {{candidate_name}}, Aditi calling!",
                  current_version_number: 4,
                  campaigns: [],
                },
              ],
            }),
          };
        }
        if (url.includes("/api/telephony/agents?agentId=agent_settings_101")) {
          return {
            ok: true,
            json: async () => ({
              agent: {
                id: "agent_settings_101",
                title: "Tech Recruiter Aditi",
                voice_id: "voice_94226a7ff47a43",
                prompt_text: "Screen engineers on system design",
                welcome_message: "Hi {{candidate_name}}, Aditi calling!",
                current_version_number: 4,
                response_eagerness: 0.2,
              },
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({ connected: true, phone_numbers: [] }),
        };
      }),
    );

    render(
      <CampaignVoiceAgentSelector
        value={{ ...DEFAULT_DIALNEXA_CONFIG, agent_id: undefined }}
        onChange={onChange}
        jobTitle="Backend Engineer"
      />,
    );

    const select = await screen.findByLabelText("Select DialNexa Voice Agent");
    // Unselected agent cards should NOT be shown before an agent is picked
    expect(screen.queryByText("Screen engineers on system design")).not.toBeInTheDocument();
    expect(screen.queryByText(/Edit in Settings/i)).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: "agent_settings_101" } });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({
          agent_id: "agent_settings_101",
          agent_title: "Tech Recruiter Aditi",
          agent_version_number: 4,
          prompt: "Screen engineers on system design",
          first_message: "Hi {{candidate_name}}, Aditi calling!",
        }),
      );
    });

    expect(screen.getByRole("link", { name: /Manage Agents in Settings/i })).toHaveAttribute(
      "href",
      "/settings?section=voice-agents#voice-agents",
    );

    vi.unstubAllGlobals();
  });

  it("renders selected agent details card only when an agent is selected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/telephony/agents") {
          return {
            ok: true,
            json: async () => ({
              agents: [
                {
                  id: "agent_settings_101",
                  title: "Tech Recruiter Aditi",
                  voice_id: "voice_94226a7ff47a43",
                  prompt_text: "Screen engineers on system design",
                  welcome_message: "Hi {{candidate_name}}, Aditi calling!",
                  current_version_number: 4,
                  campaigns: [],
                },
              ],
            }),
          };
        }
        return { ok: true, json: async () => ({ connected: true, phone_numbers: [] }) };
      }),
    );

    render(
      <CampaignVoiceAgentSelector
        value={{
          ...DEFAULT_DIALNEXA_CONFIG,
          agent_id: "agent_settings_101",
          agent_title: "Tech Recruiter Aditi",
          agent_version_number: 4,
          first_message: "Hi {{candidate_name}}, Aditi calling!",
        }}
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText(/Edit in Settings/i)).toBeInTheDocument();
    expect(screen.getByText("agent_settings_101")).toBeInTheDocument();
    expect(screen.getByText(/v4/)).toBeInTheDocument();

    vi.unstubAllGlobals();
  });

  it("displays selected agent card even when agent_id matches legacy DEFAULT_DIALNEXA_AGENT_ID", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/telephony/agents") {
          return {
            ok: true,
            json: async () => ({
              agents: [
                {
                  id: "agent_Lg812J59k27OXl",
                  title: "Ananya (Full stack AI)",
                  voice_id: "voice_94226a7ff47a43",
                  prompt_text: "You are Ananya...",
                  welcome_message: "Hi from Ananya",
                  current_version_number: 137,
                  campaigns: [],
                },
              ],
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            connected: true,
            phone_numbers: [
              {
                id: "row-1",
                phone_number: "+912264233051",
                dialnexa_phone_number_id: "phn_1",
                source_type: "plivo",
              },
            ],
          }),
        };
      }),
    );

    render(
      <CampaignVoiceAgentSelector
        value={{
          ...DEFAULT_DIALNEXA_CONFIG,
          agent_id: "agent_Lg812J59k27OXl",
          agent_title: "Ananya (Full stack AI)",
          agent_version_number: 137,
        }}
        onChange={vi.fn()}
      />,
    );

    const select = (await screen.findByLabelText(
      "Select DialNexa Voice Agent",
    )) as HTMLSelectElement;
    expect(select.value).toBe("agent_Lg812J59k27OXl");
    expect(screen.getByText("Ananya (Full stack AI)")).toBeInTheDocument();
    expect(screen.getByText("agent_Lg812J59k27OXl")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Outbound Caller ID/i)).not.toBeInTheDocument();

    vi.unstubAllGlobals();
  });

  it("shows link to Settings when no agents exist yet", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/telephony/agents") {
          return { ok: true, json: async () => ({ agents: [] }) };
        }
        return { ok: true, json: async () => ({ connected: true, phone_numbers: [] }) };
      }),
    );

    render(
      <CampaignVoiceAgentSelector
        value={{ ...DEFAULT_DIALNEXA_CONFIG, agent_id: undefined }}
        onChange={vi.fn()}
      />,
    );

    expect(await screen.findByText("No Voice Agents Found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Create Agent in Settings/i })).toHaveAttribute(
      "href",
      "/settings?section=voice-agents#voice-agents",
    );

    vi.unstubAllGlobals();
  });
});
