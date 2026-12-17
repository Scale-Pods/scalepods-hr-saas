import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { POST } from "./route";

describe("Voice Screen Webhook Route", () => {
  it("ignores verification pings gracefully", async () => {
    const req = new Request("http://localhost:3000/api/voice-screen/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_type: "verification" }),
    });
    const res = await POST(req as unknown as NextRequest);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.message).toBe("DialNexa webhook verified");
  });

  it("ignores test call webhooks without storing to database", async () => {
    const req = new Request("http://localhost:3000/api/voice-screen/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payload: {
          id: "call_test_999",
          is_test_call: true,
          candidate_id: "cand_123",
          postcallanalysis: {
            overall_score: 85,
            sentiment: "POSITIVE",
          },
        },
      }),
    });
    const res = await POST(req as unknown as NextRequest);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.is_test_call).toBe(true);
    expect(data.message).toContain("not stored in database");
  });

  it("ignores test calls identified by recruiter test candidate name", async () => {
    const req = new Request("http://localhost:3000/api/voice-screen/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payload: {
          id: "call_test_888",
          candidate_name: "Recruiter Test",
          candidate_id: "cand_123",
          postcallanalysis: {
            overall_score: 90,
          },
        },
      }),
    });
    const res = await POST(req as unknown as NextRequest);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.is_test_call).toBe(true);
  });

  it("rejects requests with missing or invalid secret when DIALNEXA_WEBHOOK_SECRET is set", async () => {
    const prev = process.env.DIALNEXA_WEBHOOK_SECRET;
    process.env.DIALNEXA_WEBHOOK_SECRET = "test-webhook-secret";
    try {
      const unauthReq = new Request("http://localhost:3000/api/voice-screen/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_type: "verification" }),
      });
      const unauthRes = await POST(unauthReq as unknown as NextRequest);
      expect(unauthRes.status).toBe(401);

      const authReq = new Request("http://localhost:3000/api/voice-screen/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-secret": "test-webhook-secret",
        },
        body: JSON.stringify({ event_type: "verification" }),
      });
      const authRes = await POST(authReq as unknown as NextRequest);
      expect(authRes.status).toBe(200);

      const rawPayload = JSON.stringify({ event_type: "verification" });
      const hmac = crypto
        .createHmac("sha256", "test-webhook-secret")
        .update(rawPayload)
        .digest("hex");
      const hmacReq = new Request("http://localhost:3000/api/voice-screen/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-nexa-signature": `sha256=${hmac}`,
        },
        body: rawPayload,
      });
      const hmacRes = await POST(hmacReq as unknown as NextRequest);
      expect(hmacRes.status).toBe(200);
    } finally {
      if (prev === undefined) {
        delete process.env.DIALNEXA_WEBHOOK_SECRET;
      } else {
        process.env.DIALNEXA_WEBHOOK_SECRET = prev;
      }
    }
  });
});
