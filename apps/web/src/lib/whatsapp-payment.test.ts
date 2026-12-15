import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWabaPaymentStatus, META_BILLING_HUB_URL } from "./whatsapp-payment";

describe("fetchWabaPaymentStatus", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("detects active payment when primary_funding_id and payment_configurations are returned", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "123456789",
            name: "ScalePods Test WABA",
            primary_funding_id: "fund_999",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                configuration_name: "default_upi",
                provider_name: "razorpay",
                provider_mid: "mid_123",
                status: "Active",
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
      "https://graph.facebook.com/v27.0/123456789?fields=id,name,primary_funding_id,payment_configuration,payment_configurations",
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://graph.facebook.com/v27.0/123456789/payment_configurations",
    );
    expect(res.has_payment_method).toBe(true);
    expect(res.primary_funding_id).toBe("fund_999");
    expect(res.waba_name).toBe("ScalePods Test WABA");
    expect(res.payment_configurations).toHaveLength(1);
    expect(res.error).toBeUndefined();
  });

  it("returns has_payment_method=false when neither funding id nor configurations exist", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "123456789", name: "Empty WABA" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), { status: 200 }));

    const res = await fetchWabaPaymentStatus({
      wabaId: "123456789",
      accessToken: "test-token",
    });

    expect(res.has_payment_method).toBe(false);
    expect(res.payment_configurations).toEqual([]);
    expect(res.error).toBeUndefined();
    expect(META_BILLING_HUB_URL).toBe("https://business.facebook.com/latest/billing_hub/accounts");
  });

  it("surfaces error when both Meta Graph API requests fail", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Invalid OAuth access token." } }), {
          status: 401,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Invalid OAuth access token." } }), {
          status: 401,
        }),
      );

    const res = await fetchWabaPaymentStatus({
      wabaId: "123456789",
      accessToken: "bad-token",
    });

    expect(res.has_payment_method).toBe(false);
    expect(res.error).toBe("Invalid OAuth access token.");
  });
});
