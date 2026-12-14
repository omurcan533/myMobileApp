-- Serialize answers by round and keep legacy clients on the same scoring path.
CREATE OR REPLACE FUNCTION public.submit_answer(p_round uuid, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_round room_rounds; v_room rooms; v_me players;
  v_body text := btrim(p_body); v_ok boolean; v_locked timestamptz;
begin
  -- Match room advancement's room-before-round lock order.
  select * into v_room from rooms
   where id = (select room_id from room_rounds where id = p_round) for update;
  select * into v_round from room_rounds where id = p_round for update;
  if not found then raise exception 'round_not_found'; end if;
  select * into v_me from players where room_id = v_round.room_id and user_id = auth.uid();
  if not found or v_me.team_side is null then raise exception 'not_in_game'; end if;

  if v_room.closed_at is not null or v_room.phase <> 'question' then raise exception 'round_closed'; end if;
  if v_room.paused then raise exception 'game_paused'; end if;
  if v_round.status <> 'open' or v_round.opens_at is null or v_round.closes_at is null
     or clock_timestamp() >= v_round.closes_at then raise exception 'round_closed'; end if;
  if clock_timestamp() < v_round.opens_at then raise exception 'too_early'; end if;
  if v_me.locked_until is not null and v_me.locked_until > now() then raise exception 'locked'; end if;
  if v_body is null or char_length(v_body) not between 1 and 80 then raise exception 'invalid_answer'; end if;

  if v_round.kind in ('anagram', 'riddle') then
    v_ok := _is_correct(v_round.question_id, v_body);
    if v_ok then
      if not _resolve_round(p_round, v_me.team_side, 'question') then
        raise exception 'round_closed';   -- rakip bir an önce çözdü
      end if;
    else
      v_locked := clock_timestamp() + interval '3 seconds';
      update players set locked_until = v_locked where id = v_me.id;
    end if;
    insert into round_answers (round_id, room_id, player_id, side, body, is_final, is_correct)
    values (p_round, v_round.room_id, v_me.id, v_me.team_side, v_body, true, v_ok);
    return jsonb_build_object('correct', v_ok, 'locked_until', v_locked);
  end if;

  -- Social polls retain team suggestions.
  insert into round_answers (round_id, room_id, player_id, side, body, is_final)
  values (p_round, v_round.room_id, v_me.id, v_me.team_side, v_body, false);
  return jsonb_build_object('suggested', true);
end $function$
;
CREATE OR REPLACE FUNCTION public.submit_final(p_round uuid, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_round room_rounds; v_room rooms; v_me players;
  v_body text := btrim(p_body); v_done boolean;
begin
  select * into v_round from room_rounds where id = p_round;
  if not found then raise exception 'round_not_found'; end if;

  select * into v_me from players where room_id = v_round.room_id and user_id = auth.uid();
  if not found or v_me.team_side is null then raise exception 'not_in_game'; end if;

  -- Older clients submitting a puzzle through this RPC use the same scoring path.
  if v_round.kind <> 'social' then return public.submit_answer(p_round, p_body); end if;

  select * into v_room from rooms where id = v_round.room_id;
  if v_room.paused then raise exception 'game_paused'; end if;
  if v_round.status <> 'open' or now() >= v_round.closes_at then raise exception 'round_closed'; end if;
  if char_length(v_body) not between 1 and 80 then raise exception 'invalid_answer'; end if;

  v_done := _resolve_round(p_round, v_me.team_side, 'question');
  if not v_done then raise exception 'round_closed'; end if;

  insert into round_answers (round_id, room_id, player_id, side, body, is_final, is_correct)
  values (p_round, v_round.room_id, v_me.id, v_me.team_side, v_body, true, true);

  return jsonb_build_object('correct', true);
end $function$
;

alter table public.rooms
  add column anagram_count smallint check (anagram_count in (3, 5, 7)),
  add column riddle_count smallint check (riddle_count in (3, 5, 7));

-- Keep existing callers and match setup behavior. Only explicit counts override mode defaults.
do $migration$
declare
  definition text := pg_get_functiondef('public.start_game(uuid)'::regprocedure);
  old_plan constant text := $old$    select * from (values
      ('base'::question_tier, case v_room.mode::text when 'quick' then 4 when 'standard' then 6 when 'custom' then 6 else 8 end),
      ('body'::question_tier, case v_room.mode::text when 'quick' then 2 when 'standard' then 5 when 'custom' then 5 else 7 end),
      ('roof'::question_tier, case v_room.mode::text when 'quick' then 2 when 'standard' then 3 when 'custom' then 3 else 5 end)
    ) as t(tier, cnt)$old$;
  new_plan constant text := $new$    select * from (values
      ('base'::question_tier, coalesce(v_room.anagram_count, case v_room.mode::text when 'quick' then 4 when 'standard' then 6 when 'custom' then 6 else 8 end)),
      ('body'::question_tier, coalesce((v_room.riddle_count + 1) / 2, case v_room.mode::text when 'quick' then 2 when 'standard' then 5 when 'custom' then 5 else 7 end)),
      ('roof'::question_tier, coalesce(v_room.riddle_count / 2, case v_room.mode::text when 'quick' then 2 when 'standard' then 3 when 'custom' then 3 else 5 end))
    ) as t(tier, cnt)$new$;
  tier_filter constant text := 'and qq.tier = v_plan.tier';
begin
  if position(old_plan in definition) = 0 or position(tier_filter in definition) = 0 then
    raise exception 'Unexpected start_game definition';
  end if;
  definition := replace(definition, old_plan, new_plan);
  definition := replace(definition, tier_filter, $filter$and qq.tier = v_plan.tier
           and not exists (
             select 1 from room_rounds prior
               join questions used on used.id = prior.question_id
              where prior.room_id = p_room and used.kind = qq.kind
                and public.norm_answer(used.answer) = public.norm_answer(qq.answer)
           )
           and qq.id = (
             select candidate.id from questions candidate
              where candidate.active and candidate.language = qq.language
                and candidate.kind = qq.kind and candidate.tier = qq.tier
                and public.norm_answer(candidate.answer) = public.norm_answer(qq.answer)
              order by candidate.id limit 1
           )$filter$);
  execute definition;
end;
$migration$;

create function public.start_game_with_puzzle_counts(p_room uuid, p_anagram smallint, p_riddle smallint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_anagram is null or p_riddle is null or p_anagram not in (3, 5, 7) or p_riddle not in (3, 5, 7) then
    raise exception 'invalid_question_count';
  end if;
  update public.rooms set anagram_count = p_anagram, riddle_count = p_riddle
   where id = p_room and host_user_id = auth.uid() and phase = 'team_reveal' and closed_at is null;
  if not found then raise exception 'not_host'; end if;
  perform public.start_game(p_room);
end;
$$;
revoke all on function public.start_game_with_puzzle_counts(uuid, smallint, smallint) from public, anon;
grant execute on function public.start_game_with_puzzle_counts(uuid, smallint, smallint) to authenticated;

-- Approve and advance the exact Tug result in one transaction.
create function public.continue_tug_result(p_minigame uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  game public.room_minigames%rowtype;
  room public.rooms%rowtype;
  result jsonb;
begin
  select * into game from public.room_minigames where id = p_minigame;
  if not found or game.kind <> 'tug_of_war' then raise exception 'round_not_finished'; end if;

  select * into room from public.rooms where id = game.room_id for update;
  if room.host_user_id is distinct from auth.uid() then raise exception 'not_host'; end if;

  select * into game from public.room_minigames
   where room_id = room.id order by created_at desc limit 1 for update;
  if room.closed_at is not null or room.phase <> 'minigame' or game.id is distinct from p_minigame
     or game.status <> 'done' or room.paused or game.resolved_at is null
     or game.resolved_at > now() - interval '6 seconds' then
    return jsonb_build_object('phase', room.phase, 'advanced', false);
  end if;

  update public.room_minigames set rematch_approved_at = now() where id = game.id;
  result := public.advance_game_host(room.id);
  if not coalesce((result->>'advanced')::boolean, false) then
    raise exception 'round_not_finished';
  end if;
  return result;
end;
$$;
revoke all on function public.continue_tug_result(uuid) from public, anon;
grant execute on function public.continue_tug_result(uuid) to authenticated;
