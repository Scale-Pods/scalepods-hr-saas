-- Cap stale 'processing' outbox lease recovery at attempt_count < 8
-- so stuck rows cannot loop indefinitely every 10 minutes.

create or replace function public.claim_workflow_outbox(p_batch_size integer default 25)
returns setof public.workflow_outbox
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  return query
  with picked as (
    select w.id from public.workflow_outbox w
    where w.attempt_count < 8
      and ((w.status in ('queued','failed') and w.available_at <= now())
        or (w.status = 'processing' and w.claimed_at < now() - interval '10 minutes'))
      and (w.event_type <> 'voice_call_ready' or exists (
        select 1 from public.round_instances ri
        join public.campaign_rounds cr on cr.campaign_id=ri.campaign_id and cr.round_number=ri.round_number
        join public.accounts a on a.id=ri.account_id
        where ri.id=w.round_instance_id and ri.status='pending'
          and cr.daily_start_time is not null and cr.daily_end_time is not null
          and (now() at time zone a.timezone)::time >= cr.daily_start_time
          and (now() at time zone a.timezone)::time < cr.daily_end_time
      ))
    order by available_at, created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_batch_size,25),100))
  ), claimed as (
    update public.workflow_outbox w
    set status='processing', claimed_at=now(), lease_token=gen_random_uuid(),
        attempt_count=attempt_count+1
    from picked where w.id=picked.id
    returning w.*
  ) select * from claimed;
end;
$$;

-- Unstick any existing rows that already exceeded 8 attempts in 'processing'.
update public.workflow_outbox
set status = 'failed',
    last_error = coalesce(last_error, 'stale_processing_attempt_limit_reached'),
    claimed_at = null,
    lease_token = null
where status = 'processing'
  and attempt_count >= 8;
