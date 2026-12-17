import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockInsert, mockRpc, mockGetUser, mockListUsers } = vi.hoisted(() => ({
  mockInsert: vi.fn().mockResolvedValue({ error: null }),
  mockRpc: vi.fn().mockResolvedValue({ data: {}, error: null }),
  mockGetUser: vi.fn(),
  mockListUsers: vi.fn().mockResolvedValue({ data: { users: [] }, error: null }),
}));

vi.mock("@/lib/supabase/server", () => ({
  supabaseServer: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
  })),
}));

vi.mock("@/lib/analytics/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/analytics/admin")>();
  return {
    ...actual,
    getAnalyticsServiceClient: () => ({
      from: () => ({ insert: mockInsert }),
      rpc: mockRpc,
      auth: { admin: { listUsers: mockListUsers } },
    }),
  };
});

import { POST as collectPost } from "@/app/api/hire/collect/route";
import { POST as consentPost } from "@/app/api/hire/consent/route";
import { GET as accessGet } from "@/app/api/hire/insights/access/route";
import { GET as heatmapGet } from "@/app/api/hire/insights/heatmap/route";
import { GET as insightsGet } from "@/app/api/hire/insights/route";
import { sanitizeClickLabel, sanitizePath } from "./path-sanitizer";
import { resetRateLimiterForTests } from "./rate-limit";

const VALID_VISIT_ID = "11111111-1111-4111-8111-111111111111";

describe("hire analytics & consent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimiterForTests();
    process.env.INSIGHTS_ADMIN_EMAILS = "founder@scalepods.tech";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
    mockGetUser.mockResolvedValue({ data: { user: null } });
  });

  it("sanitizes paths and click labels", () => {
    expect(sanitizePath("/campaigns/550e8400-e29b-41d4-a716-446655440000?token=secret")).toBe(
      "/campaigns/:id",
    );
    expect(sanitizePath("/users/user@example.com/12345")).toBe("/users/:id/:id");
    expect(sanitizeClickLabel("Contact user@example.com on 9876543210 now please")).toBe(
      "Contact [email] on [num] now ple",
    );
  });

  it("stores nothing before a consent choice is saved", async () => {
    const req = new Request("https://scalepods.tech/api/hire/collect", {
      method: "POST",
      headers: {
        origin: "https://scalepods.tech",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        visitId: VALID_VISIT_ID,
        events: [{ type: "pageview", path: "/", device: "desktop" }],
      }),
    });

    const res = await collectPost(req);
    expect(res.status).toBe(204);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("rejects cross-origin and same-site subdomain requests without storing", async () => {
    const req = new Request("https://scalepods.tech/api/hire/collect", {
      method: "POST",
      headers: {
        origin: "https://crm.scalepods.tech",
        "sec-fetch-site": "same-site",
        cookie: "hire_consent=v1a1",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        visitId: VALID_VISIT_ID,
        events: [{ type: "pageview", path: "/", device: "desktop" }],
      }),
    });

    const res = await collectPost(req);
    expect(res.status).toBe(204);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("necessary only deletes _vid/_sid and strips visitor/user/account ids", async () => {
    const consentReq = new Request("https://scalepods.tech/api/hire/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ analytics: false }),
    });
    const consentRes = await consentPost(consentReq);
    expect(consentRes.status).toBe(200);
    const setCookies = consentRes.headers.getSetCookie();
    expect(setCookies.some((c) => c.startsWith("hire_consent=v1a0"))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("hire_vid=;") || c.includes("hire_vid=;"))).toBe(
      true,
    );
    expect(setCookies.every((c) => !/;\s*Domain=/i.test(c))).toBe(true);

    mockGetUser.mockResolvedValue({
      data: { user: { id: "22222222-2222-4222-8222-222222222222", email: "cust@acme.com" } },
    });

    const collectReq = new Request("https://scalepods.tech/api/hire/collect", {
      method: "POST",
      headers: {
        origin: "https://scalepods.tech",
        "sec-fetch-site": "same-origin",
        cookie: "hire_consent=v1a0",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        visitId: VALID_VISIT_ID,
        events: [{ type: "pageview", path: "/dashboard", device: "desktop" }],
      }),
    });
    const collectRes = await collectPost(collectReq);
    expect(collectRes.status).toBe(204);
    expect(mockInsert).toHaveBeenCalledTimes(2);
    expect(mockInsert.mock.calls[0]?.[0]).toMatchObject({
      analytics: false,
      visitor_id: null,
      user_id: null,
    });
    const inserted = mockInsert.mock.calls[1]?.[0] as Array<Record<string, unknown>>;
    expect(inserted[0]).toMatchObject({
      consent_mode: "necessary",
      visitor_id: null,
      session_id: null,
      user_id: null,
      account_id: null,
    });
  });

  it("accept all sets host-only httpOnly cookies and links signed-in customer activity", async () => {
    const consentReq = new Request("https://scalepods.tech/api/hire/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ analytics: true }),
    });
    const consentRes = await consentPost(consentReq);
    const setCookies = consentRes.headers.getSetCookie();
    expect(setCookies.some((c) => c.startsWith("hire_consent=v1a1"))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("hire_vid=") && /HttpOnly/i.test(c))).toBe(true);
    expect(setCookies.some((c) => c.startsWith("hire_sid=") && /HttpOnly/i.test(c))).toBe(true);
    expect(setCookies.every((c) => !/;\s*Domain=/i.test(c))).toBe(true);

    mockGetUser.mockResolvedValue({
      data: { user: { id: "33333333-3333-4333-8333-333333333333", email: "owner@acme.com" } },
    });

    const collectReq = new Request("https://scalepods.tech/api/hire/collect", {
      method: "POST",
      headers: {
        origin: "https://scalepods.tech",
        "sec-fetch-site": "same-origin",
        cookie:
          "hire_consent=v1a1; hire_vid=44444444-4444-4444-8444-444444444444; hire_sid=55555555-5555-4555-8555-555555555555",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        visitId: VALID_VISIT_ID,
        events: [{ type: "click", path: "/campaigns", clickLabel: "Create", device: "desktop" }],
      }),
    });

    const collectRes = await collectPost(collectReq);
    expect(collectRes.status).toBe(204);
    expect(mockInsert).toHaveBeenCalledTimes(2);
    const inserted = mockInsert.mock.calls[1]?.[0] as Array<Record<string, unknown>>;
    expect(inserted[0]).toMatchObject({
      consent_mode: "all",
      visitor_id: "44444444-4444-4444-8444-444444444444",
      session_id: "55555555-5555-4555-8555-555555555555",
      user_id: "33333333-3333-4333-8333-333333333333",
      account_id: "33333333-3333-4333-8333-333333333333",
    });
  });

  it("refuses non-listed users on insights API and access endpoint", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: "33333333-3333-4333-8333-333333333333", email: "customer@acme.com" } },
    });

    const accessRes = await accessGet();
    expect(await accessRes.json()).toEqual({ allowed: false });

    const insightsRes = await insightsGet(new Request("https://scalepods.tech/api/hire/insights"));
    expect(insightsRes.status).toBe(403);

    const heatmapRes = await heatmapGet(
      new Request("https://scalepods.tech/api/hire/insights/heatmap"),
    );
    expect(heatmapRes.status).toBe(403);
  });
});
