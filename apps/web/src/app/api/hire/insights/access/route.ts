import { NextResponse } from "next/server";
import { isInsightsAdminEmail } from "@/lib/analytics/admin";
import { supabaseServer } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await supabaseServer();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return NextResponse.json({ allowed: isInsightsAdminEmail(user?.email) });
  } catch {
    return NextResponse.json({ allowed: false });
  }
}
