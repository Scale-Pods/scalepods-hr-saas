-- ScalePods Hiring SaaS (hire) — First-Party Analytics, Consent Log & Insights RPCs
-- Isolation: host-only on scalepods.tech, prefixed with `hire_`, RLS enabled with no public policies.

-- ============================================================================
-- 1. TABLES
-- ============================================================================

create table if not exists public.hire_analytics_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  consent_mode text not null check (consent_mode in ('necessary', 'all')),
  event_type text not null check (event_type in ('pageview', 'click', 'rage', 'leave')),
  path text not null,
  visit_id uuid not null,
  visitor_id uuid null,
  session_id uuid null,
  user_id uuid null,
  account_id uuid null,
  referrer_host text null,
  device text not null check (device in ('desktop', 'tablet', 'mobile')),
  x integer null check (x >= 0 and x <= 1000),
  y integer null check (y >= 0),
  page_height integer null check (page_height >= 0),
  click_label text null,
  is_dead_click boolean not null default false,
  visible_ms integer null check (visible_ms >= 0),
  max_scroll_pct integer null check (max_scroll_pct >= 0 and max_scroll_pct <= 100),
  -- Enforce privacy invariant at the database level too:
  -- under "necessary" mode, visitor_id, session_id, user_id, and account_id must all be NULL.
  constraint hire_events_necessary_privacy_chk check (
    consent_mode = 'all'
    or (visitor_id is null and session_id is null and user_id is null and account_id is null)
  )
);

create index if not exists hire_analytics_events_created_idx
  on public.hire_analytics_events (created_at desc);

create index if not exists hire_analytics_events_path_device_idx
  on public.hire_analytics_events (path, device, created_at desc);

create index if not exists hire_analytics_events_visit_idx
  on public.hire_analytics_events (visit_id, created_at asc);

create index if not exists hire_analytics_events_visitor_idx
  on public.hire_analytics_events (visitor_id, created_at desc)
  where visitor_id is not null;

create index if not exists hire_analytics_events_user_idx
  on public.hire_analytics_events (user_id, created_at desc)
  where user_id is not null;

create table if not exists public.hire_consent_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  analytics boolean not null,
  visitor_id uuid null,
  user_id uuid null,
  constraint hire_consent_log_privacy_chk check (
    analytics = true or (visitor_id is null and user_id is null)
  )
);

create index if not exists hire_consent_log_created_idx
  on public.hire_consent_log (created_at desc);

-- ============================================================================
-- 2. ROW LEVEL SECURITY (server/service_role only — zero client policies)
-- ============================================================================

alter table public.hire_analytics_events enable row level security;
alter table public.hire_consent_log enable row level security;

revoke all on table public.hire_analytics_events from public, anon, authenticated;
revoke all on table public.hire_consent_log from public, anon, authenticated;
grant all on table public.hire_analytics_events to service_role;
grant all on table public.hire_consent_log to service_role;

-- ============================================================================
-- 3. RETENTION CLEANUP (180 days)
-- ============================================================================

create or replace function public.hire_purge_old_analytics(p_retention_days integer default 180)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.hire_analytics_events
  where created_at < now() - make_interval(days => greatest(1, p_retention_days));
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.hire_purge_old_analytics(integer) from public, anon, authenticated;
grant execute on function public.hire_purge_old_analytics(integer) to service_role;

-- ============================================================================
-- 4. INSIGHTS REPORT AGGREGATION (server-side)
-- ============================================================================

