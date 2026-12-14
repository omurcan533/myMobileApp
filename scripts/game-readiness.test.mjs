import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migration = new URL('../supabase/migrations/20261128173118_synchronized_game_readiness.sql', import.meta.url);
const room = '00000000-0000-0000-0000-000000000010';
const otherRoom = '00000000-0000-0000-0000-000000000011';
const host = '00000000-0000-0000-0000-000000000001';
const guest = '00000000-0000-0000-0000-000000000002';
const bot = '00000000-0000-0000-0000-000000000003';
const spectator = '00000000-0000-0000-0000-000000000004';
const outsider = '00000000-0000-0000-0000-000000000005';
const stage = '00000000-0000-0000-0000-000000000020';
const laterStage = '00000000-0000-0000-0000-000000000021';

async function fixture() {
  const db = new PGlite();
  await db.exec(readFileSync(new URL('./fixtures/gameplay-schema.sql', import.meta.url), 'utf8'));
  await db.exec(`
    alter table rooms add column if not exists closed_at timestamptz;
    create function public.is_member(p_room uuid) returns boolean language sql stable security definer
      set search_path = '' as 'select exists(select 1 from public.players where room_id=p_room and user_id=auth.uid())';
    create function public.tier_seconds(t public.question_tier) returns integer language sql immutable
      as 'select case t when ''base'' then 20 when ''body'' then 45 else 60 end';
    insert into auth.users values ('${host}'), ('${guest}'), ('${spectator}'), ('${outsider}');
    insert into rooms(id,code,host_user_id,phase) values ('${room}','TEST1','${host}','minigame'), ('${otherRoom}','TEST2','${outsider}','minigame');
    insert into players(id,room_id,user_id,nickname,team_side,is_host,is_bot) values
      ('${host}','${room}','${host}','Host','A',true,false),
      ('${guest}','${room}','${guest}','Guest','B',false,false),
      ('${bot}','${room}',null,'Bot','B',false,true),
      ('${spectator}','${room}','${spectator}','Spectator',null,false,false),
      ('${outsider}','${otherRoom}','${outsider}','Outsider','A',true,false);
    insert into room_minigames(id,room_id,kind,status) values ('${stage}','${room}','math_guess','live');
  `);
  await db.exec(readFileSync(migration, 'utf8'));
  return db;
}

async function asPlayer(db, user) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
}
const ready = (db, key, value = true) => db.query('select set_game_ready($1,$2,$3)', [room, key, value]);
const confirm = db => db.query('select confirm_briefing($1)', [room]);

test('only seated humans ready the current stage and host starts once every human is ready', async () => {
  const db = await fixture();
  try {
    const key = 'minigame:' + stage;
    await asPlayer(db, outsider);
    await assert.rejects(ready(db, key), /not_in_game/);
    await assert.rejects(confirm(db), /not_host/);
    await asPlayer(db, spectator);
    await assert.rejects(ready(db, key), /not_in_game/);
    await asPlayer(db, host);
    await assert.rejects(ready(db, 'minigame:' + laterStage), /readiness_closed/);
    await assert.rejects(ready(db, key, null), /invalid_ready_state/);
    await assert.rejects(confirm(db), /players_not_ready/);
    await ready(db, key);
    await ready(db, key);
    assert.equal((await db.query('select count(*)::int count from game_ready')).rows[0].count, 1);
    await assert.rejects(confirm(db), /players_not_ready/);
    await asPlayer(db, guest);
    await ready(db, key);
    await assert.rejects(confirm(db), /not_host/);
    await ready(db, key, false);
    await asPlayer(db, host);
    await assert.rejects(confirm(db), /players_not_ready/);
    await asPlayer(db, guest);
    await ready(db, key);
    await asPlayer(db, host);
    await confirm(db);
    const first = (await db.query('select starts_at from room_minigames where id=$1', [stage])).rows[0].starts_at;
    await confirm(db);
    assert.equal((await db.query('select starts_at from room_minigames where id=$1', [stage])).rows[0].starts_at.toISOString(), first.toISOString());
    await assert.rejects(ready(db, key, false), /readiness_closed/);
    const seconds = (await db.query('select extract(epoch from phase_ends_at - (select starts_at from room_minigames where id=$1))::int duration from rooms where id=$2', [stage, room])).rows[0].duration;
    assert.equal(seconds, 26);

    // A new briefing needs a new ready action; old rows cannot carry readiness forward.
    await db.query("update room_minigames set status='done' where id=$1", [stage]);
    await db.query("insert into room_minigames(id,room_id,kind,status) values ($1,$2,'pong','live')", [laterStage, room]);
    await assert.rejects(confirm(db), /players_not_ready/);
    await ready(db, 'minigame:' + laterStage);
    // Departed players must not block; bots and spectators are never required.
    await db.query('delete from players where id=$1', [guest]);
    await confirm(db);
    assert.equal((await db.query('select count(*)::int count from game_ready where player_id=$1', [guest])).rows[0].count, 0);

    await db.exec('set role authenticated');
    assert.ok((await db.query('select * from game_ready')).rows.length > 0);
    await asPlayer(db, outsider);
    assert.equal((await db.query('select * from game_ready')).rows.length, 0);
    await assert.rejects(db.query('update game_ready set ready=false'), /permission denied/);
    await db.exec('reset role');
    assert.equal((await db.query("select has_function_privilege('anon','set_game_ready(uuid,text,boolean)','execute') allowed")).rows[0].allowed, false);
  } finally {
    await db.close();
  }
});

