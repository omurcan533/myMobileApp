import {pongDirections} from '../lib/pongPresentation.ts';
import * as pongConnection from '../lib/pongConnection.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const frame=(tick,extra={})=>({x:0.5,y:0.5,scoreA:0,scoreB:0,a1:'a',a2:'a',b1:'b',b2:'c',tick:new Date(tick).toISOString(),...extra});
const flush=async()=>{for(let i=0;i<4;i++)await new Promise(setImmediate);};
function nodes(tree,type){
 if(!tree||typeof tree!=='object')return [];
 if(Array.isArray(tree))return tree.flatMap(t=>nodes(t,type));
 return [...(tree.type===type?[tree]:[]),...nodes(tree.props?.children,type)];
}

// Execute the real component with deterministic hook, network and timer adapters.
function mount({live=false,startsAt=new Date(1000).toISOString(),endpoint,getSession,emitClose=true}={}){
 const slots=[],pending=new Map(),listeners=new Map(),timers=new Map(),calls=[],sockets=[],timings=[],fetches=[];
 let sessionCalls=0;
 const WebSocket=class {
  constructor(url){this.url=url;this.readyState=1;this.sent=[];sockets.push(this);}
  send(payload){this.sent.push(JSON.parse(payload));}
  open(){this.readyState=1;this.onopen?.();}
  close(){this.readyState=3;if(emitClose)this.onclose?.();}
  message(message){this.onmessage?.({data:JSON.stringify(message)});}
 };
 let index=0,dirty=false,nextTimer=1,subscriptions=0,removed=0,serverClock=20000,monotonicClock=20000;
 const equal=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
 const react={__esModule:true,Fragment:'Fragment',memo:f=>f,
  createElement:(type,props,...children)=>({type,props:{...props,children}}),
  useState(initial){const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],v=>{const next=typeof v==='function'?v(slots[i]):v;if(!Object.is(slots[i],next)){slots[i]=next;dirty=true;}}];},
  useRef(initial){const i=index++;return slots[i]??={current:initial};},
  useMemo(fn,deps){const i=index++;if(!slots[i]||!equal(slots[i].deps,deps))slots[i]={deps,value:fn()};return slots[i].value;},
  useCallback(fn,deps){return react.useMemo(()=>fn,deps);},
  useEffect(fn,deps){const i=index++;if(!slots[i]||!equal(slots[i].deps,deps))pending.set(i,{fn,deps});},
 };react.default=react;
 const channel={on(_kind,{event},fn){listeners.set(event,fn);return this;},subscribe(){subscriptions++;return this;},send:async()=>{}};
 const supabase={auth:{getSession:()=>{sessionCalls++;return getSession?getSession():Promise.resolve({data:{session:{access_token:'test-token'}}});}},channel:()=>channel,removeChannel:async()=>{removed++;},
  rpc:async(name,args)=>{calls.push([name,args]);return {data:frame(1000,{modeA:'solo',modeVotes:{a:'solo'}}),error:null};},
  from:()=>({select:()=>({eq:()=>({single:()=>new Promise(()=>{})})})}),
 };
 const modules={
  '@expo/vector-icons':{Ionicons:'Ionicons'},
  '../hooks/usePongControls':{usePongControls:()=>({controls:{layout:'row',swapped:false},loaded:true,error:false,change(){}})},
  '../lib/pongPresentation':{pongDirections},
  '../lib/pongConnection':pongConnection,
  '../lib/api':{api:{setPongOrientation:async(...args)=>calls.push(['orientation',...args])}},
  react,'react-native':{Platform:{OS:'web'},Pressable:'Pressable',View:'View',StyleSheet:{create:x=>x},useWindowDimensions:()=>({width:390,height:844})},
  '../lib/i18n':{useLanguage(){},getLanguage:()=> 'en'},'../lib/supabase':{supabase},'./PongArena':{PongArena:'PongArena'},
  '../lib/serverTime':{serverNow:()=>serverClock},'./ui':new Proxy({},{get:(_,k)=>k}),
  '../lib/theme':{alpha:()=>'',colors:{cyan:'#fff',gold:'#fff',mint:'#fff'}},'./PlayLayout':{usePlaySize:()=>({active:false})},
  '../lib/pongDiagnostics':{createPongDiagnostics:()=>()=>{}},
 };
 const addTimer=(fn,ms,repeat=false)=>{const id=nextTimer++;timers.set(id,{fn,ms,repeat});return id;};
 const exports={};
 const source=ts.transpileModule(readFileSync(new URL('../components/PongDuel.tsx',import.meta.url),'utf8')+'\nexport { PongMatch };',{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
 vm.runInNewContext(source,{exports,process:{env:{EXPO_PUBLIC_PONG_SERVER_URL:endpoint}},WebSocket,AbortController,
  fetch:async(url,options)=>{fetches.push({url,options});return {ok:true};},require:name=>{assert.ok(name in modules,name);return modules[name];},setInterval:(fn,ms)=>addTimer(fn,ms,true),clearInterval:id=>timers.delete(id),setTimeout:addTimer,clearTimeout:id=>timers.delete(id),performance:{now:()=>monotonicClock},console});
 const me={id:'a',user_id:'ua',nickname:'A',team_side:'A',is_host:false};
 const props={live,onTimingChange:timing=>timings.push(timing),mg:{id:'game',starts_at:startsAt,pong_state:frame(1000)},ctx:{me,data:{room:{paused:false,phase_ends_at:new Date(300000).toISOString()},players:[me,{id:'b',user_id:'ub',nickname:'B',team_side:'A'},{id:'c',nickname:'C',team_side:'B'}]}}};
 return {props,calls,timers,sockets,timings,fetches,
  get sessionCalls(){return sessionCalls;},
  fire(ms){for(const [id,timer]of [...timers])if(timer.ms===ms){if(!timer.repeat)timers.delete(id);timer.fn();}},
  setServerClock(value){serverClock=value;},
  setMonotonicClock(value){monotonicClock=value;},
  get subscriptions(){return subscriptions;},get removed(){return removed;},
  broadcast:state=>listeners.get('pong_frame')({payload:{state}}),
  render(){let tree;let attempts=0;do{dirty=false;index=0;tree=exports.PongMatch(props);assert.ok(++attempts<10,'render must settle');}while(dirty);for(const [i,e]of pending){slots[i]?.cleanup?.();slots[i]={deps:e.deps,cleanup:e.fn()};}pending.clear();return tree;},
  close(){for(const slot of slots)slot?.cleanup?.();},
 };
}

test('Pong rejects stale room snapshots after a newer broadcast, but accepts the next authoritative frame',()=>{
 const h=mount();try{
  h.render();h.broadcast(frame(3000,{scoreA:2}));
  assert.equal(nodes(h.render(),'PongArena')[0].props.state.scoreA,2);
  h.props.mg={...h.props.mg,pong_state:frame(2000,{scoreA:1})};
  assert.equal(nodes(h.render(),'PongArena')[0].props.state.scoreA,2);
  h.props.mg={...h.props.mg,pong_state:frame(4000,{scoreA:3})};
  assert.equal(nodes(h.render(),'PongArena')[0].props.state.scoreA,3);
  assert.equal(h.subscriptions,1,'state refreshes must not reconnect broadcast');
 }finally{h.close();}
 assert.equal(h.removed,1);
 assert.equal(h.timers.size,0);
});

test('a mode-choice reply with the same tick survives unrelated renders and unchanged room props',async()=>{
 const h=mount({live:true,startsAt:null});try{
  const tree=h.render();const choice=nodes(tree,'Tap')[0];
  choice.props.onPress();await flush();
  const after=h.render();
  const serialized=JSON.stringify(after);
  assert.ok(serialized.includes('1 player'),'confirmed choice must be visible');
  assert.equal(h.calls[0][0],'pong_choose_mode');
  // The solo mode removes the second team-A paddle label.
  assert.ok(serialized.includes('▲▼'));
  assert.ok(JSON.stringify(h.render()).includes('▲▼'));
  assert.equal(h.subscriptions,1);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('Pong releases a held direction when paused and clears its heartbeat on teardown',async()=>{
 const h=mount({live:true});try{
  let tree=h.render();
  const control=nodes(tree,'Pressable').find(n=>n.props.onPressIn);
  assert.ok(control);control.props.onPressIn();await flush();h.render();
  assert.ok(h.calls.some(([name,args])=>name==='pong_set_held'&&args.p_pressed===true));
  h.props.ctx={...h.props.ctx,data:{...h.props.ctx.data,room:{...h.props.ctx.data.room,paused:true}}};
  tree=h.render();await flush();
  assert.ok(h.calls.some(([name,args])=>name==='pong_set_held'&&args.p_pressed===false));
  assert.ok(![...h.timers.values()].some(t=>t.ms===1200),'release must stop the hold heartbeat');
  assert.equal(h.subscriptions,1);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});


test('dedicated Pong sends controls over the socket and ignores legacy broadcast frames',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong'});try{
  h.render();await flush();
  const socket=h.sockets[0];
  socket.open();
  assert.equal(socket.sent[0].type,'join');
  assert.equal(socket.sent[0].token,'test-token');
  socket.message({type:'frame',state:frame(2000,{scoreA:1}),paused:false});
  const tree=h.render();
  const arena=nodes(tree,'PongArena')[0];
  assert.equal(arena.props.renderDelayMs,115);
  socket.message({type:'pong',id:19960,serverTime:80000});
  assert.equal(arena.props.now(),80020);
  const control=nodes(h.render(),'Pressable').find(n=>n.props.onPressIn);
  assert.equal(control.props.disabled,false);
  control.props.onPressIn();
  control.props.onPressOut();
  assert.deepEqual(socket.sent.filter(m=>m.type==='hold').map(m=>[m.type,m.direction,m.pressed]),[
   ['hold',-1,true],['hold',-1,false],
  ]);
  h.broadcast(frame(5000,{scoreA:4}));
  assert.equal(nodes(h.render(),'PongArena')[0].props.state.scoreA,1);
  socket.message({type:'finished',state:frame(6000,{scoreA:5})});
  assert.equal(nodes(h.render(),'PongArena')[0].props.state.scoreA,5);
  assert.deepEqual(h.calls,[]);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});
test('a clock correction cannot strand Pong at the end of the initial countdown',()=>{
 const h=mount({live:true,startsAt:new Date(21000).toISOString()});try{
  assert.equal(nodes(h.render(),'PongArena')[0].props.playing,false);
  const boundary=[...h.timers.values()].find(timer=>timer.ms===1001);
  assert.ok(boundary);
  h.setServerClock(20980);boundary.fn();
  assert.equal(nodes(h.render(),'PongArena')[0].props.playing,false);
  const interval=[...h.timers.values()].find(timer=>timer.ms===120);
  assert.ok(interval,'keep sampling when the estimate has not yet reached the boundary');
  h.setServerClock(21100);interval.fn();
  assert.equal(nodes(h.render(),'PongArena')[0].props.playing,true);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('Pong shows connection waiting without a fake countdown or playable controls, then starts after readiness',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong'});try{
  h.props.mg.pong_bootstrap_pending=true;
  h.render();await flush();const socket=h.sockets[0];socket.open();
  socket.message({type:'frame',state:frame(20000),paused:false});
  socket.message({type:'pong',id:20000,serverTime:20000});
  let tree=h.render();
  assert.match(JSON.stringify(tree),/The match clock has not started yet/);
  assert.equal(nodes(tree,'PongArena')[0].props.playing,false);
  assert.ok(nodes(tree,'Pressable').filter(n=>n.props.onPressIn).every(n=>n.props.disabled));
  assert.ok(!JSON.stringify(tree).includes('Get ready! Match starting'));
  h.props.mg={...h.props.mg,pong_bootstrap_pending:false,starts_at:new Date(23000).toISOString()};
  tree=h.render();assert.ok(JSON.stringify(tree).includes('Get ready! Match starting'));
  assert.equal(nodes(tree,'PongArena')[0].props.playing,false);
  h.setMonotonicClock(23100);[...h.timers.values()].find(timer=>timer.ms===120).fn();
  tree=h.render();assert.equal(nodes(tree,'PongArena')[0].props.playing,true);
  assert.ok(nodes(tree,'Pressable').filter(n=>n.props.onPressIn).every(n=>!n.props.disabled));
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('Pong countdown and court use the same socket clock even when the general clock is behind',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong',startsAt:new Date(23000).toISOString()});
 const countdown=tree=>nodes(tree,'View').find(n=>n.props.testID==='pong-start-countdown');
 try{
  h.render();await flush();const socket=h.sockets[0];socket.open();
  socket.message({type:'frame',state:frame(20000),paused:false});
  assert.equal(nodes(h.render(),'PongArena')[0].props.playing,false,'wait for an actual socket clock sample');
  socket.message({type:'pong',id:19900,serverTime:20750});
  h.render();
  const interval=[...h.timers.values()].find(timer=>timer.ms===120);
  h.setMonotonicClock(22199);interval.fn();
  let tree=h.render(),arena=nodes(tree,'PongArena')[0];
  assert.equal(nodes(countdown(tree),'Text')[0].props.children[0],1);
  assert.equal(arena.props.now(),22999);
  assert.equal(arena.props.playing,false);assert.equal(arena.props.waitingForStart,true);
  // A moving frame can reach React before the countdown boundary callback.
  socket.message({type:'frame',state:frame(23010,{x:0.52}),paused:false});
  tree=h.render();assert.equal(nodes(tree,'PongArena')[0].props.waitingForStart,true);
  h.setMonotonicClock(22201);interval.fn();tree=h.render();arena=nodes(tree,'PongArena')[0];
  assert.equal(countdown(tree),undefined);
  assert.equal(arena.props.playing,true);assert.equal(arena.props.waitingForStart,false);
  socket.message({type:'pong',id:22201,serverTime:22900});
  tree=h.render();
  assert.equal(countdown(tree),undefined,'a later clock estimate cannot bring the countdown back');
  assert.equal(nodes(tree,'PongArena')[0].props.playing,true);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

const readyPacket=(extra={})=>({type:'frame',matchId:'game',state:frame(20000),paused:false,
 serverTime:20000,startsAt:new Date(23000).toISOString(),endsAt:new Date(323000).toISOString(),...extra});

test('first socket frame supplies the countdown and deadline even if the room snapshot never refreshes',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong',startsAt:null});
 try{
  h.props.startRequested=true;h.props.ctx.data.room.phase_ends_at=null;
  h.render();await flush();assert.equal(h.sockets.length,1,'host connects as soon as its start request succeeds');
  const socket=h.sockets[0];socket.open();socket.message(readyPacket());
  let tree=h.render();
  assert.ok(!JSON.stringify(tree).includes('The match clock has not started yet'));
  assert.equal(h.timings.length,1);assert.equal(h.timings[0].endsAt,new Date(323000).toISOString());
  assert.ok(JSON.stringify(tree).includes('Get ready! Match starting'));
  h.setMonotonicClock(23001);h.fire(120);tree=h.render();
  assert.equal(nodes(tree,'PongArena')[0].props.playing,true,'a lost ping cannot strand the game');
  assert.ok(!nodes(tree,'View').some(n=>n.props.testID==='pong-start-countdown'));
  assert.equal(h.props.mg.starts_at,null,'no fake room snapshot was needed');
  const extended=new Date(333000).toISOString();
  socket.message({...readyPacket(),type:'timing',endsAt:extended,serverTime:23001});h.render();
  assert.equal(h.timings.at(-1).endsAt,extended,'resume timing reaches the parent clock');
  socket.message({...readyPacket(),type:'timing',endsAt:extended,serverTime:23001});h.render();
  assert.equal(h.timings.length,2,'unchanged timing does not rerender the parent each frame');
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('stale bootstrap flags and a delayed ping cannot keep a ready match waiting',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong',startsAt:new Date(24000).toISOString()});
 try{
  h.props.mg.pong_bootstrap_pending=true;h.render();await flush();
  const socket=h.sockets[0];socket.open();socket.message(readyPacket());
  h.render();h.setMonotonicClock(23001);h.fire(120);
  assert.equal(nodes(h.render(),'PongArena')[0].props.playing,true,'use the engine start instead of provisional room timing');
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('a stalled session read times out, retries and ignores its late result',async()=>{
 let finishFirst,count=0;
 const valid={data:{session:{access_token:'test-token'}}};
 const h=mount({live:true,endpoint:'wss://game.example/pong',getSession:()=>++count===1?new Promise(resolve=>finishFirst=resolve):Promise.resolve(valid)});
 try{
  h.render();await flush();assert.equal(h.sockets.length,0);
  h.fire(8000);await flush();h.fire(350);await flush();
  assert.equal(h.sessionCalls,2);assert.equal(h.sockets.length,1);
  const socket=h.sockets[0];socket.open();socket.message(readyPacket());h.render();
  finishFirst(valid);await flush();assert.equal(h.sockets.length,1,'retired authentication cannot open another socket');
  h.setMonotonicClock(23001);h.fire(120);assert.equal(nodes(h.render(),'PongArena')[0].props.playing,true);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('a hung WebSocket handshake recovers even when close never emits a callback',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong',emitClose:false});
 try{
  h.render();await flush();const old=h.sockets[0];
  h.fire(12000);h.fire(350);await flush();assert.equal(h.sockets.length,2);
  old.open();old.message(readyPacket());assert.equal(old.sent.length,0);assert.equal(h.timings.length,0);
  const socket=h.sockets[1];socket.open();socket.message(readyPacket());h.render();
  h.setMonotonicClock(23001);h.fire(120);assert.equal(nodes(h.render(),'PongArena')[0].props.playing,true);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('a slow ping can initialize the legacy protocol clock instead of permanently disabling controls',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong'});
 try{
  h.render();await flush();const socket=h.sockets[0];socket.open();
  socket.message({type:'frame',state:frame(20000),paused:false});h.render();
  h.setMonotonicClock(21800);socket.message({type:'pong',id:20000,serverTime:21800});
  assert.equal(nodes(h.render(),'PongArena')[0].props.playing,true);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('long startup offers in-place retry and invalid messages do not disable the frame watchdog',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong'});
 try{
  h.render();await flush();const old=h.sockets[0];h.fire(10000);
  const retry=nodes(h.render(),'Btn').find(n=>n.props.title==='Reconnect');assert.ok(retry);
  retry.props.onPress();h.render();await flush();assert.equal(h.sockets.length,2);
  const socket=h.sockets[1];socket.open();socket.message(readyPacket());h.render();
  h.setMonotonicClock(26001);socket.message({type:'noise'});h.fire(1000);h.fire(350);await flush();
  assert.equal(h.sockets.length,3,'discard unrelated traffic when checking a dead connection');
  old.message(readyPacket());assert.equal(h.timings.length,1,'retired messages never update the game');
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('Pong warms its service during preparation without starting a match or opening an authenticated socket',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong',startsAt:null});
 try{
  h.props.setupOnly=true;h.render();await flush();
  assert.equal(h.fetches.length,1);assert.equal(h.fetches[0].url,'https://game.example/health');
  assert.equal(h.sessionCalls,0);assert.equal(h.sockets.length,0);assert.equal(h.timings.length,0);
 }finally{h.close();}
 assert.equal(h.fetches[0].options.signal.aborted,true);assert.equal(h.timers.size,0);
});

test('Pong timing rejects another match, invalid timestamps and reversed deadlines',()=>{
 const read=message=>pongConnection.readPongTiming(message,'game');
 assert.equal(read({...readyPacket(),matchId:'other'}),null);
 assert.equal(read({...readyPacket(),startsAt:'invalid'}),null);
 assert.equal(read({...readyPacket(),endsAt:new Date(22000).toISOString()}),null);
 assert.equal(read(null),null);assert.equal(read(readyPacket()).matchId,'game');
 assert.equal(pongConnection.pongHealthUrl('ws://localhost:8080/pong?old=1#test'),'http://localhost:8080/health');
});

test('goal notices stay outside the court and clear before the next serve, including late goal packets',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong'});
 const notice=tree=>nodes(tree,'Text').find(n=>n.props.testID==='pong-goal-notice');
 try{
  h.render();await flush();const socket=h.sockets[0];socket.open();
  const packet=extra=>({...readyPacket(),startsAt:new Date(1000).toISOString(),...extra});
  socket.message(packet({state:frame(20000,{vx:0,vy:0})}));h.render();h.render();
  socket.message(packet({state:frame(20001,{scoreA:1,vx:0,vy:0,serveAt:21500})}));
  nodes(h.render(),'PongArena')[0].props.onPresentedScore(1,0);h.render();
  let tree=h.render();assert.ok(notice(tree));
  assert.ok(JSON.stringify(notice(tree)).includes('GOAL · TEAM A'));
  const court=nodes(tree,'View').find(n=>n.props.testID==='pong-court');
  assert.equal(notice(court),undefined,'goal text never occupies the ball’s court');
  assert.ok([...h.timers.values()].some(t=>!t.repeat&&t.ms===1000),'normal notice ends before the 1500ms serve');
  h.fire(1000);assert.equal(notice(h.render()),undefined);

  socket.message(packet({state:frame(20002,{scoreA:1,scoreB:1,vx:0,vy:0,serveAt:20300})}));
  nodes(h.render(),'PongArena')[0].props.onPresentedScore(1,1);h.render();tree=h.render();
  assert.ok(notice(tree));
  assert.ok([...h.timers.values()].some(t=>!t.repeat&&t.ms===200),'late packet caps the notice at serve time minus 100ms');
  socket.message(packet({state:frame(20301,{scoreA:1,scoreB:1,vx:0.46,vy:0.23,serveAt:null}),serverTime:20301}));
  assert.equal(notice(h.render()),undefined,'a resumed ball hides a notice even if its timer callback is delayed');
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('ping replies cannot hide missing game frames and reconnect disables held controls',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong'});
 try{
  h.render();await flush();const socket=h.sockets[0];socket.open();
  socket.message(readyPacket({startsAt:new Date(1000).toISOString()}));h.render();h.render();
  nodes(h.render(),'Pressable').find(n=>n.props.onPressIn).props.onPressIn();h.render();
  h.setMonotonicClock(26001);
  socket.message({type:'pong',id:26001,serverTime:26001});
  h.fire(1000);h.render();h.render();
  assert.equal(nodes(h.render(),'PongArena')[0].props.playing,false);
  assert.ok(![...h.timers.values()].some(t=>t.ms===1200));
  h.fire(350);await flush();assert.equal(h.sockets.length,2);
 }finally{h.close();}
 assert.equal(h.timers.size,0);
});

test('parent receives the same clock offset as the court and final scores override newer speculative frames',async()=>{
 const h=mount({live:true,endpoint:'wss://game.example/pong'});const offsets=[];
 h.props.onClockSync=offset=>offsets.push(offset);
 try{
  h.render();await flush();const socket=h.sockets[0];socket.open();
  socket.message(readyPacket({serverTime:80000,startsAt:new Date(1000).toISOString()}));h.render();
  assert.equal(20000+offsets.at(-1),nodes(h.render(),'PongArena')[0].props.now());
  socket.message({type:'pong',id:19960,serverTime:80000});h.render();
  assert.equal(20000+offsets.at(-1),nodes(h.render(),'PongArena')[0].props.now());
  socket.message({type:'frame',state:frame(81000,{scoreA:2})});h.render();
  socket.message({type:'finished',state:frame(80900,{scoreA:1})});
  const arena=nodes(h.render(),'PongArena')[0];
  assert.equal(arena.props.state.scoreA,1);assert.equal(arena.props.playing,false);
 }finally{h.close();}
});

test('the header clock advances monotonically and ignores corrections to the unrelated room clock',()=>{
 let value,effect,callback,general=1000,monotonic=500;
 const react={useState(init){value??=init();return[value,next=>value=next];},useEffect(fn){effect=fn;}};
 const exports={};
 const source=ts.transpileModule(readFileSync(new URL('../hooks/useNow.ts',import.meta.url),'utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 vm.runInNewContext(source,{exports,require:name=>name==='react'?react:{serverNow:()=>general},
  performance:{now:()=>monotonic},setInterval:fn=>{callback=fn;return 1;},clearInterval(){}});
 assert.equal(exports.useNow(1000,10000),10500);effect();
 general=-50000;monotonic=1500;callback();
 assert.equal(exports.useNow(1000,10000),11500);
 assert.equal(exports.useNow(1000,null),-50000,'other games retain their existing server clock');
});