create or replace function public.hire_insights_report(
  p_start timestamptz,
  p_end timestamptz,
  p_excluded_user_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kpis jsonb;
  v_overview jsonb;
  v_pages jsonb;
  v_clicks jsonb;
  v_flows jsonb;
begin
  -- KPIs
  with filtered as (
    select *
    from public.hire_analytics_events e
    where e.created_at >= p_start
      and e.created_at <= p_end
      and (e.user_id is null or not (e.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  ),
  first_seen_visitors as (
    select
      e.visitor_id,
      min(e.created_at) as first_seen
    from public.hire_analytics_events e
    where e.visitor_id is not null
    group by e.visitor_id
  ),
  visit_durations as (
    select
      visit_id,
      sum(coalesce(visible_ms, 0)) as total_ms
    from filtered
    where event_type = 'leave'
    group by visit_id
  ),
  consent_stats as (
    select
      count(*) as total_choices,
      count(*) filter (where analytics = true) as accepted_all
    from public.hire_consent_log c
    where c.created_at >= p_start
      and c.created_at <= p_end
      and (c.user_id is null or not (c.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  )
  select jsonb_build_object(
    'visitors', (select count(distinct coalesce(visitor_id, visit_id)) from filtered),
    'new_visitors', (
      select count(distinct f.visitor_id)
      from filtered f
      join first_seen_visitors fsv on fsv.visitor_id = f.visitor_id
      where fsv.first_seen >= p_start and fsv.first_seen <= p_end
    ),
    'signed_in_users', (select count(distinct user_id) from filtered where user_id is not null),
    'visits', (select count(distinct visit_id) from filtered),
    'pageviews', (select count(*) from filtered where event_type = 'pageview'),
    'clicks', (select count(*) from filtered where event_type in ('click', 'rage')),
    'dead_clicks', (select count(*) from filtered where event_type in ('click', 'rage') and is_dead_click = true),
    'rage_clicks', (select count(*) from filtered where event_type = 'rage'),
    'avg_visit_ms', coalesce((select round(avg(total_ms))::bigint from visit_durations where total_ms > 0), 0),
    'accept_all_share', (
      select case
        when total_choices > 0 then round((accepted_all::numeric / total_choices::numeric) * 100, 1)
        else 0
      end
      from consent_stats
    ),
    'consent_total', (select total_choices from consent_stats)
  ) into v_kpis;

  -- Overview: daily pageviews, traffic sources, devices
  with filtered as (
    select *
    from public.hire_analytics_events e
    where e.created_at >= p_start
      and e.created_at <= p_end
      and (e.user_id is null or not (e.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  ),
  daily as (
    select
      to_char(date_trunc('day', created_at at time zone 'UTC'), 'YYYY-MM-DD') as day,
      count(*) filter (where event_type = 'pageview') as views,
      count(distinct visit_id) as visits
    from filtered
    group by 1
    order by 1 asc
  ),
  sources as (
    select
      coalesce(nullif(trim(referrer_host), ''), 'Direct') as source,
      count(*) as count
    from filtered
    where event_type = 'pageview'
    group by 1
    order by count desc
    limit 12
  ),
  devices as (
    select
      device,
      count(distinct visit_id) as count
    from filtered
    group by 1
    order by count desc
  )
  select jsonb_build_object(
    'daily', coalesce((select jsonb_agg(to_jsonb(d)) from daily d), '[]'::jsonb),
    'sources', coalesce((select jsonb_agg(to_jsonb(s)) from sources s), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(to_jsonb(dv)) from devices dv), '[]'::jsonb)
  ) into v_overview;

  -- Pages breakdown
  with filtered as (
    select *
    from public.hire_analytics_events e
    where e.created_at >= p_start
      and e.created_at <= p_end
      and (e.user_id is null or not (e.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  ),
  page_agg as (
    select
      path,
      count(*) filter (where event_type = 'pageview') as views,
      count(distinct coalesce(visitor_id, visit_id)) as visitors,
      count(*) filter (where event_type in ('click', 'rage')) as clicks,
      count(*) filter (where event_type = 'rage') as rage_clicks,
      coalesce(round(avg(visible_ms) filter (where event_type = 'leave' and visible_ms > 0))::bigint, 0) as avg_time_ms,
      coalesce(round(avg(max_scroll_pct) filter (where event_type = 'leave'))::integer, 0) as avg_scroll_pct
    from filtered
    group by path
    order by views desc, clicks desc
    limit 50
  )
  select coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb)
  from page_agg p
  into v_pages;

  -- Clicks breakdown
  with filtered as (
    select *
    from public.hire_analytics_events e
    where e.created_at >= p_start
      and e.created_at <= p_end
      and e.event_type in ('click', 'rage')
      and (e.user_id is null or not (e.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  ),
  click_agg as (
    select
      coalesce(nullif(trim(click_label), ''), '(unlabeled)') as click_label,
      path,
      count(*) as count,
      count(*) filter (where is_dead_click = true) as dead_count,
      count(*) filter (where event_type = 'rage') as rage_count,
      bool_or(is_dead_click) as has_dead
    from filtered
    group by 1, 2
    order by count desc
    limit 100
  )
  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb)
  from click_agg c
  into v_clicks;

  -- Flows: page-to-page transitions, entry pages, exit pages
  with pv as (
    select
      visit_id,
      path,
      created_at,
      lead(path) over (partition by visit_id order by created_at asc) as next_path,
      row_number() over (partition by visit_id order by created_at asc) as rn_asc,
      row_number() over (partition by visit_id order by created_at desc) as rn_desc
    from public.hire_analytics_events e
    where e.created_at >= p_start
      and e.created_at <= p_end
      and e.event_type = 'pageview'
      and (e.user_id is null or not (e.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  ),
  transitions as (
    select
      path as from_path,
      next_path as to_path,
      count(*) as count
    from pv
    where next_path is not null and next_path <> path
    group by 1, 2
    order by count desc
    limit 25
  ),
  entries as (
    select path, count(*) as count
    from pv
    where rn_asc = 1
    group by 1
    order by count desc
    limit 15
  ),
  exits as (
    select path, count(*) as count
    from pv
    where rn_desc = 1
    group by 1
    order by count desc
    limit 15
  )
  select jsonb_build_object(
    'transitions', coalesce((select jsonb_agg(to_jsonb(t)) from transitions t), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(to_jsonb(en)) from entries en), '[]'::jsonb),
    'exits', coalesce((select jsonb_agg(to_jsonb(ex)) from exits ex), '[]'::jsonb)
  ) into v_flows;

  return jsonb_build_object(
    'kpis', v_kpis,
    'overview', v_overview,
    'pages', v_pages,
    'clicks', v_clicks,
    'flows', v_flows
  );
end;
$$;

revoke all on function public.hire_insights_report(timestamptz, timestamptz, uuid[]) from public, anon, authenticated;
grant execute on function public.hire_insights_report(timestamptz, timestamptz, uuid[]) to service_role;

-- ============================================================================
-- 5. HEATMAP AGGREGATION (server-side)
-- ============================================================================

create or replace function public.hire_insights_heatmap(
  p_start timestamptz,
  p_end timestamptz,
  p_path text,
  p_device text,
  p_excluded_user_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points jsonb;
  v_top_elements jsonb;
  v_scroll jsonb;
  v_paths jsonb;
begin
  with filtered as (
    select *
    from public.hire_analytics_events e
    where e.created_at >= p_start
      and e.created_at <= p_end
      and (e.user_id is null or not (e.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  ),
  path_list as (
    select path, count(*) as count
    from filtered
    group by path
    order by count desc
    limit 40
  )
  select coalesce(jsonb_agg(to_jsonb(pl)), '[]'::jsonb)
  from path_list pl
  into v_paths;

  with target as (
    select *
    from public.hire_analytics_events e
    where e.created_at >= p_start
      and e.created_at <= p_end
      and e.path = p_path
      and (p_device = 'all' or e.device = p_device)
      and (e.user_id is null or not (e.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  ),
  pts as (
    select
      round(x / 10.0) * 10 as x,
      round(y / 16.0) * 16 as y,
      count(*) as count,
      bool_or(event_type = 'rage') as is_rage,
      bool_or(is_dead_click) as is_dead
    from target
    where event_type in ('click', 'rage')
      and x is not null
      and y is not null
    group by 1, 2
    order by count desc
    limit 400
  ),
  top_els as (
    select
      coalesce(nullif(trim(click_label), ''), '(unlabeled)') as click_label,
      count(*) as count,
      count(*) filter (where is_dead_click = true) as dead_count
    from target
    where event_type in ('click', 'rage')
    group by 1
    order by count desc
    limit 15
  ),
  scroll_stats as (
    select
      coalesce(round(avg(page_height) filter (where page_height > 0))::integer, 1200) as avg_page_height,
      coalesce(round(avg(max_scroll_pct) filter (where event_type = 'leave'))::integer, 0) as avg_scroll_pct,
      count(*) filter (where event_type = 'leave' and max_scroll_pct >= 25) as reached_25,
      count(*) filter (where event_type = 'leave' and max_scroll_pct >= 50) as reached_50,
      count(*) filter (where event_type = 'leave' and max_scroll_pct >= 75) as reached_75,
      count(*) filter (where event_type = 'leave' and max_scroll_pct >= 90) as reached_90,
      count(*) filter (where event_type = 'leave') as leave_total
    from target
  )
  select
    coalesce((select jsonb_agg(to_jsonb(p)) from pts p), '[]'::jsonb),
    coalesce((select jsonb_agg(to_jsonb(te)) from top_els te), '[]'::jsonb),
    (select to_jsonb(ss) from scroll_stats ss)
  into v_points, v_top_elements, v_scroll;

  return jsonb_build_object(
    'points', v_points,
    'top_elements', v_top_elements,
    'scroll', v_scroll,
    'paths', v_paths
  );
end;
$$;

revoke all on function public.hire_insights_heatmap(timestamptz, timestamptz, text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.hire_insights_heatmap(timestamptz, timestamptz, text, text, uuid[]) to service_role;

-- ============================================================================
-- 6. USERS TIMELINE (server-side)
-- ============================================================================

create or replace function public.hire_insights_users(
  p_start timestamptz,
  p_end timestamptz,
  p_excluded_user_ids uuid[] default '{}',
  p_limit integer default 60
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_users jsonb;
begin
  with filtered as (
    select
      e.*,
      coalesce(e.user_id::text, e.visitor_id::text, 'anon:' || left(e.visit_id::text, 8)) as person_key
    from public.hire_analytics_events e
    where e.created_at >= p_start
      and e.created_at <= p_end
      and (e.user_id is null or not (e.user_id = any(coalesce(p_excluded_user_ids, '{}'))))
  ),
  grouped as (
    select
      person_key,
      max(user_id::text) as user_id,
      max(account_id::text) as account_id,
      max(visitor_id::text) as visitor_id,
      max(created_at) as last_seen,
      count(distinct visit_id) as visits,
      count(*) filter (where event_type = 'pageview') as pageviews,
      count(*) filter (where event_type in ('click', 'rage')) as clicks
    from filtered
    group by person_key
    order by last_seen desc
    limit greatest(1, least(p_limit, 200))
  ),
  enriched as (
    select
      g.*,
      (
        select coalesce(jsonb_agg(ev_row), '[]'::jsonb)
        from (
          select
            f.created_at,
            f.event_type,
            f.path,
            f.click_label,
            f.is_dead_click,
            f.device,
            f.visible_ms,
            f.max_scroll_pct
          from filtered f
          where f.person_key = g.person_key
          order by f.created_at desc
          limit 25
        ) ev_row
      ) as recent_events
    from grouped g
  )
  select coalesce(jsonb_agg(to_jsonb(e) order by e.last_seen desc), '[]'::jsonb)
  from enriched e
  into v_users;

  return v_users;
end;
$$;

revoke all on function public.hire_insights_users(timestamptz, timestamptz, uuid[], integer) from public, anon, authenticated;
grant execute on function public.hire_insights_users(timestamptz, timestamptz, uuid[], integer) to service_role;
