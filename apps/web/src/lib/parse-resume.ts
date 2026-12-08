import { extractTextFromFile, renderPdfPagesAsImages } from "./extract-text";

export interface ParsedContact {
  email?: string;
  phone?: string;
  name?: string;
  /** Full extracted/OCR text when available. */
  text?: string;
  /** Set when the file's text couldn't be read (e.g. scanned PDF). */
  error?: string;
}

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;

// Global email regex (case-sensitive so `(?![a-z])` stops cleanly before CamelCase concatenations like `.comLinkedIn` or `.comPhone`).
const EMAIL_GLOBAL_RE =
  /[A-Za-z0-9._%+-]+\s*@\s*[A-Za-z0-9.-]+\s*\.\s*(?:com|org|net|edu|gov|io|co|ai|in|uk|us|ca|de|fr|au|me|dev|app|tech|info|biz|xyz|online|site|store|cloud|pro|name|cc|tv|gg|ly|sh|ch|nl|se|no|es|it|jp|kr|sg|ae|nz|za|br|mx|pk|bd|lk|np|COM|ORG|NET|EDU|GOV|IO|CO|AI|IN|[a-z]{2,6}|[A-Z]{2,6})(?![a-z])/g;

// Phone heuristics: match candidate digit sequences (including international +code and labels).
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?\(?\d{1,5}\)?(?:[\s.-]?\d{1,5}){1,9}/g;

const PHONE_LABEL_RE =
  /(?:phone|mobile|mob|tel|telephone|cell|contact|call|whatsapp|wa|ph)\s*[:.-]?\s*$/i;

// Date/range patterns that frequently look like 7-12 digits if not rejected.
const DATE_LIKE_RE =
  /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}\s*[-–—/]\s*\d{4}|\d{1,2}[./-]\d{4}\s*[-–—]\s*\d{1,2}[./-]\d{4})\b/;

// Lines that are never a candidate name (common header/section titles/acronyms).
const SKIP_LINE_RE =
  /@|www\.|http|tel:|mailto:|linkedin|github|portfolio|summary|about\s+me|profile|objective|education|experience|skills|contact|address|resume|curriculum|vitae|\bcv\b|reference|available|\bdate\b|\bcreated\b|\bupdated\b|^email|^e-mail|^phone|^mobile|^mob\b|^name\b|personal details|details|hobbies|interests|languages|projects|certifications|achievements|awards|publications|playing|stats|declaration|extra\s+curricular|\b(ssc|hsc|cbse|icse|igcse|html|css|sql|git|api|aws|gcp|llm|nlp|gpa|cgpa|btech|mtech|bca|mca|bba|mba|bsc|msc)\b/i;

// Words that smell like a job title rather than a person.
const JOB_WORDS =
  /(^|\s)(intern|engineer|engineering|developer|designer|manager|architect|lead|analyst|specialist|consultant|associate|recruiter|marketing|sales|software|product|data|senior|junior|founder|owner|assistant|coordinator|head|director|business|development|export|revenue|full[\s-]?stack|front[\s-]?end|back[\s-]?end|devops|qa|tester|executive|trainee|officer|strategist)(\s|$)/i;

// Words that smell like a company/institution rather than a person.
const COMPANY_WORDS =
  /\b(corp|inc|ltd|llc|gmbh|technologies|technology|tech|labs?|group|solutions?|systems?|company|companies|university|universities|hospital|agency|studio|global|health|sciences?|partners?|digital|polytechnic|college|school|institute|academy|foundation|industries|industry|pvt|private|limited)\b/i;

// Lowercase surname particles commonly found inside multi-word names.
const NAME_PARTICLES = new Set([
  "de",
  "del",
  "la",
  "las",
  "los",
  "da",
  "das",
  "do",
  "dos",
  "van",
  "von",
  "der",
  "den",
  "bin",
  "binti",
  "ibn",
  "al",
  "el",
  "di",
  "du",
  "le",
]);

