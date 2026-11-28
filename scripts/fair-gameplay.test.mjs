import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
async function fixture(kind='math_guess'){
 const db=new PGlite();
 await db.exec(read('./fixtures/gameplay-schema.sql'));
 await db.exec(`alter table rooms add closed_at timestamptz;
 alter table room_minigames add pong_server_until timestamptz;
 create table survivor_secrets(minigame_id uuid,greens int[],white_row int,white_col int);
 create table game_ready(room_id uuid,stage_key text,ready boolean,updated_at timestamptz);
 `);
 await db.exec(read('../supabase/migrations/20261128215839_fair_rounds_and_pong_preferences.sql'));
 const row=async(sql,args)=>(await db.query(sql,args)).rows[0];
 const users=(await db.query('insert into auth.users select gen_random_uuid() from generate_series(1,3) returning id')).rows.map(r=>r.id);
 const room=(await row("insert into rooms(code,host_user_id,phase,phase_ends_at) values('TEST1',$1,'minigame',now()+interval '100 seconds') returning id",[users[0]])).id;
 const players=[];
 for(let i=0;i<2;i++)players.push((await row('insert into players(room_id,user_id,nickname,team_side,is_host,is_captain) values($1,$2,$3,$4,$5,true) returning id',[room,users[i],i?'Guest':'Host',i?'B':'A',i===0])).id);
 await db.query("insert into room_teams(room_id,side) values($1,'A'),($1,'B')",[room]);
 const mg=(await row("insert into room_minigames(room_id,kind,status,starts_at) values($1,$2,'live',now()-interval '2 seconds') returning id",[room,kind])).id;
 await db.query('insert into private_minigame_answers values($1,100)',[mg]);
 const as=user=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);
 const scores=async()=>(await db.query('select score from room_teams where room_id=$1 order by side',[room])).rows.map(r=>r.score);
 const resolve=()=>db.query('select _resolve_minigame($1)',[mg]);
 return {db,row,users,room,players,mg,as,scores,resolve};
}
test('equal math distances never award the earlier entry; a fresh replay is private and idempotent',async()=>{
 const f=await fixture();const {db,row,room,mg,players,users,as}=f;
 try{
  await db.query("insert into minigame_entries(minigame_id,player_id,guess_num,created_at) values($1,$2,90,now()-interval '2 seconds'),($1,$3,110,now())",[mg,...players]);
  await f.resolve();assert.equal((await row('select winner_side from room_minigames where id=$1',[mg])).winner_side,null);
  assert.deepEqual(await f.scores(),[0,0]);assert.equal((await row('select count(*)::int n from team_pieces')).n,0);
  await as(users[1]);await assert.rejects(db.query('select replay_math_tie($1)',[mg]),/not_host/);
  await as(users[0]);const replay=(await row('select replay_math_tie($1) id',[mg])).id;
  assert.equal((await row('select replay_math_tie($1) id',[mg])).id,replay);
  const next=await row('select status,starts_at,target_num,rematch_of from room_minigames where id=$1',[replay]);
  assert.equal(next.starts_at,null);assert.equal(next.target_num,null);assert.equal(next.rematch_of,mg);
  assert.ok((await row('select answer from private_minigame_answers where minigame_id=$1',[replay])).answer>0);
  assert.equal((await row('select count(*)::int n from minigame_entries where minigame_id=$1',[replay])).n,0);
  assert.deepEqual(await f.scores(),[0,0]);assert.equal((await row('select phase_ends_at from rooms where id=$1',[room])).phase_ends_at,null);
 }finally{await db.close();}
});
test('a strictly closer math answer awards exactly once and cannot use tie replay',async()=>{
 const f=await fixture();try{
  await f.db.query('insert into minigame_entries(minigame_id,player_id,guess_num) values($1,$2,99),($1,$3,110)',[f.mg,...f.players]);
  await f.resolve();await f.resolve();assert.deepEqual(await f.scores(),[2,0]);
  await f.as(f.users[0]);await assert.rejects(f.db.query('select replay_math_tie($1)',[f.mg]),/math_replay_unavailable/);
 }finally{await f.db.close();}
});
test('social voting preserves the vote without points or bonus pieces',async()=>{
 const f=await fixture('social_guess');try{
  await f.db.query('insert into minigame_entries(minigame_id,player_id,target_player_id) values($1,$2,$2),($1,$3,$2)',[f.mg,...f.players]);
  await f.resolve();assert.deepEqual(await f.scores(),[0,0]);
  assert.equal((await f.row('select count(*)::int n from team_pieces')).n,0);
  assert.deepEqual(await f.row('select status,winner_side from room_minigames where id=$1',[f.mg]),{status:'done',winner_side:null});
  assert.equal((await f.row('select count(*)::int n from minigame_entries where minigame_id=$1',[f.mg])).n,2);
 }finally{await f.db.close();}
});
test('Survivor waits for both teams, compares finish times and awards once',async()=>{
 const f=await fixture('survivor_memory');try{
  await f.db.query("update room_minigames set survivor_state='{"+'"A":{"row":6},"B":{"row":6}'+"}' where id=$1",[f.mg]);
  await f.db.query('insert into survivor_secrets values($1,array[0,0,0,0,0,0,0],2,3)',[f.mg]);
  await f.as(f.users[0]);const a=(await f.row('select survivor_choose($1,0) p',[f.mg])).p;
  assert.equal(a.row,7);assert.ok(a.finished_ms>=0);
  assert.equal((await f.row('select status from room_minigames where id=$1',[f.mg])).status,'live');assert.deepEqual(await f.scores(),[0,0]);
  await f.resolve();assert.equal((await f.row('select status from room_minigames where id=$1',[f.mg])).status,'live');
  await f.db.query("update room_minigames set starts_at=now()-interval '5 seconds' where id=$1",[f.mg]);
  await f.as(f.users[1]);const b=(await f.row('select survivor_choose($1,0) p',[f.mg])).p;
  assert.ok(b.finished_ms>a.finished_ms);assert.equal((await f.row('select winner_side from room_minigames where id=$1',[f.mg])).winner_side,'A');
  await f.resolve();assert.deepEqual(await f.scores(),[2,0]);
 }finally{await f.db.close();}
});
test('Survivor deadline ranks completed runs, ties remain a draw and pauses do not count',async()=>{
 const f=await fixture('survivor_memory');try{
  await f.db.query("update room_minigames set survivor_state='{"+'"A":{"row":7,"finished_ms":2000},"B":{"row":3}'+"}' where id=$1",[f.mg]);
  await f.db.query("update rooms set phase_ends_at=now()-interval '1 second' where id=$1",[f.room]);await f.resolve();assert.deepEqual(await f.scores(),[2,0]);
  await f.db.query("update room_minigames set status='live',survivor_state='{"+'"A":{"row":7,"finished_ms":2000},"B":{"row":7,"finished_ms":2000}'+"}' where id=$1",[f.mg]);
  await f.resolve();assert.equal((await f.row('select winner_side from room_minigames where id=$1',[f.mg])).winner_side,null);
  await f.db.query("update room_minigames set status='live',starts_at=now()-interval '10 seconds',survivor_state='{"+'"A":{"row":6},"B":{"row":1}'+"}' where id=$1",[f.mg]);
  await f.db.query("update rooms set phase_ends_at=now()+interval '100 seconds',paused=true,paused_at=now()-interval '3 seconds' where id=$1",[f.room]);
  await f.as(f.users[0]);await assert.rejects(f.db.query('select survivor_choose($1,0)',[f.mg]),/game_not_live/);
  await f.db.query('update rooms set paused=false where id=$1',[f.room]);
  await f.db.query('insert into survivor_secrets values($1,array[0,0,0,0,0,0,0],2,3)',[f.mg]);
  const result=(await f.row('select survivor_choose($1,0) p',[f.mg])).p;
  assert.ok(result.finished_ms>=6900&&result.finished_ms<8500,JSON.stringify(result));
 }finally{await f.db.close();}
});
test('solo team captains are assigned without dice; a solo B skips the later duel too',async()=>{
 const f=await fixture();try{
  const duel=(await f.row('select _init_captain_duel($1) d',[f.room])).d;
  assert.equal(duel.active_side,'done');assert.equal(duel.rolls.length,0);
  assert.equal((await f.row('select count(*)::int n from players where room_id=$1 and is_captain and is_architect',[f.room])).n,2);
  await f.db.query("insert into players(room_id,nickname,team_side) values($1,'Third','A')",[f.room]);
  assert.equal((await f.row('select _init_captain_duel($1) d',[f.room])).d.active_side,'A');
  await f.db.query("update rooms set phase='team_reveal' where id=$1",[f.room]);await f.as(f.users[0]);
  let result;for(let i=0;i<60;i++){result=(await f.row('select roll_captain_dice($1) d',[f.room])).d;if(result.active_side==='done')break;}
  assert.equal(result.active_side,'done');assert.ok(result.rolls.every(roll=>roll.player_id!==f.players[1]));
  assert.equal((await f.row('select is_captain from players where id=$1',[f.players[1]])).is_captain,true);
 }finally{await f.db.close();}
});
test('Pong orientation is host-only, locked after start, resets readiness and survives rematch',async()=>{
 const f=await fixture('pong');try{
  await f.db.query('update room_minigames set starts_at=null where id=$1',[f.mg]);
  await f.db.query("insert into game_ready values($1,'minigame:'||$2::text,true,now())",[f.room,f.mg]);
  await f.as(f.users[1]);await assert.rejects(f.db.query("select set_pong_orientation($1,'rotated')",[f.mg]),/not_host/);
  await f.as(f.users[0]);await assert.rejects(f.db.query("select set_pong_orientation($1,'bad')",[f.mg]),/invalid_pong_orientation/);
  await f.db.query("select set_pong_orientation($1,'rotated')",[f.mg]);
  assert.equal((await f.row('select ready from game_ready')).ready,false);
  const replay=await f.row("insert into room_minigames(room_id,kind,status,rematch_of) values($1,'pong','live',$2) returning pong_orientation",[f.room,f.mg]);assert.equal(replay.pong_orientation,'rotated');
  await f.db.query('update room_minigames set starts_at=now() where id=$1',[f.mg]);await assert.rejects(f.db.query("select set_pong_orientation($1,'classic')",[f.mg]),/configuration_closed/);
  assert.equal((await f.row("select has_function_privilege('anon','set_pong_orientation(uuid,text)','execute') allowed")).allowed,false);
 }finally{await f.db.close();}
});
test('a bot finishing Survivor also waits for the other team',async()=>{
 const f=await fixture('survivor_memory');try{
  await f.db.query('update players set is_bot=true where id=$1',[f.players[1]]);
  await f.db.query("update room_minigames set survivor_state=$2 where id=$1",[f.mg,{A:{row:2},B:{row:6}}]);
  await f.db.query('insert into survivor_secrets values($1,array[0,0,0,0,0,0,0],2,3)',[f.mg]);
  await f.as(f.users[0]);await f.db.query('select bot_survivor_step($1)',[f.room]);
  const game=await f.row('select status,survivor_state from room_minigames where id=$1',[f.mg]);
  assert.equal(game.status,'live');assert.equal(game.survivor_state.B.row,7);assert.ok(game.survivor_state.B.finished_ms>=0);
  assert.deepEqual(await f.scores(),[0,0]);
 }finally{await f.db.close();}
});
test('two bot captains advance together and equal finishing times do not choose an arbitrary side',async()=>{
 const f=await fixture('survivor_memory');try{
  await f.db.query('update players set is_bot=true where room_id=$1',[f.room]);
  await f.db.query('update room_minigames set survivor_state=$2 where id=$1',[f.mg,{A:{row:6},B:{row:6}}]);
  await f.db.query('insert into survivor_secrets values($1,array[0,0,0,0,0,0,0],2,3)',[f.mg]);
  await f.as(f.users[0]);await f.db.query('select bot_survivor_step($1)',[f.room]);
  const game=await f.row('select status,winner_side,survivor_state from room_minigames where id=$1',[f.mg]);
  assert.equal(game.status,'done');assert.equal(game.survivor_state.A.row,7);assert.equal(game.survivor_state.B.row,7);
  assert.equal(game.winner_side,null);assert.deepEqual(await f.scores(),[0,0]);
 }finally{await f.db.close();}
});
