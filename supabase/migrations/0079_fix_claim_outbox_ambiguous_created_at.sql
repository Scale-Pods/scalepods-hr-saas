-- Fix ambiguous column reference "created_at" in claim_workflow_outbox
-- introduced when 0074 joined public.applications (which also has created_at).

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
    left join public.applications a on a.id = w.application_id
    where w.attempt_count < 8
      and ((w.status in ('queued','failed') and w.available_at <= now())
        or (w.status = 'processing' and w.claimed_at < now() - interval '10 minutes'))
      and (a.id is null or (
        a.status <> 'on_hold'
        and (a.status <> 'rejected' or w.event_type = 'candidate_rejected')
      ))
      and (w.event_type <> 'voice_call_ready' or exists (
        select 1 from public.round_instances ri
        join public.campaign_rounds cr on cr.campaign_id=ri.campaign_id and cr.round_number=ri.round_number
        join public.accounts a2 on a2.id=ri.account_id
        where ri.id=w.round_instance_id and ri.status='pending'
          and cr.daily_start_time is not null and cr.daily_end_time is not null
          and (now() at time zone a2.timezone)::time >= cr.daily_start_time
          and (now() at time zone a2.timezone)::time < cr.daily_end_time
      ))
    order by w.available_at, w.created_at
    for update of w skip locked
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
