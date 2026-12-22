"use client";

import type { Tier } from "@scalepods/core";
import { Loader2 } from "lucide-react";
import { WhatsAppDashboard } from "@/components/whatsapp/WhatsAppDashboard";
import { useAccount } from "@/features/account/hooks";
import { useSession } from "@/features/auth/hooks";

export default function WhatsAppPage() {
  const { data: session, isLoading: sessionLoading } = useSession();
  const { data: account, isLoading: accountLoading } = useAccount();

  if (sessionLoading || accountLoading) {
    return (
      <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Loading WhatsApp Dashboard...</span>
      </div>
    );
  }

  return (
    <WhatsAppDashboard
      accessToken={session?.access_token}
      tier={((account?.tier as Tier | undefined) || "free") as Tier}
    />
  );
}
