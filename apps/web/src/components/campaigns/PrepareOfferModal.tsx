"use client";

import { type CampaignsRow, TierLimitError } from "@scalepods/core";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSignature,
  FileText,
  Loader2,
  Mail,
  Paperclip,
  Send,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MakeReusableModal } from "@/components/offers/MakeReusableModal";
import { showErrorToast, showToast } from "@/components/shared/TierLimitToast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAccount } from "@/features/account/hooks";
import type { ViewCandidate } from "@/features/campaigns/api";
import { numberToWords } from "@/lib/number-to-words";
import {
  cleanOfferTemplateDirectives,
  extractAllOfferVariables,
  formatOfferVarLabel,
  generateStandardOfferLetterText,
  isOfferTemplatePlaceholder,
  normalizeVarKey,
  renderOfferTemplateText,
  STANDARD_OFFER_VAR_KEYS,
} from "@/lib/offer-template-utils";
import { accessToken as getAccessToken } from "@/lib/supabase/client";

export interface PrepareOfferModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  candidate: ViewCandidate | null;
  campaign: CampaignsRow;
  recruiterEmail: string;
  accessToken?: string;
  onComplete: () => void;
  onViewOffer?: (candidate: ViewCandidate, offer?: unknown) => void;
}

interface OfferTemplateRecord {
  id: string;
  name: string;
  file_name: string;
  storage_path: string;
  raw_text: string;
  html_content?: string | null;
  variables: string[];
  placeholders?: string[];
  is_finished_letter?: boolean;
  is_default: boolean;
}

