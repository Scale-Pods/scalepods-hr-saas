-- Remove SMS channel support from tier_limits and outreach_log

alter table if exists public.tier_limits
  drop column if exists sms;

alter table if exists public.outreach_log
  drop constraint if exists outreach_log_channel_check;

alter table if exists public.outreach_log
  add constraint outreach_log_channel_check check
    (channel in ('email', 'whatsapp', 'voice_call', 'both'));
