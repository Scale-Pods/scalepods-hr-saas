-- Remove dead SignWell e-sign tables, columns, triggers, and RPC functions

-- 1. Drop triggers and functions that depend on SignWell columns/tables
drop trigger if exists offers_validate_request on public.offers;
drop function if exists public.validate_offer_request();

drop trigger if exists applications_queue_offer_cancellation on public.applications;
drop function if exists public.queue_offer_cancellation_on_application_delete();

drop trigger if exists offers_count_when_sent_to_candidate on public.offers;
drop function if exists public.record_offer_sent_to_candidate();

drop function if exists public.prepare_offer(uuid, uuid, uuid, jsonb);
drop function if exists public.attach_signwell_offer(uuid, text);
drop function if exists public.mark_offer_sent_to_candidate(text, text);

-- 2. Drop SignWell foreign keys and columns from offers and offer_capacity_events
alter table if exists public.offers
  drop constraint if exists offers_template_id_fkey,
  drop column if exists signwell_document_id,
  drop column if exists signwell_signing_url;

alter table if exists public.offer_capacity_events
  drop column if exists signwell_document_id;

-- 3. Drop SignWell-specific tables
drop table if exists public.signwell_cancellation_queue;
drop table if exists public.company_signwell_templates;
