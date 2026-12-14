import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { createGameServer } from '../game-server/main.mjs';
import { advancePong, controlSlot } from '../game-server/pong.mjs';

const id = '6fdd0f16-60de-4b5c-a5bb-fe851e2f42f2';
const state = (overrides = {}) => ({
  x: 0.5, y: 0.5, ay: 0.5, by: 0.5, vx: 0.46, vy: 0, scoreA: 0, scoreB: 0,
  a1: 'alice', a2: 'ally', b1: 'bob', b2: 'bob', modeA: 'duo', modeB: 'solo',
  tick: new Date().toISOString(), ...overrides,
});

test('Pong assigns solo and duo directions, tracks saves and settles a goal before the next serve', () => {
  const frame = state({ x: 0.93, controllerB: 'bob' });
  assert.equal(controlSlot(frame, 'watcher', 1), null);
  assert.equal(controlSlot(frame, 'alice', 1), null);
  assert.deepEqual(controlSlot(frame, 'bob', -1), { side: 'B', flag: 'holdBUp' });
  assert.deepEqual(controlSlot(frame, 'bob', 1), { side: 'B', flag: 'holdBDown' });
  advancePong(frame, 1 / 60, Date.now());
  assert.ok(frame.vx < 0);
  assert.equal(frame.savesB, 1);
  frame.x = 0.001;
  frame.scoreB = 4;
  advancePong(frame, 1 / 60, Date.now());
  assert.equal(frame.scoreB, 5);
  assert.equal(frame.x, 0.5);
  assert.deepEqual(frame.goalsByPlayer, { bob: 1 });
  advancePong(frame, 1 / 60, Date.now());
  assert.equal(frame.x, 0.5);
});

test('Pong holds the ball for 1.5 seconds after a goal while paddles can still move', () => {
  const now = 100_000;
  const frame = state({ x: 0.999, y: 0.9, holdAUp: true, holdAUpAt: new Date(now).toISOString() });
  advancePong(frame, 1 / 60, now);
  assert.equal(frame.scoreA, 1);
  assert.equal(frame.serveAt, now + 1500);
  const previousPaddle = frame.ay;
  advancePong(frame, 1 / 60, now + 1499);
  assert.equal(frame.x, 0.5);
  assert.equal(frame.vx, 0);
  assert.ok(frame.ay < previousPaddle);
  advancePong(frame, 1 / 60, now + 1500);
  assert.equal(frame.x, 0.5);
  assert.equal(frame.vx, -0.46);
  advancePong(frame, 1 / 60, now + 1517);
  assert.ok(frame.x < 0.5);
});

test('new Pong serves vary vertically while preserving the server-authoritative horizontal direction', () => {
  let up = false;
  let down = false;
  for (let i = 0; i < 256; i++) {
    const serveDirection = i % 2 === 0 ? 1 : -1;
    const frame = state({vx:0,vy:0,serveAt:1500,serveDirection});
    advancePong(frame,1/60,1499);
    assert.equal(frame.vx,0,'a serve must not begin before its scheduled time');
    advancePong(frame,1/60,1500);
    assert.equal(frame.vx,serveDirection*0.46);
    assert.ok(Math.abs(frame.vy)>=0.16 && Math.abs(frame.vy)<=0.28,'vertical angle stays playable');
    up ||= frame.vy<0;
    down ||= frame.vy>0;
    assert.equal(frame.serveAt,null);
  }
  assert.ok(up&&down,'multiple serves should be able to travel up or down');
});

