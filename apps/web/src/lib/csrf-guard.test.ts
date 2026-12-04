import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { shouldBlockCsrfRequest } from "./csrf-guard";

const CANONICAL = "https://scalepods.tech";

function makeReq(
  path: string,
  method: string,
  headers: Record<string, string> = {},
  cookieHeader?: string,
) {
  const reqHeaders = new Headers(headers);
  if (cookieHeader) {
    reqHeaders.set("cookie", cookieHeader);
  }
  return new NextRequest(`https://scalepods.tech${path}`, {
    method,
    headers: reqHeaders,
  });
}

describe("shouldBlockCsrfRequest", () => {
  it("blocks cross-subdomain POST with Origin sales.scalepods.tech and Sec-Fetch-Site same-site", () => {
    const req = makeReq("/api/razorpay/create-subscription", "POST", {
      origin: "https://sales.scalepods.tech",
      "sec-fetch-site": "same-site",
    });
    expect(shouldBlockCsrfRequest(req, CANONICAL).blocked).toBe(true);
  });

  it("blocks cross-site DELETE even if Origin is absent", () => {
    const req = makeReq("/api/campaigns/123", "DELETE", {
      "sec-fetch-site": "cross-site",
    });
    expect(shouldBlockCsrfRequest(req, CANONICAL).blocked).toBe(true);
  });

  it("blocks mismatched Origin on PATCH", () => {
    const req = makeReq("/api/team-members", "PATCH", {
      origin: "https://www.scalepods.tech",
      "sec-fetch-site": "same-origin",
    });
    expect(shouldBlockCsrfRequest(req, CANONICAL).blocked).toBe(true);
  });

  it("blocks cookie-authenticated POST without Origin", () => {
    const req = makeReq("/api/offers/send", "POST", {}, "sb-fvjsaourhzzyvvzrgwan-auth-token=abc");
    expect(shouldBlockCsrfRequest(req, CANONICAL).blocked).toBe(true);
  });

  it("allows same-origin POST with matching canonical Origin", () => {
    const req = makeReq("/api/offers/send", "POST", {
      origin: "https://scalepods.tech",
      "sec-fetch-site": "same-origin",
    });
    expect(shouldBlockCsrfRequest(req, CANONICAL).blocked).toBe(false);
  });

  it("allows GET requests without Origin", () => {
    const req = makeReq("/api/team-members", "GET");
    expect(shouldBlockCsrfRequest(req, CANONICAL).blocked).toBe(false);
  });

  it("exempts external webhooks", () => {
    for (const path of [
      "/api/razorpay/webhook",
      "/api/webhooks/whatsapp",
      "/api/voice-screen/webhook",
      "/api/cron/daily",
    ]) {
      const req = makeReq(path, "POST", {
        origin: "https://external.example",
        "sec-fetch-site": "cross-site",
      });
      expect(shouldBlockCsrfRequest(req, CANONICAL).blocked).toBe(false);
    }
  });
});