export function PrepareOfferModal({
  open,
  onOpenChange,
  candidate,
  campaign,
  recruiterEmail,
  accessToken,
  onComplete,
}: PrepareOfferModalProps) {
  const { account } = useAccount();
  const isFreeTier = (account?.tier ?? "free") === "free";

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Templates state
  const [templates, setTemplates] = useState<OfferTemplateRecord[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const selectedTemplateIdRef = useRef(selectedTemplateId);
  useEffect(() => {
    selectedTemplateIdRef.current = selectedTemplateId;
  }, [selectedTemplateId]);

  const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null);

  // Upload state
  const [showUploadBox, setShowUploadBox] = useState(false);
  const [uploadName, setUploadName] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadingTemplate, setUploadingTemplate] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  // "Make Reusable" Modal state
  const [makeReusableOpen, setMakeReusableOpen] = useState(false);
  const [reusableTargetTemplate, setReusableTargetTemplate] = useState<OfferTemplateRecord | null>(
    null,
  );

  // Finished letter mode: send as-is without variable filling
  const [sendAsIs, setSendAsIs] = useState(false);

  // Step 2: Form state
  const [candidateName, setCandidateName] = useState(candidate?.name || "");
  const [positionTitle, setPositionTitle] = useState(campaign.name || "");
  const [salary, setSalary] = useState(campaign.salary_min ? String(campaign.salary_min) : "");
  const [currency, setCurrency] = useState(campaign.salary_currency || "INR");
  const [startDate, setStartDate] = useState(() => {
    return new Date(Date.now() + 14 * 86400000).toISOString().split("T")[0];
  });
  const [companyName, setCompanyName] = useState(account?.company_name || "ScalePods Partner");
  const [signatoryName, setSignatoryName] = useState(account?.name || "Hiring Manager");
  const [signatoryDate, setSignatoryDate] = useState(() => {
    return new Date().toISOString().split("T")[0];
  });
  const [signatureBase64, setSignatureBase64] = useState<string | null>(null);
  const [specialTerms, setSpecialTerms] = useState("");

  const todayDate = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showErrorToast("Please upload an image file (PNG, JPG, JPEG).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawData = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          // Fill white background for transparent PNG signatures so it renders cleanly
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
          const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.95);
          setSignatureBase64(jpegDataUrl);
        } else {
          setSignatureBase64(rawData);
        }
      };
      img.onerror = () => {
        setSignatureBase64(rawData);
      };
      img.src = rawData;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (signatureBase64?.startsWith("data:image/png")) {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
          setSignatureBase64(canvas.toDataURL("image/jpeg", 0.95));
        }
      };
      img.src = signatureBase64;
    }
  }, [signatureBase64]);

  const [offerType, setOfferType] = useState<"fulltime" | "intern">("fulltime");

  const [dynamicValues, setDynamicValues] = useState<Record<string, string>>(() => {
    const todayFormatted = new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    const year = new Date().getFullYear();
    const randRef = Math.floor(1000 + Math.random() * 9000);
    const isInternRole = Boolean(
      (campaign?.name && /\bintern(?:ship)?\b/i.test(campaign.name)) ||
        (candidate?.name && /\bintern\b/i.test(candidate.name)),
    );
    const initialStipend = campaign.salary_min ? String(campaign.salary_min) : "5000";
    return {
      DEPARTMENT: "Engineering",
      LOCATION: campaign.location || "Remote",
      CANDIDATE_LOCATION: campaign.location || "Remote",
      CANDIDATE_EMAIL: candidate?.email || "",
      DURATION: isInternRole ? "3 Months" : "Full-time",
      LETTER_TYPE: isInternRole ? "intern" : "fulltime",
      PROBATION_PERIOD: "3 Months",
      WORKING_DAYS: "Mon - Fri (5 Days/Wk)",
      REPORTING_MANAGER: "Hiring Manager",
      SIGNATORY_TITLE: "Talent Acquisition Lead",
      COMPANY_EMAIL: recruiterEmail || "",
      ISSUE_DATE: todayFormatted,
      REF_NO: `SP/${year}/OFFER/${randRef}`,
      NOTICE_PERIOD: "15 Days",
      STIPEND_AMOUNT: isInternRole ? initialStipend : "",
      STIPEND_WORDS: isInternRole ? numberToWords(initialStipend) : "",
    };
  });

  // Step 3: Preview & Send state
  type ExtraAttachment = {
    filename: string;
    mime_type: string;
    content_base64: string;
    size: number;
  };
  const [previewTab, setPreviewTab] = useState<"letter" | "pdf">("letter");
  const [finalRenderedText, setFinalRenderedText] = useState("");
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [loadingPdfPreview, setLoadingPdfPreview] = useState(false);
  const [pdfPreviewError, setPdfPreviewError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [emailSubject, setEmailSubject] = useState("");
  const [emailSubjectTouched, setEmailSubjectTouched] = useState(false);
  const [suggestingSubject, setSuggestingSubject] = useState(false);
  const [emailBody, setEmailBody] = useState("");
  const [emailBodyTouched, setEmailBodyTouched] = useState(false);
  const [extraAttachments, setExtraAttachments] = useState<ExtraAttachment[]>([]);
  const extraAttachmentInputRef = useRef<HTMLInputElement>(null);

  const buildDefaultEmailBody = useCallback(() => {
    const firstName = (candidateName.trim() || candidate?.name || "Candidate").split(/\s+/)[0];
    const company = companyName.trim() || "our team";
    const role = positionTitle.trim() || "the position";
    const isIntern = offerType === "intern";
    const offerLabel = isIntern ? "internship offer letter" : "offer letter";
    const processingLabel = isIntern ? "stipend processing" : "payroll and onboarding";

    return [
      `Dear ${firstName},`,
      "",
      `Welcome to ${company}!`,
      "",
      `Please find attached your ${offerLabel} for the role of ${role} at ${company}. The document contains all details regarding the role, terms of engagement, and compensation.`,
      "",
      `Kindly review the letter and share a signed copy once accepted. Along with the signed copy, please also share the following documents/details for our records and ${processingLabel}:`,
      "",
      "• Aadhaar Card",
      "• PAN Card",
      "• Bank account details (Account Holder Name, Bank Name, Account Number, IFSC Code)",
      "• NDA (Non-Disclosure Agreement)",
      "",
      "If you have any questions or need any clarification, feel free to reach out.",
      "",
      "We’re excited to have you onboard and look forward to working together.",
    ].join("\n");
  }, [candidateName, candidate?.name, companyName, positionTitle, offerType]);

  const handleSuggestEmailSubject = useCallback(
    async (force = false) => {
      const fallback =
        offerType === "intern"
          ? `Internship Offer Letter – ${positionTitle.trim() || "Intern"} | ${companyName.trim() || "Our Team"}`
          : `Offer Letter – ${positionTitle.trim() || "Role"} | ${companyName.trim() || "Our Team"}`;
      if (!force && emailSubjectTouched) return;
      if (!emailSubject.trim() || !emailSubjectTouched) {
        setEmailSubject(fallback);
      }
      setSuggestingSubject(true);
      try {
        const token = accessToken || (await getAccessToken());
        const res = await fetch("/api/offers/suggest-subject", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            candidate_name: candidateName.trim() || candidate?.name || "Candidate",
            position_title: positionTitle.trim() || "Open Position",
            company_name: companyName.trim() || "Our Team",
            letter_type: offerType,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { subject?: string };
          if (data.subject?.trim()) {
            setEmailSubject(data.subject.trim());
            if (force) setEmailSubjectTouched(false);
          }
        }
      } catch {
        // Keep fallback subject silently
      } finally {
        setSuggestingSubject(false);
      }
    },
    [
      offerType,
      positionTitle,
      companyName,
      emailSubjectTouched,
      emailSubject,
      accessToken,
      candidateName,
      candidate?.name,
    ],
  );

  const handleExtraAttachmentPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const remainingSlots = 5 - extraAttachments.length;
    if (remainingSlots <= 0) {
      showErrorToast("You can attach up to 5 additional documents.");
      if (extraAttachmentInputRef.current) extraAttachmentInputRef.current.value = "";
      return;
    }

    const picked = files.slice(0, remainingSlots);
    for (const file of picked) {
      if (file.size > 5 * 1024 * 1024) {
        showErrorToast(`"${file.name}" exceeds the 5 MB per-file limit.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const base64 = result.includes("base64,") ? result.split("base64,")[1] : result;
        if (!base64) return;
        setExtraAttachments((prev) => {
          if (prev.length >= 5) return prev;
          return [
            ...prev,
            {
              filename: file.name,
              mime_type: file.type || "application/octet-stream",
              content_base64: base64,
              size: file.size,
            },
          ];
        });
      };
      reader.readAsDataURL(file);
    }

    if (extraAttachmentInputRef.current) extraAttachmentInputRef.current.value = "";
  };

  // Reset defaults on modal open
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setPreviewTab("letter");
    setShowUploadBox(false);
    setSendAsIs(false);
    setCandidateName(candidate?.name || "");
    setPositionTitle(campaign.name || "");
    const initialSalary = campaign.salary_min ? String(campaign.salary_min) : "";
    setSalary(initialSalary);
    setCurrency(campaign.salary_currency || "INR");
    if (account?.company_name) setCompanyName(account.company_name);
    if (account?.name) setSignatoryName(account.name);
    setSignatoryDate(new Date().toISOString().split("T")[0]);
    setSignatureBase64(null);
    setEmailSubject("");
    setEmailSubjectTouched(false);
    setEmailBody("");
    setEmailBodyTouched(false);
    setExtraAttachments([]);

    const isInternRole = Boolean(
      (campaign?.name && /\bintern(?:ship)?\b/i.test(campaign.name)) ||
        (candidate?.name && /\bintern\b/i.test(candidate.name)),
    );
    const detectedType: "fulltime" | "intern" = isInternRole ? "intern" : "fulltime";
    setOfferType(detectedType);

    const stipend = initialSalary || "5000";
    setDynamicValues((prev) => ({
      ...prev,
      DURATION: isInternRole ? "3 Months" : "Full-time",
      duration: isInternRole ? "3 Months" : "Full-time",
      LETTER_TYPE: detectedType,
      letter_type: detectedType,
      STIPEND_AMOUNT: isInternRole ? stipend : "",
      STIPEND_WORDS: isInternRole ? numberToWords(stipend) : "",
      CANDIDATE_EMAIL: candidate?.email || prev.CANDIDATE_EMAIL || "",
      candidate_email: candidate?.email || prev.candidate_email || "",
      CANDIDATE_LOCATION: campaign.location || prev.CANDIDATE_LOCATION || "Remote",
      candidate_location: campaign.location || prev.candidate_location || "Remote",
    }));
  }, [
    open,
    candidate?.name,
    candidate?.email,
    campaign.location,
    campaign.name,
    campaign.salary_min,
    campaign.salary_currency,
    account?.company_name,
    account?.name,
  ]);

  const handleOfferTypeChange = (newType: "fulltime" | "intern") => {
    setOfferType(newType);
    const isIntern = newType === "intern";
    const currentSalary = salary.trim() || (isIntern ? "5000" : "600000");
    setDynamicValues((prev) => ({
      ...prev,
      LETTER_TYPE: newType,
      letter_type: newType,
      DURATION: isIntern ? "3 Months" : "Full-time",
      duration: isIntern ? "3 Months" : "Full-time",
      STIPEND_AMOUNT: isIntern ? currentSalary : "",
      STIPEND_WORDS: isIntern ? numberToWords(currentSalary) : "",
    }));
  };

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    try {
      const token = accessToken || (await getAccessToken());
      const res = await fetch("/api/offer-templates", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.templates)) {
        const list = data.templates as OfferTemplateRecord[];
        setTemplates(list);
        const preferred =
          list.find((t) => t.id === selectedTemplateIdRef.current) ??
          list.find((t) => t.is_default) ??
          list[0];
        if (preferred) {
          setSelectedTemplateId(preferred.id);
          setSendAsIs(Boolean(preferred.is_finished_letter));
        } else {
          setSelectedTemplateId("");
          setSendAsIs(false);
          setShowUploadBox(true);
        }
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingTemplates(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (open) {
      void loadTemplates();
    }
  }, [open, loadTemplates]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );

  const hasSelectedTemplate = Boolean(selectedTemplate);

  // Active placeholders list from the template (also extract directly from raw_text so none are missed)
  const activeVariables = useMemo(() => {
    if (!selectedTemplate) return [];
    const fields =
      selectedTemplate.placeholders && selectedTemplate.placeholders.length > 0
        ? selectedTemplate.placeholders
        : selectedTemplate.variables || [];
    const fromRawText =
      selectedTemplate.raw_text && !isOfferTemplatePlaceholder(selectedTemplate.raw_text)
        ? extractAllOfferVariables(selectedTemplate.raw_text)
        : [];
    return Array.from(new Set([...fields, ...fromRawText]));
  }, [selectedTemplate]);

  const buildAllOfferValues = useCallback((): Record<string, string | undefined> => {
    const todayFormatted = new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    const isIntern = offerType === "intern";
    const effectiveLetterType = isIntern ? "intern" : "fulltime";
    const effectiveDuration = isIntern
      ? dynamicValues.DURATION && !dynamicValues.DURATION.toLowerCase().includes("full-time")
        ? dynamicValues.DURATION
        : "3 Months"
      : "Full-time";

    const effectiveSalary = salary.trim() || (isIntern ? "5000" : "600000");

    let stipendAmount = "";
    let stipendWords = "";
    let grossAnnual = "";
    let grossAnnualWords = "";
    let grossMonthly = "";
    let basicMonthly = "";
    let basicAnnual = "";
    let hraMonthly = "";
    let hraAnnual = "";
    let specialMonthly = "";
    let specialAnnual = "";

    if (isIntern) {
      stipendAmount = effectiveSalary;
      const rawStipendWords = dynamicValues.STIPEND_WORDS || "";
      stipendWords =
        rawStipendWords && rawStipendWords !== "0" && rawStipendWords !== "(0)"
          ? rawStipendWords
          : numberToWords(stipendAmount);
    } else {
      grossAnnual = dynamicValues.GROSS_ANNUAL || effectiveSalary;
      const rawGrossWords = dynamicValues.GROSS_ANNUAL_WORDS || "";
      grossAnnualWords =
        rawGrossWords && rawGrossWords !== "0" ? rawGrossWords : numberToWords(grossAnnual);

      const grossNum = Number(grossAnnual.replace(/,/g, "")) || 0;
      const gMonthly = grossNum > 0 ? Math.round(grossNum / 12) : 0;
      const bMonthly = gMonthly > 0 ? Math.round(gMonthly * 0.5) : 0;
      const bAnnual = bMonthly * 12;
      const hMonthly = gMonthly > 0 ? Math.round(gMonthly * 0.3) : 0;
      const hAnnual = hMonthly * 12;
      const sMonthly = gMonthly > 0 ? Math.max(0, gMonthly - bMonthly - hMonthly) : 0;
      const sAnnual = sMonthly * 12;

      grossMonthly = dynamicValues.GROSS_MONTHLY || String(gMonthly);
      basicMonthly = dynamicValues.BASIC_SALARY || String(bMonthly);
      basicAnnual = dynamicValues.BASIC_SALARY_ANNUAL || String(bAnnual);
      hraMonthly = dynamicValues.HRA || String(hMonthly);
      hraAnnual = dynamicValues.HRA_ANNUAL || String(hAnnual);
      specialMonthly = dynamicValues.SPECIAL_ALLOWANCE || String(sMonthly);
      specialAnnual = dynamicValues.SPECIAL_ALLOWANCE_ANNUAL || String(sAnnual);
    }

    const formatDisplayDate = (dStr: string) => {
      if (!dStr) return "";
      try {
        const parts = dStr.split("-");
        if (parts.length === 3) {
          const d = new Date(dStr);
          if (!Number.isNaN(d.getTime())) {
            return d.toLocaleDateString("en-US", {
              day: "2-digit",
              month: "long",
              year: "numeric",
            });
          }
        }
      } catch {}
      return dStr;
    };
    const formattedStartDate = formatDisplayDate(startDate);
    const formattedSignDate = formatDisplayDate(signatoryDate);

    const values: Record<string, string | undefined> = {
      ...dynamicValues,
      LETTER_TYPE: effectiveLetterType,
      letter_type: effectiveLetterType,
      DURATION: effectiveDuration,
      duration: effectiveDuration,
      candidate_name: candidateName,
      recipient_name: candidateName,
      CANDIDATE_NAME: candidateName,
      RECIPIENT_NAME: candidateName,
      position_title: positionTitle,
      role: positionTitle,
      POSITION_TITLE: positionTitle,
      ROLE: positionTitle,
      salary,
      compensation: salary,
      SALARY: salary,
      COMPENSATION: salary,
      currency,
      CURRENCY: currency,
      salary_currency: currency,
      SALARY_CURRENCY: currency,
      salary_words: isIntern ? stipendWords : grossAnnualWords,
      SALARY_WORDS: isIntern ? stipendWords : grossAnnualWords,
      salary_in_words: isIntern ? stipendWords : grossAnnualWords,
      SALARY_IN_WORDS: isIntern ? stipendWords : grossAnnualWords,
      start_date: formattedStartDate,
      joining_date: formattedStartDate,
      START_DATE: formattedStartDate,
      JOINING_DATE: formattedStartDate,
      company_name: companyName,
      COMPANY_NAME: companyName,
      signatory_name: signatoryName,
      SIGNATORY_NAME: signatoryName,
      signatory_title:
        dynamicValues.SIGNATORY_TITLE || dynamicValues.signatory_title || "Talent Acquisition Lead",
      SIGNATORY_TITLE:
        dynamicValues.SIGNATORY_TITLE || dynamicValues.signatory_title || "Talent Acquisition Lead",
      special_terms: specialTerms,
      SPECIAL_TERMS: specialTerms,
      issue_date: dynamicValues.ISSUE_DATE || todayFormatted,
      ISSUE_DATE: dynamicValues.ISSUE_DATE || todayFormatted,
      signatory_date: formattedSignDate,
      SIGNATORY_DATE: formattedSignDate,
      company_sign_date: formattedSignDate,
      COMPANY_SIGN_DATE: formattedSignDate,
      signature_base64: signatureBase64 || "",
      signatory_signature: signatureBase64 || "",
      SIGNATORY_SIGNATURE: signatureBase64 || "",
    };

    if (isIntern) {
      values.stipend_amount = stipendAmount;
      values.STIPEND_AMOUNT = stipendAmount;
      values.stipend_words = stipendWords;
      values.STIPEND_WORDS = stipendWords;

      delete values.gross_annual;
      delete values.GROSS_ANNUAL;
      delete values.gross_annual_words;
      delete values.GROSS_ANNUAL_WORDS;
      delete values.gross_monthly;
      delete values.GROSS_MONTHLY;
      delete values.basic_salary;
      delete values.BASIC_SALARY;
      delete values.basic_salary_annual;
      delete values.BASIC_SALARY_ANNUAL;
      delete values.hra;
      delete values.HRA;
      delete values.hra_annual;
      delete values.HRA_ANNUAL;
      delete values.special_allowance;
      delete values.SPECIAL_ALLOWANCE;
      delete values.special_allowance_annual;
      delete values.SPECIAL_ALLOWANCE_ANNUAL;
    } else {
      values.gross_annual = grossAnnual;
      values.GROSS_ANNUAL = grossAnnual;
      values.gross_annual_words = grossAnnualWords;
      values.GROSS_ANNUAL_WORDS = grossAnnualWords;
      values.gross_monthly = grossMonthly;
      values.GROSS_MONTHLY = grossMonthly;
      values.basic_salary = basicMonthly;
      values.BASIC_SALARY = basicMonthly;
      values.basic_salary_annual = basicAnnual;
      values.BASIC_SALARY_ANNUAL = basicAnnual;
      values.hra = hraMonthly;
      values.HRA = hraMonthly;
      values.hra_annual = hraAnnual;
      values.HRA_ANNUAL = hraAnnual;
      values.special_allowance = specialMonthly;
      values.SPECIAL_ALLOWANCE = specialMonthly;
      values.special_allowance_annual = specialAnnual;
      values.SPECIAL_ALLOWANCE_ANNUAL = specialAnnual;

      delete values.stipend_amount;
      delete values.STIPEND_AMOUNT;
      delete values.stipend_words;
      delete values.STIPEND_WORDS;
    }

    return values;
  }, [
    offerType,
    dynamicValues,
    candidateName,
    positionTitle,
    salary,
    currency,
    startDate,
    companyName,
    signatoryName,
    signatoryDate,
    signatureBase64,
    specialTerms,
  ]);

  const buildRenderedText = useCallback(() => {
    if (!hasSelectedTemplate) return "";
    const source = selectedTemplate?.raw_text || "";
    const isIntern = offerType === "intern";
    const allVals = buildAllOfferValues();

    if (isOfferTemplatePlaceholder(source)) {
      return generateStandardOfferLetterText({
        isIntern,
        candidateName: candidateName.trim() || candidate?.name || "Candidate",
        positionTitle: positionTitle || "Team Member",
        companyName: companyName || "ScalePods Partner",
        salary: salary || (isIntern ? "5000" : "600000"),
        currency: currency || "INR",
        stipendAmount: (allVals.STIPEND_AMOUNT as string) || salary || "5000",
        stipendWords: allVals.STIPEND_WORDS as string,
        duration: allVals.DURATION as string,
        refNo: allVals.REF_NO as string,
        issueDate: allVals.ISSUE_DATE as string,
        joiningDate: startDate || (allVals.START_DATE as string),
        signatoryName: signatoryName || "Manish",
        signatoryTitle: (dynamicValues.SIGNATORY_TITLE as string) || "Talent Acquisition Lead",
        signatoryDate,
      });
    }

    const cleaned = cleanOfferTemplateDirectives(source, {
      letterType: isIntern ? "intern" : "fulltime",
      isIntern,
    });
    return renderOfferTemplateText(cleaned, allVals);
  }, [
    hasSelectedTemplate,
    selectedTemplate,
    offerType,
    buildAllOfferValues,
    candidateName,
    candidate?.name,
    positionTitle,
    companyName,
    salary,
    currency,
    startDate,
    signatoryName,
    dynamicValues.SIGNATORY_TITLE,
    signatoryDate,
  ]);

  // Load PDF preview via generic DOCX engine
  const loadPdfPreview = useCallback(async () => {
    if (!selectedTemplate) return;
    setLoadingPdfPreview(true);
    setPdfPreviewError(null);

    try {
      const allValues = buildAllOfferValues();
      const res = await fetch("/api/offers/pdf?preview=true", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_id: selectedTemplate.id,
          field_values: allValues,
          send_as_is: sendAsIs,
          letter_type: offerType,
          candidate_name: candidateName || "Candidate",
          position_title: positionTitle || "Software Engineer",
          salary: salary || "1200000",
          currency: currency || "INR",
          start_date: startDate || new Date().toISOString().split("T")[0],
          company_name: companyName || "Company",
          signatory_name: signatoryName || "Approver",
          signatory_title: dynamicValues.SIGNATORY_TITLE || "Head of Talent Acquisition",
          signatory_date: signatoryDate,
          signature_base64: signatureBase64,
          dynamic_variables: allValues,
          rendered_text: buildRenderedText(),
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(errText || "Failed to render PDF preview");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPdfPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch (err) {
      console.error("[PrepareOfferModal] PDF preview generation error:", err);
      setPdfPreviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingPdfPreview(false);
    }
  }, [
    selectedTemplate,
    buildAllOfferValues,
    sendAsIs,
    candidateName,
    positionTitle,
    salary,
    currency,
    startDate,
    companyName,
    signatoryName,
    signatoryDate,
    signatureBase64,
    dynamicValues,
    buildRenderedText,
    offerType,
  ]);

  const handleSelectTemplate = (id: string) => {
    setSelectedTemplateId(id);
    const tpl = templates.find((t) => t.id === id);
    const isFinished = Boolean(
      tpl?.is_finished_letter ||
        tpl?.raw_text === "[Finished Letter]" ||
        (tpl?.placeholders &&
          tpl.placeholders.length === 0 &&
          (!tpl.variables || tpl.variables.length === 0)),
    );
    setSendAsIs(isFinished);
    if (isFinished && tpl) {
      showToast(
        `Finished offer letter: "${tpl.name}" selected. This document contains no placeholders and will be previewed and sent as-is directly to the candidate.`,
      );
    }
  };

  const handleUploadFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".docx")) {
      showErrorToast("Only Word documents (.docx) are allowed. Please upload a .docx file.");
      if (uploadInputRef.current) uploadInputRef.current.value = "";
      return;
    }

    setUploadFile(file);
    if (!uploadName) setUploadName(file.name.replace(/\.[^.]+$/, ""));
  };

  const handleSaveUploadedTemplate = async () => {
    if (!uploadFile) {
      showErrorToast("Please select a .docx file to upload.");
      return;
    }
    setUploadingTemplate(true);
    try {
      const token = accessToken || (await getAccessToken());
      const formData = new FormData();
      formData.append("file", uploadFile);
      if (uploadName.trim()) formData.append("name", uploadName.trim());
      formData.append("is_default", "true");

      const res = await fetch("/api/offer-templates/upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload template");

      const created = data.template as OfferTemplateRecord;
      setTemplates((prev) => [created, ...prev.map((t) => ({ ...t, is_default: false }))]);
      setSelectedTemplateId(created.id);
      setShowUploadBox(false);
      setUploadFile(null);
      setUploadName("");
      if (uploadInputRef.current) uploadInputRef.current.value = "";

      if (data.classification === "finished_letter") {
        setSendAsIs(true);
        showToast(
          `Filled offer letter detected: "${created.name}" uploaded. You can send this document as-is directly to the candidate, or make it reusable for future candidates.`,
        );
      } else {
        setSendAsIs(false);
        showToast(
          `Offer template "${created.name}" uploaded with ${data.placeholders?.length || 0} fillable variable(s) ready for candidate customization.`,
        );
      }
    } catch (err) {
      showErrorToast(err);
    } finally {
      setUploadingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (templateId: string) => {
    setDeletingTemplateId(templateId);
    try {
      const token = accessToken || (await getAccessToken());
      const res = await fetch(`/api/offer-templates?id=${encodeURIComponent(templateId)}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete template");

      const remaining = templates.filter((t) => t.id !== templateId);
      setTemplates(remaining);
      if (selectedTemplateId === templateId) {
        const next = remaining.find((t) => t.is_default) ?? remaining[0];
        setSelectedTemplateId(next?.id ?? "");
        setSendAsIs(Boolean(next?.is_finished_letter));
        if (!next) setShowUploadBox(true);
      }
      showToast("Template deleted.");
    } catch (err) {
      showErrorToast(err);
    } finally {
      setDeletingTemplateId(null);
    }
  };

  const handleSetDefaultTemplate = async (templateId: string) => {
    try {
      const token = accessToken || (await getAccessToken());
      const res = await fetch("/api/offer-templates", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ id: templateId, is_default: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to set default template");

      setTemplates((prev) => prev.map((t) => ({ ...t, is_default: t.id === templateId })));
      handleSelectTemplate(templateId);
      showToast("Template set as default.");
    } catch (err) {
      showErrorToast(err);
    }
  };

  const goToStep2 = () => {
    if (!selectedTemplate) {
      showErrorToast("Please choose or upload a template first.");
      return;
    }
    const isFinished = Boolean(
      selectedTemplate.is_finished_letter || selectedTemplate.raw_text === "[Finished Letter]",
    );
    if (isFinished && sendAsIs) {
      // Finished letter with send as-is chosen skips straight to Preview & Send
      setFinalRenderedText("[Finished Letter - Sent As-Is]");
      if (!emailBodyTouched) setEmailBody(buildDefaultEmailBody());
      void handleSuggestEmailSubject(false);
      setStep(3);
      void loadPdfPreview();
      return;
    }
    setStep(2);
  };

  const goToStep3 = () => {
    if (!positionTitle.trim()) {
      showErrorToast("Position title is required.");
      return;
    }
    if (!salary.trim()) {
      showErrorToast("Compensation amount is required.");
      return;
    }
    const today = new Date().toISOString().split("T")[0];
    if (!startDate || startDate < today) {
      showErrorToast("Target start / joining date cannot be in the past.");
      return;
    }
    if (signatoryDate && signatoryDate < today) {
      showErrorToast("Company signatory date cannot be in the past.");
      return;
    }
    const rendered = buildRenderedText();
    setFinalRenderedText(rendered);
    if (!emailBodyTouched) setEmailBody(buildDefaultEmailBody());
    void handleSuggestEmailSubject(false);
    setStep(3);
    void loadPdfPreview();
  };

  const handleSendOffer = async () => {
    if (isFreeTier) {
      showErrorToast(
        new TierLimitError(
          "/api/offers/send",
          "Plan limit reached",
          "The Free plan does not include offer letters (0 included). Please upgrade your plan in Billing to extend official offers.",
          "offers_per_month_exceeded",
          403,
        ),
      );
      return;
    }

    if (!selectedTemplate) {
      showErrorToast("Please select an offer template before sending.");
      return;
    }

    if (!candidate?.application_id) {
      showErrorToast("No valid candidate selected.");
      return;
    }

    setSending(true);
    try {
      const token = accessToken || (await getAccessToken());
      const allValues = buildAllOfferValues();

      const res = await fetch("/api/offers/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          campaign_id: campaign.id,
          application_id: candidate.application_id,
          offer_template_id: selectedTemplateId,
          send_as_is: sendAsIs,
          letter_type: offerType,
          rendered_text: finalRenderedText.trim(),
          email_subject: emailSubject.trim() || undefined,
          email_body: emailBody.trim() || undefined,
          extra_attachments:
            extraAttachments.length > 0
              ? extraAttachments.map(({ filename, mime_type, content_base64 }) => ({
                  filename,
                  mime_type,
                  content_base64,
                }))
              : undefined,
          field_values: {
            letter_type: offerType,
            candidate_name: candidateName.trim() || candidate.name,
            position_title: positionTitle,
            salary,
            currency,
            start_date: startDate,
            company_name: companyName,
            signatory_name: signatoryName,
            special_terms: specialTerms,
            dynamic_variables: allValues,
            ...allValues,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 402 || res.status === 403) {
          showErrorToast(
            new TierLimitError(
              "/api/offers/send",
              data.error || "Plan limit reached",
              data.detail,
              data.reason,
              res.status,
            ),
          );
          return;
        }
        const errorMsg = data.detail
          ? `${data.error}: ${data.detail}`
          : data.error || "Failed to send offer letter";
        throw new Error(errorMsg);
      }

      if (data.email_dispatched === false) {
        throw new Error(
          data.detail || data.email_warning || "Offer saved but candidate email dispatch failed.",
        );
      }

      showToast(`Offer letter dispatched to ${candidate.name}!`);
      onComplete();
      onOpenChange(false);
    } catch (err) {
      showErrorToast(err);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-6 bg-background text-foreground border-border">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-xl font-semibold flex items-center gap-2">
              <FileSignature className="h-5 w-5 text-primary" />
              Prepare & Send Offer Letter
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {step === 1 &&
                "Step 1 of 3 · Select or upload a DOCX offer template. Formatting, fonts, and layout are preserved with 100% fidelity."}
              {step === 2 &&
                "Step 2 of 3 · Fill in candidate values. Fields are dynamically generated from detected placeholders."}
              {step === 3 &&
                "Step 3 of 3 · Review the high-fidelity PDF preview generated via LibreOffice and dispatch the offer."}
            </DialogDescription>

            {/* Stepper progress indicator */}
            <div className="flex items-center gap-2 pt-2">
              {[
                { n: 1, label: "1. Template" },
                { n: 2, label: "2. Variables" },
                { n: 3, label: "3. Preview & Send" },
              ].map((s) => (
                <button
                  key={s.n}
                  type="button"
                  onClick={() => {
                    if (s.n < step) setStep(s.n as 1 | 2 | 3);
                    else if (s.n === 2 && hasSelectedTemplate) goToStep2();
                    else if (s.n === 3 && hasSelectedTemplate) goToStep3();
                  }}
                  className={`flex-1 rounded-md py-1 px-2.5 text-center text-xs font-medium border transition-colors ${
                    step === s.n
                      ? "border-primary bg-primary text-primary-foreground font-semibold"
                      : s.n < step
                        ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                        : "border-border/60 bg-muted/20 text-muted-foreground opacity-60 cursor-not-allowed"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            {isFreeTier && (
              <div className="flex items-center justify-between rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>
                    The Free plan does not include official offer letters. Upgrade to extend offers.
                  </span>
                </div>
                <Link
                  href="/billing"
                  className="rounded-md bg-destructive px-2.5 py-1 text-xs font-semibold text-destructive-foreground hover:bg-destructive/90 shrink-0 ml-2"
                >
                  Upgrade Plan
                </Link>
              </div>
            )}

            {/* ────────────────────────── STEP 1: CHOOSE / UPLOAD TEMPLATE ────────────────────────── */}
            {step === 1 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">
                    Choose Company Offer Template
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1.5 text-xs"
                    onClick={() => setShowUploadBox((v) => !v)}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {showUploadBox ? "Close Upload" : "Upload New Template"}
                  </Button>
                </div>

                {showUploadBox && (
                  <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Template Name</Label>
                        <Input
                          placeholder="e.g. Standard Offer Letter"
                          value={uploadName}
                          onChange={(e) => setUploadName(e.target.value)}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Word Document (.docx only)</Label>
                        <input
                          ref={uploadInputRef}
                          type="file"
                          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                          onChange={handleUploadFilePick}
                          className="block w-full text-xs text-muted-foreground file:mr-2.5 file:rounded-md file:border-0 file:bg-primary/15 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-primary cursor-pointer"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleSaveUploadedTemplate}
                        disabled={uploadingTemplate || !uploadFile}
                        className="h-7 gap-1.5 text-xs"
                      >
                        {uploadingTemplate ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {uploadingTemplate ? "Uploading & Classifying..." : "Upload Template"}
                      </Button>
                    </div>
                  </div>
                )}

                {loadingTemplates ? (
                  <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading company templates...
                  </div>
                ) : (
                  <div className="space-y-2">
                    {templates.map((tpl) => {
                      const selected = selectedTemplateId === tpl.id;
                      const isFinished = Boolean(
                        tpl.is_finished_letter || tpl.raw_text === "[Finished Letter]",
                      );
                      const placeholdersList =
                        tpl.placeholders && tpl.placeholders.length > 0
                          ? tpl.placeholders
                          : tpl.variables || [];

                      return (
                        <label
                          key={tpl.id}
                          className={`block cursor-pointer rounded-xl border p-3 transition-colors ${
                            selected
                              ? "border-primary bg-primary/5"
                              : "border-border hover:border-border/80 bg-card"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5">
                              <input
                                type="radio"
                                name="offer-template-choice"
                                checked={selected}
                                onChange={() => handleSelectTemplate(tpl.id)}
                                className="mt-1 accent-primary"
                              />
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-sm font-medium text-foreground">
                                    {tpl.name}
                                  </span>
                                  {tpl.is_default && (
                                    <Badge
                                      variant="secondary"
                                      className="gap-1 bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 text-[10px]"
                                    >
                                      <Star className="h-2.5 w-2.5" /> Default
                                    </Badge>
                                  )}
                                  {isFinished && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] text-blue-400 border-blue-500/30"
                                    >
                                      Finished Letter (0 placeholders)
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-[11px] text-muted-foreground">{tpl.file_name}</p>

                                {isFinished && selected && (
                                  <div className="mt-2 p-2.5 rounded-lg bg-blue-950/30 border border-blue-800/40 text-xs text-blue-200 space-y-2">
                                    <p className="text-[11px]">
                                      This letter contains no <code>{"{{tags}}"}</code>. How would
                                      you like to proceed?
                                    </p>
                                    <div className="flex items-center gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={sendAsIs ? "default" : "outline"}
                                        className="h-6 text-[11px] px-2.5"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSendAsIs(true);
                                        }}
                                      >
                                        Choice 1: Send As-Is
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-6 text-[11px] px-2.5 border-indigo-500/40 text-indigo-300 hover:bg-indigo-950/40 gap-1"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setReusableTargetTemplate(tpl);
                                          setMakeReusableOpen(true);
                                        }}
                                      >
                                        <Wand2 className="w-3 h-3" />
                                        Choice 2: Make Reusable (Mark Fields)
                                      </Button>
                                    </div>
                                  </div>
                                )}

                                {!isFinished && placeholdersList.length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1.5">
                                    {placeholdersList.map((v) => (
                                      <span
                                        key={v}
                                        className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                                      >
                                        {`{{${v}}}`}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {selected && (
                                <>
                                  {!tpl.is_default && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 gap-1 text-xs text-amber-600 hover:text-amber-700 hover:bg-amber-500/10"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        void handleSetDefaultTemplate(tpl.id);
                                      }}
                                    >
                                      <Star className="h-3 w-3" />
                                      Set Default
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 gap-1 text-xs text-indigo-400 hover:text-indigo-300 hover:bg-indigo-950/20"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setReusableTargetTemplate(tpl);
                                      setMakeReusableOpen(true);
                                    }}
                                  >
                                    <Sparkles className="h-3 w-3" />
                                    Make Reusable
                                  </Button>
                                </>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                disabled={deletingTemplateId === tpl.id}
                                aria-label={`Delete ${tpl.name}`}
                                title={`Delete ${tpl.name}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void handleDeleteTemplate(tpl.id);
                                }}
                              >
                                {deletingTemplateId === tpl.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </div>
                          </div>
                        </label>
                      );
                    })}

                    {templates.length === 0 && (
                      <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border py-6 text-center">
                        <FileText className="h-6 w-6 text-muted-foreground/50" />
                        <p className="text-xs font-medium text-foreground">
                          No uploaded offer templates yet
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Upload a .docx offer template above to edit variables and send an offer.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ────────────────────────── STEP 2: FILL VARIABLES ────────────────────────── */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="p-3 bg-muted/20 border border-border rounded-lg text-xs text-muted-foreground">
                  Variables are generated from the selected template. Standard candidate details are
                  pre-filled automatically.
                </div>

                {/* Offer Type Selector (Full-Time vs Internship) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-muted/30 border border-border rounded-xl">
                  <div>
                    <Label className="text-xs font-semibold">Offer Type</Label>
                    <p className="text-[11px] text-muted-foreground">
                      Select employment type to configure matching compensation and legal clauses
                    </p>
                  </div>
                  <div className="inline-flex bg-muted/60 p-1 rounded-lg border border-border/60 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => handleOfferTypeChange("fulltime")}
                      className={`px-3.5 py-1 text-xs font-medium rounded-md transition-all ${
                        offerType === "fulltime"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Full-Time
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOfferTypeChange("intern")}
                      className={`px-3.5 py-1 text-xs font-medium rounded-md transition-all ${
                        offerType === "intern"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Internship
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Candidate Name</Label>
                    <Input
                      value={candidateName}
                      onChange={(e) => setCandidateName(e.target.value)}
                      placeholder="Candidate Name"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Position / Role</Label>
                    <Input
                      value={positionTitle}
                      onChange={(e) => setPositionTitle(e.target.value)}
                      placeholder="Position Title"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">
                      {offerType === "intern"
                        ? "Monthly Stipend Amount"
                        : "Annual CTC / Compensation"}
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        value={salary}
                        onChange={(e) => setSalary(e.target.value)}
                        placeholder={offerType === "intern" ? "e.g. 15000" : "e.g. 1200000"}
                        className="h-8 text-xs flex-1"
                      />
                      <Input
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                        className="h-8 text-xs w-20 uppercase font-mono"
                      />
                    </div>
                  </div>

                  {offerType === "intern" ? (
                    <div className="space-y-1.5">
                      <Label className="text-xs">Internship Duration</Label>
                      <Input
                        value={dynamicValues.DURATION || "3 Months"}
                        onChange={(e) =>
                          setDynamicValues((prev) => ({
                            ...prev,
                            DURATION: e.target.value,
                            duration: e.target.value,
                          }))
                        }
                        placeholder="e.g. 3 Months, 6 Months"
                        className="h-8 text-xs"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label className="text-xs">Probation Period</Label>
                      <Input
                        value={dynamicValues.PROBATION_PERIOD || "3 Months"}
                        onChange={(e) =>
                          setDynamicValues((prev) => ({
                            ...prev,
                            PROBATION_PERIOD: e.target.value,
                            probation_period: e.target.value,
                          }))
                        }
                        placeholder="e.g. 3 Months"
                        className="h-8 text-xs"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs">Target Joining Date</Label>
                    <DatePicker
                      value={startDate}
                      onChange={(d) => setStartDate(d)}
                      minDate={todayDate}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Company Name</Label>
                    <Input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Signatory / Approver Name</Label>
                    <Input
                      value={signatoryName}
                      onChange={(e) => setSignatoryName(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Company Signatory Date</Label>
                    <DatePicker
                      value={signatoryDate}
                      onChange={(d) => setSignatoryDate(d)}
                      minDate={todayDate}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Company Signatory Signature (Optional)</Label>
                    {signatureBase64 ? (
                      <div className="flex items-center justify-between border rounded-lg p-2 bg-muted/20 border-border/70">
                        <div className="flex items-center gap-2">
                          {/* biome-ignore lint/performance/noImgElement: user uploaded base64 signature */}
                          <img
                            src={signatureBase64}
                            alt="Signatory Signature"
                            className="h-8 max-w-[140px] object-contain bg-white dark:bg-slate-900 rounded p-1 border"
                          />
                          <span className="text-[11px] text-muted-foreground">
                            Signature Attached
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSignatureBase64(null)}
                          className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" /> Remove
                        </Button>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 border border-dashed rounded-lg p-2 bg-muted/10 hover:bg-muted/30 cursor-pointer transition-colors border-border/80 text-xs text-muted-foreground hover:text-foreground">
                        <Upload className="h-3.5 w-3.5 text-primary" />
                        <span>Upload Signature Image (PNG / JPG)</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/jpg"
                          className="hidden"
                          onChange={handleSignatureUpload}
                        />
                      </label>
                    )}
                  </div>

                  {/* Dynamically generated fields for non-standard placeholders */}
                  {activeVariables
                    .filter((v) => {
                      const norm = normalizeVarKey(v);
                      if (STANDARD_OFFER_VAR_KEYS.has(norm)) return false;
                      const lower = v.toLowerCase();
                      if (lower === "letter_type") return false;
                      if (offerType === "fulltime") {
                        if (
                          lower.includes("stipend") ||
                          lower === "duration" ||
                          lower.includes("intern")
                        ) {
                          return false;
                        }
                      } else {
                        if (
                          lower.includes("basic_salary") ||
                          lower.includes("hra") ||
                          lower.includes("special_allowance") ||
                          lower.includes("gross_annual") ||
                          lower.includes("gross_monthly") ||
                          lower.includes("probation") ||
                          lower.includes("incentive") ||
                          lower.includes("notice_period")
                        ) {
                          return false;
                        }
                      }
                      return true;
                    })
                    .map((v) => {
                      const lower = v.toLowerCase();
                      const stripped = lower.replace(/candidate/g, "");
                      const isDate =
                        /(?:^|[_\s-])date(?:[_\s-]|$)/.test(stripped) ||
                        stripped.endsWith("_date") ||
                        stripped.startsWith("date_") ||
                        stripped === "date";
                      const isEmail = lower.includes("email");
                      const isCurrency = lower.includes("currency");
                      const isWords = lower.includes("word") || lower.includes("in_words");
                      const isNumeric =
                        !isWords &&
                        !isCurrency &&
                        !lower.includes("type") &&
                        !lower.includes("mode") &&
                        !lower.includes("frequency") &&
                        !lower.includes("period") &&
                        (lower.includes("amount") ||
                          lower.includes("salary") ||
                          lower.includes("stipend") ||
                          lower.includes("ctc") ||
                          lower.includes("bonus"));
                      const label = formatOfferVarLabel(v);
                      const currentVal =
                        dynamicValues[v] ??
                        dynamicValues[v.toUpperCase()] ??
                        (isCurrency ? currency || "INR" : "");

                      const fieldId = `field-${v}`;
                      return (
                        <div key={v} className="space-y-1.5">
                          <Label htmlFor={fieldId} className="text-xs font-medium">
                            {label}
                          </Label>
                          {isDate ? (
                            <DatePicker
                              value={currentVal}
                              onChange={(d) =>
                                setDynamicValues((prev) => ({
                                  ...prev,
                                  [v]: d,
                                  [v.toUpperCase()]: d,
                                }))
                              }
                              minDate={todayDate}
                              className="h-8 text-xs"
                            />
                          ) : isNumeric ? (
                            <Input
                              id={fieldId}
                              type="number"
                              value={currentVal}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDynamicValues((prev) => {
                                  const updated = {
                                    ...prev,
                                    [v]: val,
                                    [v.toUpperCase()]: val,
                                  };
                                  if (lower.includes("stipend")) {
                                    const words = numberToWords(val);
                                    updated.STIPEND_WORDS = words;
                                    updated.stipend_words = words;
                                  }
                                  return updated;
                                });
                              }}
                              placeholder="0"
                              className="h-8 text-xs"
                            />
                          ) : (
                            <Input
                              id={fieldId}
                              type={isEmail ? "email" : "text"}
                              value={currentVal}
                              onChange={(e) =>
                                setDynamicValues((prev) => ({
                                  ...prev,
                                  [v]: e.target.value,
                                  [v.toUpperCase()]: e.target.value,
                                }))
                              }
                              placeholder={
                                isEmail ? "name@example.com" : isCurrency ? "e.g. INR, USD" : label
                              }
                              className="h-8 text-xs"
                            />
                          )}
                        </div>
                      );
                    })}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-border">
                  <Label className="text-xs text-muted-foreground">
                    Special Terms / Conditions (Optional)
                  </Label>
                  <Textarea
                    value={specialTerms}
                    onChange={(e) => setSpecialTerms(e.target.value)}
                    placeholder="Enter any custom clauses, laptop policy, or conditional terms..."
                    rows={2}
                    className="text-xs"
                  />
                </div>
              </div>
            )}

            {/* ────────────────────────── STEP 3: PREVIEW & SEND ────────────────────────── */}
            {step === 3 && (
              <div className="space-y-4">
                {/* Email Subject, Body & Additional Attachments */}
                <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-primary" />
                      Email Details & Additional Documents
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      To: {candidate?.email || dynamicValues.CANDIDATE_EMAIL || "Candidate Email"}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label
                        htmlFor="offer-email-subject"
                        className="text-xs text-muted-foreground"
                      >
                        Email Subject
                      </Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[11px] gap-1 text-primary"
                        disabled={suggestingSubject}
                        onClick={() => void handleSuggestEmailSubject(true)}
                      >
                        {suggestingSubject ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        AI Suggest
                      </Button>
                    </div>
                    <Input
                      id="offer-email-subject"
                      value={emailSubject}
                      onChange={(e) => {
                        setEmailSubject(e.target.value);
                        setEmailSubjectTouched(true);
                      }}
                      placeholder="Enter email subject..."
                      className="h-8 text-xs bg-background"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="offer-email-body" className="text-xs text-muted-foreground">
                        Email Message
                      </Label>
                      {emailBodyTouched && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[11px] text-muted-foreground"
                          onClick={() => {
                            setEmailBody(buildDefaultEmailBody());
                            setEmailBodyTouched(false);
                          }}
                        >
                          Reset to Default
                        </Button>
                      )}
                    </div>
                    <Textarea
                      id="offer-email-body"
                      value={emailBody}
                      onChange={(e) => {
                        setEmailBody(e.target.value);
                        setEmailBodyTouched(true);
                      }}
                      rows={7}
                      className="text-xs bg-background leading-relaxed"
                      placeholder="Write your email message to the candidate..."
                    />
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div className="space-y-0.5">
                        <Label className="text-xs font-medium text-foreground flex items-center gap-1.5">
                          <Paperclip className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          Additional Documents
                        </Label>
                        <p className="text-[11px] text-muted-foreground">
                          Optional · up to 5 files, 5 MB each
                        </p>
                      </div>
                      <div className="shrink-0">
                        <input
                          ref={extraAttachmentInputRef}
                          type="file"
                          multiple
                          className="hidden"
                          onChange={handleExtraAttachmentPick}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-3 text-xs gap-1.5 shrink-0"
                          disabled={extraAttachments.length >= 5}
                          onClick={() => extraAttachmentInputRef.current?.click()}
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Attach Document
                        </Button>
                      </div>
                    </div>

                    {extraAttachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {extraAttachments.map((att, idx) => (
                          <Badge
                            key={`${att.filename}-${att.size}-${att.content_base64.slice(0, 16)}`}
                            variant="secondary"
                            className="text-[11px] py-1 px-2 gap-1.5 font-normal"
                          >
                            <Paperclip className="h-3 w-3 text-muted-foreground" />
                            <span className="max-w-[200px] truncate">{att.filename}</span>
                            <span className="text-muted-foreground">
                              ({Math.max(1, Math.round(att.size / 1024))} KB)
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExtraAttachments((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-muted-foreground hover:text-destructive ml-0.5"
                              aria-label={`Remove ${att.filename}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    Document Preview (Same file sent to candidate)
                  </span>
                  <div className="flex items-center gap-2">
                    <Tabs
                      value={previewTab}
                      onValueChange={(v) => setPreviewTab(v as "pdf" | "letter")}
                    >
                      <TabsList className="h-7 text-xs">
                        <TabsTrigger value="pdf" className="h-6 text-xs px-2.5">
                          PDF View
                        </TabsTrigger>
                        <TabsTrigger value="letter" className="h-6 text-xs px-2.5">
                          Text View
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => void loadPdfPreview()}
                      disabled={loadingPdfPreview}
                    >
                      {loadingPdfPreview ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                      Refresh Preview
                    </Button>
                  </div>
                </div>

                {previewTab === "pdf" && (
                  <div className="min-h-[480px]">
                    {loadingPdfPreview ? (
                      <div className="flex flex-col items-center justify-center h-[480px] rounded-lg border border-border bg-muted/20">
                        <Loader2 className="h-8 w-8 animate-spin text-primary mb-2" />
                        <span className="text-xs text-muted-foreground">
                          Rendering high-fidelity PDF preview via LibreOffice...
                        </span>
                      </div>
                    ) : pdfPreviewError ? (
                      <div className="flex flex-col items-center justify-center h-[480px] p-6 rounded-lg border border-destructive/30 bg-destructive/10 text-center">
                        <AlertCircle className="h-8 w-8 text-destructive mb-2" />
                        <span className="text-sm font-semibold text-destructive">
                          PDF Preview Generation Failed
                        </span>
                        <span className="text-xs text-muted-foreground mt-1 max-w-md">
                          {pdfPreviewError}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void loadPdfPreview()}
                          className="mt-3 text-xs"
                        >
                          Retry Preview
                        </Button>
                      </div>
                    ) : pdfPreviewUrl ? (
                      <iframe
                        src={pdfPreviewUrl}
                        title="Offer Letter PDF Preview"
                        className="w-full h-[520px] rounded-lg border border-border bg-card"
                      />
                    ) : null}
                  </div>
                )}

                {previewTab === "letter" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">
                      Substituted Offer Letter Text
                    </Label>
                    <Textarea
                      readOnly
                      value={finalRenderedText}
                      className="font-mono text-xs bg-muted/10 h-[480px] resize-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="pt-3 border-t border-border flex justify-between items-center sm:justify-between">
            {step === 1 && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onOpenChange(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={!hasSelectedTemplate}
                  onClick={goToStep2}
                  className="gap-1.5 text-xs"
                >
                  {selectedTemplate?.is_finished_letter && sendAsIs
                    ? "Next: Preview & Send"
                    : "Next: Fill Variables"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </>
            )}

            {step === 2 && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setStep(1)}
                  className="gap-1 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Template
                </Button>
                <Button type="button" onClick={goToStep3} className="gap-1.5 text-xs">
                  Next: Preview Offer
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </>
            )}

            {step === 3 && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() =>
                    setStep(
                      (selectedTemplate?.is_finished_letter ||
                        selectedTemplate?.raw_text === "[Finished Letter]") &&
                        sendAsIs
                        ? 1
                        : 2,
                    )
                  }
                  className="gap-1 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {(selectedTemplate?.is_finished_letter ||
                    selectedTemplate?.raw_text === "[Finished Letter]") &&
                  sendAsIs
                    ? "Back to Template"
                    : "Back to Variables"}
                </Button>
                <Button
                  type="button"
                  onClick={handleSendOffer}
                  disabled={sending || isFreeTier}
                  className="gap-1.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground"
                >
                  {sending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {sending ? "Sending..." : "Confirm & Send Offer"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Make Reusable Wizard Modal */}
      {reusableTargetTemplate && (
        <MakeReusableModal
          open={makeReusableOpen}
          onOpenChange={setMakeReusableOpen}
          templateId={reusableTargetTemplate.id}
          templateName={reusableTargetTemplate.name}
          accessToken={accessToken}
          onSuccess={(newTpl) => {
            const fullRecord: OfferTemplateRecord = {
              raw_text: "[Reusable DOCX Template]",
              is_default: false,
              ...newTpl,
            };
            setTemplates((prev) => [fullRecord, ...prev]);
            setSelectedTemplateId(newTpl.id);
            setSendAsIs(false);
            showToast(`Reusable template "${newTpl.name}" created!`);
          }}
        />
      )}
    </>
  );
}
