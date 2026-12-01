import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the Pong server lease fences other engines and finalizes points and prizes exactly once', async () => {
  const db = new PGlite();
  try {
    await db.exec(read('./fixtures/gameplay-schema.sql'));
    await db.exec(`
      create role service_role;
      alter table rooms add column closed_at timestamptz;
      create schema app_safety;
      create function app_safety.assert_actor() returns uuid language sql as $$ select auth.uid() $$;
      grant usage on schema app_safety to authenticated;
      grant select, update on rooms, room_minigames to service_role;
    `);
    const resolver = read('../supabase/migrations/20261030231421_selectable_quick_memory.sql')
      .match(/CREATE OR REPLACE FUNCTION public\._resolve_minigame[\s\S]*?\$function\$\s*;/)[0];
    await db.exec(resolver);
    await db.exec(read('../supabase/migrations/20261029140910_pong_settle_input_transitions.sql'));
    await db.exec(read('../supabase/migrations/20261029142330_revert_pong_goal_serve_speed.sql'));
    await db.exec(read('../supabase/migrations/20261117013709_dedicated_pong_server.sql'));
    await db.exec(read('../supabase/migrations/20261128231212_pong_ready_before_match_clock.sql'));
  await db.exec(read('../supabase/migrations/20261201200000_pong_final_snapshot.sql'));
    const row = async (sql, params) => (await db.query(sql, params)).rows[0];
    const { user_id, owner, rival } = await row('select gen_random_uuid() user_id, gen_random_uuid() owner, gen_random_uuid() rival');
    const { id: room } = await row(`
      insert into rooms(code,host_user_id,phase,phase_ends_at)
      values('PONG1',$1,'minigame',now()+interval '30 seconds') returning id
    `, [user_id]);
    const { id: player } = await row("insert into players(room_id,user_id,nickname) values($1,$2,'Paddle') returning id", [room, user_id]);
    await db.query("insert into room_teams(room_id,side) values($1,'A'),($1,'B')", [room]);
    const { id: match } = await row(`
      insert into room_minigames(room_id,kind,status,starts_at,pong_state)
      values($1,'pong','live',now()-interval '1 second',
        jsonb_build_object('x',0.5,'y',0.5,'ay',0.5,'by',0.5,'vx',0.46,'vy',0.23,
          'scoreA',0,'scoreB',0,'tick',now(),'a1',$2::uuid,'modeA','solo')) returning id
    `, [room, player]);
    const settings = await row(`select
      has_function_privilege('authenticated','public.pong_server_sync(uuid,uuid,jsonb)','execute') as client_sync,
      has_function_privilege('anon','public.pong_socket_player(uuid)','execute') as anonymous_join
    `);
    assert.deepEqual(settings, { client_sync: false, anonymous_join: false });
    await assert.rejects(db.query('select pong_socket_player($1)', [match]), /not_in_game/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user_id]);
    assert.equal((await row('select pong_socket_player($1) player', [match])).player, player);
    const sync = async (id, packet = null) => (await row('select pong_server_sync($1,$2,$3::jsonb) data',
      [match, id, packet ? JSON.stringify(packet) : null])).data;
    await db.exec('set role service_role');
    const claim = await sync(owner);
    assert.equal(claim.status, 'live');
    assert.equal((await sync(rival)).status, 'busy');
    assert.equal((await sync(rival, { scoreA: 5 })).status, 'lost');
    await db.exec('reset role');
    await db.query('select pong_set_held($1,-1,true)', [match]);
    const { state } = await row('select pong_tick($1) state', [match]);
    assert.deepEqual(state, claim.state);
    await db.query('select _resolve_minigame($1)', [match]);
    assert.equal((await row('select status from room_minigames where id=$1', [match])).status, 'live');

    await db.query("update room_minigames set pong_server_until=clock_timestamp()-interval '1 second' where id=$1", [match]);
    await db.exec('set role service_role');
    assert.equal((await sync(owner, { scoreA: 5 })).status, 'lost');
    assert.equal((await sync(rival)).status, 'live');
    const done = await sync(rival, { scoreA: 5, a1: 'spoofed' });
    assert.equal(done.status, 'done');
    assert.equal(done.state.a1, player);
    assert.equal((await sync(rival, { scoreA: 5 })).status, 'done');
    await db.exec('reset role');
    assert.equal((await row("select score from room_teams where room_id=$1 and side='A'", [room])).score, 2);
    assert.equal((await row('select count(*)::int pieces from team_pieces where room_id=$1', [room])).pieces, 1);
  } finally {
    await db.close();
  }
});

