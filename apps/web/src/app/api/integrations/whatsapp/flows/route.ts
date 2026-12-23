import { type NextRequest, NextResponse } from "next/server";
import {
  buildCandidateScreeningFlowJson,
  buildInterviewSlotPickerFlowJson,
  createAndPublishWabaFlow,
  listWabaFlows,
} from "@/lib/whatsapp-flows";
import { resolveWabaFlowContext } from "@/lib/whatsapp-flows-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const resolved = await resolveWabaFlowContext(req);
  if ("errorResponse" in resolved) return resolved.errorResponse;
  const { wabaId, accessToken } = resolved.context;

  try {
    const flows = await listWabaFlows({ wabaId, accessToken });
    return NextResponse.json({ success: true, flows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch WhatsApp Flows." },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  const resolved = await resolveWabaFlowContext(req);
  if ("errorResponse" in resolved) return resolved.errorResponse;
  const { wabaId, accessToken } = resolved.context;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const preset = typeof body?.preset === "string" ? body.preset : "screening";
  const name =
    typeof body?.name === "string" && body.name.trim()
      ? body.name.trim()
      : preset === "slot_picker"
        ? `scalepods_slot_picker_${Date.now()}`
        : `scalepods_screening_${Date.now()}`;

  const categories =
    Array.isArray(body?.categories) && body.categories.length > 0
      ? body.categories.filter((c): c is string => typeof c === "string")
      : ["OTHER"];

  const flowJson =
    body?.flowJson && typeof body.flowJson === "object"
      ? (body.flowJson as Record<string, unknown>)
      : preset === "slot_picker"
        ? buildInterviewSlotPickerFlowJson()
        : buildCandidateScreeningFlowJson();

  try {
    const created = await createAndPublishWabaFlow({
      wabaId,
      accessToken,
      name,
      categories,
      flowJson,
      publish: body?.publish !== false,
      endpointUri: typeof body?.endpointUri === "string" ? body.endpointUri : undefined,
    });
    return NextResponse.json({ success: true, flow: created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create WhatsApp Flow." },
      { status: 502 },
    );
  }
}
