import { NextResponse } from "next/server";
import { forwardTelephonyToN8n } from "@/lib/telephony-auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      campaign_id,
      voice_call_config,
      role_title,
      job_description,
      candidate_resume,
      questions,
      evaluation_criteria,
      phone_number_row_id,
    } = body;

    if (!voice_call_config || typeof voice_call_config !== "object") {
      return NextResponse.json({ error: "voice_call_config is required" }, { status: 400 });
    }

    return await forwardTelephonyToN8n(req, "telephony/agent-sync", {
      campaign_id: campaign_id || null,
      phone_number_row_id:
        phone_number_row_id ||
        (voice_call_config as Record<string, unknown>).phone_number_row_id ||
        null,
      voice_call_config,
      role_title: role_title || "ScalePods Voice Agent",
      company_name: "ScalePods",
      job_description,
      candidate_resume,
      questions,
      evaluation_criteria,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api/voice-screen/sync-agent] Exception:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