test('two players and a spectator receive authoritative WebSocket frames and only owners can move a paddle', { timeout: 9000 }, async () => {
  const finishes = [];
  let endsAt = Date.now() + 4300;
  const server = createGameServer({
    async player(match, token) {
      assert.equal(match, id);
      if (!['alice', 'bob', 'watcher'].includes(token)) throw Error('Denied');
      return token;
    },
    async sync(match, _owner, packet) {
      assert.equal(match, id);
      if (Date.now() >= endsAt && packet) {
        finishes.push(packet);
        return { status: 'done', state: packet };
      }
      return {
        status: 'live', state: packet ?? state(), paused: false,
        startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(endsAt).toISOString(),
      };
    },
  });
  const connections = [];
  await new Promise(resolve => server.server.listen(0, '127.0.0.1', resolve));
  const { port } = server.server.address();
  const connect = async token => {
    const socket = new WebSocket('ws://127.0.0.1:' + port + '/pong');
    connections.push(socket);
    const messages = [];
    socket.addEventListener('message', event => messages.push(JSON.parse(event.data)));
    await once(socket, 'open');
    socket.send(JSON.stringify({ type: 'join', match: id, token }));
    return { socket, messages, latest: () => messages.findLast(message=>message.state)?.state };
  };
  const check = async (predicate, timeout = 2000) => {
    const limit = Date.now() + timeout;
    while (Date.now() < limit) {
      if (predicate()) return;
      await delay(15);
    }
    assert.fail('Expected WebSocket frame did not arrive');
  };
  const hold = (client, direction, pressed) => client.socket.send(JSON.stringify({ type: 'hold', direction, pressed }));
  try {
    const intruder = await connect('intruder');
    assert.equal((await once(intruder.socket, 'close'))[0].code, 4003);
    const [alice, bob, watcher] = await Promise.all(['alice', 'bob', 'watcher'].map(connect));
    await check(() => watcher.latest() && alice.latest() && bob.latest());
    const initial=alice.messages.find(message=>message.type==='frame');
    assert.equal(initial.matchId,id);assert.ok(Number.isFinite(initial.serverTime));
    assert.ok(Number.isFinite(Date.parse(initial.startsAt)));assert.equal(Date.parse(initial.endsAt),endsAt);
    const sent = Date.now();
    alice.socket.send(JSON.stringify({ type: 'ping', id: 123 }));
    await check(() => alice.messages.some(message => message.type === 'pong'));
    const ping = alice.messages.find(message => message.type === 'pong');
    assert.equal(ping.id, 123);
    assert.ok(ping.serverTime >= sent && ping.serverTime <= Date.now());
    hold(watcher, -1, true);
    hold(alice, 1, true);
    await delay(100);
    assert.equal(watcher.latest().ay, 0.5);
    hold(alice, -1, true);
    await check(() => bob.latest().ay < 0.47);
    hold(alice, -1, false);
    await check(() => watcher.latest().holdAUp === false);
    const settledA = watcher.latest().ay;
    hold(bob, 1, true);
    await check(() => watcher.latest().by > 0.53);
    bob.socket.close();
    await check(() => watcher.latest().holdBDown === false);
    const settledB = watcher.latest().by;
    await delay(100);
    assert.equal(watcher.latest().ay, settledA);
    assert.equal(watcher.latest().by, settledB);
    const sharedFrame = watcher.latest();
    await check(() => alice.messages.some(message => message.state?.tick === sharedFrame.tick));
    assert.deepEqual(alice.messages.find(message => message.state?.tick === sharedFrame.tick).state, sharedFrame);
    endsAt = Date.now() + 200;
    await check(() => watcher.messages.some(message => message.type === 'finished'), 3500);
    assert.equal(finishes.length, 1);
  } finally {
    for (const socket of connections) socket.close();
    await server.close();
  }
});

test('Pong honors a refreshed startup time and starts itself without a pause toggle', {timeout:7000}, async()=>{
 const started=Date.now();
 const actualStart=started+1000;
 const server=createGameServer({
  player:async()=> 'alice',
  sync:async(_id,_owner,packet)=>({status:'live',state:packet??state(),paused:false,
   // A later checkpoint corrects the initial cached countdown boundary.
   startsAt:new Date(packet?actualStart:started+60_000).toISOString(),endsAt:new Date(started+30_000).toISOString()}),
 });
 await new Promise(resolve=>server.server.listen(0,'127.0.0.1',resolve));
 const socket=new WebSocket('ws://127.0.0.1:'+server.server.address().port+'/pong');
 const frames=[];socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.state)frames.push(m.state);});
 try{
  await once(socket,'open');socket.send(JSON.stringify({type:'join',match:id,token:'alice'}));
  const end=Date.now()+3500;
  while(Date.now()<end&&!frames.some(f=>Math.abs(f.x-0.5)>0.03))await delay(20);
  assert.ok(frames.some(f=>Math.abs(f.x-0.5)>0.03),'updated metadata must unlock physics');
  assert.ok(frames.filter(f=>Date.parse(f.tick)<actualStart).every(f=>f.x===0.5));
 }finally{socket.close();await server.close();}
});

