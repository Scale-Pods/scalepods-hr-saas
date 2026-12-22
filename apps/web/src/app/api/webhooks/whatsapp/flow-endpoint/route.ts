import { type NextRequest, NextResponse } from "next/server";
import { decryptFlowRequest, encryptFlowResponse } from "@/lib/whatsapp-flows";

export const dynamic = "force-dynamic";

/**
 * Meta WhatsApp Flows Data Exchange Endpoint.
 * Requires `WHATSAPP_FLOW_PRIVATE_KEY` (RSA private PEM) in environment variables.
 */
export async function POST(req: NextRequest) {
  const privatePem = process.env.WHATSAPP_FLOW_PRIVATE_KEY || "";
  if (!privatePem) {
    return NextResponse.json(
      { error: "WHATSAPP_FLOW_PRIVATE_KEY is not configured." },
      { status: 503 },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    encrypted_flow_data?: string;
    encrypted_aes_key?: string;
    initial_vector?: string;
  } | null;

  if (!body?.encrypted_flow_data || !body.encrypted_aes_key || !body.initial_vector) {
    return NextResponse.json({ error: "Invalid encrypted Flow payload." }, { status: 400 });
  }

  try {
    const { decryptedBody, aesKeyBuffer, initialVectorBuffer } = decryptFlowRequest(
      {
        encrypted_flow_data: body.encrypted_flow_data,
        encrypted_aes_key: body.encrypted_aes_key,
        initial_vector: body.initial_vector,
      },
      privatePem.replace(/\\n/g, "\n"),
    );

    const action = String(decryptedBody.action || "");
    let responsePayload: Record<string, unknown>;

    if (action === "ping") {
      responsePayload = { data: { status: "active" } };
    } else if (action === "INIT" || action === "data_exchange") {
      responsePayload = {
        screen: String(decryptedBody.screen || "SLOT_PICKER"),
        data: decryptedBody.data || {},
      };
    } else {
      responsePayload = { data: { acknowledged: true } };
    }

    const encrypted = encryptFlowResponse(responsePayload, aesKeyBuffer, initialVectorBuffer);
    return new NextResponse(encrypted, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  } catch (err) {
    console.error("[api/webhooks/whatsapp/flow-endpoint] Error:", err);
    return NextResponse.json({ error: "Flow decryption failed." }, { status: 421 });
  }
}
