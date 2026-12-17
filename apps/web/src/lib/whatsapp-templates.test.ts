import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchWabaTemplateStatuses,
  provisionWhatsAppTemplates,
  SCALEPODS_WHATSAPP_TEMPLATES,
  summarizeWhatsAppTemplates,
} from "./whatsapp-templates";

describe("whatsapp-templates", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("summarizes empty and partial template records accurately", () => {
    const emptySummary = summarizeWhatsAppTemplates(undefined);
    expect(emptySummary).toEqual({
      total: SCALEPODS_WHATSAPP_TEMPLATES.length,
      approved: 0,
      pending: 0,
      rejected: 0,
      missing: SCALEPODS_WHATSAPP_TEMPLATES.length,
    });

    const partial = summarizeWhatsAppTemplates({
      interview_invite_v1: {
        name: "interview_invite_v1",
        language: "en",
        status: "APPROVED",
        updated_at: "2026-12-14T00:00:00Z",
      },
      booking_reminder_day1: {
        name: "booking_reminder_day1",
        language: "en",
        status: "PENDING",
        updated_at: "2026-12-14T00:00:00Z",
      },
      booking_final_notice: {
        name: "booking_final_notice",
        language: "en",
        status: "REJECTED",
        rejected_reason: "INVALID_FORMAT",
        updated_at: "2026-12-14T00:00:00Z",
      },
    });

    expect(partial.approved).toBe(1);
    expect(partial.pending).toBe(1);
    expect(partial.rejected).toBe(1);
    expect(partial.missing).toBe(SCALEPODS_WHATSAPP_TEMPLATES.length - 3);
  });

  it("fetches live statuses and marks uncreated templates as MISSING", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (!String(url).includes("graph.facebook.com")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          data: [
            { id: "101", name: "interview_invite_v1", status: "APPROVED", language: "en" },
            { id: "102", name: "pre_interview_24h", status: "PENDING", language: "en" },
          ],
        }),
        { status: 200 },
      );
    });

    const res = await fetchWabaTemplateStatuses({
      wabaId: "1477424443971695",
      accessToken: "test-token",
    });

    expect(res.templates.interview_invite_v1.status).toBe("APPROVED");
    expect(res.templates.pre_interview_24h.status).toBe("PENDING");
    expect(res.templates.assignment_invite_v1.status).toBe("MISSING");
    expect(res.summary.approved).toBe(1);
    expect(res.summary.pending).toBe(1);
    expect(res.summary.missing).toBe(SCALEPODS_WHATSAPP_TEMPLATES.length - 2);
  });

  it("provisions only missing templates on the connected WABA", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (!String(url).includes("graph.facebook.com")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (!init?.method || init.method === "GET") {
        return new Response(
          JSON.stringify({
            data: [{ id: "101", name: "interview_invite_v1", status: "APPROVED", language: "en" }],
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ id: "999", status: "PENDING" }), { status: 200 });
    });

    const res = await provisionWhatsAppTemplates({
      wabaId: "1477424443971695",
      accessToken: "test-token",
    });

    const expectedToCreate = SCALEPODS_WHATSAPP_TEMPLATES.length - 1;
    expect(res.created_count).toBe(expectedToCreate);
    expect(res.summary.approved).toBe(1);
    expect(res.summary.pending).toBe(expectedToCreate);
    expect(res.summary.missing).toBe(0);
    // 1 GET + N POSTs to Meta Graph API
    const metaCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes("graph.facebook.com"),
    );
    expect(metaCalls).toHaveLength(1 + expectedToCreate);
  });
});
