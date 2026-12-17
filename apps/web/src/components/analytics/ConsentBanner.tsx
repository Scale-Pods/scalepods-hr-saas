"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { CONSENT_NECESSARY_VALUE } from "@/lib/analytics/config";
import { useConsent } from "./ConsentContext";

export function ConsentBanner() {
  const { ready, bannerOpen, consent, saveConsent, saving } = useConsent();
  const [managing, setManaging] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);

  useEffect(() => {
    if (bannerOpen) {
      setManaging(false);
      setAnalyticsEnabled(consent !== CONSENT_NECESSARY_VALUE);
    }
  }, [bannerOpen, consent]);

  if (!ready || !bannerOpen) return null;

  return (
    <aside
      data-no-track="true"
      aria-label="Cookie consent"
      className="fixed bottom-4 left-4 right-4 z-[70] sm:right-auto sm:w-[400px] rounded-2xl border border-border bg-card/95 backdrop-blur-md p-4 text-card-foreground shadow-xl"
    >
      <p className="text-xs leading-relaxed text-muted-foreground">
        Necessary cookies keep you signed in, and we count page visits and clicks without
        identifying you. &apos;Accept all&apos; also lets us recognise your browser and link
        activity to your account.{" "}
        <Link
          href="/cookies"
          className="font-medium text-primary underline underline-offset-2 hover:opacity-80"
        >
          Cookie policy
        </Link>
      </p>

      {managing ? (
        <div className="mt-3 space-y-2.5 rounded-xl border border-border bg-muted/40 p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-foreground">Necessary</p>
              <p className="text-[11px] text-muted-foreground">
                Keeps you signed in and counts anonymous visits.
              </p>
            </div>
            <Switch checked disabled aria-label="Necessary cookies" />
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-2.5">
            <div>
              <p className="text-xs font-semibold text-foreground">Analytics</p>
              <p className="text-[11px] text-muted-foreground">
                Recognises your browser and links activity to your account.
              </p>
            </div>
            <Switch
              checked={analyticsEnabled}
              onCheckedChange={setAnalyticsEnabled}
              aria-label="Analytics cookies"
            />
          </div>
        </div>
      ) : null}

      <div className="mt-3.5 grid grid-cols-3 gap-2">
        {managing ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => void saveConsent(analyticsEnabled)}
            className="h-8 px-2 text-xs font-medium"
          >
            Save choices
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => setManaging(true)}
            className="h-8 px-2 text-xs font-medium"
          >
            Manage cookies
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={() => void saveConsent(false)}
          className="h-8 px-2 text-xs font-medium"
        >
          Accept necessary
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={() => void saveConsent(true)}
          className="h-8 px-2 text-xs font-medium"
        >
          Accept all
        </Button>
      </div>
    </aside>
  );
}
