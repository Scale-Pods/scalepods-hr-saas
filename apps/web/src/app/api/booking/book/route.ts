import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body.round_instance_id !== "string" ||
    typeof body.token !== "string" ||
    typeof body.slot_start !== "string" ||
    typeof body.slot_end !== "string"
  ) {
    return NextResponse.json({ error: "Invalid booking request." }, { status: 400 });
  }

  const isReschedule = Boolean(body.event_id || body.is_reschedule);
  const path = isReschedule ? "reschedule" : "book-slot";
  const base = getEnv()
    .NEXT_PUBLIC_N8N_BASE_URL.replace(/\/+$/, "")
    .replace(/\/webhook\/?$/, "");

  try {
    const response = await fetch(`${base}/webhook/${path}`, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });

    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, { status: response.status });
  } catch {
    return NextResponse.json(
      { error: "Unable to reach the booking service. Please try again." },
      { status: 502 },
    );
  }
}
