import { NextResponse } from "next/server";
import { forwardTelephonyToN8n } from "@/lib/telephony-auth";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      phone_number?: string;
      telephony_provider_id?: string;
      country_iso?: string;
      friendly_name?: string;
    };

    const phoneNumber = typeof body?.phone_number === "string" ? body.phone_number.trim() : "";
    const telephonyProviderId =
      typeof body?.telephony_provider_id === "string" ? body.telephony_provider_id.trim() : "";

    if (!phoneNumber || !telephonyProviderId) {
      return NextResponse.json(
        { error: "phone_number and telephony_provider_id are required" },
        { status: 400 },
      );
    }

    return await forwardTelephonyToN8n(req, "telephony/numbers/purchase", {
      phone_number: phoneNumber,
      telephony_provider_id: telephonyProviderId,
      country_iso: (body?.country_iso || "IN").toUpperCase(),
      friendly_name: body?.friendly_name || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
