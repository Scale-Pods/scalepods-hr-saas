import { type NextRequest, NextResponse } from "next/server";
import {
  deleteWabaFlow,
  deprecateWabaFlow,
  getWabaFlowDetails,
  publishWabaFlow,
  updateWabaFlow,
} from "@/lib/whatsapp-flows";
import { resolveWabaFlowContext } from "@/lib/whatsapp-flows-auth";

export const dynamic = "force-dynamic";

type RouteParams = { params: Promise<{ flowId: string }> };

export async function GET(req: NextRequest, { params }: RouteParams) {
  const resolved = await resolveWabaFlowContext(req);
  if ("errorResponse" in resolved) return resolved.errorResponse;
  const { accessToken } = resolved.context;

  const { flowId } = await params;
  const invalidatePreview = req.nextUrl.searchParams.get("invalidatePreview") === "true";

  try {
    const details = await getWabaFlowDetails({
      flowId,
      accessToken,
      invalidatePreview,
    });
    return NextResponse.json({ success: true, ...details });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch WhatsApp Flow details." },
      { status: 502 },
    );
  }
}

export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const resolved = await resolveWabaFlowContext(req);
  if ("errorResponse" in resolved) return resolved.errorResponse;
  const { accessToken } = resolved.context;

  const { flowId } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name : undefined;
  const endpointUri = typeof body.endpointUri === "string" ? body.endpointUri : undefined;
  const categories = Array.isArray(body.categories)
    ? body.categories.filter((c): c is string => typeof c === "string")
    : undefined;
  const flowJson =
    body.flowJson && typeof body.flowJson === "object"
      ? (body.flowJson as Record<string, unknown>)
      : undefined;

  try {
    const result = await updateWabaFlow({
      flowId,
      accessToken,
      name,
      categories,
      endpointUri,
      flowJson,
    });
    const details = await getWabaFlowDetails({ flowId, accessToken });
    return NextResponse.json({
      success: true,
      validation_errors: result.validation_errors,
      ...details,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update WhatsApp Flow." },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest, { params }: RouteParams) {
  const resolved = await resolveWabaFlowContext(req);
  if ("errorResponse" in resolved) return resolved.errorResponse;
  const { accessToken } = resolved.context;

  const { flowId } = await params;
  const body = (await req.json().catch(() => null)) as { action?: string } | null;
  const action = body?.action;

  try {
    if (action === "publish") {
      await publishWabaFlow({ flowId, accessToken });
    } else if (action === "deprecate") {
      await deprecateWabaFlow({ flowId, accessToken });
    } else if (action === "refresh_preview") {
      const details = await getWabaFlowDetails({
        flowId,
        accessToken,
        invalidatePreview: true,
      });
      return NextResponse.json({ success: true, ...details });
    } else {
      return NextResponse.json(
        { error: "Unsupported action. Use publish, deprecate, or refresh_preview." },
        { status: 400 },
      );
    }

    const details = await getWabaFlowDetails({ flowId, accessToken });
    return NextResponse.json({ success: true, ...details });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to execute Flow action." },
      { status: 502 },
    );
  }
}

export async function DELETE(req: NextRequest, { params }: RouteParams) {
  const resolved = await resolveWabaFlowContext(req);
  if ("errorResponse" in resolved) return resolved.errorResponse;
  const { accessToken } = resolved.context;

  const { flowId } = await params;
  try {
    await deleteWabaFlow({ flowId, accessToken });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete WhatsApp Flow." },
      { status: 502 },
    );
  }
}
