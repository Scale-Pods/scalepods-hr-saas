import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DialnexaAgentStudio } from "./DialnexaAgentStudio";

vi.mock("@/components/shared/TierLimitToast", () => ({
  showToast: vi.fn(),
  showErrorToast: vi.fn(),
}));

const sampleNumbers = [
  {
    id: "num_row_1",
    account_id: "acc_1",
    provider: "dialnexa",
    phone_number: "+912264233051",
    dialnexa_phone_number_id: "phn_123",
    country_iso: "IN",
    number_type: "local",
    source_type: "workspace_existing",
    status: "active",
    friendly_name: "Mumbai HQ",
  },
];

const emptyCatalog = {
  voices: [],
  llms: [],
  fallback_llms: [],
  languages: [],
  transcribers: [],
  fallback_transcribers: [],
  knowledge_bases: [],
};

describe("DialnexaAgentStudio", () => {
  it("asks user first between recommended configured agents and full custom agent, allowing 1-click preset deploy", async () => {
    let capturedPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/telephony/catalog") {
          return { ok: true, json: async () => emptyCatalog };
        }
        if (url === "/api/telephony/agents" && (!init?.method || init.method === "GET")) {
          return { ok: true, json: async () => ({ agents: [] }) };
        }
        if (url === "/api/telephony/agents" && init?.method === "POST") {
          capturedPayload = JSON.parse(String(init.body));
          return {
            ok: true,
            json: async () => ({
              success: true,
              agent_id: "agent_preset_tech_1",
              version_number: 1,
            }),
          };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );

    render(<DialnexaAgentStudio numbers={sampleNumbers} />);

    fireEvent.click(await screen.findByRole("button", { name: /Create Voice Agent/i }));

    expect(screen.getByText("How would you like to create your Voice Agent?")).toBeInTheDocument();
    expect(screen.getByText("Technical Screening Engineer")).toBeInTheDocument();
    expect(screen.getByText("General Pre-Screen Recruiter")).toBeInTheDocument();
    expect(screen.getByText("Full Custom Agent (From Scratch)")).toBeInTheDocument();

    const useRecommendedBtns = screen.getAllByRole("button", { name: /Use Recommended/i });
    fireEvent.click(useRecommendedBtns[0]);

    await waitFor(() => {
      expect(capturedPayload).toMatchObject({
        agent_title: "Technical Screening Engineer (Aditi)",
        llm_auto: true,
        transcriber_auto: true,
        is_published: true,
      });
    });

    vi.unstubAllGlobals();
  });

  it("opens blank Full Custom Agent with exact DialNexa API fields (including all 6 function types) and publishes via POST", async () => {
    let capturedMethod: string | undefined;
    let capturedPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/telephony/catalog") {
          return {
            ok: true,
            json: async () => ({
              ...emptyCatalog,
              llms: [{ id: "llm_A1B2C3D4E5F6G7", name: "GPT-4o", provider: "OpenAI" }],
            }),
          };
        }
        if (url === "/api/telephony/agents" && (!init?.method || init.method === "GET")) {
          return { ok: true, json: async () => ({ agents: [] }) };
        }
        if (url === "/api/telephony/agents" && init?.method === "POST") {
          capturedMethod = "POST";
          capturedPayload = JSON.parse(String(init.body));
          return {
            ok: true,
            json: async () => ({
              success: true,
              agent_id: "agent_custom_settings_1",
              version_number: 1,
            }),
          };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );

    render(<DialnexaAgentStudio numbers={sampleNumbers} />);

    fireEvent.click(await screen.findByRole("button", { name: /Create Voice Agent/i }));
    fireEvent.click(screen.getByRole("button", { name: /Build Full Custom Agent/i }));

    // Blank custom agent starts cleanly without ScalePods recruiting text
    const promptInput = screen.getByLabelText("Prompt *") as HTMLTextAreaElement;
    expect(promptInput.value).toBe("");

    fireEvent.change(screen.getByLabelText("Agent Title *"), {
      target: { value: "Custom DialNexa Support Agent" },
    });
    fireEvent.change(screen.getByLabelText(/Version Title/i), {
      target: { value: "v1 Launch" },
    });
    fireEvent.change(promptInput, {
      target: { value: "Assist {{caller_name}} with their support request." },
    });

    // LLM Settings is open by default -> switch Auto LLM off and choose catalog llm_id
    fireEvent.click(screen.getByLabelText(/Auto LLM/i));
    fireEvent.change(screen.getByLabelText(/Primary LLM/i), {
      target: { value: "llm_A1B2C3D4E5F6G7" },
    });

    // Open Speech Settings accordion -> toggle Emotion Tags
    fireEvent.click(screen.getByRole("button", { name: /Speech Settings/i }));
    fireEvent.click(screen.getByLabelText(/Emotion Tags/i));

    // Open Call Settings accordion -> set Ring Duration & Email Capture
    fireEvent.click(screen.getByRole("button", { name: /Call Settings/i }));
    fireEvent.click(screen.getByLabelText(/Email Capture/i));
    fireEvent.change(screen.getByLabelText(/Ring Duration/i), {
      target: { value: "25" },
    });

    // Open Knowledge Base & Memory accordion -> enable Recall Contact Memory
    fireEvent.click(screen.getByRole("button", { name: /Knowledge Base & Memory/i }));
    fireEvent.click(screen.getByLabelText(/Recall Contact Memory/i));

    // Open Functions accordion -> add 'integration' function
    fireEvent.click(screen.getByRole("button", { name: /^Functions/i }));
    fireEvent.change(screen.getByLabelText("Function type to add"), {
      target: { value: "integration" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add Function/i }));

    // Publish
    fireEvent.click(screen.getByRole("button", { name: /Create Agent & Publish/i }));

    await waitFor(
      () => {
        expect(capturedMethod).toBe("POST");
        expect(capturedPayload).toMatchObject({
          agent_title: "Custom DialNexa Support Agent",
          version_title: "v1 Launch",
          llm_auto: false,
          llm_id: "llm_A1B2C3D4E5F6G7",
          emotion_tags_enabled: true,
          lead_memory_enabled: true,
          email_capture: true,
          ring_duration_sec: 25,
          is_published: true,
          prompt: "Assist {{caller_name}} with their support request.",
          agent_functions: [expect.objectContaining({ type: "integration" })],
        });
      },
      { timeout: 5000 },
    );

    vi.unstubAllGlobals();
  }, 15000);

  it("loads an existing agent into the DialNexa-style studio and saves draft via PATCH", async () => {
    let capturedMethod: string | undefined;
    let capturedPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/telephony/catalog") {
          return {
            ok: true,
            json: async () => ({
              ...emptyCatalog,
              llms: [{ id: "llm_A1B2C3D4E5F6G7", name: "GPT-4o", provider: "OpenAI" }],
              transcribers: [{ id: "trs_soniox", name: "Soniox Multilingual", provider: "Soniox" }],
            }),
          };
        }
        if (url === "/api/telephony/agents" && (!init?.method || init.method === "GET")) {
          return {
            ok: true,
            json: async () => ({
              agents: [
                {
                  id: "agent_existing_42",
                  title: "Product Screening Agent",
                  voice_id: "voice_94226a7ff47a43",
                  prompt_text: "Initial PM screening script",
                  welcome_message: "Hi {{candidate_name}}, PM team calling.",
                  current_version_number: 2,
                  campaigns: [],
                },
              ],
            }),
          };
        }
        if (url.includes("/api/telephony/agents?agentId=agent_existing_42")) {
          return {
            ok: true,
            json: async () => ({
              agent: {
                id: "agent_existing_42",
                title: "Product Screening Agent",
                voice_id: "voice_94226a7ff47a43",
                prompt_text: "Detailed PM screening script",
                welcome_message: "Hi {{candidate_name}}, PM team calling.",
                current_version_number: 2,
                response_eagerness: 0.25,
                llm_auto: true,
                transcriber_auto: true,
              },
            }),
          };
        }
        if (url === "/api/telephony/agents" && init?.method === "PATCH") {
          capturedMethod = "PATCH";
          capturedPayload = JSON.parse(String(init.body));
          return {
            ok: true,
            json: async () => ({
              success: true,
              agent_id: "agent_existing_42",
              version_number: 3,
            }),
          };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );

    render(<DialnexaAgentStudio numbers={sampleNumbers} />);

    fireEvent.click(await screen.findByRole("button", { name: /Customize/i }));

    const titleInput = await screen.findByLabelText("Agent Title *");
    expect((titleInput as HTMLInputElement).value).toBe("Product Screening Agent");

    fireEvent.change(titleInput, { target: { value: "Senior PM Screener v3" } });
    fireEvent.click(screen.getByRole("button", { name: /Save as Draft/i }));

    await waitFor(
      () => {
        expect(capturedMethod).toBe("PATCH");
        expect(capturedPayload).toMatchObject({
          agent_id: "agent_existing_42",
          agent_title: "Senior PM Screener v3",
          llm_auto: true,
          transcriber_auto: true,
          is_published: false,
        });
      },
      { timeout: 5000 },
    );

    vi.unstubAllGlobals();
  }, 15000);

  it("fetches /api/telephony/agents only once even when onAgentsChange prop changes identity on re-render", async () => {
    let getAgentsCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/telephony/catalog") {
          return { ok: true, json: async () => emptyCatalog };
        }
        if (url === "/api/telephony/agents") {
          getAgentsCount += 1;
          return {
            ok: true,
            json: async () => ({
              agents: [
                {
                  id: "agent_loop_test_1",
                  title: "Loop Guard Agent",
                  campaigns: [],
                },
              ],
            }),
          };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );

    const { rerender } = render(
      <DialnexaAgentStudio numbers={sampleNumbers} onAgentsChange={() => {}} />,
    );

    await screen.findByText("Loop Guard Agent");
    rerender(<DialnexaAgentStudio numbers={sampleNumbers} onAgentsChange={() => {}} />);
    rerender(<DialnexaAgentStudio numbers={sampleNumbers} onAgentsChange={() => {}} />);

    expect(getAgentsCount).toBe(1);
    vi.unstubAllGlobals();
  });

  it("asks user which phone number to assign when multiple numbers exist and sends chosen number on creation", async () => {
    const twoNumbers = [
      ...sampleNumbers,
      {
        id: "num_row_2",
        account_id: "acc_1",
        provider: "dialnexa",
        phone_number: "+14155550199",
        dialnexa_phone_number_id: "phn_us_99",
        country_iso: "US",
        number_type: "local",
        source_type: "purchased_plivo",
        status: "active",
        friendly_name: "US San Francisco",
      },
    ];

    let capturedPayload: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/telephony/catalog") {
          return { ok: true, json: async () => emptyCatalog };
        }
        if (url === "/api/telephony/agents" && (!init?.method || init.method === "GET")) {
          return { ok: true, json: async () => ({ agents: [] }) };
        }
        if (url === "/api/telephony/agents" && init?.method === "POST") {
          capturedPayload = JSON.parse(String(init.body));
          return {
            ok: true,
            json: async () => ({
              success: true,
              agent_id: "agent_with_chosen_num",
              version_number: 1,
            }),
          };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );

    render(<DialnexaAgentStudio numbers={twoNumbers} />);

    fireEvent.click(await screen.findByRole("button", { name: /Create Voice Agent/i }));

    const phoneSelect = screen.getByLabelText("Phone Number to Assign to Agent");
    fireEvent.change(phoneSelect, { target: { value: "num_row_2" } });

    const useRecommendedBtns = screen.getAllByRole("button", { name: /Use Recommended/i });
    fireEvent.click(useRecommendedBtns[0]);

    await waitFor(() => {
      expect(capturedPayload).toMatchObject({
        phone_number_row_id: "num_row_2",
        phone_number_id: "phn_us_99",
        outbound_from_number: "+14155550199",
      });
    });

    vi.unstubAllGlobals();
  });

  it("allows selecting and assigning a phone number directly on an agent row in Settings", async () => {
    const twoNumbers = [
      ...sampleNumbers,
      {
        id: "num_row_2",
        account_id: "acc_1",
        provider: "dialnexa",
        phone_number: "+14155550199",
        dialnexa_phone_number_id: "phn_us_99",
        country_iso: "US",
        number_type: "local",
        source_type: "purchased_plivo",
        status: "active",
        friendly_name: "US San Francisco",
      },
    ];

    let patchPayload: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url === "/api/telephony/catalog") {
          return { ok: true, json: async () => emptyCatalog };
        }
        if (url === "/api/telephony/agents" && (!init?.method || init.method === "GET")) {
          return {
            ok: true,
            json: async () => ({
              agents: [
                {
                  id: "agent_existing_1",
                  title: "Screening Bot",
                  voice_id: "voice_94226a7ff47a43",
                  current_version_number: 2,
                  pipeline_type: "Cascaded",
                  outbound_phone_numbers: [{ id: "phn_1", phone_number: "+912264233051" }],
                  campaigns: [],
                },
              ],
            }),
          };
        }
        if (url === "/api/telephony/agents" && init?.method === "PATCH") {
          patchPayload = JSON.parse(String(init.body));
          return {
            ok: true,
            json: async () => ({
              success: true,
              agent_id: "agent_existing_1",
              phone_number_id: "phn_us_99",
              outbound_from_number: "+14155550199",
            }),
          };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );

    render(<DialnexaAgentStudio numbers={twoNumbers} />);

    const rowPhoneSelect = (await screen.findByLabelText(
      "Phone number for Screening Bot",
    )) as HTMLSelectElement;
    expect(rowPhoneSelect.value).toBe("num_row_1");

    fireEvent.change(rowPhoneSelect, { target: { value: "num_row_2" } });

    await waitFor(() => {
      expect(patchPayload).toMatchObject({
        action: "assign_phone",
        agent_id: "agent_existing_1",
        phone_number_row_id: "num_row_2",
        phone_number_id: "phn_us_99",
        outbound_from_number: "+14155550199",
      });
      expect(rowPhoneSelect.value).toBe("num_row_2");
    });

    vi.unstubAllGlobals();
  });

  it("supports searching settings sections, inserting variable chips, and guarding unsaved changes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        if (url === "/api/telephony/catalog") {
          return { ok: true, json: async () => emptyCatalog };
        }
        if (url === "/api/telephony/agents") {
          return { ok: true, json: async () => ({ agents: [] }) };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );

    render(<DialnexaAgentStudio numbers={sampleNumbers} />);

    fireEvent.click(await screen.findByRole("button", { name: /Create Voice Agent/i }));
    fireEvent.click(screen.getByRole("button", { name: /Build Full Custom Agent/i }));

    // Insert dynamic variable chip into prompt
    fireEvent.click(screen.getByRole("button", { name: "{{candidate_name}}" }));
    const promptInput = screen.getByLabelText("Prompt *") as HTMLTextAreaElement;
    expect(promptInput.value).toContain("{{candidate_name}}");

    // Search settings -> auto-expands Call Settings and hides unrelated sections
    const searchInput = screen.getByLabelText("Search studio settings");
    fireEvent.change(searchInput, { target: { value: "voicemail" } });
    expect(screen.getByLabelText(/Voicemail Detection/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Functions/i })).not.toBeInTheDocument();

    // Unsaved changes guard triggers confirmation dialog on Back to Agents
    fireEvent.click(screen.getByRole("button", { name: /Back to Agents/i }));
    expect(await screen.findByText("Discard unsaved changes?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Discard Changes/i }));
    expect(screen.queryByRole("dialog", { name: "DialNexa Agent Studio" })).not.toBeInTheDocument();

    vi.unstubAllGlobals();
  });
});
