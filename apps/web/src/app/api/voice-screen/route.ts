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
import { checkMonthlyVoiceCallLimit, resolveWorkspaceDialnexaApiKey } from "@/lib/dialnexa-server";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { candidate_phone } = body;

    if (!candidate_phone) {
      return NextResponse.json({ error: "Candidate phone number is required" }, { status: 400 });
    }

    const phone = formatE164PhoneNumber(candidate_phone, "91");

    const n8nBase = (process.env.NEXT_PUBLIC_N8N_BASE_URL || "https://n8n.srv1711190.hstgr.cloud")
      .replace(/\/+$/, "")
      .replace(/\/webhook\/?$/, "");

    let roundInstanceId = body.round_instance_id;
    let voiceCallConfig = body.voice_call_config;
    let roleTitle = body.role_title;
    let accountId = body.account_id;
    let planTier = body.plan_tier || body.tier;
    let roundQuestions: string[] = [];
    let roundCriteria: string[] = [];
    let candidateResumeText = body.candidate_resume || body.resume_text || "";
    let campaignJdText = body.job_description || body.jd_text || "";
    let resolvedCampaignId: string | undefined = body.campaign_id;
    let campDialnexaAgentId: string | undefined;

    if (body.candidate_id || roundInstanceId || resolvedCampaignId) {
      try {
        const { supabaseServer } = await import("@/lib/supabase/server");
        const supabase = await supabaseServer();

        let riQuery = supabase
          .from("round_instances")
          .select(
            "id, account_id, round_number, campaign_id, candidate_id, campaigns(id, name, jd_text, voice_call_config, dialnexa_agent_id, dialnexa_agent_version, phone_number_id)",
          );

        if (roundInstanceId) {
          riQuery = riQuery.eq("id", roundInstanceId);
        } else if (body.candidate_id) {
          riQuery = riQuery.eq("candidate_id", body.candidate_id);
          if (body.campaign_id) {
            riQuery = riQuery.eq("campaign_id", body.campaign_id);
          }
          riQuery = riQuery.order("created_at", { ascending: false });
        }

        const { data: ri } = await riQuery.limit(1).maybeSingle();

        if (ri?.id) {
          roundInstanceId = roundInstanceId || ri.id;
        }
        if (ri?.account_id) {
          accountId = accountId || ri.account_id;
        }
        if (ri?.campaign_id) {
          resolvedCampaignId = ri.campaign_id;
        }

        if (ri?.campaigns) {
          const camp = Array.isArray(ri.campaigns)
            ? (ri.campaigns[0] as {
                id?: string;
                name?: string;
                jd_text?: string;
                voice_call_config?: unknown;
                dialnexa_agent_id?: string | null;
              })
            : (ri.campaigns as {
                id?: string;
                name?: string;
                jd_text?: string;
                voice_call_config?: unknown;
                dialnexa_agent_id?: string | null;
              });
          if (!voiceCallConfig && camp?.voice_call_config) {
            voiceCallConfig = camp.voice_call_config;
          }
          if (!campDialnexaAgentId && camp?.dialnexa_agent_id) {
            campDialnexaAgentId = camp.dialnexa_agent_id;
          }
          if (!roleTitle && camp?.name) {
            roleTitle = camp.name;
          }
          if (!campaignJdText && camp?.jd_text) {
            campaignJdText = camp.jd_text;
          }
        }

        if (
          resolvedCampaignId &&
          (!voiceCallConfig || !roleTitle || !campaignJdText || !campDialnexaAgentId)
        ) {
          const { data: fallbackCamp } = await supabase
            .from("campaigns")
            .select("id, name, jd_text, voice_call_config, account_id, dialnexa_agent_id")
            .eq("id", resolvedCampaignId)
            .maybeSingle();

          if (fallbackCamp) {
            if (!voiceCallConfig && fallbackCamp.voice_call_config) {
              voiceCallConfig = fallbackCamp.voice_call_config;
            }
            if (!campDialnexaAgentId && fallbackCamp.dialnexa_agent_id) {
              campDialnexaAgentId = fallbackCamp.dialnexa_agent_id;
            }
            if (!roleTitle && fallbackCamp.name) {
              roleTitle = fallbackCamp.name;
            }
            if (!campaignJdText && fallbackCamp.jd_text) {
              campaignJdText = fallbackCamp.jd_text;
            }
            if (!accountId && fallbackCamp.account_id) {
              accountId = fallbackCamp.account_id;
            }
          }
        }

        const targetCandidateId = body.candidate_id || ri?.candidate_id;
        if (targetCandidateId && !candidateResumeText) {
          const { data: cand } = (await supabase
            .from("candidates")
            .select("*")
            .eq("id", targetCandidateId)
            .maybeSingle()) as {
            data: { resume_text?: string; metadata?: Record<string, unknown> } | null;
          };
          if (cand?.resume_text) {
            candidateResumeText = cand.resume_text;
          } else if (
            cand?.metadata &&
            typeof cand.metadata === "object" &&
            "resume_text" in cand.metadata
          ) {
            candidateResumeText = String(
              (cand.metadata as Record<string, unknown>).resume_text || "",
            );
          }
        }

        // Fetch round questions & evaluation criteria if available
        if (ri?.campaign_id && ri?.round_number) {
          const { data: roundDef } = await supabase
            .from("campaign_rounds")
            .select("questions, evaluation_criteria")
            .eq("campaign_id", ri.campaign_id)
            .eq("round_number", ri.round_number)
            .maybeSingle();

          if (Array.isArray(roundDef?.questions) && roundDef.questions.length > 0) {
            roundQuestions = roundDef.questions as string[];
          }
          if (
            Array.isArray(roundDef?.evaluation_criteria) &&
            roundDef.evaluation_criteria.length > 0
          ) {
            roundCriteria = roundDef.evaluation_criteria as string[];
          }
        }
      } catch (dbErr) {
        console.warn("Could not resolve round_instance or campaign from Supabase:", dbErr);
      }
    }

    const isUuid = (val: unknown): val is string =>
      typeof val === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    if (accountId && isUuid(accountId) && !planTier) {
      try {
        const { supabaseServer } = await import("@/lib/supabase/server");
        const supabase = await supabaseServer();
        const { data: acc } = await supabase
          .from("accounts")
          .select("tier")
          .eq("id", accountId)
          .maybeSingle();
        if (acc?.tier) {
          planTier = acc.tier;
        }
      } catch (accErr) {
        console.warn("Could not resolve account tier from Supabase:", accErr);
      }
    }

    const isEnterprise = String(planTier || "").toLowerCase() === "enterprise";
    const voiceLimitCheck = await checkMonthlyVoiceCallLimit(
      isUuid(accountId) ? accountId : undefined,
    );
    if (voiceLimitCheck && !voiceLimitCheck.allowed) {
      return NextResponse.json(
        {
          error: voiceLimitCheck.error,
          reason: "voice_calls_limit_reached",
          current_count: voiceLimitCheck.currentCount,
          limit: voiceLimitCheck.limit,
          tier: voiceLimitCheck.tier,
        },
        { status: 403 },
      );
    }

    const workspaceDialnexaKey = await resolveWorkspaceDialnexaApiKey(
      isUuid(accountId) ? accountId : undefined,
    );

    let outboundFromNumber = DEFAULT_DIALNEXA_OUTBOUND_FROM_NUMBER;
    let outboundPhoneNumberId = DEFAULT_DIALNEXA_PHONE_NUMBER_ID;
    let resolvedAgentId: string | undefined =
      (campDialnexaAgentId && campDialnexaAgentId !== DEFAULT_DIALNEXA_AGENT_ID
        ? campDialnexaAgentId
        : undefined) ||
      (voiceCallConfig?.agent_id && voiceCallConfig.agent_id !== DEFAULT_DIALNEXA_AGENT_ID
        ? voiceCallConfig.agent_id
        : undefined) ||
      (body.agent_id && body.agent_id !== DEFAULT_DIALNEXA_AGENT_ID ? body.agent_id : undefined);

    if (voiceCallConfig || (resolvedCampaignId && !resolvedAgentId)) {
      const cfg = voiceCallConfig || {};
      const needsCampaignAgentCreate = Boolean(resolvedCampaignId) && !resolvedAgentId;
      try {
        const syncResult = await syncDialnexaAgentConfig({
          agent_id: resolvedAgentId || cfg.agent_id,
          agent_title:
            typeof cfg.agent_title === "string"
              ? cfg.agent_title
              : typeof body.agent_title === "string"
                ? body.agent_title
                : undefined,
          api_key:
            workspaceDialnexaKey !== DEFAULT_DIALNEXA_API_KEY ? workspaceDialnexaKey : undefined,
          createIfMissing: needsCampaignAgentCreate,
          voice: cfg.voice || cfg.voice_id,
          voice_id: cfg.voice_id,
          voice_speed: cfg.voice_speed,
          voice_pitch: cfg.voice_pitch,
          voice_temperature: cfg.voice_temperature,
          prompt: cfg.prompt,
          first_message: cfg.first_message,
          response_eagerness: cfg.response_eagerness,
          responsiveness: cfg.responsiveness,
          interruption_sensitivity: cfg.interruption_sensitivity,
          max_duration_seconds: cfg.max_duration_seconds,
          end_call_on_silence_sec: cfg.end_call_on_silence_sec,
          ambient_noise: cfg.ambient_noise,
          candidate_name: body.candidate_name,
          role_title: roleTitle,
          company_name: body.company_name || "ScalePods",
          job_description: campaignJdText,
          candidate_resume: candidateResumeText,
          questions:
            Array.isArray(cfg.topics) && cfg.topics.length > 0
              ? (cfg.topics as Array<{ text?: string }>).map((t) => t?.text || "").filter(Boolean)
              : roundQuestions,
          evaluation_criteria:
            Array.isArray(cfg.topics) && cfg.topics.length > 0 ? undefined : roundCriteria,
          outbound_from_number:
            cfg?.outbound_from_number ||
            cfg?.from_phone_number ||
            cfg?.from_number ||
            body.from_phone_number ||
            body.from_number,
        });

        if (syncResult.agent_id) {
          resolvedAgentId = syncResult.agent_id;
        }

        if (syncResult.version_number !== undefined || syncResult.agent_id) {
          const targetCampaignId = resolvedCampaignId;
          if (targetCampaignId) {
            try {
              const { supabaseServer } = await import("@/lib/supabase/server");
              const supabase = await supabaseServer();
              const updatedConfig = {
                ...cfg,
                ...(resolvedAgentId ? { agent_id: resolvedAgentId } : {}),
                ...(syncResult.outbound_from_number
                  ? { outbound_from_number: syncResult.outbound_from_number }
                  : {}),
                ...(syncResult.phone_number_id
                  ? { phone_number_id: syncResult.phone_number_id }
                  : {}),
              };
              voiceCallConfig = updatedConfig;
              await supabase
                .from("campaigns")
                .update({
                  voice_call_config: updatedConfig,
                  ...(resolvedAgentId ? { dialnexa_agent_id: resolvedAgentId } : {}),
                  ...(syncResult.version_number !== undefined
                    ? { dialnexa_agent_version: syncResult.version_number }
                    : {}),
                })
                .eq("id", targetCampaignId);
            } catch (dbErr) {
              console.warn(
                "[api/voice-screen] Failed to persist published agent_version_number:",
                dbErr,
              );
            }
          }
        }
        if (syncResult.outbound_from_number) {
          outboundFromNumber = syncResult.outbound_from_number;
        }
        if (syncResult.phone_number_id) {
          outboundPhoneNumberId = syncResult.phone_number_id;
        }
      } catch (syncErr) {
        console.warn("[api/voice-screen] Failed to sync agent config to DialNexa:", syncErr);
      }
    }

    const resolvedCaller = resolveOutboundFromNumber(
      voiceCallConfig?.outbound_from_number ||
        voiceCallConfig?.from_phone_number ||
        voiceCallConfig?.from_number ||
        body.from_phone_number ||
        body.from_number ||
        outboundFromNumber,
    );
    outboundFromNumber = resolvedCaller.fromNumber;
    if (resolvedCaller.phoneNumberId) {
      outboundPhoneNumberId = resolvedCaller.phoneNumberId;
    }

    // Try n8n first
    const authHeader = req.headers.get("authorization");
    let n8nSuccess = false;
    let n8nData: Record<string, unknown> = {};

    try {
      const n8nRes = await fetch(`${n8nBase}/webhook/voice-screen`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authHeader ? { Authorization: authHeader } : {}),
        },
        body: JSON.stringify({
          ...body,
          candidate_name: body.candidate_name || "Candidate",
          candidate_phone: phone,
          dynamic_variables: {
            candidate_name: body.candidate_name || "Candidate",
            job_title: roleTitle || "Open Position",
            company_name: body.company_name || "ScalePods",
          },
          from_phone_number: outboundFromNumber,
          from_number: outboundFromNumber,
          from: outboundFromNumber,
          caller_id: outboundFromNumber,
          phone_number_id: outboundPhoneNumberId,
          agent_id: resolvedAgentId || voiceCallConfig?.agent_id || DEFAULT_DIALNEXA_AGENT_ID,
          round_instance_id: isUuid(roundInstanceId) ? roundInstanceId : null,
          account_id: isUuid(accountId) ? accountId : "00000000-0000-0000-0000-000000000000",
          voice_call_config: voiceCallConfig
            ? {
                ...voiceCallConfig,
                agent_id: resolvedAgentId || voiceCallConfig.agent_id || DEFAULT_DIALNEXA_AGENT_ID,
                agent_version_number: undefined,
                outbound_from_number: outboundFromNumber,
                from_phone_number: outboundFromNumber,
                from_number: outboundFromNumber,
                caller_id: outboundFromNumber,
                phone_number_id: outboundPhoneNumberId,
              }
            : undefined,
          role_title: roleTitle || undefined,
          job_description: campaignJdText || undefined,
          candidate_resume: candidateResumeText || undefined,
          plan_tier: planTier || undefined,
          tier: planTier || undefined,
          is_enterprise: isEnterprise,
        }),
      });

      const responseText = await n8nRes.text();
      try {
        n8nData = JSON.parse(responseText) as Record<string, unknown>;
      } catch {
        n8nData = { response: responseText };
      }

      if (n8nRes.ok) {
        const hasErrorInPayload = Boolean(
          n8nData?.error ||
            n8nData?.errorMessage ||
            (typeof n8nData?.message === "string" &&
              /error in the workflow|error in workflow/i.test(n8nData.message)),
        );
        if (!hasErrorInPayload) {
          n8nSuccess = true;
        } else {
          console.warn("[api/voice-screen] n8n returned error payload despite ok status:", n8nData);
        }
      } else {
        console.warn("[api/voice-screen] n8n returned non-ok status:", n8nRes.status, n8nData);
      }
    } catch (n8nErr) {
      console.warn("[api/voice-screen] n8n webhook unreachable:", n8nErr);
    }

    if (n8nSuccess) {
      return NextResponse.json({
        success: true,
        source: "n8n",
        ...n8nData,
      });
    }

    // Resilient fallback: Direct DialNexa API call dispatch
    console.log("[api/voice-screen] Initiating direct DialNexa call dispatch fallback...");
    const dialnexaApiKey = workspaceDialnexaKey || DEFAULT_DIALNEXA_API_KEY;
    const targetAgentId = resolvedAgentId || voiceCallConfig?.agent_id || DEFAULT_DIALNEXA_AGENT_ID;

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
        dynamic_variables: {
          candidate_name: body.candidate_name || "Candidate",
          job_title: roleTitle || "Open Position",
          company_name: body.company_name || "ScalePods",
        },
        metadata: {
          candidate_phone: phone,
          from_phone_number: outboundFromNumber,
          from_number: outboundFromNumber,
          caller_id: outboundFromNumber,
          candidate_name: body.candidate_name || "Candidate",
          company_name: body.company_name || "ScalePods",
          role_title: roleTitle || "Open Position",
          candidate_id: body.candidate_id || null,
          round_instance_id: roundInstanceId || null,
          account_id: accountId || null,
          campaign_id: body.campaign_id || null,
          source: "scalepods_direct_dispatch",
        },
        notes: {
          candidate_phone: phone,
          from_phone_number: outboundFromNumber,
          from_number: outboundFromNumber,
          caller_id: outboundFromNumber,
          candidate_name: body.candidate_name || "Candidate",
          role_title: roleTitle || "Open Position",
          candidate_id: body.candidate_id || null,
          round_instance_id: roundInstanceId || null,
          account_id: accountId || null,
          campaign_id: body.campaign_id || null,
        },
      }),
    });

    const dialnexaText = await dialnexaRes.text();
    let dialnexaData: Record<string, unknown> = {};
    try {
      dialnexaData = JSON.parse(dialnexaText) as Record<string, unknown>;
    } catch {
      dialnexaData = { response: dialnexaText };
    }

    if (!dialnexaRes.ok) {
      let errorMsg =
        (dialnexaData.message as string) ||
        (dialnexaData.error as string) ||
        "DialNexa dispatch failed";

      if (/error in the workflow|error in workflow/i.test(errorMsg)) {
        errorMsg =
          "Workflow execution failed. Please verify candidate phone number and agent settings, then try again.";
      }

      return NextResponse.json(
        {
          error: errorMsg,
          detail: dialnexaData,
        },
        { status: dialnexaRes.status },
      );
    }

    // Log the call attempt in outreach_log
    try {
      const { supabaseServer } = await import("@/lib/supabase/server");
      const supabase = await supabaseServer();
      if (accountId && body.candidate_id) {
        await supabase.from("outreach_log").insert({
          account_id: accountId,
          candidate_id: body.candidate_id,
          round_instance_id: isUuid(roundInstanceId) ? roundInstanceId : null,
          stage: "voice_screening_call",
          channel: "voice_call",
          delivery_state: "attempted",
        });
      }
    } catch (logErr) {
      console.warn("Could not insert outreach_log attempt:", logErr);
    }

    return NextResponse.json({
      success: true,
      source: "dialnexa_direct",
      status: "call_initiated",
      to_phone_number: phone,
      from_phone_number: outboundFromNumber,
      caller_id: outboundFromNumber,
      call: dialnexaData.data || dialnexaData,
    });
  } catch (error) {
    console.error("Voice screening error calling DialNexa / n8n:", error);
    return NextResponse.json(
      {
        error: "Failed to dispatch voice screening call",
        message: error instanceof Error ? error.message : String(error),
      },
      { status: 500 },
    );
  }
}
