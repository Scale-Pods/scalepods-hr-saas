-- Implement grant_platform_fault_retake RPC with 24-hour retake window enforcement

create or replace function public.grant_platform_fault_retake(
  p_round_instance_id uuid,
  p_fault_reason text default 'platform_fault'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.round_instances%rowtype;
  v_session public.interview_sessions%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  select * into v_round
  from public.round_instances
  where id = p_round_instance_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'round_instance_not_found');
  end if;

  select * into v_session
  from public.interview_sessions
  where round_instance_id = p_round_instance_id
  order by created_at desc
  limit 1;

  -- Enforce 24-hour retake window from session/round creation
  if coalesce(v_session.created_at, v_round.created_at) < now() - interval '24 hours' then
    return jsonb_build_object('ok', false, 'reason', 'retake_window_expired_24h');
  end if;

  update public.round_instances
  set
    fault_reason = coalesce(nullif(btrim(p_fault_reason), ''), 'platform_fault'),
    status = 'pending'
  where id = p_round_instance_id;

  return jsonb_build_object(
    'ok', true,
    'round_instance_id', p_round_instance_id,
    'fault_reason', coalesce(nullif(btrim(p_fault_reason), ''), 'platform_fault')
  );
end;
$$;

revoke all on function public.grant_platform_fault_retake(uuid, text) from public, anon, authenticated;
grant execute on function public.grant_platform_fault_retake(uuid, text) to service_role;
