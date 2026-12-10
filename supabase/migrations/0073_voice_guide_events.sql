-- 0073_voice_guide_events.sql
-- Voice (DialNexa) guided setup analytics events, funnel view, and workspace settings.

create table if not exists public.voice_guide_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.accounts(id) on delete cascade,
  step_id text not null,
  event text not null check (
    event in (
      'step_viewed',
      'step_completed',
      'step_skipped',
      'paused',
      'resumed',
      'skipped',
      'done',
      'restarted'
    )
  ),
  created_at timestamptz not null default now()
);

create index if not exists idx_voice_guide_events_workspace_step
  on public.voice_guide_events(workspace_id, step_id, event);

create index if not exists idx_voice_guide_events_user_step
  on public.voice_guide_events(user_id, step_id);

alter table public.voice_guide_events enable row level security;

drop policy if exists "voice_guide_events_select_own" on public.voice_guide_events;
create policy "voice_guide_events_select_own"
  on public.voice_guide_events for select
  using (user_id = auth.uid());

grant select on public.voice_guide_events to authenticated;

create or replace view public.voice_guide_funnel as
select
  step_id,
  count(distinct user_id) filter (where event = 'step_viewed')::bigint as distinct_viewed,
  count(distinct user_id) filter (where event = 'step_completed')::bigint as distinct_completed
from public.voice_guide_events
group by step_id;

-- Persisted workspace settings (keyed by account_id + setting_key, e.g. 'voice.setup')
create table if not exists public.workspace_settings (
  account_id uuid not null references public.accounts(id) on delete cascade,
  setting_key text not null,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (account_id, setting_key)
);

alter table public.workspace_settings enable row level security;

drop policy if exists "workspace_settings_select_own" on public.workspace_settings;
create policy "workspace_settings_select_own"
  on public.workspace_settings for select
  using (account_id = auth.uid());

drop policy if exists "workspace_settings_upsert_own" on public.workspace_settings;
create policy "workspace_settings_upsert_own"
  on public.workspace_settings for insert
  with check (account_id = auth.uid());

drop policy if exists "workspace_settings_update_own" on public.workspace_settings;
create policy "workspace_settings_update_own"
  on public.workspace_settings for update
  using (account_id = auth.uid())
  with check (account_id = auth.uid());

grant select, insert, update on public.workspace_settings to authenticated;

notify pgrst, 'reload schema';
