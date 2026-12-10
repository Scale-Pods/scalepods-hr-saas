import { NextResponse } from "next/server";
import {
  DEFAULT_DIALNEXA_AGENT_ID,
  DEFAULT_DIALNEXA_API_KEY,
  DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER,
  DEFAULT_DIALNEXA_PHONE_NUMBER_ID,
  formatE164PhoneNumber,
  resolveOutboundFromNumber,
  syncDialnexaAgentConfig,
} from "@/lib/dialnexa";
import { resolveWorkspaceDialnexaApiKey } from "@/lib/dialnexa-server";
import { supabaseServer } from "@/lib/supabase/server";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { phone_number, agent_id, voice_call_config, candidate_name, role_title } = body;

    if (!phone_number) {
      return NextResponse.json(
        { error: "Phone number is required for test call" },
        { status: 400 },
      );
    }

    const phone = formatE164PhoneNumber(phone_number, "91");

    const n8nBase = (process.env.NEXT_PUBLIC_N8N_BASE_URL || "https://n8n.srv1711190.hstgr.cloud")
      .replace(/\/+$/, "")
      .replace(/\/webhook\/?$/, "");

    let targetAgentId =
      (agent_id && agent_id !== DEFAULT_DIALNEXA_AGENT_ID ? agent_id : undefined) ||
      (voice_call_config?.agent_id && voice_call_config.agent_id !== DEFAULT_DIALNEXA_AGENT_ID
        ? voice_call_config.agent_id
        : undefined) ||
      DEFAULT_DIALNEXA_AGENT_ID ||
      "agent_Lg812J59k27OXl";
    const campaignId = typeof body.campaign_id === "string" ? body.campaign_id.trim() : "";
    const authHeader = req.headers.get("authorization");

    if (campaignId && targetAgentId === DEFAULT_DIALNEXA_AGENT_ID) {
      try {
        const supabase = await supabaseServer();
        const { data: camp } = await supabase
          .from("campaigns")
          .select("dialnexa_agent_id")
          .eq("id", campaignId)
          .maybeSingle();
        if (camp?.dialnexa_agent_id && camp.dialnexa_agent_id !== DEFAULT_DIALNEXA_AGENT_ID) {
          targetAgentId = camp.dialnexa_agent_id;
        }
      } catch {
        // Ignore in unit-test environments without Next.js cookies
      }
    }

    let outboundFromNumber = DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER;
    let outboundPhoneNumberId = DEFAULT_DIALNEXA_PHONE_NUMBER_ID;

    const promptToUse = voice_call_config?.prompt || body.prompt || body.custom_prompt || "";
    const topics = body.topics || voice_call_config?.topics;

    // DialNexa loads prompt & welcome_message from the agent entity, not the call dispatch payload.
    // Sync the customized prompt, greeting, latency settings, and caller ID before placing the call.
    // When called for a campaign that doesn't have its own agent yet, create one first.
    let resolvedAccountId =
      typeof body.account_id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.account_id)
        ? body.account_id
        : "";
    if (!resolvedAccountId) {
      try {
        const supabase = await supabaseServer();
        const { data: userData } = await supabase.auth.getUser();
        if (userData.user?.id) {
          resolvedAccountId = userData.user.id;
        }
      } catch {
        // Ignore in unit-test environments without Next.js cookies
      }
    }

    const workspaceDialnexaKey = await resolveWorkspaceDialnexaApiKey(resolvedAccountId);
    const shouldCreateCampaignAgent =
      (Boolean(campaignId) || Boolean(body.create_agent_if_missing)) &&
      targetAgentId === DEFAULT_DIALNEXA_AGENT_ID;
    let syncedVersionNumber: number | undefined;
    try {
      const syncResult = await syncDialnexaAgentConfig({
        agent_id: targetAgentId,
        agent_title:
          typeof voice_call_config?.agent_title === "string"
            ? voice_call_config.agent_title
            : typeof body.agent_title === "string"
              ? body.agent_title
              : undefined,
        api_key:
          workspaceDialnexaKey !== DEFAULT_DIALNEXA_API_KEY ? workspaceDialnexaKey : undefined,
        createIfMissing: shouldCreateCampaignAgent,
        voice: voice_call_config?.voice || voice_call_config?.voice_id,
        voice_id: voice_call_config?.voice_id,
        voice_model_id: voice_call_config?.voice_model_id,
        language_id: voice_call_config?.language_id,
        pipeline_type: voice_call_config?.pipeline_type,
        voice_speed: voice_call_config?.voice_speed,
        voice_pitch: voice_call_config?.voice_pitch,
        voice_temperature: voice_call_config?.voice_temperature,
        prompt: promptToUse,
        first_message: voice_call_config?.first_message || body.first_message,
        response_eagerness: voice_call_config?.response_eagerness,
        responsiveness: voice_call_config?.responsiveness,
        interruption_sensitivity: voice_call_config?.interruption_sensitivity,
        max_duration_seconds: voice_call_config?.max_duration_seconds,
        end_call_on_silence_sec: voice_call_config?.end_call_on_silence_sec,
        ambient_noise: voice_call_config?.ambient_noise,
        candidate_name: candidate_name || "Recruiter Test",
        role_title: role_title || "ScalePods Voice Agent Test",
        company_name: "ScalePods",
        job_description:
          body.job_description ||
          body.jd_text ||
          (role_title ? `Role and responsibilities for ${role_title}.` : ""),
        candidate_resume: body.candidate_resume || body.resume_text || "",
        questions: Array.isArray(topics)
          ? topics.map((t: any) => (typeof t === "string" ? t : t?.text)).filter(Boolean)
          : undefined,
        outbound_from_number:
          voice_call_config?.outbound_from_number ||
          voice_call_config?.from_phone_number ||
          voice_call_config?.from_number ||
          body.from_phone_number ||
          body.from_number,
        phone_number_id: body.phone_number_id || voice_call_config?.phone_number_id,
      });

      if (syncResult.version_number !== undefined) {
        syncedVersionNumber = syncResult.version_number;
      }
      if (syncResult.agent_id && syncResult.agent_id !== DEFAULT_DIALNEXA_AGENT_ID) {
        targetAgentId = syncResult.agent_id;
        if (campaignId && shouldCreateCampaignAgent) {
          try {
            const supabase = await supabaseServer();
            await supabase
              .from("campaigns")
              .update({
                dialnexa_agent_id: syncResult.agent_id,
                ...(syncResult.version_number !== undefined
                  ? { dialnexa_agent_version: syncResult.version_number }
                  : {}),
                ...(voice_call_config && typeof voice_call_config === "object"
                  ? {
                      voice_call_config: {
                        ...voice_call_config,
                        agent_id: syncResult.agent_id,
                        ...(syncResult.version_number !== undefined
                          ? { agent_version_number: syncResult.version_number }
                          : {}),
                      },
                    }
                  : {}),
              })
              .eq("id", campaignId);
          } catch {
            // Ignore in unit-test environments without Next.js cookies
          }
        }
      }
      if (syncResult.success) {
        if (syncResult.outbound_from_number) {
          outboundFromNumber = syncResult.outbound_from_number;
        }
        if (syncResult.phone_number_id) {
          outboundPhoneNumberId = syncResult.phone_number_id;
        }
      }
    } catch (syncErr) {
      console.warn(
        "[api/voice-screen/test-call] Failed to sync agent config to DialNexa:",
        syncErr,
      );
    }

    const resolvedCaller = resolveOutboundFromNumber(
      voice_call_config?.outbound_from_number ||
        voice_call_config?.from_phone_number ||
        voice_call_config?.from_number ||
        body.from_phone_number ||
        body.from_number ||
        outboundFromNumber,
    );
    outboundFromNumber =
      voice_call_config?.outbound_from_number ||
      voice_call_config?.from_phone_number ||
      body.from_phone_number ||
      body.from_number ||
      resolvedCaller.fromNumber;
    outboundPhoneNumberId =
      body.phone_number_id ||
      voice_call_config?.phone_number_id ||
      resolvedCaller.phoneNumberId ||
      outboundPhoneNumberId;

    // Try dedicated n8n test webhook (/webhook/voice-screen-test), then legacy /webhook/voice-screen
    const testEndpoints = [
      process.env.N8N_VOICE_SCREEN_TEST_WEBHOOK_URL || `${n8nBase}/webhook/voice-screen-test`,
      `${n8nBase}/webhook/voice-screen`,
    ];

    let n8nSuccess = false;
    let n8nData: Record<string, unknown> = {};

    for (const endpoint of testEndpoints) {
      try {
        const n8nRes = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(authHeader ? { Authorization: authHeader } : {}),
          },
          signal: AbortSignal.timeout(4000),
          body: JSON.stringify({
            candidate_phone: phone,
            candidate_name: candidate_name || "Recruiter Test",
            role_title: role_title || "ScalePods Voice Agent Test",
            company_name: "ScalePods",
            campaign_id: campaignId || undefined,
            agent_id: targetAgentId,
            prompt: promptToUse,
            custom_prompt: promptToUse,
            topics,
            discussion_topics: topics,
            dynamic_variables: {
              candidate_name: candidate_name || "Recruiter Test",
              job_title: role_title || "ScalePods Voice Agent Test",
              company_name: "ScalePods",
            },
            from_phone_number: outboundFromNumber,
            from_number: outboundFromNumber,
            from: outboundFromNumber,
            caller_id: outboundFromNumber,
            phone_number_id: outboundPhoneNumberId,
            job_description: body.job_description || body.jd_text || "",
            candidate_resume: body.candidate_resume || body.resume_text || "",
            is_test_call: true,
            plan_tier: "enterprise",
            tier: "enterprise",
            is_enterprise: true,
            account_id: resolvedAccountId || "00000000-0000-0000-0000-000000000000",
            voice_call_config: {
              ...voice_call_config,
              prompt: promptToUse,
              topics,
              agent_id: targetAgentId,
              agent_version_number: undefined,
              outbound_from_number: outboundFromNumber,
              from_phone_number: outboundFromNumber,
              from_number: outboundFromNumber,
              caller_id: outboundFromNumber,
              phone_number_id: outboundPhoneNumberId,
            },
          }),
        });

        if (n8nRes.ok) {
          const n8nText = await n8nRes.text();
          try {
            n8nData = JSON.parse(n8nText);
          } catch {
            n8nData = { raw: n8nText };
          }
          const hasErrorInPayload = Boolean(
            n8nData?.error ||
              n8nData?.errorMessage ||
              (typeof n8nData?.message === "string" &&
                /error in the workflow|error in workflow/i.test(n8nData.message)),
          );
          if (!hasErrorInPayload) {
            n8nSuccess = true;
            break;
          }
          console.warn(
            `[api/voice-screen/test-call] ${endpoint} returned error payload despite ok status:`,
            n8nData,
          );
        } else if (n8nRes.status !== 404) {
          const n8nText = await n8nRes.text();
          try {
            n8nData = JSON.parse(n8nText);
          } catch {
            n8nData = { raw: n8nText };
          }
          console.warn(
            `[api/voice-screen/test-call] ${endpoint} returned non-ok status:`,
            n8nRes.status,
            n8nData,
          );
        }
      } catch (n8nErr) {
        console.warn(`[api/voice-screen/test-call] ${endpoint} unreachable or timed out:`, n8nErr);
      }
    }

    if (n8nSuccess) {
      const callId =
        (n8nData.call_id as string) ||
        (n8nData.dialnexa_call_id as string) ||
        (n8nData.vapi_call_id as string) ||
        (n8nData.id as string) ||
        (typeof n8nData.data === "object" && n8nData.data !== null && "id" in n8nData.data
          ? String((n8nData.data as { id?: unknown }).id)
          : undefined);

      return NextResponse.json({
        success: true,
        mode: "n8n_backend",
        call_id: callId,
        to_phone_number: phone,
        from_phone_number: outboundFromNumber,
        from_number: outboundFromNumber,
        caller_id: outboundFromNumber,
        agent_id: targetAgentId,
        version_number: syncedVersionNumber,
        message: "Outbound test call dispatched successfully via n8n.",
        detail: n8nData,
      });
    }

    // Direct DialNexa API fallback when n8n is down, timed out, or unconfigured
    console.log(
      "[api/voice-screen/test-call] Initiating direct DialNexa call dispatch fallback...",
    );
    const dialnexaApiKey = workspaceDialnexaKey || DEFAULT_DIALNEXA_API_KEY;

    const populatedPrompt = (promptToUse || "")
      .replace(/\{\{candidate_name\}\}/g, candidate_name || "Recruiter Test")
      .replace(/\{\{job_title\}\}/g, role_title || "ScalePods Voice Agent Test")
      .replace(/\{\{company_name\}\}/g, "ScalePods");

    const dialnexaRes = await fetch("https://api.dialnexa.com/v1/calls", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${dialnexaApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        phone_number: phone,
        agent_id: targetAgentId,
        phone_number_id: outboundPhoneNumberId,
        from_phone_number: outboundFromNumber,
        from_number: outboundFromNumber,
        caller_id: outboundFromNumber,
        prompt: populatedPrompt,
        dynamic_variables: {
          candidate_name: candidate_name || "Recruiter Test",
          job_title: role_title || "ScalePods Voice Agent Test",
          company_name: "ScalePods",
        },
        metadata: {
          candidate_phone: phone,
          candidate_name: candidate_name || "Recruiter Test",
          company_name: "ScalePods",
          role_title: role_title || "ScalePods Voice Agent Test",
          from_phone_number: outboundFromNumber,
          caller_id: outboundFromNumber,
          is_test_call: true,
          source: "scalepods_test_call_fallback",
        },
        notes: {
          candidate_phone: phone,
          candidate_name: candidate_name || "Recruiter Test",
          role_title: role_title || "ScalePods Voice Agent Test",
          from_phone_number: outboundFromNumber,
          caller_id: outboundFromNumber,
          is_test_call: true,
          source: "scalepods_test_call_fallback",
        },
      }),
    });

    const dialnexaText = await dialnexaRes.text();
    let dialnexaData: Record<string, unknown> = {};
    try {
      dialnexaData = JSON.parse(dialnexaText);
    } catch {
      dialnexaData = { raw: dialnexaText };
    }

    if (!dialnexaRes.ok) {
      let errorMsg =
        (typeof dialnexaData.message === "string" && dialnexaData.message) ||
        (typeof dialnexaData.error === "string" && dialnexaData.error) ||
        "Failed to dispatch test call via DialNexa";

      if (/error in the workflow|error in workflow/i.test(errorMsg)) {
        errorMsg =
          "Workflow execution failed. Please verify your phone number and agent settings, then try again.";
      }

      return NextResponse.json(
        {
          error: errorMsg,
          detail: dialnexaData,
        },
        { status: dialnexaRes.status },
      );
    }

    const callId =
      (dialnexaData.id as string) ||
      (dialnexaData.call_id as string) ||
      (typeof dialnexaData.data === "object" &&
      dialnexaData.data !== null &&
      "id" in dialnexaData.data
        ? String((dialnexaData.data as { id?: unknown }).id)
        : undefined);

    return NextResponse.json({
      success: true,
      mode: "dialnexa_direct",
      call_id: callId,
      to_phone_number: phone,
      from_phone_number: outboundFromNumber,
      from_number: outboundFromNumber,
      caller_id: outboundFromNumber,
      agent_id: targetAgentId,
      version_number: syncedVersionNumber,
      message: "Outbound test call dispatched successfully via DialNexa.",
      detail: dialnexaData,
    });
  } catch (err) {
    console.error("Test call trigger error:", err);
    return NextResponse.json(
      {
        error: "Failed to dispatch test call",
        message: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }
}
