/**
 * Client-side text extraction for .pdf / .docx / .txt uploads in the campaign
 * builder. Loads heavy parsers lazily so they don't touch the initial bundle.
 */

import { cleanOfferTemplateDirectives, formatPlainTextAsRichHtml } from "./offer-template-utils";

export type ExtractResult = { text: string } | { error: string };
export type ExtractTemplateResult = { text: string; html: string } | { error: string };

export interface PdfTextItem {
  str: string;
  transform: number[];
}

/**
 * Rebuild a page's text with line breaks preserved. pdf.js returns one text
 * run per word/glyph with its baseline y in `transform[5]`; runs on the same
 * baseline belong to the same line, so a y-change becomes a newline. This is
 * what lets the name guesser see "Aqib Firdous Khan" and "Full Stack
 * Developer" as separate lines instead of one run-on paragraph.
 */
export function reconstructPageText(items: PdfTextItem[]): string {
  const parts: string[] = [];
  let lastY: number | null = null;
  for (const item of items) {
    const y = item.transform[5];
    if (parts.length > 0) {
      if (lastY !== null && Math.abs(y - lastY) > 2) parts.push("\n");
      else parts.push(" ");
    }
    parts.push(item.str);
    lastY = y;
  }
  return parts.join("");
}

/**
 * Extract mailto: and tel: URIs from PDF page Link annotations so clickable
 * contact icons/links are surfaced even when invisible in text runs.
 */
export async function extractPdfAnnotationContacts(page: {
  getAnnotations?: () => Promise<Array<{ url?: unknown; unsafeUrl?: unknown }>>;
}): Promise<string[]> {
  if (typeof page.getAnnotations !== "function") return [];
  try {
    const annotations = await page.getAnnotations();
    const lines: string[] = [];
    for (const ann of annotations ?? []) {
      const rawUrl =
        typeof ann?.url === "string"
          ? ann.url
          : typeof ann?.unsafeUrl === "string"
            ? ann.unsafeUrl
            : "";
      const url = rawUrl.trim();
      if (!url) continue;
      if (/^mailto:/i.test(url)) {
        const email = url
          .replace(/^mailto:/i, "")
          .split("?")[0]
          .trim();
        if (email) lines.push(email);
      } else if (/^tel:/i.test(url)) {
        const phone = url.replace(/^tel:/i, "").trim();
        if (phone) lines.push(`tel: ${phone}`);
      }
    }
    return lines;
  } catch {
    return [];
  }
}

export async function extractTextFromFile(file: File): Promise<ExtractResult> {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith(".pdf")) return await extractPdf(file);
    if (name.endsWith(".docx") || name.endsWith(".doc")) return await extractDocx(file);
    if (name.endsWith(".txt") || name.endsWith(".md")) return { text: await file.text() };
    return { error: `Unsupported file type: ${file.name}` };
  } catch (err) {
    return { error: `Could not read ${file.name}: ${errorMessage(err)}` };
  }
}

async function extractPdf(file: File): Promise<ExtractResult> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    try {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
    } catch {
      pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
    }
  }

  const buffer = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buffer }).promise;
  const parts: string[] = [];
  const maxPages = Math.min(doc.numPages, 60);
  for (let i = 1; i <= maxPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const runs: PdfTextItem[] = [];
    for (const item of content.items) {
      if ("str" in item && "transform" in item) {
        runs.push({ str: item.str, transform: item.transform });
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
  const text = parts
    .join("\n\n")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[ \t\u00A0]+/g, " ")
    .trim();
  return text ? { text } : { error: "No extractable text found in the PDF (is it scanned?)" };
}

/**
 * Render the first `maxPages` pages of an image-based / Canva / scanned PDF
 * into compressed JPEG data URLs in the browser so OCR/Vision can extract contact & text.
 */
export async function renderPdfPagesAsImages(file: File, maxPages = 2): Promise<string[]> {
  if (typeof window === "undefined" || typeof document === "undefined") return [];
  try {
    const pdfjs = await import("pdfjs-dist");
    if (!pdfjs.GlobalWorkerOptions.workerSrc) {
      try {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs",
          import.meta.url,
        ).toString();
      } catch {
        pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
      }
    }

    const buffer = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: buffer }).promise;
    const count = Math.min(doc.numPages, maxPages);
    const images: string[] = [];

    for (let i = 1; i <= count; i++) {
      const page = await doc.getPage(i);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetScale = Math.min(2, Math.max(1.2, 1400 / Math.max(1, baseViewport.width)));
      const viewport = page.getViewport({ scale: targetScale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;

      await page.render({ canvasContext: ctx, viewport }).promise;
      images.push(canvas.toDataURL("image/jpeg", 0.85));
    }

    return images;
  } catch {
    return [];
  }
}

async function extractDocx(file: File): Promise<ExtractResult> {
  const mammoth = await import("mammoth");
  const buffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buffer });
  const text = result.value.trim();
  return text ? { text } : { error: "No extractable text found in the document." };
}

/**
 * Extract both plain text and structured HTML (headings, bold, lists, tables)
 * for offer letter templates. DOCX preserves full document structure via mammoth.
 */
export async function extractOfferTemplateFromFile(file: File): Promise<ExtractTemplateResult> {
  const name = file.name.toLowerCase();
  if (!name.endsWith(".docx")) {
    return {
      error:
        "Only Word documents (.docx) are supported. Please upload a .docx offer letter or template.",
    };
  }

  try {
    const mammoth = await import("mammoth");
    const buffer = await file.arrayBuffer();
    const [rawRes, htmlRes] = await Promise.all([
      mammoth.extractRawText({ arrayBuffer: buffer }),
      mammoth.convertToHtml(
        { arrayBuffer: buffer },
        {
          convertImage: mammoth.images.imgElement((element) =>
            element.read("base64").then((imageBuffer) => ({
              src: `data:${element.contentType};base64,${imageBuffer}`,
            })),
          ),
        },
      ),
    ]);
    const rawText = rawRes.value.trim();
    const rawHtml = htmlRes.value.trim();
    if (!rawText && !rawHtml) return { error: "No extractable text found in the document." };

    const text = cleanOfferTemplateDirectives(rawText || rawHtml.replace(/<[^>]+>/g, " ").trim());
    const html = cleanOfferTemplateDirectives(rawHtml || formatPlainTextAsRichHtml(rawText));

    return {
      text,
      html,
    };
  } catch (err) {
    return { error: `Could not read ${file.name}: ${errorMessage(err)}` };
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
