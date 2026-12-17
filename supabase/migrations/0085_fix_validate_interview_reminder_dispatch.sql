-- Fix validate_interview_reminder_dispatch so non-scheduled stages
-- (e.g. interview_invite, booking_reminder_day1, assignment_issued, ai_interview_invite)
-- are not blocked by `v_ri.scheduled_at is null` before stage filtering.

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
  v_norm_stage := lower(trim(coalesce(p_stage, '')));

  -- Only time-critical scheduled-interview reminders require scheduled_at
  if v_norm_stage not in (
    'interview_day', 'interview_link_today', 'interview_link_dispatch', 'interview_link',
    'pre_interview_reminder', 'pre_interview_24h', 'pre_interview'
  ) then
    return jsonb_build_object('allowed', true, 'reason', 'stage_not_time_critical');
  end if;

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

notify pgrst, 'reload schema';