async function bootstrapFixture() {
  const db=new PGlite();
  await db.exec(read('./fixtures/gameplay-schema.sql'));
  await db.exec(`
    create role service_role;
    alter table rooms add column closed_at timestamptz;
    create schema app_safety;
    create function app_safety.assert_actor() returns uuid language sql as $$select auth.uid()$$;
    grant usage on schema app_safety to authenticated;
    grant select,update on rooms,room_minigames to service_role;
    create function public.is_member(p_room uuid) returns boolean language sql stable security definer
      set search_path='' as 'select exists(select 1 from public.players where room_id=p_room and user_id=auth.uid())';
    create function public.tier_seconds(t public.question_tier) returns integer language sql immutable as 'select 20';
  `);
  await db.exec(read('../supabase/migrations/20261030231421_selectable_quick_memory.sql')
    .match(/CREATE OR REPLACE FUNCTION public\._resolve_minigame[\s\S]*?\$function\$\s*;/)[0]);
  await db.exec(read('../supabase/migrations/20261029140910_pong_settle_input_transitions.sql'));
  await db.exec(read('../supabase/migrations/20261029142330_revert_pong_goal_serve_speed.sql'));
  await db.exec(read('../supabase/migrations/20261117013709_dedicated_pong_server.sql'));
  await db.exec(read('../supabase/migrations/20261128173118_synchronized_game_readiness.sql'));
  await db.exec(read('../supabase/migrations/20261128231212_pong_ready_before_match_clock.sql'));
  await db.exec(read('../supabase/migrations/20261201200000_pong_final_snapshot.sql'));
  const row=async(sql,args=[])=>(await db.query(sql,args)).rows[0];
  const {host,guest,room,match,owner,rival}=await row('select gen_random_uuid() host,gen_random_uuid() guest,gen_random_uuid() room,gen_random_uuid() match,gen_random_uuid() owner,gen_random_uuid() rival');
  await db.query('insert into auth.users values($1),($2)',[host,guest]);
  await db.query("insert into rooms(id,code,host_user_id,phase) values($1,'BOOT1',$2,'minigame')",[room,host]);
  await db.query("insert into players(id,room_id,user_id,nickname,team_side,is_host) values($1,$3,$1,'Host','A',true),($2,$3,$2,'Guest','B',false)",[host,guest,room]);
  await db.query(`insert into room_minigames(id,room_id,kind,status,pong_state) values($1,$2,'pong','live',
    jsonb_build_object('x',0.5,'y',0.5,'ay',0.5,'by',0.5,'vx',0.46,'vy',0.23,'scoreA',0,'scoreB',0,'tick',now(),'a1',$3::uuid,'modeA','solo'))`,[match,room,host]);
  const as=async id=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);
  const ready=async id=>{await as(id);await db.query('select set_game_ready($1,$2,true)',[room,'minigame:'+match]);};
  const request=()=>db.query('select request_pong_start($1)',[room]);
  const sync=async(id=owner,packet=null)=>(await row('select pong_server_sync($1,$2,$3::jsonb) data',[match,id,packet&&JSON.stringify(packet)])).data;
  const snapshot=()=>row('select m.starts_at,m.pong_bootstrap_pending,m.status,r.phase_ends_at from room_minigames m join rooms r on r.id=m.room_id where m.id=$1',[match]);
  return {db,row,host,guest,room,match,owner,rival,as,ready,request,sync,snapshot};
}

