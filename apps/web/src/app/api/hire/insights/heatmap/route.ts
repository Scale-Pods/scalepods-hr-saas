import { NextResponse } from "next/server";
import {
  getAnalyticsServiceClient,
  getExcludedAdminUserIds,
  isInsightsAdminEmail,
} from "@/lib/analytics/admin";
import { sanitizePath } from "@/lib/analytics/path-sanitizer";
import { supabaseServer } from "@/lib/supabase/server";

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = error.message || "";
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    msg.includes("does not exist") ||
    msg.includes("Could not find the function")
  );
}

export async function GET(req: Request) {
  try {
    const supabase = await supabaseServer();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!isInsightsAdminEmail(user.email)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const service = getAnalyticsServiceClient();
    if (!service) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY is not configured" },
        { status: 500 },
      );
    }

    const url = new URL(req.url);
    const now = new Date();
    const defaultStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const startParam = url.searchParams.get("start");
    const endParam = url.searchParams.get("end");
    const rawPath = url.searchParams.get("path") || "/";
    const rawDevice = url.searchParams.get("device") || "desktop";

    const start =
      startParam && !Number.isNaN(Date.parse(startParam)) ? startParam : defaultStart.toISOString();
    const end = endParam && !Number.isNaN(Date.parse(endParam)) ? endParam : now.toISOString();
    const path = sanitizePath(rawPath);
    const device = ["desktop", "tablet", "mobile", "all"].includes(rawDevice)
      ? rawDevice
      : "desktop";

    const excludedUserIds = await getExcludedAdminUserIds(service);

    const { data, error } = await service.rpc("hire_insights_heatmap", {
      p_start: start,
      p_end: end,
      p_path: path,
      p_device: device,
      p_excluded_user_ids: excludedUserIds,
    });

    if (isMissingRelationError(error)) {
      return NextResponse.json({ missingTables: true });
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      missingTables: false,
      heatmap: data,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load heatmap" },
      { status: 500 },
    );
  }
}
