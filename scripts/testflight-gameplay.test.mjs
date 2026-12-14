import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const migrations = '../supabase/migrations/';

test('Puzzle setup, first direct answer and host-only Tug continuation', async () => {
  const db = new PGlite();
  try {
    await db.exec(read('./fixtures/gameplay-schema.sql'));
    await db.exec(read('./fixtures/localization-schema.sql'));
    await db.exec(read(migrations + '20261103112518_english_game_content.sql'));
    const fresh = read(migrations + '20261117001430_fresh_questions_and_room_rematch.sql');
    await db.exec('create schema app_safety;');
    await db.exec(fresh.slice(0, fresh.indexOf('alter table public.rooms add column rematch_room_id')));
    const init = read(migrations + '20261019000001_init_schema.sql');
    const resolver = init.match(/create function _resolve_round\([\s\S]+?end \$\$;/)[0];
    await db.exec(resolver);
    await db.exec(`create function tier_points(question_tier) returns integer language sql as
      $$select case $1 when 'base' then 1 when 'body' then 2 else 3 end$$;
      create function advance_game_host(p_room uuid) returns jsonb language plpgsql as $$
      begin
        if not exists(select 1 from public.room_minigames where room_id=p_room and rematch_approved_at is not null)
          then return '{"advanced":false}'::jsonb; end if;
        update public.rooms set phase='building' where id=p_room;
        return '{"phase":"building","advanced":true}'::jsonb;
      end $$;`);
    await db.exec(read(migrations + '20261214220916_direct_puzzle_answers_and_counts.sql'));
    await db.exec(read(migrations + '20261214220911_bilingual_puzzle_pool.sql'));
    const identity = async () => (await db.query('select gen_random_uuid() id')).rows[0].id;
    const host = await identity(), guest = await identity(), stranger = await identity();
    const login = id => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    const start = (room, a, r) => db.query('select start_game_with_puzzle_counts($1,$2::smallint,$3::smallint)', [room,a,r]);
    const submit = (round, answer, rpc='submit_answer') => db.query(`select ${rpc}($1,$2) as result`, [round,answer]);
    for (const [language, a, r] of [['en',3,7],['tr',7,5],['en',5,3]]) {
      await login(host);
      const room = (await db.query("select create_room_localized('Host','quick',$1) result", [language])).rows[0].result.room_id;
      await db.query("update players set team_side='A' where room_id=$1", [room]);
      await db.query("insert into players(room_id,user_id,nickname,team_side) values($1,$2,'Guest','B')", [room,guest]);
      await db.query("update rooms set phase='team_reveal',selected_games=array['anagram','riddle'] where id=$1", [room]);
      await assert.rejects(start(room, 4, r), /invalid_question_count/);
      await login(guest);
      await assert.rejects(start(room, a, r), /not_host/);
      await login(host);
      await start(room, a, r);
      const rounds = (await db.query(`select rr.id, q.kind, q.language, q.answer, norm_answer(q.answer) answer_key
        from room_rounds rr join questions q on q.id=rr.question_id where rr.room_id=$1`, [room])).rows;
      assert.equal(rounds.filter(row => row.kind==='anagram').length, a);
      assert.equal(rounds.filter(row => row.kind==='riddle').length, r);
      assert.ok(rounds.every(row => row.language===language));
      assert.equal(new Set(rounds.map(row => row.kind + ':' + row.answer_key)).size, a+r);
      const puzzle = rounds.find(row => row.kind==='riddle');
      await db.query("update room_rounds set status='open', opens_at=now()+interval '5 seconds', closes_at=now()+interval '1 minute' where id=$1", [puzzle.id]);
      await login(guest);
      await assert.rejects(submit(puzzle.id,puzzle.answer),/too_early/);
      await db.query("update room_rounds set opens_at=now() where id=$1", [puzzle.id]);
      await login(stranger);
      await assert.rejects(submit(puzzle.id,puzzle.answer),/not_in_game/);
      await login(host);
      assert.equal((await submit(puzzle.id,'! wrong answer !','submit_final')).rows[0].result.correct,false);
      await assert.rejects(submit(puzzle.id,puzzle.answer),/locked/);
      await login(guest);
      const tries = await Promise.allSettled([submit(puzzle.id,puzzle.answer),submit(puzzle.id,puzzle.answer)]);
      assert.equal(tries.filter(result => result.status==='fulfilled').length,1);
      assert.equal((await db.query("select winner_side from room_rounds where id=$1",[puzzle.id])).rows[0].winner_side,'B');
      assert.equal((await db.query("select count(*)::int n from team_pieces where round_id=$1",[puzzle.id])).rows[0].n,1);
      assert.equal((await db.query("select count(*)::int n from round_answers where round_id=$1 and is_correct",[puzzle.id])).rows[0].n,1);

      const bots = language==='tr' ? 3 : a===3 ? 0 : 1;
      await db.query("insert into players(room_id,nickname,team_side,is_bot) select $1,'Bot '||i,'A',true from generate_series(1,$2::int) i",[room,bots]);
      await db.query("update rooms set phase='minigame' where id=$1",[room]);
      const game = (await db.query("insert into room_minigames(room_id,kind,status,resolved_at) values($1,'tug_of_war','done',now()) returning id",[room])).rows[0].id;
      await assert.rejects(db.query("select continue_tug_result($1)",[game]),/not_host/);
      await login(host);
      const advance = async () => (await db.query("select continue_tug_result($1) result",[game])).rows[0].result;
      assert.equal((await advance()).advanced,false);
      await db.query("update room_minigames set resolved_at=now()-interval '7 seconds' where id=$1",[game]);
      await db.query("update rooms set paused=true where id=$1",[room]);
      assert.equal((await advance()).advanced,false);
      await db.query("update rooms set paused=false where id=$1",[room]);
      assert.equal((await advance()).advanced,true);
      assert.equal((await advance()).advanced,false);
    }
  } finally {
    await db.close();
  }
});
