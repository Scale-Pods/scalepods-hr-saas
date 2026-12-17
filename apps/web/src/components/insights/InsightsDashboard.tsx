"use client";

import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  Database,
  Eye,
  Flame,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface ReportKpis {
  visitors: number;
  new_visitors: number;
  signed_in_users: number;
  visits: number;
  pageviews: number;
  clicks: number;
  dead_clicks: number;
  rage_clicks: number;
  avg_visit_ms: number;
  accept_all_share: number;
  consent_total: number;
}

interface ReportData {
  kpis: ReportKpis;
  overview: {
    daily: Array<{ day: string; views: number; visits: number }>;
    sources: Array<{ source: string; count: number }>;
    devices: Array<{ device: string; count: number }>;
  };
  pages: Array<{
    path: string;
    views: number;
    visitors: number;
    clicks: number;
    rage_clicks: number;
    avg_time_ms: number;
    avg_scroll_pct: number;
  }>;
  clicks: Array<{
    click_label: string;
    path: string;
    count: number;
    dead_count: number;
    rage_count: number;
    has_dead: boolean;
  }>;
  flows: {
    transitions: Array<{ from_path: string; to_path: string; count: number }>;
    entries: Array<{ path: string; count: number }>;
    exits: Array<{ path: string; count: number }>;
  };
}

interface UserTimeline {
  person_key: string;
  user_id: string | null;
  account_id: string | null;
  visitor_id: string | null;
  last_seen: string;
  visits: number;
  pageviews: number;
  clicks: number;
  recent_events: Array<{
    created_at: string;
    event_type: string;
    path: string;
    click_label: string | null;
    is_dead_click: boolean;
    device: string;
    visible_ms: number | null;
    max_scroll_pct: number | null;
  }>;
}

interface HeatmapData {
  points: Array<{ x: number; y: number; count: number; is_rage: boolean; is_dead: boolean }>;
  top_elements: Array<{ click_label: string; count: number; dead_count: number }>;
  scroll: {
    avg_page_height: number;
    avg_scroll_pct: number;
    reached_25: number;
    reached_50: number;
    reached_75: number;
    reached_90: number;
    leave_total: number;
  };
  paths: Array<{ path: string; count: number }>;
}