test('all mini games and questions have a shared three-second countdown with full active durations', async () => {
  const db = await fixture();
  try {
    await db.query('delete from players where id=$1', [guest]);
    await asPlayer(db, host);
    const kinds = [
      ['pong', 300], ['tug_of_war', 60], ['survivor_memory', 100],
      ['memory', 32], ['line_connect', 30], ['song_complete', 65],
      ['math_guess', 26], ['social_guess', 35], ['reflex', 30],
    ];
    for (const [kind, duration] of kinds) {
      await db.query("update room_minigames set status='done' where room_id=$1", [room]);
      // This UUID has variant 0 and therefore selects pure reflex.
      const id = kind === 'reflex' ? '00000000-0000-0000-0000-000000000021' : crypto.randomUUID();
      await db.query("insert into room_minigames(id,room_id,kind,status,created_at) values ($1,$2,$3,'live',clock_timestamp())", [id, room, kind]);
      await ready(db, 'minigame:' + id);
      const before = Date.now();
      await confirm(db);
      const result = (await db.query('select g.starts_at, extract(epoch from r.phase_ends_at-g.starts_at)::int duration from rooms r join room_minigames g on g.room_id=r.id where g.id=$1', [id])).rows[0];
      const delay = (result.starts_at.getTime() - before) / 1000;
      assert.ok(delay >= (kind === 'survivor_memory' ? 11.8 : 2.8) && delay < (kind === 'survivor_memory' ? 13 : 4), kind + ' delay');
      assert.equal(result.duration, duration, kind + ' duration');
    }
    await db.query("update rooms set phase='question' where id=$1", [room]);
    await db.query(`insert into room_rounds(id,room_id,idx,tier,kind,question_id,prompt,piece_id,status)
      values ($1,$2,0,'base','riddle',gen_random_uuid(),'Example',gen_random_uuid(),'open')`, [stage, room]);
    await assert.rejects(confirm(db), /players_not_ready/);
    await ready(db, 'round:' + stage);
    const before = Date.now();
    await confirm(db);
    const question = (await db.query('select opens_at,extract(epoch from closes_at-opens_at)::int duration from room_rounds where id=$1', [stage])).rows[0];
    assert.ok(question.opens_at.getTime() - before >= 2800);
    assert.equal(question.duration, 20);
  } finally {
    await db.close();
  }
});

test('building waits for every seated human before starting the shared timer', async () => {
  const db = await fixture();
  try {
    await db.exec(readFileSync(new URL('../supabase/migrations/20261214230723_building_briefing.sql', import.meta.url), 'utf8'));
    await asPlayer(db, host);
    await db.query('select enable_building_briefing($1)', [room]);
    await db.query("update rooms set phase='building', phase_ends_at=now()+interval '90 seconds' where id=$1", [room]);
    assert.ok((await db.query('select phase_ends_at from rooms where id=$1', [room])).rows[0].phase_ends_at,
      'an older guest retains the timed flow');
    await db.query("update rooms set phase='minigame' where id=$1", [room]);
    await asPlayer(db, guest);
    await db.query('select enable_building_briefing($1)', [room]);
    await db.query("update rooms set phase='building', phase_ends_at=now()+interval '90 seconds' where id=$1", [room]);
    const deadline = async () => (await db.query('select phase_ends_at from rooms where id=$1', [room])).rows[0].phase_ends_at;
    assert.equal(await deadline(), null);
    await assert.rejects(db.query('update rooms set building_ready_a=true where id=$1',[room]), /too_early/);
    await asPlayer(db, host);
    await ready(db, 'building:' + room);
    await assert.rejects(confirm(db), /players_not_ready/);
    assert.equal(await deadline(), null);
    await asPlayer(db, guest);
    await ready(db, 'building:' + room);
    await assert.rejects(confirm(db), /not_host/);
    await asPlayer(db, host);
    await confirm(db);
    const endsAt = await deadline();
    assert.ok(endsAt.getTime() > Date.now() + 88_000);
    await confirm(db);
    assert.equal((await deadline()).toISOString(), endsAt.toISOString());
    await assert.rejects(ready(db, 'building:' + room), /readiness_closed/);
  } finally {
    await db.close();
  }
});
