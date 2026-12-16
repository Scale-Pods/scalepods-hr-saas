import { createClient } from "@supabase/supabase-js";
import mammoth from "mammoth";
import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import { supabaseServer } from "@/lib/supabase/server";
import { chunkKnowledgeText, generateEmbeddingsViaN8n } from "@/lib/tenant-knowledge";

export const dynamic = "force-dynamic";

async function getAuthenticatedUserId(req: NextRequest): Promise<string | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (token) {
    const env = getEnv();
    const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    const {
      data: { user },
    } = await anon.auth.getUser(token);
    return user?.id ?? null;
  }

  try {
    const server = await supabaseServer();
    const {
      data: { user },
    } = await server.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
}

function getAdminClient() {
  const env = getEnv();
  const serviceKey =
    env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, serviceKey, {
    auth: { persistSession: false },
  });
}

export async function GET(req: NextRequest) {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = getAdminClient();
  const { data, error } = await admin
    .from("tenant_knowledge_docs")
    .select("id, filename, mime_type, chunk_count, char_count, status, created_at")
    .eq("account_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ docs: data || [] });
}

export async function POST(req: NextRequest) {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const file = formData.get("file");
  let filename = "knowledge.txt";
  let mimeType = "text/plain";
  let rawText = "";

  if (file instanceof File) {
    filename = file.name || "knowledge.txt";
    mimeType = file.type || "text/plain";
    const lower = filename.toLowerCase();

    if (lower.endsWith(".docx")) {
      const buf = Buffer.from(await file.arrayBuffer());
      const extracted = await mammoth.extractRawText({ buffer: buf });
      rawText = extracted.value || "";
    } else if (
      lower.endsWith(".txt") ||
      lower.endsWith(".md") ||
      lower.endsWith(".csv") ||
      mimeType.startsWith("text/")
    ) {
      rawText = await file.text();
    } else {
      return NextResponse.json(
        { error: "Supported formats: .txt, .md, .csv, and .docx" },
        { status: 400 },
      );
    }
  } else {
    const pastedText = formData.get("content");
    const title = formData.get("title");
    if (typeof pastedText !== "string" || !pastedText.trim()) {
      return NextResponse.json({ error: "Provide a file or text content." }, { status: 400 });
    }
    filename = typeof title === "string" && title.trim() ? title.trim() : "Custom FAQ.txt";
    rawText = pastedText;
  }

  const chunks = chunkKnowledgeText(rawText, 1000, 150).slice(0, 100);
  if (chunks.length === 0) {
    return NextResponse.json({ error: "Document contained no readable text." }, { status: 400 });
  }

  let embeddings: number[][];
  try {
    embeddings = await generateEmbeddingsViaN8n(chunks);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to generate embeddings via n8n workflow.",
      },
      { status: 502 },
    );
  }

  const admin = getAdminClient();
  const { data: docRow, error: docErr } = await admin
    .from("tenant_knowledge_docs")
    .insert({
      account_id: userId,
      filename,
      mime_type: mimeType,
      chunk_count: chunks.length,
      char_count: rawText.length,
      status: "ready",
    })
    .select("id, filename, mime_type, chunk_count, char_count, status, created_at")
    .single();

  if (docErr || !docRow) {
    return NextResponse.json(
      { error: docErr?.message || "Failed to save knowledge document." },
      { status: 500 },
    );
  }

  const chunkRows = chunks.map((content, idx) => ({
    account_id: userId,
    doc_id: docRow.id,
    chunk_index: idx,
    content,
    embedding: `[${embeddings[idx].join(",")}]`,
  }));

  const { error: chunkErr } = await admin.from("tenant_knowledge_chunks").insert(chunkRows);
  if (chunkErr) {
    await admin.from("tenant_knowledge_docs").delete().eq("id", docRow.id);
    return NextResponse.json({ error: chunkErr.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, doc: docRow });
}

export async function DELETE(req: NextRequest) {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const docId = new URL(req.url).searchParams.get("id");
  if (!docId) {
    return NextResponse.json({ error: "Missing document id." }, { status: 400 });
  }

  const admin = getAdminClient();
  const { error } = await admin
    .from("tenant_knowledge_docs")
    .delete()
    .eq("id", docId)
    .eq("account_id", userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
