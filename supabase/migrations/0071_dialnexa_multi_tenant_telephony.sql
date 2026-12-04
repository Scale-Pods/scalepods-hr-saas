-- 0071_dialnexa_multi_tenant_telephony.sql
-- Multi-tenant DialNexa telephony:
-- 1. dialnexa_credentials: AES-256-GCM encrypted API keys (locked to service_role only)
-- 2. telephony_connections: UI-safe status & masked key hint (RLS-scoped to account owner)
-- 3. phone_numbers: Workspace existing, Plivo purchased, and BYO SIP numbers per account
-- 4. campaigns: dedicated dialnexa_agent_id, dialnexa_agent_version, and phone_number_id

-- =========================================================================
-- 1. LOCKED-DOWN ENCRYPTED CREDENTIALS (service_role ONLY)
-- =========================================================================
create table if not exists public.dialnexa_credentials (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  api_key_ciphertext text not null,
  api_key_iv text not null,
  api_key_tag text not null,
  encryption_version integer not null default 1 check (encryption_version = 1),
  updated_at timestamptz not null default now()
);

alter table public.dialnexa_credentials enable row level security;
revoke all on public.dialnexa_credentials from public, anon, authenticated;

-- =========================================================================
-- 2. UI-SAFE TELEPHONY CONNECTIONS (RLS-scoped to account owner)
-- =========================================================================
create table if not exists public.telephony_connections (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  dialnexa_org_id text,
  key_hint text,
  kyc_confirmed boolean not null default false,
  status text not null default 'disconnected' check (status in ('connected', 'disconnected', 'error')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.telephony_connections enable row level security;

drop policy if exists "telephony_connections_select_own" on public.telephony_connections;
create policy "telephony_connections_select_own"
  on public.telephony_connections for select
  using (account_id = auth.uid());

grant select on public.telephony_connections to authenticated;

-- =========================================================================
-- 3. PHONE NUMBERS PER ACCOUNT (RLS-scoped to account owner)
-- =========================================================================
create table if not exists public.phone_numbers (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  dialnexa_phone_number_id text unique not null,
  phone_number text not null,
  country_iso text not null default '91',
  source_type text not null check (source_type in ('workspace_existing', 'purchased_plivo', 'sip_trunk')),
  provider text,
  monthly_cost_cents integer,
  status text not null default 'active' check (status in ('pending', 'active', 'released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_phone_numbers_account_id on public.phone_numbers(account_id);

alter table public.phone_numbers enable row level security;

drop policy if exists "phone_numbers_select_own" on public.phone_numbers;
create policy "phone_numbers_select_own"
  on public.phone_numbers for select
  using (account_id = auth.uid());

grant select on public.phone_numbers to authenticated;

-- =========================================================================
-- 4. PER-CAMPAIGN DEDICATED AGENT & NUMBER LINKING
-- =========================================================================
alter table public.campaigns
  add column if not exists dialnexa_agent_id text,
  add column if not exists dialnexa_agent_version integer,
  add column if not exists phone_number_id uuid references public.phone_numbers(id) on delete set null;

create index if not exists idx_campaigns_dialnexa_agent_id on public.campaigns(dialnexa_agent_id);

notify pgrst, 'reload schema';
