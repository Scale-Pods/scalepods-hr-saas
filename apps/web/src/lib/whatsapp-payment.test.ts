import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchWabaPaymentStatus,
  getMetaBillingHubUrl,
  META_BILLING_HUB_URL,
} from "./whatsapp-payment";

describe("fetchWabaPaymentStatus", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("detects active payment when BILLING_ADDED is present in WABA activities", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "123456789",
            name: "ScalePods Test WABA",
            account_review_status: "APPROVED",
            business_verification_status: "verified",
            owner_business_info: { id: "1914617275766783", name: "Birendra Industries Pvt Ltd" },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                event: "BILLING_ADDED",
                object_type: "WABA",
                timestamp: "2026-12-15T10:00:00+0000",
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const res = await fetchWabaPaymentStatus({
      wabaId: "123456789",
      accessToken: "test-token",
      graphVersion: "v27.0",
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://graph.facebook.com/v27.0/123456789?fields=id,name,account_review_status,business_verification_status,owner_business_info",
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://graph.facebook.com/v27.0/123456789/activities",
    );
    expect(res.has_payment_method).toBe(true);
    expect(res.verification_method).toBe("meta_activities");
    expect(res.billing_activity_event).toBe("BILLING_ADDED");
    expect(res.account_review_status).toBe("APPROVED");
    expect(res.business_verification_status).toBe("verified");
    expect(res.waba_name).toBe("ScalePods Test WABA");
    expect(res.business_id).toBe("1914617275766783");
    expect(res.error).toBeUndefined();
  });

  it("returns has_payment_method=false when no billing activity exists or activities endpoint fails", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "123456789",
            name: "Tech Provider WABA",
            account_review_status: "APPROVED",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Unsupported get request." } }), {
          status: 400,
        }),
      );

    const res = await fetchWabaPaymentStatus({
      wabaId: "123456789",
      accessToken: "test-token",
    });

    expect(res.has_payment_method).toBe(false);
    expect(res.account_review_status).toBe("APPROVED");
    expect(res.error).toBeUndefined();
    expect(META_BILLING_HUB_URL).toBe("https://business.facebook.com/latest/billing_hub/accounts");
    expect(getMetaBillingHubUrl({ businessId: "1914617275766783", wabaId: "123456789" })).toBe(
      "https://business.facebook.com/latest/billing_hub/accounts?business_id=1914617275766783&asset_id=123456789",
    );
    expect(getMetaBillingHubUrl()).toBe(META_BILLING_HUB_URL);
  });

  it("returns has_payment_method=false when latest billing event is BILLING_DELETED", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "123456789", name: "Test WABA" }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [{ event: "BILLING_DELETED" }, { event: "BILLING_ADDED" }],
          }),
          { status: 200 },
        ),
      );

    const res = await fetchWabaPaymentStatus({
      wabaId: "123456789",
      accessToken: "test-token",
    });

    expect(res.has_payment_method).toBe(false);
    expect(res.billing_activity_event).toBe("BILLING_DELETED");
    expect(res.error).toBeUndefined();
  });

  it("surfaces error when WABA fields request fails", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Invalid OAuth access token." } }), {
          status: 401,
        }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }));

    const res = await fetchWabaPaymentStatus({
      wabaId: "123456789",
      accessToken: "bad-token",
    });

    expect(res.has_payment_method).toBe(false);
    expect(res.error).toBe("Invalid OAuth access token.");
  });
});
