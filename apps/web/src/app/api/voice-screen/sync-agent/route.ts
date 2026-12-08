import { NextResponse } from "next/server";
import { DEFAULT_DIALNEXA_AGENT_ID, syncDialnexaAgentConfig } from "@/lib/dialnexa";
import { resolveWorkspaceDialnexaApiKey } from "@/lib/dialnexa-server";
import { supabaseServer } from "@/lib/supabase/server";
import { forwardTelephonyToN8n, resolveTelephonyAuth } from "@/lib/telephony-auth";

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

    const n8nPayload = {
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
    };

    try {
      const n8nRes = await forwardTelephonyToN8n(req, "telephony/agent-sync", n8nPayload);
      if (n8nRes.status === 401 || n8nRes.status === 403) {
        return n8nRes;
      }
      if (n8nRes.ok) {
        const cloned = n8nRes.clone();
        const json = (await cloned.json().catch(() => ({}))) as { agent_id?: string };
        if (json?.agent_id && json.agent_id !== DEFAULT_DIALNEXA_AGENT_ID) {
          return n8nRes;
        }
      }
    } catch (n8nErr) {
      console.warn(
        "[api/voice-screen/sync-agent] n8n agent-sync unavailable, using fallback:",
        n8nErr,
      );
    }

    // Fallback: Create or sync campaign-dedicated DialNexa agent directly
    const authRes = await resolveTelephonyAuth(req);
    if ("errorResponse" in authRes) {
      return authRes.errorResponse;
    }

    const cfg = voice_call_config as Record<string, unknown>;
    let existingAgentId =
      typeof cfg.agent_id === "string" && cfg.agent_id.trim() ? cfg.agent_id.trim() : undefined;

    if (campaign_id && (!existingAgentId || existingAgentId === DEFAULT_DIALNEXA_AGENT_ID)) {
      try {
        const supabase = await supabaseServer();
        const { data: camp } = await supabase
          .from("campaigns")
          .select("dialnexa_agent_id")
          .eq("id", campaign_id)
          .maybeSingle();
        if (camp?.dialnexa_agent_id && camp.dialnexa_agent_id !== DEFAULT_DIALNEXA_AGENT_ID) {
          existingAgentId = camp.dialnexa_agent_id;
        }
      } catch {
        // ignore campaign lookup error
      }
    }

    const workspaceApiKey = await resolveWorkspaceDialnexaApiKey(authRes.auth.user.id);
    const syncResult = await syncDialnexaAgentConfig({
      agent_id: existingAgentId,
      agent_title:
        typeof cfg.agent_title === "string"
          ? cfg.agent_title
          : typeof body.agent_title === "string"
            ? body.agent_title
            : undefined,
      api_key: workspaceApiKey,
      createIfMissing: !existingAgentId || existingAgentId === DEFAULT_DIALNEXA_AGENT_ID,
      voice: typeof cfg.voice === "string" ? cfg.voice : undefined,
      voice_id: typeof cfg.voice_id === "string" ? cfg.voice_id : undefined,
      voice_speed: typeof cfg.voice_speed === "number" ? cfg.voice_speed : undefined,
      voice_pitch: typeof cfg.voice_pitch === "number" ? cfg.voice_pitch : undefined,
      voice_temperature:
        typeof cfg.voice_temperature === "number" ? cfg.voice_temperature : undefined,
      prompt: typeof cfg.prompt === "string" ? cfg.prompt : undefined,
      first_message: typeof cfg.first_message === "string" ? cfg.first_message : undefined,
      response_eagerness:
        typeof cfg.response_eagerness === "number" ? cfg.response_eagerness : undefined,
      responsiveness: typeof cfg.responsiveness === "number" ? cfg.responsiveness : undefined,
      interruption_sensitivity:
        typeof cfg.interruption_sensitivity === "number" ? cfg.interruption_sensitivity : undefined,
      max_duration_seconds:
        typeof cfg.max_duration_seconds === "number" ? cfg.max_duration_seconds : undefined,
      end_call_on_silence_sec:
        typeof cfg.end_call_on_silence_sec === "number" ? cfg.end_call_on_silence_sec : undefined,
      ambient_noise: typeof cfg.ambient_noise === "boolean" ? cfg.ambient_noise : undefined,
      role_title: role_title || "ScalePods Voice Agent",
      company_name: "ScalePods",
      job_description,
      candidate_resume,
      questions: Array.isArray(questions) ? questions : undefined,
      evaluation_criteria: Array.isArray(evaluation_criteria) ? evaluation_criteria : undefined,
      outbound_from_number:
        typeof cfg.outbound_from_number === "string" ? cfg.outbound_from_number : undefined,
      from_phone_number:
        typeof cfg.from_phone_number === "string" ? cfg.from_phone_number : undefined,
      from_number: typeof cfg.from_number === "string" ? cfg.from_number : undefined,
    });

    if (!syncResult.success || !syncResult.agent_id) {
      return NextResponse.json(
        { error: syncResult.error || "Failed to provision DialNexa agent for campaign" },
        { status: 502 },
      );
    }

    if (campaign_id) {
      try {
        const supabase = await supabaseServer();
        await supabase
          .from("campaigns")
          .update({
            dialnexa_agent_id: syncResult.agent_id,
            ...(syncResult.version_number !== undefined
              ? { dialnexa_agent_version: syncResult.version_number }
              : {}),
            voice_call_config: {
              ...cfg,
              agent_id: syncResult.agent_id,
              ...(syncResult.version_number !== undefined
                ? { agent_version_number: syncResult.version_number }
                : {}),
              ...(syncResult.voice_id ? { voice_id: syncResult.voice_id } : {}),
            },
          })
          .eq("id", campaign_id);
      } catch (dbErr) {
        console.warn(
          "[api/voice-screen/sync-agent] Could not persist agent_id on campaign:",
          dbErr,
        );
      }
    }

    return NextResponse.json({
      success: true,
      agent_id: syncResult.agent_id,
      version_number: syncResult.version_number,
      voice_id: syncResult.voice_id,
      outbound_from_number: syncResult.outbound_from_number,
      phone_number_id: syncResult.phone_number_id,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[api/voice-screen/sync-agent] Exception:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
