import { createClient, type User } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

async function authenticateRequest(req: NextRequest): Promise<User | null> {
  const env = getEnv();
  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (bearer) {
    const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${bearer}` } },
    });
    const {
      data: { user },
    } = await client.auth.getUser(bearer);
    return user;
  }
  try {
    const serverClient = await supabaseServer();
    const {
      data: { user },
    } = await serverClient.auth.getUser();
    return user;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    candidate_name?: string;
    position_title?: string;
    company_name?: string;
    letter_type?: string;
  } | null;

  const candidateName = (body?.candidate_name || "Candidate").trim();
  const positionTitle = (body?.position_title || "Open Position").trim();
  const companyName = (body?.company_name || "Our Team").trim();
  const isIntern = String(body?.letter_type || "").toLowerCase() === "intern";

  const fallbackSubject = isIntern
    ? `Internship Offer Letter – ${positionTitle} | ${companyName}`
    : `Offer Letter – ${positionTitle} | ${companyName}`;

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAiKey) {
    return NextResponse.json({ subject: fallbackSubject, ai_generated: false });
  }

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openAiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.4,
        max_tokens: 60,
        messages: [
          {
            role: "system",
            content:
              "Write a concise, warm, professional email subject line for sending an offer letter to a candidate. Return ONLY the subject line text (no quotes, no prefix like 'Subject:'). Keep it under 80 characters.",
          },
          {
            role: "user",
            content: `Candidate: ${candidateName}\nRole: ${positionTitle}\nCompany: ${companyName}\nOffer Type: ${isIntern ? "Internship" : "Full-time"}`,
          },
        ],
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const generated = data.choices?.[0]?.message?.content
        ?.trim()
        .replace(/^["']|["']$/g, "")
        .replace(/^Subject:\s*/i, "");
      if (generated) {
        return NextResponse.json({ subject: generated, ai_generated: true });
      }
    }
  } catch (err) {
    console.warn("[api/offers/suggest-subject] OpenAI fallback:", err);
  }

  return NextResponse.json({ subject: fallbackSubject, ai_generated: false });
}
