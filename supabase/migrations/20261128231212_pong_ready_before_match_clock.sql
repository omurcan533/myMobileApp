-- Dedicated Pong has a connection stage before its shared countdown. A service
-- cold start must not consume match time. Legacy database-only Pong is unchanged.
alter table public.room_minigames
  add column pong_bootstrap_pending boolean not null default false;

create function app_safety.request_pong_start(p_room uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  room public.rooms%rowtype;
  match public.room_minigames%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into room from public.rooms where id=p_room for update;
  if not found or room.closed_at is not null then raise exception 'room_not_found'; end if;
  if not exists(select 1 from public.players where room_id=room.id and user_id=auth.uid() and is_host) then
    raise exception 'not_host';
  end if;
  if room.paused then raise exception 'game_paused'; end if;
  if room.phase<>'minigame' then raise exception 'not_in_game'; end if;
  select * into match from public.room_minigames
    where room_id=room.id and status='live' order by created_at desc,id desc limit 1 for update;
  if not found or match.kind<>'pong' then raise exception 'not_in_game'; end if;
  if match.starts_at is not null then return; end if;

  -- Reuse the existing host and all-human-readiness checks under the room lock.
  perform public.confirm_briefing(p_room);
  update public.room_minigames set pong_bootstrap_pending=true where id=match.id;
  update public.rooms set phase_ends_at=null where id=room.id;
end
$$;
create function public.request_pong_start(p_room uuid)
returns void language sql security invoker set search_path = '' as $$
  select app_safety.request_pong_start(p_room)
$$;
revoke all on function app_safety.request_pong_start(uuid),public.request_pong_start(uuid) from public,anon,authenticated;
grant execute on function app_safety.request_pong_start(uuid),public.request_pong_start(uuid) to authenticated;

create or replace function public.pong_server_sync(p_match uuid,p_owner uuid,p_state jsonb default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  room public.rooms%rowtype;
  match public.room_minigames%rowtype;
  checked_at timestamptz;
begin
  if p_owner is null then raise exception 'invalid_owner'; end if;
  select * into room from public.rooms where id=(
    select room_id from public.room_minigames where id=p_match
  ) for update;
  select * into match from public.room_minigames where id=p_match for update;
  checked_at:=clock_timestamp();
  if not found or match.kind<>'pong' or room.phase<>'minigame' or room.closed_at is not null
    or match.starts_at is null or match.pong_state is null
    or (room.phase_ends_at is null and not match.pong_bootstrap_pending) then
    return jsonb_build_object('status','unavailable');
  end if;
  if match.status<>'live' then
    return jsonb_build_object('status','done','state',match.pong_state);
  end if;
  if p_state is null then
    if match.pong_server_until>checked_at and match.pong_server_owner is distinct from p_owner then
      return jsonb_build_object('status','busy');
    end if;
  elsif match.pong_server_owner is distinct from p_owner or match.pong_server_until is null or match.pong_server_until<=checked_at then
    return jsonb_build_object('status','lost');
  elsif not room.paused then
    match.pong_state:=match.pong_state||(p_state-array['a1','a2','b1','b2','modeA','modeB','modeVotes']);
  end if;

  if match.pong_bootstrap_pending then
    -- Only the first engine claim commits the real start. Retries, checkpoints
    -- and reconnects cannot restart the timer or reset the game.
    if p_state is not null or room.paused then return jsonb_build_object('status','waiting'); end if;
    match.starts_at:=checked_at+interval '3 seconds';
    room.phase_ends_at:=match.starts_at+interval '300 seconds';
    update public.room_minigames set starts_at=match.starts_at,pong_bootstrap_pending=false where id=p_match;
    update public.rooms set phase_started_at=checked_at,phase_ends_at=room.phase_ends_at where id=room.id;
  end if;

  update public.room_minigames set pong_server_owner=p_owner,pong_server_until=checked_at+interval '6 seconds',pong_state=match.pong_state where id=p_match;
  if not room.paused and (checked_at>=room.phase_ends_at
    or greatest((match.pong_state->>'scoreA')::int,(match.pong_state->>'scoreB')::int)>=5) then
    update public.room_minigames set pong_server_owner=null,pong_server_until=null where id=p_match;
    perform public._resolve_minigame(p_match);
    return jsonb_build_object('status','done','state',match.pong_state);
  end if;
  return jsonb_build_object('status','live','state',match.pong_state,'paused',room.paused,
    'startsAt',match.starts_at,'endsAt',room.phase_ends_at,'serverTime',checked_at);
end
$$;
revoke all on function public.pong_server_sync(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.pong_server_sync(uuid,uuid,jsonb) to service_role;

-- Older clients must not simulate or finalize a round waiting for its engine.
do $migration$
declare definition text; marker text;
begin
  definition:=pg_get_functiondef('public.pong_tick(uuid)'::regprocedure);
  marker:='if m.pong_server_until > clock_timestamp() then return s; end if;';
  if position(marker in definition)=0 then raise exception 'unexpected pong_tick'; end if;
  execute replace(definition,marker,'if m.pong_bootstrap_pending or m.pong_server_until > clock_timestamp() then return s; end if;');
  definition:=pg_get_functiondef('public._resolve_minigame(uuid)'::regprocedure);
  marker:='if v_mg.kind = ''pong'' and v_mg.pong_server_until > clock_timestamp() then return; end if;';
  if position(marker in definition)=0 then raise exception 'unexpected _resolve_minigame'; end if;
  execute replace(definition,marker,'if v_mg.kind = ''pong'' and (v_mg.pong_bootstrap_pending or v_mg.pong_server_until > clock_timestamp()) then return; end if;');
end
$migration$;
