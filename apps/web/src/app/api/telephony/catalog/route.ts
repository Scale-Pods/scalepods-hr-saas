import { NextResponse } from "next/server";
import { resolveWorkspaceDialnexaApiKey } from "@/lib/dialnexa-server";
import { resolveTelephonyAuth } from "@/lib/telephony-auth";

export const dynamic = "force-dynamic";

interface CatalogEntry {
  id: string;
  name?: string;
  title?: string;
  provider?: string;
  gender?: string;
  accent?: string;
  code?: string;
  voice_count?: number;
  supports_tool_calling?: boolean;
  is_multilingual?: boolean;
  recording?: string | null;
  languages?: Array<{ id: string; name?: string; code?: string }>;
  llms?: Array<{ id: string; name?: string; provider?: string; provider_id?: string }>;
}

function extractList(raw: unknown, nestedKey?: string): CatalogEntry[] {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as Record<string, unknown>;
  const data = obj.data !== undefined ? obj.data : obj;
  if (Array.isArray(data)) return data as CatalogEntry[];
  if (data && typeof data === "object") {
    const rec = data as Record<string, unknown>;
    if (nestedKey && Array.isArray(rec[nestedKey])) {
      return rec[nestedKey] as CatalogEntry[];
    }
    for (const key of [
      "voices",
      "llms",
      "models",
      "languages",
      "transcribers",
      "knowledge_bases",
      "knowledgeBases",
      "items",
    ]) {
      if (Array.isArray(rec[key])) {
        return rec[key] as CatalogEntry[];
      }
    }
  }
  return [];
}

async function fetchCatalog(path: string, apiKey: string, nestedKey?: string) {
  try {
    const res = await fetch(`https://api.dialnexa.com/v1/${path}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = await res.json().catch(() => null);
    return extractList(json, nestedKey);
  } catch {
    return [];
  }
}

const ALLOWED_VOICE_PROVIDERS = new Set([
  "elevenlabs",
  "smallestai",
  "sarvam",
  "cartesia",
  "soniox",
]);

async function fetchVoiceAccents(apiKey: string, provider?: string | null): Promise<string[]> {
  try {
    const cleanProvider =
      provider && ALLOWED_VOICE_PROVIDERS.has(provider.toLowerCase())
        ? provider.toLowerCase()
        : undefined;
    const qs = cleanProvider ? `?provider=${encodeURIComponent(cleanProvider)}` : "";
    const res = await fetch(`https://api.dialnexa.com/v1/voices/accents${qs}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = (await res.json().catch(() => null)) as unknown;
    const raw = Array.isArray(json)
      ? json
      : json && typeof json === "object" && Array.isArray((json as { data?: unknown }).data)
        ? (json as { data: unknown[] }).data
        : [];
    return raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
  } catch {
    return [];
  }
}

async function fetchAllLlms(
  apiKey: string,
  path: "llms" | "llms/fallback" = "llms",
): Promise<CatalogEntry[]> {
  const all: CatalogEntry[] = [];
  const seen = new Set<string>();
  const maxPages = 10;

  for (let page = 1; page <= maxPages; page++) {
    const batch = await fetchCatalog(`${path}?page=${page}&limit=100`, apiKey, "llms");
    for (const item of batch) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id);
        all.push(item);
      }
    }
    if (batch.length < 100) break;
  }

  return all;
}

async function fetchAllVoices(
  apiKey: string,
  voiceParams: URLSearchParams,
): Promise<CatalogEntry[]> {
  const all: CatalogEntry[] = [];
  const seen = new Set<string>();
  const maxPages = 10;

  for (let page = 1; page <= maxPages; page++) {
    const qs = new URLSearchParams(voiceParams);
    qs.set("page", String(page));
    qs.set("limit", "50");
    const batch = await fetchCatalog(`voices?${qs.toString()}`, apiKey, "voices");
    for (const item of batch) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id);
        all.push(item);
      }
    }
    if (batch.length < 50) break;
  }

  return all;
}