function preprocessResumeText(raw: string): string {
  return raw
    .replace(ZERO_WIDTH_RE, "")
    .replace(/\u00A0/g, " ")
    .replace(/mailto:\s*/gi, "")
    .replace(
      /([a-z0-9._%+-]+)\s*(?:\[at\]|\(at\))\s*([a-z0-9.-]+)\s*(?:\[dot\]|\(dot\))\s*([a-z]{2,})/gi,
      "$1@$2.$3",
    );
}

export function normalizePhoneNumber(
  rawPhone?: string | null,
  defaultCountry = "+91",
): string | undefined {
  if (!rawPhone) return undefined;
  const trimmed = rawPhone.trim();
  if (!trimmed) return undefined;

  // If already starts with '+', keep '+' and normalize digits
  if (trimmed.startsWith("+")) {
    const digits = trimmed.slice(1).replace(/\D/g, "");
    if (digits.length >= 7 && digits.length <= 15) {
      return `+${digits}`;
    }
    return trimmed;
  }

  const digits = trimmed.replace(/\D/g, "");
  if (!digits || digits.length < 7) return undefined;

  // 10 digits: Indian mobile number format fallback
  if (digits.length === 10) {
    return `${defaultCountry}${digits}`;
  }
  // 11 digits starting with 0: strip 0 and prepend +91
  if (digits.length === 11 && digits.startsWith("0")) {
    return `${defaultCountry}${digits.slice(1)}`;
  }
  // 11 digits starting with 1 (US/CA NANP): prepend +
  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`;
  }
  // 12 digits starting with 91: prepend +
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }

  // Fallback: prepend default country code (+91)
  return `${defaultCountry}${digits}`;
}

function extractBestEmail(text: string): string | undefined {
  const matches = Array.from(text.matchAll(EMAIL_GLOBAL_RE));
  if (matches.length === 0) return undefined;

  let bestEmail: string | undefined;
  let bestScore = -Infinity;

  for (const m of matches) {
    const cleaned = m[0].replace(/\s+/g, "");
    if (!cleaned.includes("@") || cleaned.length > 100) continue;

    let score = 0;
    const idx = m.index ?? 0;
    if (idx < 800) score += 20;
    else if (idx < 2000) score += 10;

    const lower = cleaned.toLowerCase();
    // Deprioritize obvious placeholder/reference domains only if there is a better candidate
    if (/(example\.|test@|no-?reply|donotreply|support@|info@|hr@|careers@)/i.test(lower)) {
      score -= 10;
    }
    if (/@(gmail|yahoo|outlook|hotmail|icloud|proton|protonmail|live|me|aol)\./i.test(lower)) {
      score += 5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestEmail = cleaned;
    }
  }

  return bestEmail;
}

function extractBestPhone(text: string): string | undefined {
  const matches = Array.from(text.matchAll(PHONE_RE));
  if (matches.length === 0) return undefined;

  let bestRaw: string | undefined;
  let bestScore = -Infinity;

  for (const m of matches) {
    const candidate = m[0].trim();
    const digits = candidate.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) continue;
    if (DATE_LIKE_RE.test(candidate)) continue;

    // Reject standalone year pairs like "2020-2024" or "2019 2023"
    if (digits.length === 8 && /^(19|20)\d{2}(19|20)\d{2}$/.test(digits)) continue;

    const idx = m.index ?? 0;
    const prefixContext = text.slice(Math.max(0, idx - 32), idx);
    const hasPhoneLabel = PHONE_LABEL_RE.test(prefixContext);

    // Reject decimal numbers / academic percentages like "2020 80.00" or "91.66"
    // unless explicitly preceded by a phone label (dot-separated US phones like 415.555.0132 have 2+ dots & 3-4 digits).
    if (!hasPhoneLabel && /(?:^|\s)\d+\.\d{1,2}$/.test(candidate)) continue;

    // Reject numbers starting with a 4-digit year followed by whitespace (e.g. "2020 8000" from tables)
    if (!hasPhoneLabel && /^(19|20)\d{2}\s+/.test(candidate)) continue;

    // Reject bare 7-8 digit numbers without formatting or label unless nothing better exists
    const hasSeparatorsOrPlus = /[+\s().-]/.test(candidate);
    if (digits.length <= 8 && !hasSeparatorsOrPlus && !hasPhoneLabel) continue;

    let score = 0;
    if (digits.length >= 10 && digits.length <= 13) score += 25;
    else if (digits.length === 9 || digits.length >= 14) score += 10;
    else score += 2; // 7-8 digits (e.g. 555-0109)

    if (candidate.startsWith("+")) score += 15;
    if (hasPhoneLabel) score += 20;
    if (idx < 800) score += 15;
    else if (idx < 2000) score += 5;

    if (score > bestScore) {
      bestScore = score;
      bestRaw = candidate;
    }
  }

  return normalizePhoneNumber(bestRaw);
}

export function parseResumeText(text: string): ParsedContact {
  const cleanedText = preprocessResumeText(text);
  const email = extractBestEmail(cleanedText);
  const phone = extractBestPhone(cleanedText);

  let name = guessName(cleanedText, email);

  if (!name && email) {
    const localPart = email
      .split("@")[0]
      .replace(/[0-9_.-]+/g, " ")
      .trim();
    if (localPart) {
      name = localPart
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ");
    }
  }

  return { email, phone, name };
}

export async function parseResumeContact(file: File): Promise<ParsedContact> {
  const res = await extractTextFromFile(file);
  const extractedText = !("error" in res) && res.text ? res.text : "";
  const clientContact: ParsedContact | null = extractedText
    ? { ...parseResumeText(extractedText), text: extractedText }
    : null;

  if (clientContact?.email && clientContact?.name && clientContact?.phone) {
    return clientContact;
  }

  // Fallback / enrichment from server-side parser (and n8n Vision OCR for image/Canva PDFs)
  if (typeof window !== "undefined") {
    try {
      const fd = new FormData();
      fd.append("file", file);

      // Render PDF page image(s) for Vision OCR whenever contact fields are missing
      // (even if body text is present, header contact blocks are often rendered as images/icons).
      if (file.name.toLowerCase().endsWith(".pdf")) {
        const pageCount = extractedText.trim().length < 60 ? 2 : 1;
        const pageImages = await renderPdfPagesAsImages(file, pageCount);
        if (pageImages.length > 0) {
          fd.append("pageImages", JSON.stringify(pageImages));
        }
      }

      const srvRes = await fetch("/api/parse-resume", { method: "POST", body: fd });
      if (srvRes.ok) {
        const data = await srvRes.json();
        const fileBaseName = file.name.replace(/\.[^.]+$/, "");
        const resolvedName =
          clientContact?.name ||
          (data.name && data.name !== fileBaseName ? data.name : undefined) ||
          data.name ||
          fileBaseName;
        const resolvedText =
          extractedText ||
          (typeof data.text === "string" && data.text.trim() ? data.text : undefined);
        const resolvedEmail = clientContact?.email || data.email || undefined;
        const resolvedPhone = clientContact?.phone || data.phone || undefined;

        if (resolvedEmail || resolvedPhone || resolvedText || !("error" in res)) {
          return {
            email: resolvedEmail,
            name: resolvedName,
            phone: resolvedPhone,
            text: resolvedText,
          };
        }
      }
    } catch {
      // ignore server fallback failure and fall through
    }
  }

  if (clientContact) return clientContact;
  if ("error" in res) return { error: res.error };
  return parseResumeText(res.text);
}

function isNameWord(word: string, index: number, total: number): boolean {
  if (!/^[\p{L}][\p{L}\p{M}'.-]*$/u.test(word)) return false;
  const lower = word.toLowerCase();
  if (index > 0 && index < total - 1 && NAME_PARTICLES.has(lower)) {
    return true;
  }
  return /^\p{Lu}/u.test(word);
}

function formatNormalizedName(words: string[]): string {
  if (words.every((w) => w === w.toUpperCase())) {
    return words
      .map((w) =>
        NAME_PARTICLES.has(w.toLowerCase())
          ? w.toLowerCase()
          : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
      )
      .join(" ");
  }
  return words.join(" ");
}

function stripTrailingJobTitle(line: string): string {
  if (!JOB_WORDS.test(line)) return line;
  const words = line.split(/\s+/).filter(Boolean);
  // Look for a leading 2-3 capitalized name prefix before the first job keyword
  const kept: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (JOB_WORDS.test(words[i])) break;
    kept.push(words[i]);
  }
  if (kept.length >= 2 && kept.length <= 4) {
    return kept.join(" ");
  }
  return line;
}

function guessName(text: string, email?: string): string | undefined {
  const emailTokens = (email || "")
    .split("@")[0]
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((t) => t.length >= 3);

  const rawLines = text
    .split(/\r?\n/)
    .map((l) => {
      let clean = l.trim().replace(/^[#*>·•\-–—]+\s*/, "");
      // Collapse spaced-out single letters like "K e v i n   S h e t h"
      if (/^([\p{L}]\s+)+[\p{L}]$/u.test(clean)) {
        clean = clean.replace(/([\p{L}]) (?! )/gu, "$1").replace(/\s{2,}/g, " ");
      }
      return clean;
    })
    .filter(Boolean)
    .slice(0, 60);

  const mergedLines: string[] = [];
  let buffer: string[] = [];

  for (const line of rawLines) {
    if (
      line.indexOf(" ") === -1 &&
      /^\p{Lu}\p{L}*$/u.test(line) &&
      !SKIP_LINE_RE.test(line) &&
      !JOB_WORDS.test(line) &&
      !COMPANY_WORDS.test(line)
    ) {
      buffer.push(line);
      if (buffer.length === 2) {
        mergedLines.push(buffer.join(" "));
        buffer = [];
      }
    } else {
      if (buffer.length > 0) {
        mergedLines.push(...buffer);
        buffer = [];
      }
      mergedLines.push(line);
    }
  }
  if (buffer.length > 0) mergedLines.push(...buffer);

  const seen = new Set<string>();
  let bestCandidate: string | undefined;
  let bestScore = -Infinity;

  for (let idx = 0; idx < mergedLines.length; idx++) {
    const raw = mergedLines[idx];
    const hasExplicitNameLabel = /^(?:candidate\s+name|full\s+name|name)\s*[:-]\s*/i.test(raw);
    let line = raw.replace(/\s*[|,\-—•]\s*.*$/, "");
    // Strip common labels such as "Name:", "Candidate Name:", "Full Name:"
    line = line.replace(/^(?:candidate\s+name|full\s+name|name)\s*[:-]\s*/i, "");
    // Strip parenthetical notes like (He/Him) or (Engineer)
    line = line.replace(/\([^)]*\)/g, "").trim();
    // Recover leading name when a job title follows on the same line without separator
    if (!hasExplicitNameLabel) {
      line = stripTrailingJobTitle(line);
    }

    if (!line || line.length > 60) continue;
    if (SKIP_LINE_RE.test(line)) continue;

    const words = line.split(/\s+/).filter(Boolean);
    if (words.length < 1 || words.length > 5) continue;
    if (words.length === 1 && (words[0].length < 3 || !/^\p{Lu}\p{Ll}+$/u.test(words[0]))) {
      continue;
    }
    if (!words.every((w, i) => isNameWord(w, i, words.length))) continue;
    if (JOB_WORDS.test(line) || COMPANY_WORDS.test(line)) continue;

    const formatted = formatNormalizedName(words);
    const key = formatted.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    let score = 0;
    if (hasExplicitNameLabel) score += 30;
    if (idx === 0) score += 25;
    else if (idx <= 3) score += 18;
    else if (idx <= 10) score += 10;
    else score -= idx * 0.5;

    if (words.length >= 2 && words.length <= 4) score += 30;
    if (emailTokens.length > 0) {
      const matchedTokens = words.filter((w) =>
        emailTokens.some((tok) => w.toLowerCase().includes(tok) || tok.includes(w.toLowerCase())),
      ).length;
      score += matchedTokens * 25;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCandidate = formatted;
    }
  }

  return bestCandidate;
}
