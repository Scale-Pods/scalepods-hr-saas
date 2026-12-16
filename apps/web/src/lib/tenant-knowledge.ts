import { getEnv } from "@/env";

/**
 * Splits a company handbook / FAQ text into overlapping chunks suitable for pgvector embedding.
 */
export function chunkKnowledgeText(rawText: string, chunkSize = 1000, overlap = 150): string[] {
  const cleaned = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!cleaned) return [];
  if (cleaned.length <= chunkSize) return [cleaned];

  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);
    if (end < cleaned.length) {
      const lastBreak = Math.max(
        cleaned.lastIndexOf("\n\n", end),
        cleaned.lastIndexOf(". ", end),
        cleaned.lastIndexOf(" ", end),
      );
      if (lastBreak > start + Math.floor(chunkSize * 0.5)) {
        end = lastBreak + 1;
      }
    }
    const piece = cleaned.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= cleaned.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

export function getN8nWebhookUrl(path: string): string {
  const base = getEnv()
    .NEXT_PUBLIC_N8N_BASE_URL.replace(/\/+$/, "")
    .replace(/\/webhook\/?$/, "");
  return `${base}/webhook/${path.replace(/^\/+/, "")}`;
}

/**
 * Generates 1536-dim OpenAI embeddings via the n8n `23 - Tenant Knowledge Embedder` workflow
 * (using the n8n workspace's configured OpenAI credential).
 */
export async function generateEmbeddingsViaN8n(
  chunks: string[],
  timeoutMs = 20000,
): Promise<number[][]> {
  if (chunks.length === 0) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(getN8nWebhookUrl("whatsapp/knowledge-embed"), {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ chunks }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`n8n embedding webhook failed (${res.status}): ${errText.slice(0, 200)}`);
    }
    const json = (await res.json()) as {
      success?: boolean;
      embeddings?: number[][];
      error?: string;
    };
    if (
      !json.success ||
      !Array.isArray(json.embeddings) ||
      json.embeddings.length !== chunks.length
    ) {
      throw new Error(json.error || "n8n embedding webhook returned invalid embeddings.");
    }
    return json.embeddings;
  } finally {
    clearTimeout(timeout);
  }
}
