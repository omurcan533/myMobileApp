-- Equal distances are a draw; social voting has no competitive score.
alter table public.room_minigames add column pong_orientation text not null default 'classic'
  check(pong_orientation in ('classic','rotated'));

CREATE OR REPLACE FUNCTION public._resolve_minigame(p_mg uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_mg room_minigames;
  v_a numeric;
  v_b numeric;
  v_top uuid;
  v_win team_side;
  v_piece uuid;
  v_math_answer integer;
begin
  select * into v_mg from room_minigames where id = p_mg for update;
  if not found or v_mg.status <> 'live' then return; end if;
  if v_mg.kind = 'pong' and v_mg.pong_server_until > clock_timestamp() then return; end if;

  if v_mg.kind='line_connect' then
    -- Everyone gets a chance. Resolve at 30 seconds or once every human has a valid finish.
    if v_mg.starts_at is null or v_mg.starts_at>now() then return; end if;
    if exists(select 1 from rooms where id=v_mg.room_id and (closed_at is not null or paused or phase_ends_at is null)) then return; end if;
    if exists(select 1 from rooms where id=v_mg.room_id and now()<phase_ends_at) and (
      not exists(select 1 from players where room_id=v_mg.room_id and team_side is not null and not is_bot)
      or exists(select 1 from players p where p.room_id=v_mg.room_id and p.team_side is not null and not p.is_bot
        and not exists(select 1 from minigame_entries e where e.minigame_id=p_mg and e.player_id=p.id and e.reaction_ms is not null))
    ) then return; end if;
  end if;

  if v_mg.kind = 'pong' then
    v_a := coalesce((v_mg.pong_state->>'scoreA')::numeric,0);
    v_b := coalesce((v_mg.pong_state->>'scoreB')::numeric,0);
    v_win := case when v_a>v_b then 'A'::team_side when v_b>v_a then 'B'::team_side else null end;
  elsif v_mg.kind = 'tug_of_war' then
    select coalesce(sum(s.force_total) filter(where p.team_side='A'),0),coalesce(sum(s.force_total) filter(where p.team_side='B'),0) into v_a,v_b from public.minigame_tug_scores s join public.players p on p.id=s.player_id where s.minigame_id=p_mg;
    v_win := case when v_a>v_b then 'A'::team_side when v_b>v_a then 'B'::team_side else null end;
  elsif v_mg.kind = 'survivor_memory' then
    if v_mg.starts_at is null or now()<v_mg.starts_at then return; end if;
    if exists(select 1 from rooms where id=v_mg.room_id and (paused or closed_at is not null)) then return; end if;
    if exists(select 1 from rooms where id=v_mg.room_id and now()<phase_ends_at)
      and (coalesce((v_mg.survivor_state->'A'->>'row')::int,0)<7
        or coalesce((v_mg.survivor_state->'B'->>'row')::int,0)<7) then return; end if;
    v_a := (v_mg.survivor_state->'A'->>'finished_ms')::numeric;
    v_b := (v_mg.survivor_state->'B'->>'finished_ms')::numeric;
    v_win := case when v_a is not null and (v_b is null or v_a<v_b) then 'A'::team_side
      when v_b is not null and (v_a is null or v_b<v_a) then 'B'::team_side else null end;
  elsif v_mg.kind = 'song_complete' then
    v_win := null;
  elsif v_mg.kind = 'line_connect' then
    -- Persist the exact winning individual as well as the team.
    select p.team_side,e.player_id into v_win,v_top
    from minigame_entries e join players p on p.id=e.player_id
    where e.minigame_id=p_mg and p.room_id=v_mg.room_id and p.team_side is not null and e.reaction_ms is not null
    order by e.reaction_ms,e.created_at,e.id limit 1;
  elsif v_mg.kind in ('reflex','memory') then
    select avg(coalesce(e.reaction_ms, 30000)) filter (where p.team_side = 'A'),
           avg(coalesce(e.reaction_ms, 30000)) filter (where p.team_side = 'B')
      into v_a, v_b
      from players p
      left join minigame_entries e on e.player_id = p.id and e.minigame_id = p_mg
     where p.room_id = v_mg.room_id;
    v_win := case when v_a < v_b then 'A'::team_side when v_b < v_a then 'B'::team_side else null end;

  elsif v_mg.kind = 'math_guess' then
    select answer into v_math_answer from private_minigame_answers where minigame_id=p_mg;
    select min(abs(e.guess_num::bigint - v_math_answer)) filter (where p.team_side = 'A'),
           min(abs(e.guess_num::bigint - v_math_answer)) filter (where p.team_side = 'B')
      into v_a, v_b
      from players p
      left join minigame_entries e on e.player_id = p.id and e.minigame_id = p_mg
     where p.room_id = v_mg.room_id;

    v_win := case
      when v_a is not null and (v_b is null or v_a < v_b) then 'A'::team_side
      when v_b is not null and (v_a is null or v_b < v_a) then 'B'::team_side
      when v_a = v_b then null
      else null
    end;

  else
    v_win := null;
  end if;

  if v_win is not null then
    select id into v_piece from pieces order by random() limit 1;
    insert into team_pieces (room_id, side, piece_id, source) values (v_mg.room_id, v_win, v_piece, 'minigame');
    update room_teams set score = score + 2 where room_id = v_mg.room_id and side = v_win;
  end if;

  if v_mg.kind='line_connect' then
    update room_minigames set line_connect_state=coalesce(line_connect_state,'{}'::jsonb)||jsonb_build_object('winner_player_id',v_top) where id=p_mg;
  end if;
  update room_minigames set status = 'done', winner_side = v_win, resolved_at = now(), target_num = case when kind='math_guess' then v_math_answer else target_num end where id = p_mg;
end $function$;


CREATE OR REPLACE FUNCTION public.survivor_choose(p_minigame uuid, p_col integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m public.room_minigames; r public.rooms; p public.players; s public.survivor_secrets;
 v_side text; progress jsonb; current_row integer; correct_col integer; outcome text;
 reveal jsonb;
begin
 if auth.uid() is null then raise exception 'not_authenticated'; end if;
 select * into m from public.room_minigames where id=p_minigame;
 if not found then raise exception 'minigame_not_found'; end if;
 select * into r from public.rooms where id=m.room_id for update;
 select * into m from public.room_minigames where id=p_minigame for update;
 if not found or m.kind<>'survivor_memory' or m.status<>'live' or m.starts_at is null then raise exception 'game_not_live'; end if;
 select * into r from public.rooms where id=m.room_id;
 if r.paused or r.phase<>'minigame' or now()<m.starts_at or r.phase_ends_at is null or now()>=r.phase_ends_at then raise exception 'game_not_live'; end if;
 select * into p from public.players where room_id=m.room_id and user_id=auth.uid() and is_captain and team_side is not null;
 if not found then raise exception 'not_captain'; end if;
 if p_col is null or p_col<0 or p_col>4 then raise exception 'invalid_tile'; end if;
 v_side:=p.team_side::text;
 progress:=coalesce(m.survivor_state->v_side,'{"row":0}'::jsonb);
 current_row:=coalesce((progress->>'row')::int,0);
 if current_row>=7 then raise exception 'run_finished'; end if;
 select * into s from public.survivor_secrets where minigame_id=p_minigame;
 if not found then raise exception 'missing_survivor_board'; end if;
 correct_col:=s.greens[current_row+1];
 if correct_col is null then raise exception 'invalid_survivor_path'; end if;
 outcome:=case when p_col=correct_col then 'green' when current_row=s.white_row and p_col=s.white_col then 'white' else 'red' end;
 reveal:=jsonb_build_object('row',current_row,'greenCol',case when outcome='green' then correct_col else -1 end,'whiteCol',case when current_row=s.white_row then s.white_col else -1 end,'selectedCol',p_col,'outcome',outcome);
 if outcome='green' then
   current_row:=current_row+1;
 elsif outcome='white' then
   current_row:=greatest(0,current_row-1);
 else
   current_row:=0;
 end if;
 progress:=jsonb_build_object('row',current_row,'retry',false,'failed',false,'lastCol',p_col,'lastOutcome',outcome,'reveal',reveal,'attempt',coalesce((progress->>'attempt')::int,0)+1);
 update public.room_minigames set survivor_state=jsonb_set(coalesce(survivor_state,'{}'::jsonb),array[v_side],progress) where id=p_minigame;
 if current_row=7 then
   progress:=progress||jsonb_build_object('finished_ms',greatest(0,round(extract(epoch from (now()-m.starts_at))*1000)
     -coalesce((m.survivor_state->>'paused_ms')::numeric,0)),'finished_at',now());
   update public.room_minigames set survivor_state=jsonb_set(survivor_state,array[v_side],progress) where id=p_minigame;
   perform public._resolve_minigame(p_minigame);
 end if;
 return progress;
end $function$;


create or replace function public._init_captain_duel(p_room uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ids uuid[]; side public.team_side; captains jsonb:='{}'; active_ids uuid[]; active_side text:='done'; duel jsonb;
begin
 update public.players set is_captain=false,is_architect=false where room_id=p_room;
 foreach side in array array['A'::public.team_side,'B'::public.team_side] loop
  select array_agg(id order by joined_at,id) into ids from public.players where room_id=p_room and team_side=side;
  if cardinality(ids)=1 then
   update public.players set is_captain=true,is_architect=true where id=ids[1];
   captains:=captains||jsonb_build_object(side::text,ids[1]);
  elsif cardinality(ids)>1 and active_side='done' then active_side:=side::text;active_ids:=ids;
  end if;
 end loop;
 duel:=jsonb_build_object('started',false,'active_side',active_side,'round',1,
   'tied_player_ids',coalesce(to_jsonb(active_ids),'[]'::jsonb),'turn_player_id',active_ids[1],
   'current_roll',null,'rolls','[]'::jsonb,'captains',captains);
 update public.rooms set captain_duel=duel where id=p_room;
 return duel;
end;
$$;
revoke all on function public._init_captain_duel(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.roll_captain_dice(p_room uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me players%rowtype;
  v_room rooms%rowtype;
  v_duel jsonb;
  v_turn_pid uuid;
  v_active_side team_side;
  v_round int;
  v_d1 int;
  v_d2 int;
  v_total int;
  v_roll_obj jsonb;
  v_tied_pids uuid[];
  v_remaining uuid[];
  v_max_total int;
  v_top_pids uuid[];
  v_winner uuid;
  v_pids_b uuid[];
begin
  select * into v_me from players where room_id = p_room and user_id = auth.uid();
  if not found then raise exception 'not_authenticated'; end if;

  select * into v_room from rooms where id = p_room for update;
  if not found then raise exception 'room_not_found'; end if;
  if v_room.phase <> 'team_reveal' then raise exception 'game_in_progress'; end if;

  v_duel := v_room.captain_duel;
  if v_duel is null or (v_duel->>'active_side') = 'done' then
    raise exception 'duel_finished';
  end if;

  v_turn_pid := (v_duel->>'turn_player_id')::uuid;
  if v_turn_pid is null then
    raise exception 'duel_finished';
  end if;

  -- Sadece sırası gelen oyuncu veya oda kurucusu (AFK desteği) zar atabilir
  if v_turn_pid <> v_me.id and not v_me.is_host then
    raise exception 'not_your_turn';
  end if;

  v_active_side := (v_duel->>'active_side')::team_side;
  v_round := coalesce((v_duel->>'round')::int, 1);

  -- 2 adet 1-6 arası zar at
  v_d1 := floor(random() * 6 + 1)::int;
  v_d2 := floor(random() * 6 + 1)::int;
  v_total := v_d1 + v_d2;

  v_roll_obj := jsonb_build_object(
    'round', v_round,
    'player_id', v_turn_pid,
    'd1', v_d1,
    'd2', v_d2,
    'total', v_total,
    'rolled_at', now()
  );

  -- Mevcut zarı ve geçmişi kaydet
  v_duel := jsonb_set(v_duel, '{current_roll}', v_roll_obj);
  v_duel := jsonb_set(v_duel, '{rolls}', coalesce(v_duel->'rolls', '[]'::jsonb) || v_roll_obj);

  -- Bu turda henüz zar atmamış katılımcıları bul
  select array_agg(elem::text::uuid) into v_tied_pids
    from jsonb_array_elements_text(v_duel->'tied_player_ids') as elem;

  select array_agg(pid order by array_position(v_tied_pids, pid))
    into v_remaining
    from unnest(v_tied_pids) as pid
   where not exists (
     select 1 from jsonb_array_elements(v_duel->'rolls') as r
      where (r->>'round')::int = v_round
        and (r->>'player_id')::uuid = pid
   );

  if v_remaining is not null and array_length(v_remaining, 1) > 0 then
    -- Tur henüz bitmedi, sıradaki oyuncuya devret
    v_duel := jsonb_set(v_duel, '{turn_player_id}', to_jsonb(v_remaining[1]::text));
  else
    -- Bu turdaki herkes zar attı! En yüksek skoru hesapla
    select max((r->>'total')::int)
      into v_max_total
      from jsonb_array_elements(v_duel->'rolls') as r
     where (r->>'round')::int = v_round
       and ((r->>'player_id')::uuid = any(v_tied_pids));

    -- En yüksek skoru atan oyuncuları belirle
    select array_agg((r->>'player_id')::uuid order by array_position(v_tied_pids, (r->>'player_id')::uuid))
      into v_top_pids
      from jsonb_array_elements(v_duel->'rolls') as r
     where (r->>'round')::int = v_round
       and ((r->>'player_id')::uuid = any(v_tied_pids))
       and (r->>'total')::int = v_max_total;

    if array_length(v_top_pids, 1) = 1 then
      -- TEK BİR LİDER KAZANDI!
      v_winner := v_top_pids[1];
      update players set is_captain = true where id = v_winner;

      -- Takımdan bir diğer oyuncuyu mimar yap
      update players
         set is_architect = true
       where id = (
         select id from players
          where room_id = p_room and team_side = v_active_side and (id <> v_winner or (select count(*) from players where room_id = p_room and team_side = v_active_side) = 1)
          order by joined_at, id
          limit 1
       );

      v_duel := jsonb_set(v_duel, array['captains', v_active_side::text], to_jsonb(v_winner::text));

      -- Takım A bittiyse Takım B'ye geç, değilse tamamla
      if v_active_side = 'A' then
        select array_agg(id order by joined_at, id) into v_pids_b
          from players
         where room_id = p_room and team_side = 'B';

        if cardinality(v_pids_b) > 1 then
          v_duel := jsonb_set(v_duel, '{active_side}', '"B"');
          v_duel := jsonb_set(v_duel, '{round}', '1');
          v_duel := jsonb_set(v_duel, '{tied_player_ids}', to_jsonb(v_pids_b));
          v_duel := jsonb_set(v_duel, '{turn_player_id}', to_jsonb(v_pids_b[1]::text));
        else
          v_duel := jsonb_set(v_duel, '{active_side}', '"done"');
          v_duel := jsonb_set(v_duel, '{turn_player_id}', 'null');
        end if;
      else
        v_duel := jsonb_set(v_duel, '{active_side}', '"done"');
        v_duel := jsonb_set(v_duel, '{turn_player_id}', 'null');
      end if;
    else
      -- EŞİTLİK! Sadece en yüksek atanlar arasında tekrar zar atılır
      v_round := v_round + 1;
      v_duel := jsonb_set(v_duel, '{round}', to_jsonb(v_round));
      v_duel := jsonb_set(v_duel, '{tied_player_ids}', to_jsonb(v_top_pids));
      v_duel := jsonb_set(v_duel, '{turn_player_id}', to_jsonb(v_top_pids[1]::text));
    end if;
  end if;

  update rooms set captain_duel = v_duel where id = p_room;
  return v_duel;
end $function$;


CREATE OR REPLACE FUNCTION public._roll_team_captains(p_room uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sides team_side[] := array['A'::team_side, 'B'::team_side];
  v_side team_side;
  v_player_ids uuid[];
  v_active_ids uuid[];
  v_pid uuid;
  v_d1 int;
  v_d2 int;
  v_tot int;
  v_max int;
  v_tied uuid[];
  v_round_num int;
  v_rounds_json jsonb;
  v_round_rolls jsonb;
  v_winner uuid;
  v_result jsonb := '{}'::jsonb;
begin
  -- Önce kaptan ve mimarları temizle
  update players
     set is_captain = false,
         is_architect = false
   where room_id = p_room;

  foreach v_side in array v_sides loop
    select array_agg(id order by joined_at, id) into v_player_ids
      from players
     where room_id = p_room and team_side = v_side;

    if v_player_ids is null or array_length(v_player_ids, 1) = 0 then
      continue;
    end if;

    -- Takımda tek oyuncu varsa doğrudan kaptan ve mimar
    if array_length(v_player_ids, 1) = 1 then
      v_winner := v_player_ids[1];
      v_rounds_json := '[]'::jsonb;

      update players set is_captain = true, is_architect = true where id = v_winner;
      v_result := jsonb_set(v_result, array[v_side::text], jsonb_build_object(
        'rounds', v_rounds_json,
        'winner_player_id', v_winner
      ));
    else
      -- 2 veya daha fazla oyuncu: Zar düellosu
      v_active_ids := v_player_ids;
      v_round_num := 1;
      v_rounds_json := '[]'::jsonb;

      loop
        v_round_rolls := '[]'::jsonb;
        v_max := -1;
        v_tied := '{}';

        foreach v_pid in array v_active_ids loop
          v_d1 := floor(random() * 6 + 1)::int;
          v_d2 := floor(random() * 6 + 1)::int;
          v_tot := v_d1 + v_d2;

          v_round_rolls := v_round_rolls || jsonb_build_object(
            'player_id', v_pid,
            'd1', v_d1,
            'd2', v_d2,
            'total', v_tot
          );

          if v_tot > v_max then
            v_max := v_tot;
            v_tied := array[v_pid];
          elsif v_tot = v_max then
            v_tied := array_append(v_tied, v_pid);
          end if;
        end loop;

        v_rounds_json := v_rounds_json || jsonb_build_object(
          'round', v_round_num,
          'rolls', v_round_rolls,
          'max_total', v_max,
          'tied_player_ids', to_jsonb(v_tied)
        );

        -- Tek bir kişi en yüksek attıysa o kazanır
        if array_length(v_tied, 1) = 1 then
          v_winner := v_tied[1];
          exit;
        end if;

        -- Eşitlik varsa sadece en yüksek atanlar arasında tekrar zar atılır
        v_active_ids := v_tied;
        v_round_num := v_round_num + 1;

        if v_round_num > 10 then
          v_winner := v_tied[1];
          exit;
        end if;
      end loop;

      -- Kazananı kaptan yap
      update players set is_captain = true where id = v_winner;

      -- Takımdan bir diğer oyuncuyu mimar yap
      update players
         set is_architect = true
       where id = (
         select id from players
          where room_id = p_room and team_side = v_side and id <> v_winner
          order by joined_at, id
          limit 1
       );

      v_result := jsonb_set(v_result, array[v_side::text], jsonb_build_object(
        'rounds', v_rounds_json,
        'winner_player_id', v_winner
      ));
    end if;
  end loop;

  update rooms set captain_rolls = v_result where id = p_room;
  return v_result;
end $function$;


-- Device controls are personal; the board direction is a shared host choice.
create function public.set_pong_orientation(p_minigame uuid,p_orientation text) returns void
language plpgsql security definer set search_path='' as $$
declare m public.room_minigames; r public.rooms;
begin
 if auth.uid() is null then raise exception 'not_authenticated'; end if;
 if p_orientation is null or p_orientation not in ('classic','rotated') then raise exception 'invalid_pong_orientation'; end if;
 select * into m from public.room_minigames where id=p_minigame;
 if not found then raise exception 'minigame_not_found'; end if;
 select * into r from public.rooms where id=m.room_id for update;
 select * into m from public.room_minigames where id=p_minigame for update;
 if not exists(select 1 from public.players where room_id=m.room_id and user_id=auth.uid() and is_host) then raise exception 'not_host'; end if;
 if r.closed_at is not null or r.paused or r.phase<>'minigame' or m.kind<>'pong' or m.status<>'live' or m.starts_at is not null then raise exception 'configuration_closed'; end if;
 if m.pong_orientation is distinct from p_orientation then
  update public.room_minigames set pong_orientation=p_orientation where id=m.id;
  update public.game_ready set ready=false,updated_at=clock_timestamp() where room_id=m.room_id and stage_key='minigame:'||m.id::text;
 end if;
end;
$$;
revoke all on function public.set_pong_orientation(uuid,text) from public,anon;
grant execute on function public.set_pong_orientation(uuid,text) to authenticated;

create function public.replay_math_tie(p_minigame uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare m public.room_minigames; r public.rooms; new_id uuid; a integer;b integer;
begin
 if auth.uid() is null then raise exception 'not_authenticated'; end if;
 select * into m from public.room_minigames where id=p_minigame;
 if not found then raise exception 'minigame_not_found'; end if;
 select * into r from public.rooms where id=m.room_id for update;
 select * into m from public.room_minigames where id=p_minigame for update;
 if not exists(select 1 from public.players where room_id=m.room_id and user_id=auth.uid() and is_host) then raise exception 'not_host'; end if;
 if r.closed_at is not null or r.paused or r.phase<>'minigame' or m.kind<>'math_guess' or m.status<>'done' or m.winner_side is not null then raise exception 'math_replay_unavailable'; end if;
 select id into new_id from public.room_minigames where rematch_of=m.id order by created_at limit 1;
 if new_id is not null then return new_id; end if;
 if exists(select 1 from public.room_minigames where room_id=m.room_id and status='live') then raise exception 'math_replay_unavailable'; end if;
 a:=20+floor(random()*80)::int;b:=11+floor(random()*19)::int;
 insert into public.room_minigames(room_id,kind,prompt,status,starts_at,rematch_of,math_state)
 values(m.room_id,'math_guess',a::text||' × '||b::text||' = ?','live',null,m.id,
   coalesce(m.math_state,'{"count":1,"index":1,"prompts":[]}'::jsonb)||jsonb_build_object('prompts',coalesce(m.math_state->'prompts','[]'::jsonb)||jsonb_build_array(a::text||' × '||b::text||' = ?')))
 returning id into new_id;
 insert into public.private_minigame_answers(minigame_id,answer) values(new_id,a*b);
 update public.rooms set phase_started_at=now(),phase_ends_at=null where id=m.room_id;
 return new_id;
end;
$$;
revoke all on function public.replay_math_tie(uuid) from public,anon;
grant execute on function public.replay_math_tie(uuid) to authenticated;

-- Elapsed Survivor times exclude pauses that happen during the run.
create function public._survivor_pause_time() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.paused and not new.paused and old.paused_at is not null then
  update public.room_minigames set survivor_state=coalesce(survivor_state,'{}'::jsonb)||
   jsonb_build_object('paused_ms',coalesce((survivor_state->>'paused_ms')::numeric,0)+
     greatest(0,extract(epoch from(now()-old.paused_at))*1000))
  where room_id=new.id and kind='survivor_memory' and status='live' and starts_at<=old.paused_at;
 end if;
 return new;
end;
$$;
revoke all on function public._survivor_pause_time() from public,anon,authenticated;
create trigger survivor_pause_time before update on public.rooms for each row execute function public._survivor_pause_time();

create function public._pong_rematch_orientation() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.kind='pong' and new.rematch_of is not null then
  select pong_orientation into new.pong_orientation from public.room_minigames where id=new.rematch_of;
  new.pong_orientation:=coalesce(new.pong_orientation,'classic');
 end if;
 return new;
end;
$$;
revoke all on function public._pong_rematch_orientation() from public,anon,authenticated;
create trigger pong_rematch_orientation before insert on public.room_minigames for each row execute function public._pong_rematch_orientation();
CREATE OR REPLACE FUNCTION public.bot_survivor_step(p_room uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m public.room_minigames; r public.rooms; s public.survivor_secrets; side_key text; row_num integer; captain_id uuid; progress jsonb; chosen integer; did_step boolean:=false;
begin
select * into r from public.rooms where id=p_room for update;
if not found or r.host_user_id is distinct from auth.uid() or r.phase<>'minigame' or r.paused or r.phase_ends_at<=now() then return false; end if;
select * into m from public.room_minigames where room_id=p_room and kind='survivor_memory' and status='live' and starts_at<=now() order by created_at desc limit 1 for update;
if not found then return false; end if;
select * into s from public.survivor_secrets where minigame_id=m.id;
if not found then return false; end if;
for side_key in select unnest(array['A','B']) loop
select id into captain_id from public.players where room_id=p_room and team_side=side_key::public.team_side and is_captain and is_bot limit 1;
if captain_id is null then continue; end if;
progress:=coalesce(m.survivor_state->side_key,'{"row":0}'::jsonb);
row_num:=coalesce((progress->>'row')::int,0);
if row_num>=7 then continue; end if;
chosen:=s.greens[row_num+1];
progress:=jsonb_build_object('row',row_num+1,'retry',false,'failed',false,'lastCol',chosen,'lastOutcome','green','attempt',coalesce((progress->>'attempt')::int,0)+1);
update public.room_minigames set survivor_state=jsonb_set(coalesce(survivor_state,'{}'::jsonb),array[side_key],progress) where id=m.id;
if row_num+1=7 then
progress:=progress||jsonb_build_object('finished_ms',greatest(0,round(extract(epoch from(now()-m.starts_at))*1000)-coalesce((m.survivor_state->>'paused_ms')::numeric,0)),'finished_at',now());
update public.room_minigames set survivor_state=jsonb_set(survivor_state,array[side_key],progress) where id=m.id;
perform public._resolve_minigame(m.id);
end if;
did_step:=true;
end loop;
return did_step;
end $function$;
