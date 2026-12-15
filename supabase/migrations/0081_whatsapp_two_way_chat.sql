-- Migration 0081: Two-way WhatsApp chat support on outreach_log
-- Adds direction ('outbound' | 'inbound'), message_type, reply_to_wamid,
-- 'received' delivery_state, and indexes for fast thread & 24h window lookups.

alter table public.outreach_log
  add column if not exists direction text not null default 'outbound',
  add column if not exists message_type text not null default 'text',
  add column if not exists reply_to_wamid text;

alter table public.outreach_log
  drop constraint if exists outreach_log_direction_check;

alter table public.outreach_log
  add constraint outreach_log_direction_check
    check (direction in ('outbound', 'inbound'));

alter table public.outreach_log
  drop constraint if exists outreach_log_delivery_state_check;

alter table public.outreach_log
  add constraint outreach_log_delivery_state_check check
    (delivery_state in (
      'queued',
      'sent',
      'accepted',
      'delivered',
      'read',
      'received',
      'failed',
      'bounced',
      'suppressed',
      'held_for_window',
      'held_for_cap',
      'attempted',
      'connected'
    ));

create index if not exists outreach_log_whatsapp_thread_idx
  on public.outreach_log (account_id, candidate_id, channel, direction, sent_at desc);
