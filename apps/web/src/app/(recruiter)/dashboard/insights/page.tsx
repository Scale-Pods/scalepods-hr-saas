import { redirect } from "next/navigation";
import { InsightsDashboard } from "@/components/insights/InsightsDashboard";
import { isInsightsAdminEmail } from "@/lib/analytics/admin";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/auth?next=/dashboard/insights");
  }

  if (!isInsightsAdminEmail(user.email)) {
    redirect("/dashboard");
  }

  return <InsightsDashboard />;
}
