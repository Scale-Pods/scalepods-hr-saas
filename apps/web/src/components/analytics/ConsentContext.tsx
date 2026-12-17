"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  CONSENT_ALL_VALUE,
  CONSENT_NECESSARY_VALUE,
  HIRE_CONSENT_COOKIE,
  type HireConsentValue,
} from "@/lib/analytics/config";

interface ConsentContextValue {
  consent: HireConsentValue | null;
  ready: boolean;
  bannerOpen: boolean;
  openBanner: () => void;
  closeBanner: () => void;
  saveConsent: (analytics: boolean) => Promise<void>;
  saving: boolean;
}

const ConsentContext = createContext<ConsentContextValue | null>(null);

function readConsentCookie(): HireConsentValue | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const [k, ...rest] = part.trim().split("=");
    if (k === HIRE_CONSENT_COOKIE) {
      const val = decodeURIComponent(rest.join("="));
      if (val === CONSENT_ALL_VALUE || val === CONSENT_NECESSARY_VALUE) {
        return val;
      }
    }
  }
  return null;
}

export function ConsentProvider({ children }: { children: React.ReactNode }) {
  const [consent, setConsent] = useState<HireConsentValue | null>(null);
  const [ready, setReady] = useState(false);
  const [bannerOpen, setBannerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const existing = readConsentCookie();
    setConsent(existing);
    setBannerOpen(!existing);
    setReady(true);
  }, []);

  const openBanner = useCallback(() => {
    setBannerOpen(true);
  }, []);

  const closeBanner = useCallback(() => {
    if (consent) {
      setBannerOpen(false);
    }
  }, [consent]);

  const saveConsent = useCallback(async (analytics: boolean) => {
    setSaving(true);
    try {
      const res = await fetch("/api/hire/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ analytics }),
      });
      if (res.ok) {
        const data = (await res.json()) as { consent?: HireConsentValue };
        const next = data.consent ?? (analytics ? CONSENT_ALL_VALUE : CONSENT_NECESSARY_VALUE);
        setConsent(next);
        setBannerOpen(false);
      }
    } finally {
      setSaving(false);
    }
  }, []);

  return (
    <ConsentContext.Provider
      value={{ consent, ready, bannerOpen, openBanner, closeBanner, saveConsent, saving }}
    >
      {children}
    </ConsentContext.Provider>
  );
}

export function useConsent() {
  const ctx = useContext(ConsentContext);
  if (!ctx) {
    throw new Error("useConsent must be used within ConsentProvider");
  }
  return ctx;
}
