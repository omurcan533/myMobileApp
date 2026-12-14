-- Building instructions are a shared briefing, just like question and minigame instructions.
alter table public.game_ready drop constraint game_ready_stage_key_check;
alter table public.game_ready add constraint game_ready_stage_key_check
  check (stage_key ~ '^(round|minigame|building):[0-9a-f-]{36}$');

-- Older installed clients cannot acknowledge this new briefing.
alter table public.players add column supports_building_briefing boolean not null default false;

create function public.enable_building_briefing(p_room uuid)
returns void language sql security definer set search_path = '' as $$
  update public.players set supports_building_briefing = true
   where room_id = p_room and user_id = auth.uid() and not coalesce(is_bot, false)
     and not supports_building_briefing;
$$;
revoke all on function public.enable_building_briefing(uuid) from public, anon;
grant execute on function public.enable_building_briefing(uuid) to authenticated;

create function public.prepare_building_clock()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.phase = 'building' and old.phase <> 'building' and not exists (
    select 1 from public.players player where player.room_id = new.id and player.team_side is not null
      and not coalesce(player.is_bot, false) and not player.supports_building_briefing
  ) then
    new.phase_ends_at := null;
  elsif old.phase = 'building' and old.phase_ends_at is null and (
    new.phase = 'voting' or new.building_ready_a or new.building_ready_b
  ) then
    raise exception 'too_early';
  end if;
  return new;
end;
$$;
revoke all on function public.prepare_building_clock() from public, anon, authenticated;
create trigger prepare_building_clock before update of phase, building_ready_a, building_ready_b
  on public.rooms for each row execute function public.prepare_building_clock();

CREATE OR REPLACE FUNCTION public.set_game_ready(p_room uuid, p_stage_key text, p_ready boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  room public.rooms;
  participant public.players;
  stage_id uuid;
  expected_key text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_ready is null then raise exception 'invalid_ready_state'; end if;
  select * into room from public.rooms where id = p_room for update;
  if not found or room.closed_at is not null then raise exception 'room_not_found'; end if;
  select * into participant from public.players
    where room_id = room.id and user_id = auth.uid() and team_side is not null
      and not coalesce(is_bot, false);
  if not found then raise exception 'not_in_game'; end if;
  if room.paused then raise exception 'game_paused'; end if;

  if room.phase = 'question' then
    select id into stage_id from public.room_rounds
      where room_id = room.id and status = 'open' and opens_at is null
      order by idx limit 1;
    expected_key := 'round:' || stage_id::text;
  elsif room.phase = 'minigame' then
    select id into stage_id from public.room_minigames
      where room_id = room.id and status = 'live' and public.room_minigames.starts_at is null
      order by created_at desc, id desc limit 1;
    expected_key := 'minigame:' || stage_id::text;
  elsif room.phase = 'building' and room.phase_ends_at is null then
    expected_key := 'building:' || room.id::text;
  end if;

  if expected_key is null or p_stage_key is distinct from expected_key then
    raise exception 'readiness_closed';
  end if;
  insert into public.game_ready(room_id, player_id, stage_key, ready)
    values (room.id, participant.id, expected_key, p_ready)
    on conflict (room_id, stage_key, player_id) do update
      set ready = excluded.ready, updated_at = clock_timestamp();
end;
$function$
;
CREATE OR REPLACE FUNCTION public.confirm_briefing(p_room uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  room public.rooms;
  question public.room_rounds;
  game public.room_minigames;
  v_stage_key text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  duration_seconds integer;
  variant integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into room from public.rooms where id = p_room for update;
  if not found or room.closed_at is not null then raise exception 'room_not_found'; end if;
  if not exists (
    select 1 from public.players where room_id = room.id and user_id = auth.uid() and is_host
  ) then raise exception 'not_host'; end if;
  if room.paused then raise exception 'game_paused'; end if;

  if room.phase = 'question' then
    select * into question from public.room_rounds
      where room_id = room.id and status = 'open' and opens_at is null
      order by idx limit 1 for update;
    if not found then return; end if;
    v_stage_key := 'round:' || question.id::text;
  elsif room.phase = 'minigame' then
    select * into game from public.room_minigames
      where room_id = room.id and status = 'live' and public.room_minigames.starts_at is null
      order by created_at desc, id desc limit 1 for update;
    if not found then return; end if;
    v_stage_key := 'minigame:' || game.id::text;
  elsif room.phase = 'building' and room.phase_ends_at is null then
    v_stage_key := 'building:' || room.id::text;
  else
    return;
  end if;

  -- Confirming and changing readiness take the same room lock. Only currently
  -- seated human teammates are required, so departed players cannot block a start.
  if not exists (
    select 1 from public.players where room_id = room.id and team_side is not null
      and not coalesce(is_bot, false)
  ) or exists (
    select 1 from public.players participant
    where participant.room_id = room.id and participant.team_side is not null
      and not coalesce(participant.is_bot, false)
      and not exists (
        select 1 from public.game_ready readiness
        where readiness.room_id = room.id and readiness.stage_key = v_stage_key
          and readiness.player_id = participant.id and readiness.ready
      )
  ) then raise exception 'players_not_ready'; end if;

  if room.phase = 'building' then
    update public.rooms set phase_started_at = clock_timestamp(),
      phase_ends_at = clock_timestamp() + interval '90 seconds' where id = room.id;
    return;
  end if;

  v_starts_at := clock_timestamp() + interval '3 seconds';
  if room.phase = 'question' then
    duration_seconds := public.tier_seconds(question.tier);
    v_ends_at := v_starts_at + make_interval(secs => duration_seconds);
    update public.room_rounds set opens_at = v_starts_at, closes_at = v_ends_at where id = question.id;
  else
    if game.kind = 'pong' then duration_seconds := 300;
    elsif game.kind = 'tug_of_war' then duration_seconds := coalesce(nullif(game.target_num, 0), 60);
    elsif game.kind = 'survivor_memory' then
      -- starts_at is the first permitted tile choice. The client shows the
      -- shared 3-second countdown, then the existing 9-second memory preview.
      v_starts_at := v_starts_at + interval '9 seconds';
      duration_seconds := 100;
    elsif game.kind = 'memory' then duration_seconds := 32;
    elsif game.kind = 'line_connect' then duration_seconds := 30;
    elsif game.kind = 'song_complete' then duration_seconds := 65;
    elsif game.kind = 'math_guess' then duration_seconds := 26;
    elsif game.kind = 'social_guess' then duration_seconds := 35;
    else
      select coalesce(sum(ascii(character)), 0) % 3 into variant
        from regexp_split_to_table(game.id::text, '') character;
      duration_seconds := case when variant = 0 then 30 else 32 end;
    end if;
    v_ends_at := v_starts_at + make_interval(secs => duration_seconds);
    update public.room_minigames set starts_at = v_starts_at where id = game.id;
  end if;
  update public.rooms set phase_started_at = clock_timestamp(), phase_ends_at = v_ends_at where id = room.id;
end;
$function$
;