export async function GET(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const accountId = authResult.auth.user.id;
    const apiKey = await resolveWorkspaceDialnexaApiKey(accountId);
    const url = new URL(req.url);
    const singleVoiceId = url.searchParams.get("voiceId")?.trim();
    const singleLanguageId = url.searchParams.get("languageId")?.trim();
    const singleLlmId = url.searchParams.get("llmId")?.trim();
    const singleTranscriberId = url.searchParams.get("transcriberId")?.trim();

    if (singleTranscriberId) {
      const trsRes = await fetch(
        `https://api.dialnexa.com/v1/transcribers/${encodeURIComponent(singleTranscriberId)}`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          cache: "no-store",
        },
      );
      const trsJson = (await trsRes.json().catch(() => null)) as
        | CatalogEntry
        | { data?: CatalogEntry; message?: string }
        | null;
      if (!trsRes.ok) {
        const msg =
          (trsJson && "message" in trsJson && trsJson.message) || "Transcriber not found.";
        return NextResponse.json({ error: msg }, { status: trsRes.status });
      }
      const transcriber =
        trsJson && "data" in trsJson && trsJson.data
          ? trsJson.data
          : (trsJson as CatalogEntry | null);
      return NextResponse.json({ transcriber });
    }

    if (singleLlmId) {
      const llmRes = await fetch(
        `https://api.dialnexa.com/v1/llms/${encodeURIComponent(singleLlmId)}`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          cache: "no-store",
        },
      );
      const llmJson = (await llmRes.json().catch(() => null)) as
        | CatalogEntry
        | { data?: CatalogEntry; message?: string }
        | null;
      if (!llmRes.ok) {
        const msg = (llmJson && "message" in llmJson && llmJson.message) || "LLM not found.";
        return NextResponse.json({ error: msg }, { status: llmRes.status });
      }
      const llm =
        llmJson && "data" in llmJson && llmJson.data
          ? llmJson.data
          : (llmJson as CatalogEntry | null);
      return NextResponse.json({ llm });
    }

    if (singleLanguageId) {
      const langRes = await fetch(
        `https://api.dialnexa.com/v1/languages/${encodeURIComponent(singleLanguageId)}`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          cache: "no-store",
        },
      );
      const langJson = (await langRes.json().catch(() => null)) as
        | CatalogEntry
        | { data?: CatalogEntry; message?: string }
        | null;
      if (!langRes.ok) {
        const msg =
          (langJson && "message" in langJson && langJson.message) || "Language not found.";
        return NextResponse.json({ error: msg }, { status: langRes.status });
      }
      const language =
        langJson && "data" in langJson && langJson.data
          ? langJson.data
          : (langJson as CatalogEntry | null);
      return NextResponse.json({ language });
    }

    if (singleVoiceId) {
      const [voiceRes, voiceLangs] = await Promise.all([
        fetch(`https://api.dialnexa.com/v1/voices/${encodeURIComponent(singleVoiceId)}`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          cache: "no-store",
        }),
        fetchCatalog(`voices/${encodeURIComponent(singleVoiceId)}/languages`, apiKey),
      ]);
      const voiceJson = (await voiceRes.json().catch(() => null)) as
        | CatalogEntry
        | { data?: CatalogEntry; message?: string }
        | null;
      if (!voiceRes.ok) {
        const msg =
          (voiceJson && "message" in voiceJson && voiceJson.message) ||
          "Voice not found or unavailable in workspace.";
        return NextResponse.json({ error: msg }, { status: voiceRes.status });
      }
      const voice =
        voiceJson && "data" in voiceJson && voiceJson.data
          ? voiceJson.data
          : (voiceJson as CatalogEntry | null);
      return NextResponse.json({ voice, languages: voiceLangs });
    }

    const voiceParams = new URLSearchParams();
    for (const key of [
      "language_ids",
      "language_id",
      "llm_id",
      "provider",
      "accent",
      "gender",
      "name",
    ]) {
      const val = url.searchParams.get(key)?.trim();
      if (val) voiceParams.set(key, val);
    }

    const [
      voices,
      s2sVoices,
      voiceLanguageOptions,
      voiceAccents,
      llms,
      fallbackLlms,
      languages,
      transcribers,
      fallbackTranscribers,
      knowledgeBases,
    ] = await Promise.all([
      fetchAllVoices(apiKey, voiceParams),
      fetchCatalog("voices/s2s", apiKey, "voices"),
      fetchCatalog(
        `voices/language-options${voiceParams.get("language_ids") || voiceParams.get("language_id") ? `?language_ids=${encodeURIComponent(voiceParams.get("language_ids") || voiceParams.get("language_id") || "")}` : ""}`,
        apiKey,
      ),
      fetchVoiceAccents(apiKey, voiceParams.get("provider")),
      fetchAllLlms(apiKey, "llms"),
      fetchAllLlms(apiKey, "llms/fallback"),
      fetchCatalog("languages", apiKey, "languages"),
      fetchCatalog("transcribers", apiKey, "transcribers"),
      fetchCatalog("transcribers/fallback", apiKey, "transcribers"),
      fetchCatalog("knowledge-bases", apiKey, "knowledge_bases"),
    ]);

    return NextResponse.json({
      voices,
      s2s_voices: s2sVoices,
      voice_language_options: voiceLanguageOptions,
      voice_accents: voiceAccents,
      llms,
      fallback_llms: fallbackLlms,
      languages,
      transcribers,
      fallback_transcribers: fallbackTranscribers,
      knowledge_bases: knowledgeBases,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
