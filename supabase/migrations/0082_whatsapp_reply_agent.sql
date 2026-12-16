-- Migration 0082: Per-account WhatsApp AI Reply Agent settings (defaults to manual-only / disabled)
-- Stored on public.accounts so it works both for connected WABA tenants and ScalePods fallback users.

alter table public.accounts
  add column if not exists whatsapp_agent_settings jsonb not null default jsonb_build_object(
    'enabled', false,
    'auto_reply_tone', 'professional',
    'share_salary_details', false,
    'custom_instructions', '',
    'escalate_to_human_on_uncertain', true
  );

comment on column public.accounts.whatsapp_agent_settings is
  'Per-account WhatsApp AI Reply Agent configuration. Defaults to enabled=false (manual-only replies).';
