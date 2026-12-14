-- Enforce account-configured quiet_hours_start, quiet_hours_end, and
-- max_messages_per_candidate_per_day inside public.can_send_now.

create or replace function public.can_send_now(
  p_account_id uuid default null,
  p_candidate_id uuid default null,
  p_stage text default null,
  p_round_instance_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tz text := 'UTC';
  v_quiet_start time := time '21:00';
  v_quiet_end time := time '09:00';
  v_daily_cap int := 3;
  v_now_local_time time;
  v_today_local date;
  v_today_touches int := 0;
  v_val jsonb;
  v_app_status text;
  v_norm_stage text := lower(trim(coalesce(p_stage, '')));
begin
  if p_account_id is not null then
    select
      coalesce(nullif(timezone, ''), 'UTC'),
      coalesce(quiet_hours_start, time '21:00'),
      coalesce(quiet_hours_end, time '09:00'),
      coalesce(max_messages_per_candidate_per_day, 3)
    into v_tz, v_quiet_start, v_quiet_end, v_daily_cap
    from public.accounts
    where id = p_account_id;

    if not found then
      v_tz := 'UTC';
      v_quiet_start := time '21:00';
      v_quiet_end := time '09:00';
      v_daily_cap := 3;
    end if;
  end if;

  if p_round_instance_id is not null then
    select a.status into v_app_status
    from public.round_instances ri
    join public.applications a on a.id = ri.application_id
    where ri.id = p_round_instance_id;

    if v_app_status = 'on_hold' then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'application_on_hold',
        'detail', 'Application is currently on hold.'
      );
    end if;

    if v_app_status = 'rejected'
       and v_norm_stage not in ('result_not_selected', 'candidate_rejected', 'rejected', 'rejection') then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'application_rejected',
        'detail', 'Application has been rejected.'
      );
    end if;
  end if;

  -- If stage and round_instance_id are provided, run dispatch validation
  if p_stage is not null and p_round_instance_id is not null then
    v_val := public.validate_interview_reminder_dispatch(p_round_instance_id, p_stage, now());
    if not coalesce((v_val->>'allowed')::boolean, true) then
      return v_val;
    end if;
  end if;

  -- Enforce account quiet hours in account timezone
  v_now_local_time := (now() at time zone v_tz)::time;
  if v_quiet_start <> v_quiet_end then
    if v_quiet_start > v_quiet_end then
      if v_now_local_time >= v_quiet_start or v_now_local_time < v_quiet_end then
        return jsonb_build_object(
          'allowed', false,
          'reason', 'held_for_window',
          'detail', 'Currently within account quiet hours.'
        );
      end if;
    else
      if v_now_local_time >= v_quiet_start and v_now_local_time < v_quiet_end then
        return jsonb_build_object(
          'allowed', false,
          'reason', 'held_for_window',
          'detail', 'Currently within account quiet hours.'
        );
      end if;
    end if;
  end if;

  -- Enforce daily messages per candidate cap (exempting interview-day & result comms)
  if p_candidate_id is not null
     and v_daily_cap > 0
     and v_norm_stage not in (
       'interview_link_today', 'interview_link_dispatch', 'interview_link', 'interview_day',
       'result_not_selected', 'candidate_rejected', 'result_next_round', 'result_final_offer', 'offer_letter'
     ) then
    v_today_local := (now() at time zone v_tz)::date;
    select count(*) into v_today_touches
    from public.outreach_log ol
    where ol.candidate_id = p_candidate_id
      and ol.delivery_state in ('sent', 'delivered', 'read', 'attempted', 'connected')
      and (ol.sent_at at time zone v_tz)::date = v_today_local
      and lower(coalesce(ol.stage, '')) not in (
        'interview_link_today', 'result_not_selected', 'result_next_round', 'result_final_offer', 'offer_letter'
      );

    if v_today_touches >= v_daily_cap then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'held_for_cap',
        'detail', 'Daily message cap per candidate reached.'
      );
    end if;
  end if;

  return jsonb_build_object(
    'allowed', true,
    'reason', 'window_open'
  );
end;
$$;

grant execute on function public.can_send_now(uuid, uuid, text, uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
