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
  supports_tool_calling?: boolean;
  is_multilingual?: boolean;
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

export async function GET(req: Request) {
  try {
    const authResult = await resolveTelephonyAuth(req);
    if ("errorResponse" in authResult) {
      return authResult.errorResponse;
    }

    const accountId = authResult.auth.user.id;
    const apiKey = await resolveWorkspaceDialnexaApiKey(accountId);

    const [
      voices,
      llms,
      fallbackLlms,
      languages,
      transcribers,
      fallbackTranscribers,
      knowledgeBases,
    ] = await Promise.all([
      fetchCatalog("voices", apiKey, "voices"),
      fetchCatalog("llms", apiKey, "llms"),
      fetchCatalog("llms/fallback", apiKey, "llms"),
      fetchCatalog("languages", apiKey, "languages"),
      fetchCatalog("transcribers", apiKey, "transcribers"),
      fetchCatalog("transcribers/fallback", apiKey, "transcribers"),
      fetchCatalog("knowledge-bases", apiKey, "knowledge_bases"),
    ]);

    return NextResponse.json({
      voices,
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