test('Pong starts after engine readiness with a database clock ten seconds ahead of Node', {timeout:6000},async()=>{
 let startsAt,endsAt;
 const server=createGameServer({
  player:async()=> 'alice',
  async sync(_id,_owner,packet){
   if(!packet){await delay(250);startsAt=Date.now()+10_000+600;endsAt=startsAt+300_000;}
   return {status:'live',state:packet??state(),paused:false,serverTime:new Date(Date.now()+10_000).toISOString(),
    startsAt:new Date(startsAt).toISOString(),endsAt:new Date(endsAt).toISOString()};
  },
 });
 await new Promise(resolve=>server.server.listen(0,'127.0.0.1',resolve));
 const socket=new WebSocket('ws://127.0.0.1:'+server.server.address().port+'/pong');
 const messages=[];socket.addEventListener('message',event=>messages.push(JSON.parse(event.data)));
 const check=async predicate=>{const until=Date.now()+2200;while(!predicate()&&Date.now()<until)await delay(15);assert.ok(predicate());};
 try{
  await once(socket,'open');socket.send(JSON.stringify({type:'join',match:id,token:'alice'}));
  await check(()=>messages.some(m=>m.type==='frame'));
  const frames=()=>messages.filter(m=>m.type==='frame');
  assert.equal(frames()[0].state.x,0.5);
  const connected=Date.now();
  socket.send(JSON.stringify({type:'ping',id:42}));await check(()=>messages.some(m=>m.type==='pong'));
  assert.ok(Math.abs(messages.find(m=>m.type==='pong').serverTime-Date.now()-10_000)<200);
  await check(()=>frames().some(m=>Math.abs(m.state.x-0.5)>0.02));
  assert.ok(Date.now()-connected<1500,'a clock difference cannot add ten seconds before physics');
  assert.equal(endsAt-startsAt,300_000);
  socket.send(JSON.stringify({type:'hold',direction:-1,pressed:true}));
  await check(()=>frames().at(-1).state.ay<0.47);
 }finally{socket.close();await server.close();}
});

test('the socket delivers changed pause and resume deadlines without a room refetch or reconnect', {timeout:6000},async()=>{
 let startsAt=Date.now()+1000,endsAt=startsAt+300_000,paused=false;
 const server=createGameServer({player:async()=> 'alice',sync:async(_id,_owner,packet)=>({status:'live',state:packet??state(),paused,
  serverTime:new Date().toISOString(),startsAt:new Date(startsAt).toISOString(),endsAt:new Date(endsAt).toISOString()})});
 await new Promise(resolve=>server.server.listen(0,'127.0.0.1',resolve));
 const socket=new WebSocket('ws://127.0.0.1:'+server.server.address().port+'/pong');
 const messages=[];socket.addEventListener('message',event=>messages.push(JSON.parse(event.data)));
 const check=async predicate=>{const until=Date.now()+2200;while(!predicate()&&Date.now()<until)await delay(15);assert.ok(predicate());};
 try{
  await once(socket,'open');socket.send(JSON.stringify({type:'join',match:id,token:'alice'}));
  await check(()=>messages.some(m=>m.type==='frame'));
  const ready=messages.find(m=>m.type==='frame');assert.equal(ready.endsAt,new Date(endsAt).toISOString());
  paused=true;await check(()=>messages.some(m=>m.type==='timing'&&m.paused));
  startsAt+=1000;endsAt+=1000;paused=false;
  await check(()=>messages.some(m=>m.type==='timing'&&!m.paused&&m.endsAt===new Date(endsAt).toISOString()));
  const timing=messages.findLast(m=>m.type==='timing');
  assert.equal(timing.matchId,id);assert.equal(timing.startsAt,new Date(startsAt).toISOString());
  assert.ok(Number.isFinite(timing.serverTime));assert.equal(socket.readyState,WebSocket.OPEN);
 }finally{socket.close();await server.close();}
});

test('a checkpoint arriving after timeout waits for the final simulated goal', {timeout:9000},async()=>{
 let endsAt=0;const packets=[];let delayed=false;
 const app=createGameServer({
  async player(){return 'alice';},
  async sync(_id,_owner,packet){
   if(!packet){
    const now=Date.now();endsAt=now+1000;
    return {status:'live',state:state({x:0.57,y:0.9,vx:0.46,vy:0}),paused:false,
     startsAt:new Date(now-100).toISOString(),endsAt:new Date(endsAt).toISOString()};
   }
   packets.push(packet);
   if(!delayed){delayed=true;await delay(450);}
   const done=Date.now()>=endsAt&&Date.parse(packet.tick)>=endsAt;
   return {status:done?'done':'live',state:packet,paused:false,
    startsAt:new Date(endsAt-1100).toISOString(),endsAt:new Date(endsAt).toISOString()};
  },
 });
 let socket;
 try{
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  socket=new WebSocket('ws://127.0.0.1:'+app.server.address().port+'/pong');
  const messages=[];socket.addEventListener('message',event=>messages.push(JSON.parse(event.data)));
  await once(socket,'open');socket.send(JSON.stringify({type:'join',match:id,token:'alice'}));
  await once(socket,'close');
  assert.equal(packets[0].scoreA,0,'first checkpoint precedes the goal');
  const final=messages.find(message=>message.type==='finished');
  assert.ok(final);assert.equal(final.state.scoreA,1);
  assert.equal(Date.parse(final.state.tick),endsAt);
 }finally{socket?.close();await app.close();}
});