test('dedicated Pong waits for engine readiness, keeps all 300 seconds and starts exactly once',async()=>{
  const f=await bootstrapFixture();const {db}=f;
  try{
    await f.as(null);await assert.rejects(f.request(),/not_authenticated/);
    await f.as(f.guest);await assert.rejects(f.request(),/not_host/);
    await f.as(f.host);await assert.rejects(f.request(),/players_not_ready/);
    assert.equal((await f.snapshot()).starts_at,null,'failed readiness must not half-start');
    await f.ready(f.guest);await f.ready(f.host);await f.request();
    const pending=await f.snapshot();
    assert.equal(pending.pong_bootstrap_pending,true);assert.equal(pending.phase_ends_at,null);
    await f.request();assert.deepEqual(await f.snapshot(),pending,'double start is idempotent');
    assert.equal((await f.row('select pong_socket_player($1) player',[f.match])).player,f.host);
    // Model ten seconds spent connecting without sleeping or consuming game time.
    await db.query("update room_minigames set starts_at=clock_timestamp()-interval '10 seconds' where id=$1",[f.match]);
    await db.query('select _resolve_minigame($1)',[f.match]);
    const beforeTick=(await f.row('select pong_state from room_minigames where id=$1',[f.match])).pong_state;
    assert.deepEqual((await f.row('select pong_tick($1) state',[f.match])).state,beforeTick);
    assert.equal((await f.snapshot()).status,'live');
    assert.equal((await f.snapshot()).phase_ends_at,null);
    const before=Date.now();await db.exec('set role service_role');const start=await f.sync();
    assert.equal(start.status,'live');assert.ok(Date.parse(start.startsAt)-before>=2800);
    assert.equal(Date.parse(start.endsAt)-Date.parse(start.startsAt),300_000);
    assert.ok(Number.isFinite(Date.parse(start.serverTime)));
    assert.equal((await f.sync(f.rival)).status,'busy');
    assert.equal((await f.sync(f.rival,{scoreA:5})).status,'lost');
    assert.equal((await f.sync()).startsAt,start.startsAt,'a second join cannot reset countdown');
    assert.equal((await f.sync(f.owner,{x:0.6,scoreA:1})).endsAt,start.endsAt);
    await db.exec('reset role');
    assert.equal((await f.snapshot()).pong_bootstrap_pending,false);
    await f.request();assert.equal((await f.snapshot()).phase_ends_at.toISOString(),new Date(start.endsAt).toISOString());
    await db.query("update room_minigames set pong_server_until=clock_timestamp()-interval '1 second' where id=$1",[f.match]);
    await db.exec('set role service_role');const rejoin=await f.sync(f.rival);
    assert.equal(rejoin.startsAt,start.startsAt);assert.equal(rejoin.endsAt,start.endsAt);assert.equal(rejoin.state.scoreA,1);
    await db.exec('reset role');
    assert.equal((await f.row("select has_function_privilege('anon','public.request_pong_start(uuid)','execute') allowed")).allowed,false);
    assert.equal((await f.row("select has_function_privilege('authenticated','public.pong_server_sync(uuid,uuid,jsonb)','execute') allowed")).allowed,false);
  }finally{await db.close();}
});

test('pausing during connection defers the start; legacy database Pong still starts normally',async()=>{
  const f=await bootstrapFixture();const {db}=f;
  try{
    await f.ready(f.guest);await f.ready(f.host);await f.request();
    await db.query('update rooms set paused=true where id=$1',[f.room]);
    await db.exec('set role service_role');assert.equal((await f.sync()).status,'waiting');await db.exec('reset role');
    assert.equal((await f.snapshot()).phase_ends_at,null);
    await db.query('update rooms set paused=false where id=$1',[f.room]);
    await db.exec('set role service_role');assert.equal((await f.sync()).status,'live');await db.exec('reset role');
    await db.query('update room_minigames set starts_at=null,pong_bootstrap_pending=false,pong_server_owner=null,pong_server_until=null where id=$1',[f.match]);
    await db.query('select confirm_briefing($1)',[f.room]);
    const legacy=await f.snapshot();assert.equal(legacy.pong_bootstrap_pending,false);
    assert.equal(legacy.phase_ends_at-legacy.starts_at,300_000);
  }finally{await db.close();}
});

test('a delayed checkpoint cannot discard a last-second goal or finalize a lease claim',async()=>{
 const f=await bootstrapFixture();const {db}=f;
 try{
  await f.ready(f.guest);await f.ready(f.host);await f.request();await f.sync();
  await db.query("insert into room_teams(room_id,side) values($1,'A'),($1,'B')",[f.room]);
  const end=Date.now()-1000;
  await db.query("update rooms set phase_ends_at=$2::timestamptz+interval '0.000456 seconds' where id=$1",[f.room,new Date(end).toISOString()]);
  assert.equal((await f.sync()).status,'live','reclaim must not settle a stale stored state');
  const stale=await f.sync(f.owner,{scoreA:0,scoreB:0,tick:new Date(end-100).toISOString()});
  assert.equal(stale.status,'live','an in-flight pre-deadline checkpoint cannot finish');
  const final=await f.sync(f.owner,{scoreA:1,scoreB:0,tick:new Date(end).toISOString()});
  assert.equal(final.status,'done');
  assert.equal(final.state.scoreA,1);
  assert.equal((await f.row("select score from room_teams where room_id=$1 and side='A'",[f.room])).score,2);
  await f.sync(f.owner,{scoreA:1,scoreB:0,tick:new Date(end).toISOString()});
  assert.equal((await f.row("select score from room_teams where room_id=$1 and side='A'",[f.room])).score,2);
 }finally{await db.close();}
});
