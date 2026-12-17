-- Migration 0084: Default NULL/empty account timezone to 'Asia/Kolkata'
-- in handle_new_user, validate_interview_reminder_dispatch, and can_send_now
-- so backend quiet hours and reminder date checks match the Settings UI default.

-- 1. Update handle_new_user so new signups without an explicit timezone default to Asia/Kolkata
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.accounts (id, billing_anchor_date, name, company_name, email, timezone)
  values (
    new.id,
    current_date,
    coalesce(
      new.raw_user_meta_data->>'name',
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'user_name'
    ),
    new.raw_user_meta_data->>'company_name',
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'timezone', ''), 'Asia/Kolkata')
  )
  on conflict (id) do update set
    name = coalesce(accounts.name, excluded.name),
    company_name = coalesce(accounts.company_name, excluded.company_name),
    email = coalesce(excluded.email, accounts.email),
    timezone = coalesce(nullif(accounts.timezone, ''), excluded.timezone);
  return new;
end;
$$;

-- 2. Update validate_interview_reminder_dispatch to default NULL/empty timezone to Asia/Kolkata
create or replace function public.validate_interview_reminder_dispatch(
  p_round_instance_id uuid,
  p_stage text,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ri public.round_instances%rowtype;
  v_tz text := 'Asia/Kolkata';
  v_now_local_date date;
  v_sched_local_date date;
  v_now_dow int;
  v_norm_stage text;
begin
  select * into v_ri from public.round_instances where id = p_round_instance_id;
  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'round_instance_not_found');
  end if;

  if v_ri.scheduled_at is null then
    return jsonb_build_object('allowed', false, 'reason', 'interview_not_scheduled');
  end if;

  select coalesce(nullif(timezone, ''), 'Asia/Kolkata') into v_tz
  from public.accounts
  where id = v_ri.account_id;
  if v_tz is null or v_tz = '' then v_tz := 'Asia/Kolkata'; end if;

  v_now_local_date   := (p_now at time zone v_tz)::date;
  v_sched_local_date := (v_ri.scheduled_at at time zone v_tz)::date;
  v_now_dow          := extract(dow from (p_now at time zone v_tz));

  v_norm_stage := lower(trim(p_stage));

  -- Guard interview-day stage ("Your Interview Is Today")
  if v_norm_stage in ('interview_day', 'interview_link_today', 'interview_link_dispatch', 'interview_link') then
    -- Cannot send on weekends since interviews do not take place on weekends
    if v_now_dow in (0, 6) then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'weekend_interview_day_blocked',
        'detail', 'Interviews are not scheduled on weekends. Interview day notification suppressed.'
      );
    end if;

    -- Must match the exact calendar date in local timezone
    if v_now_local_date <> v_sched_local_date then
      if v_sched_local_date = v_now_local_date + 1 then
        return jsonb_build_object(
          'allowed', false,
          'reason', 'interview_is_tomorrow',
          'suggested_stage', 'pre_interview_24h',
          'detail', 'Interview is tomorrow, not today. Use pre_interview_reminder.'
        );
      else
        return jsonb_build_object(
          'allowed', false,
          'reason', 'date_mismatch',
          'detail', 'Current local date does not match scheduled interview date.'
        );
      end if;
    end if;

    return jsonb_build_object('allowed', true, 'reason', 'calendar_date_matches_today');
  end if;

  -- Guard pre-interview reminder ("Interview Tomorrow: 24h before")
  if v_norm_stage in ('pre_interview_reminder', 'pre_interview_24h', 'pre_interview') then
    if v_sched_local_date <= v_now_local_date then
      return jsonb_build_object(
        'allowed', false,
        'reason', 'interview_already_today_or_past',
        'detail', 'Pre-interview 24h reminder is only valid prior to interview day.'
      );
    end if;
    return jsonb_build_object('allowed', true, 'reason', 'pre_interview_window_valid');
  end if;

  return jsonb_build_object('allowed', true, 'reason', 'stage_not_time_critical');
end;
$$;

grant execute on function public.validate_interview_reminder_dispatch(uuid, text, timestamptz) to anon, authenticated, service_role;

-- 3. Update can_send_now to default NULL/empty timezone to Asia/Kolkata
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
  v_tz text := 'Asia/Kolkata';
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
      coalesce(nullif(timezone, ''), 'Asia/Kolkata'),
      coalesce(quiet_hours_start, time '21:00'),
      coalesce(quiet_hours_end, time '09:00'),
      coalesce(max_messages_per_candidate_per_day, 3)
    into v_tz, v_quiet_start, v_quiet_end, v_daily_cap
    from public.accounts
    where id = p_account_id;

    if not found then
      v_tz := 'Asia/Kolkata';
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