function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return "0s";
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}m ${rem}s`;
}

function toDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function InsightsDashboard() {
  const [startDate, setStartDate] = useState(() =>
    toDateInputValue(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
  );
  const [endDate, setEndDate] = useState(() => toDateInputValue(new Date()));

  const [loading, setLoading] = useState(true);
  const [missingTables, setMissingTables] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ReportData | null>(null);
  const [users, setUsers] = useState<UserTimeline[]>([]);

  // Heatmap state
  const [heatmapPath, setHeatmapPath] = useState<string>("/");
  const [heatmapDevice, setHeatmapDevice] = useState<string>("desktop");
  const [heatmapLoading, setHeatmapLoading] = useState(false);
  const [heatmap, setHeatmap] = useState<HeatmapData | null>(null);
  const [iframeScrollY, setIframeScrollY] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const rangeIso = useMemo(() => {
    const startIso = new Date(`${startDate}T00:00:00.000Z`).toISOString();
    const endIso = new Date(`${endDate}T23:59:59.999Z`).toISOString();
    return { startIso, endIso };
  }, [startDate, endDate]);

  const fetchInsights = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        start: rangeIso.startIso,
        end: rangeIso.endIso,
      });
      const res = await fetch(`/api/hire/insights?${params.toString()}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const data = (await res.json()) as {
        missingTables?: boolean;
        report?: ReportData;
        users?: UserTimeline[];
      };
      if (data.missingTables) {
        setMissingTables(true);
        setReport(null);
        setUsers([]);
        return;
      }
      setMissingTables(false);
      setReport(data.report ?? null);
      setUsers(data.users ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load insights");
    } finally {
      setLoading(false);
    }
  }, [rangeIso]);

  const fetchHeatmap = useCallback(async () => {
    setHeatmapLoading(true);
    try {
      const params = new URLSearchParams({
        start: rangeIso.startIso,
        end: rangeIso.endIso,
        path: heatmapPath,
        device: heatmapDevice,
      });
      const res = await fetch(`/api/hire/insights/heatmap?${params.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as { missingTables?: boolean; heatmap?: HeatmapData };
      if (!data.missingTables && data.heatmap) {
        setHeatmap(data.heatmap);
      }
    } finally {
      setHeatmapLoading(false);
    }
  }, [rangeIso, heatmapPath, heatmapDevice]);

  useEffect(() => {
    void fetchInsights();
  }, [fetchInsights]);

  useEffect(() => {
    if (!missingTables) {
      void fetchHeatmap();
    }
  }, [fetchHeatmap, missingTables]);

  const handleIframeLoad = () => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const win = iframe.contentWindow;
      if (!win) return;
      const syncScroll = () => {
        setIframeScrollY(win.scrollY || win.document.documentElement.scrollTop || 0);
      };
      syncScroll();
      win.addEventListener("scroll", syncScroll, { passive: true });
    } catch {
      // Same-origin only; ignore if unreachable
    }
  };

  const applyPreset = (days: number) => {
    setEndDate(toDateInputValue(new Date()));
    setStartDate(toDateInputValue(new Date(Date.now() - days * 24 * 60 * 60 * 1000)));
  };

  const maxHeatCount = useMemo(() => {
    if (!heatmap?.points?.length) return 1;
    return Math.max(1, ...heatmap.points.map((p) => p.count));
  }, [heatmap]);

  const isEmpty =
    !loading &&
    !missingTables &&
    !error &&
    report &&
    report.kpis.visits === 0 &&
    report.kpis.pageviews === 0 &&
    report.kpis.clicks === 0;

  return (
    <div className="space-y-6" data-no-track="true">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Product Insights</h1>
          <p className="text-sm text-muted-foreground">
            First-party usage analytics for ScalePods Hiring (team activity excluded).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => applyPreset(7)}>
            7d
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => applyPreset(30)}>
            30d
          </Button>
          <Input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Start date"
            className="h-8 w-[140px] text-xs"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="End date"
            className="h-8 w-[140px] text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchInsights();
              void fetchHeatmap();
            }}
            disabled={loading}
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Missing Tables State */}
      {missingTables ? (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Database className="h-4 w-4 text-amber-500" />
              Analytics tables not created yet
            </CardTitle>
            <CardDescription>
              Run the SQL migration file{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
                supabase/migrations/0086_hire_analytics_and_consent.sql
              </code>{" "}
              in your Supabase SQL editor, then click Refresh.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {/* Error State */}
      {error ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-destructive">
              <AlertTriangle className="h-4 w-4" />
              Could not load insights
            </CardTitle>
            <CardDescription>{error}</CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {/* Loading State */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {["k1", "k2", "k3", "k4", "k5", "k6", "k7", "k8"].map((skeletonId) => (
            <Card key={skeletonId}>
              <CardHeader className="pb-2">
                <Skeleton className="h-4 w-24" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-7 w-16" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {/* Empty State */}
      {isEmpty ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <BarChart3 className="mb-3 h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-semibold text-foreground">
              No analytics events in this range
            </p>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Events appear once visitors choose &quot;Accept necessary&quot; or &quot;Accept
              all&quot; in the cookie banner. Internal team activity is excluded.
            </p>
          </CardContent>
        </Card>
      ) : null}

      {/* Loaded Data */}
      {!loading && !missingTables && !error && report && !isEmpty ? (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Visitors
                </CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{report.kpis.visitors}</div>
                <p className="text-xs text-muted-foreground">{report.kpis.new_visitors} new</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Signed-in Users
                </CardTitle>
                <UserCheck className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{report.kpis.signed_in_users}</div>
                <p className="text-xs text-muted-foreground">Identified with consent</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">Visits</CardTitle>
                <Activity className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{report.kpis.visits}</div>
                <p className="text-xs text-muted-foreground">Tab sessions</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Page Views
                </CardTitle>
                <Eye className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{report.kpis.pageviews}</div>
                <p className="text-xs text-muted-foreground">Sanitized routes</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">Clicks</CardTitle>
                <MousePointerClick className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{report.kpis.clicks}</div>
                <p className="text-xs text-muted-foreground">
                  {report.kpis.dead_clicks} dead · {report.kpis.rage_clicks} rage
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Avg Time / Visit
                </CardTitle>
                <Clock className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{formatDuration(report.kpis.avg_visit_ms)}</div>
                <p className="text-xs text-muted-foreground">Visible tab time</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Accepted All
                </CardTitle>
                <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{report.kpis.accept_all_share}%</div>
                <p className="text-xs text-muted-foreground">
                  {report.kpis.consent_total} consent choices
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-1">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Rage Clicks
                </CardTitle>
                <Flame className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{report.kpis.rage_clicks}</div>
                <p className="text-xs text-muted-foreground">3+ clicks in 1s</p>
              </CardContent>
            </Card>
          </div>

          {/* Tabs */}
          <Tabs defaultValue="overview" className="space-y-4">
            <TabsList className="flex flex-wrap h-auto gap-1">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="pages">Pages</TabsTrigger>
              <TabsTrigger value="clicks">Clicks</TabsTrigger>
              <TabsTrigger value="flows">Flows</TabsTrigger>
              <TabsTrigger value="heatmap">Heatmap</TabsTrigger>
              <TabsTrigger value="users">Users</TabsTrigger>
            </TabsList>

            {/* OVERVIEW TAB */}
            <TabsContent value="overview" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Page Views per Day</CardTitle>
                </CardHeader>
                <CardContent className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={report.overview.daily}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <RechartsTooltip />
                      <Area
                        type="monotone"
                        dataKey="views"
                        stroke="#2563eb"
                        fill="#2563eb"
                        fillOpacity={0.18}
                        name="Page views"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Traffic Sources</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Source</TableHead>
                          <TableHead className="text-right">Views</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.overview.sources.map((s) => (
                          <TableRow key={s.source}>
                            <TableCell className="font-medium">{s.source}</TableCell>
                            <TableCell className="text-right">{s.count}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Devices</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Device</TableHead>
                          <TableHead className="text-right">Visits</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.overview.devices.map((d) => (
                          <TableRow key={d.device}>
                            <TableCell className="capitalize font-medium">{d.device}</TableCell>
                            <TableCell className="text-right">{d.count}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            {/* PAGES TAB */}
            <TabsContent value="pages">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Pages</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Path</TableHead>
                        <TableHead className="text-right">Views</TableHead>
                        <TableHead className="text-right">Visitors</TableHead>
                        <TableHead className="text-right">Clicks</TableHead>
                        <TableHead className="text-right">Rage</TableHead>
                        <TableHead className="text-right">Avg Time</TableHead>
                        <TableHead className="text-right">Scroll Depth</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.pages.map((p) => (
                        <TableRow key={p.path}>
                          <TableCell className="font-mono text-xs">{p.path}</TableCell>
                          <TableCell className="text-right">{p.views}</TableCell>
                          <TableCell className="text-right">{p.visitors}</TableCell>
                          <TableCell className="text-right">{p.clicks}</TableCell>
                          <TableCell className="text-right">{p.rage_clicks}</TableCell>
                          <TableCell className="text-right">
                            {formatDuration(p.avg_time_ms)}
                          </TableCell>
                          <TableCell className="text-right">{p.avg_scroll_pct}%</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            {/* CLICKS TAB */}
            <TabsContent value="clicks">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Clicks</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Element</TableHead>
                        <TableHead>Page</TableHead>
                        <TableHead className="text-right">Clicks</TableHead>
                        <TableHead className="text-right">Rage</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.clicks.map((c) => (
                        <TableRow key={`${c.path}-${c.click_label}`}>
                          <TableCell className="font-medium">{c.click_label}</TableCell>
                          <TableCell className="font-mono text-xs">{c.path}</TableCell>
                          <TableCell className="text-right">{c.count}</TableCell>
                          <TableCell className="text-right">{c.rage_count}</TableCell>
                          <TableCell>
                            {c.has_dead ? (
                              <Badge variant="destructive" className="text-[11px]">
                                Does nothing ({c.dead_count})
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-[11px]">
                                Interactive
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>

            {/* FLOWS TAB */}
            <TabsContent value="flows" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Page-to-Page Transitions</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>From</TableHead>
                        <TableHead>To</TableHead>
                        <TableHead className="text-right">Visits</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.flows.transitions.map((t) => (
                        <TableRow key={`${t.from_path}-${t.to_path}`}>
                          <TableCell className="font-mono text-xs">{t.from_path}</TableCell>
                          <TableCell className="font-mono text-xs">{t.to_path}</TableCell>
                          <TableCell className="text-right">{t.count}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Entry Pages</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Path</TableHead>
                          <TableHead className="text-right">Entries</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.flows.entries.map((en) => (
                          <TableRow key={en.path}>
                            <TableCell className="font-mono text-xs">{en.path}</TableCell>
                            <TableCell className="text-right">{en.count}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Exit Pages</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Path</TableHead>
                          <TableHead className="text-right">Exits</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.flows.exits.map((ex) => (
                          <TableRow key={ex.path}>
                            <TableCell className="font-mono text-xs">{ex.path}</TableCell>
                            <TableCell className="text-right">{ex.count}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            {/* HEATMAP TAB */}
            <TabsContent value="heatmap" className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Select value={heatmapPath} onValueChange={setHeatmapPath}>
                  <SelectTrigger className="w-[240px]">
                    <SelectValue placeholder="Select page" />
                  </SelectTrigger>
                  <SelectContent>
                    {(heatmap?.paths?.length ? heatmap.paths : [{ path: "/", count: 0 }]).map(
                      (p) => (
                        <SelectItem key={p.path} value={p.path}>
                          {p.path}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>

                <Select value={heatmapDevice} onValueChange={setHeatmapDevice}>
                  <SelectTrigger className="w-[150px]">
                    <SelectValue placeholder="Device" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="desktop">Desktop</SelectItem>
                    <SelectItem value="tablet">Tablet</SelectItem>
                    <SelectItem value="mobile">Mobile</SelectItem>
                    <SelectItem value="all">All devices</SelectItem>
                  </SelectContent>
                </Select>

                {heatmapLoading ? (
                  <span className="text-xs text-muted-foreground">Loading heatmap...</span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Card className="lg:col-span-2 overflow-hidden">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">
                      Click Density Preview ({heatmapPath})
                    </CardTitle>
                    <CardDescription>
                      Scroll inside the preview to inspect clicks lower down the page.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="relative h-[560px] w-full overflow-hidden rounded-xl border border-border bg-background">
                      <iframe
                        ref={iframeRef}
                        src={heatmapPath.includes(":id") ? "/" : heatmapPath}
                        onLoad={handleIframeLoad}
                        title="Heatmap page preview"
                        className="h-full w-full border-0"
                      />
                      <div className="pointer-events-none absolute inset-0 overflow-hidden">
                        {heatmap?.points.map((pt) => {
                          const intensity = Math.min(1, pt.count / maxHeatCount);
                          const topPx = pt.y - iframeScrollY;
                          if (topPx < -40 || topPx > 600) return null;
                          return (
                            <div
                              key={`${pt.x}-${pt.y}`}
                              style={{
                                left: `${pt.x / 10}%`,
                                top: `${topPx}px`,
                                opacity: 0.35 + intensity * 0.55,
                              }}
                              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full blur-[6px] ${
                                pt.is_rage
                                  ? "h-10 w-10 bg-red-600"
                                  : pt.is_dead
                                    ? "h-8 w-8 bg-amber-500"
                                    : "h-8 w-8 bg-blue-500"
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <div className="space-y-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Scroll Depth</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Average scroll</span>
                        <span className="font-semibold">
                          {heatmap?.scroll?.avg_scroll_pct ?? 0}%
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Avg page height</span>
                        <span className="font-semibold">
                          {heatmap?.scroll?.avg_page_height ?? 0}px
                        </span>
                      </div>
                      {(
                        [
                          ["25%+", heatmap?.scroll?.reached_25 ?? 0],
                          ["50%+", heatmap?.scroll?.reached_50 ?? 0],
                          ["75%+", heatmap?.scroll?.reached_75 ?? 0],
                          ["90%+", heatmap?.scroll?.reached_90 ?? 0],
                        ] as const
                      ).map(([label, val]) => {
                        const total = heatmap?.scroll?.leave_total || 1;
                        const pct = Math.round((val / total) * 100);
                        return (
                          <div key={label} className="space-y-1">
                            <div className="flex justify-between">
                              <span>{label}</span>
                              <span>{pct}%</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-muted">
                              <div
                                className="h-1.5 rounded-full bg-primary"
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Most-Clicked Items</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ul className="space-y-2 text-xs">
                        {(heatmap?.top_elements ?? []).map((el) => (
                          <li
                            key={el.click_label}
                            className="flex items-center justify-between gap-2 border-b border-border/50 pb-1.5 last:border-0"
                          >
                            <span className="truncate font-medium">{el.click_label}</span>
                            <span className="shrink-0 text-muted-foreground">{el.count}</span>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                </div>
              </div>
            </TabsContent>

            {/* USERS TAB */}
            <TabsContent value="users" className="space-y-3">
              {users.map((u) => {
                const isAnon = !u.user_id;
                const displayId = u.user_id
                  ? `User ${u.user_id.slice(0, 8)}`
                  : u.visitor_id
                    ? `Visitor ${u.visitor_id.slice(0, 8)}`
                    : u.person_key;
                return (
                  <Card key={u.person_key}>
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <CardTitle className="text-sm font-semibold">{displayId}</CardTitle>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Badge variant={isAnon ? "outline" : "secondary"}>
                            {isAnon ? "Anonymous" : "Signed in"}
                          </Badge>
                          <span>
                            {u.visits} visits · {u.pageviews} views · {u.clicks} clicks
                          </span>
                          <span>Last seen {new Date(u.last_seen).toLocaleString()}</span>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-1 text-xs">
                        {(u.recent_events ?? []).slice(0, 10).map((ev) => (
                          <div
                            key={`${ev.created_at}-${ev.event_type}-${ev.path}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-2.5 py-1"
                          >
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="text-[10px]">
                                {ev.event_type}
                              </Badge>
                              <span className="font-mono">{ev.path}</span>
                              {ev.click_label ? (
                                <span className="text-muted-foreground">
                                  &quot;{ev.click_label}&quot;
                                </span>
                              ) : null}
                              {ev.is_dead_click ? (
                                <span className="text-amber-600 dark:text-amber-400">(dead)</span>
                              ) : null}
                            </div>
                            <span className="text-muted-foreground">
                              {new Date(ev.created_at).toLocaleTimeString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </TabsContent>
          </Tabs>
        </>
      ) : null}
    </div>
  );
}
