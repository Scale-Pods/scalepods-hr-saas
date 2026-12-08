import { type NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/env";
import {
  extractPdfAnnotationContacts,
  type PdfTextItem,
  reconstructPageText,
} from "@/lib/extract-text";
import { normalizePhoneNumber, type ParsedContact, parseResumeText } from "@/lib/parse-resume";

export const dynamic = "force-dynamic";

function n8nWebhookBase(): string {
  return getEnv()
    .NEXT_PUBLIC_N8N_BASE_URL.replace(/\/+$/, "")
    .replace(/\/webhook\/?$/, "");
}

async function extractWithN8nFallback(
  text: string,
  missing: { needEmail: boolean; needPhone: boolean; needName: boolean },
  accessToken?: string | null,
  pageImages: string[] = [],
): Promise<{ email?: string; phone?: string; name?: string; resumeText?: string }> {
  if (!missing.needEmail && !missing.needPhone && !missing.needName && pageImages.length === 0) {
    return {};
  }

  try {
    const controller = new AbortController();
    const timeoutMs = pageImages.length > 0 ? 20000 : 8000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (accessToken) {
        headers.Authorization = accessToken.startsWith("Bearer ")
          ? accessToken
          : `Bearer ${accessToken}`;
      }

      const res = await fetch(`${n8nWebhookBase()}/webhook/hiring/extract-contact`, {
        method: "POST",
        cache: "no-store",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          resume_text: text.slice(0, 3000),
          page_images: pageImages.slice(0, 2),
          missing,
        }),
      });
      if (!res.ok) return {};

      const rawPayload: unknown = await res.json().catch(() => null);
      const unwrapped = Array.isArray(rawPayload) ? rawPayload[0] : rawPayload;
      if (!unwrapped || typeof unwrapped !== "object") return {};

      const record = unwrapped as Record<string, unknown>;
      const nested =
        record.data && typeof record.data === "object"
          ? (record.data as Record<string, unknown>)
          : record;

      const emailVal = nested.email;
      const phoneVal = nested.phone;
      const nameVal = nested.name;
      const resumeTextVal = nested.resume_text ?? nested.text;

      return {
        email: typeof emailVal === "string" && emailVal.includes("@") ? emailVal.trim() : undefined,
        phone: typeof phoneVal === "string" ? normalizePhoneNumber(phoneVal) : undefined,
        name:
          typeof nameVal === "string" && nameVal.trim().length >= 2 ? nameVal.trim() : undefined,
        resumeText:
          typeof resumeTextVal === "string" && resumeTextVal.trim()
            ? resumeTextVal.trim()
            : undefined,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return {};
  }
}

function parsePageImagesField(rawField: FormDataEntryValue | null): string[] {
  if (typeof rawField !== "string" || !rawField.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(rawField);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((u): u is string => typeof u === "string" && u.startsWith("data:image/"))
      .slice(0, 2);
  } catch {
    return [];
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const pageImages = parsePageImagesField(formData.get("pageImages"));

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const name = file.name.toLowerCase();
    const buffer = await file.arrayBuffer();
    let text = "";

    if (name.endsWith(".pdf")) {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      if (!(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker) {
        try {
          // @ts-expect-error -- pdfjs-dist legacy worker module has no TypeScript declarations
          const workerMod = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
          (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = workerMod;
        } catch {
          // ignore if worker module is resolved via workerSrc
        }
      }
      const doc = await pdfjs.getDocument({
        data: new Uint8Array(buffer),
        useSystemFonts: true,
        isEvalSupported: false,
      }).promise;

      const maxPages = Math.min(doc.numPages, 30);
      const parts: string[] = [];
      for (let i = 1; i <= maxPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const runs: PdfTextItem[] = [];
        for (const item of content.items) {
          if ("str" in item && "transform" in item) {
            runs.push({
              str: String(item.str || ""),
              transform: item.transform as number[],
            });
          }
        }
        parts.push(reconstructPageText(runs));
        if (i <= 3) {
          const annotationContacts = await extractPdfAnnotationContacts(page);
          if (annotationContacts.length > 0) {
            parts.push(annotationContacts.join("\n"));
          }
        }
      }
      text = parts
        .join("\n\n")
        .replace(/[\u200B-\u200D\uFEFF]/g, "")
        .replace(/[ \t\u00A0]+/g, " ")
        .trim();
    } else if (name.endsWith(".docx") || name.endsWith(".doc")) {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ arrayBuffer: buffer });
      text = result.value.trim();

      if (name.endsWith(".docx")) {
        try {
          const htmlRes = await mammoth.convertToHtml({ arrayBuffer: buffer });
          const hrefContacts: string[] = [];
          for (const match of htmlRes.value.matchAll(/href="(mailto|tel):([^"?]+)/gi)) {
            const scheme = match[1].toLowerCase();
            const val = decodeURIComponent(match[2]).trim();
            if (!val) continue;
            hrefContacts.push(scheme === "tel" ? `tel: ${val}` : val);
          }
          if (hrefContacts.length > 0) {
            text = `${text}\n${hrefContacts.join("\n")}`.trim();
          }
        } catch {
          // ignore html link extraction errors
        }
      }
    } else if (name.endsWith(".txt") || name.endsWith(".md")) {
      text = Buffer.from(buffer).toString("utf-8");
    }

    if (!text && pageImages.length === 0) {
      return NextResponse.json({
        email: undefined,
        name: file.name.replace(/\.[^.]+$/, ""),
        phone: undefined,
        text: "",
      });
    }

    const contact: ParsedContact = text ? parseResumeText(text) : {};
    if (!contact.email || !contact.phone || !contact.name || (!text && pageImages.length > 0)) {
      const aiContact = await extractWithN8nFallback(
        text,
        {
          needEmail: !contact.email,
          needPhone: !contact.phone,
          needName: !contact.name,
        },
        req.headers.get("authorization"),
        pageImages,
      );
      contact.email = contact.email || aiContact.email;
      contact.phone = contact.phone || aiContact.phone;
      contact.name = contact.name || aiContact.name;
      if (aiContact.resumeText && !text) {
        text = aiContact.resumeText;
        const parsedFromOcr = parseResumeText(text);
        contact.email = contact.email || parsedFromOcr.email;
        contact.phone = contact.phone || parsedFromOcr.phone;
        contact.name = contact.name || parsedFromOcr.name;
      }
    }

    return NextResponse.json({
      email: contact.email,
      name: contact.name || file.name.replace(/\.[^.]+$/, ""),
      phone: contact.phone,
      text,
    });
  } catch (err) {
    console.error("[api/parse-resume] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to parse resume" },
      { status: 500 },
    );
  }
}
