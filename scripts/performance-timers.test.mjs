import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Run the real hook/component against deterministic clocks, without a live room.
function mount(file,modules={}){
 const slots=[],effects=new Map(),pending=[],timers=new Map();let index=0,next=0,now=5000;
 const same=(a,b)=>a&&b&&a.length===b.length&&a.every((value,i)=>Object.is(value,b[i]));
 const react={useState(initial){const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],update=>{slots[i]=typeof update==='function'?update(slots[i]):update;}];},useRef(initial){const i=index++;return slots[i]??={current:initial};},useCallback(fn){index++;return fn;},useEffect(fn,deps){const i=index++;const old=effects.get(i);if(!same(old?.deps,deps))pending.push(()=>{old?.cleanup?.();effects.set(i,{deps,cleanup:fn()});});}};
 const timer=(fn,ms,repeat)=>{const id=++next;timers.set(id,{fn,ms,repeat});return id;};
 const exports={};
 const source=readFileSync(file,'utf8')+(file.includes('TugOfWar')?'\nexport {TugActionArea};':'');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{exports,
  require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})}:modules[name]??{},
  performance:{now:()=>now},Date:class extends Date{static now(){return now;}},
  setInterval:(fn,ms)=>timer(fn,ms,true),clearInterval:id=>timers.delete(id),setTimeout:(fn,ms)=>timer(fn,ms,false),clearTimeout:id=>timers.delete(id),
 });
 return {timers,setNow:value=>{now=value;},now:()=>now,
  fire(ms){for(const [id,timer] of [...timers])if(timer.ms===ms){if(!timer.repeat)timers.delete(id);timer.fn();}},
  render(name,...args){index=0;const tree=exports[name](...args);while(pending.length)pending.shift()();return tree;},
  close(){for(const effect of effects.values())effect.cleanup?.();},
 };
}
test('an unused shared clock creates no interval, and disabling an active clock clears it',()=>{
 const h=mount('hooks/useNow.ts',{'../lib/serverTime':{serverNow:()=>5000}});
 h.render('useNow',100,null,false);assert.equal(h.timers.size,0);
 h.render('useNow',100,null,true);assert.equal(h.timers.size,1);
 h.render('useNow',100,null,false);assert.equal(h.timers.size,0);h.close();
});

test('PartyBreak has no empty one-second clock, polls slower when idle and skips background polls',async()=>{
 let event=null,calls=0;const native={currentState:'active',addEventListener:()=>({remove(){}})};
 const h=mount('components/PartyBreak.tsx',{'../lib/i18n':{translate:value=>value},'react-native':{AppState:native,Platform:{OS:'web'}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({bottom:0})},'../lib/api':{api:{partyEventCurrent:async()=>{calls++;return event;}}}});
 const props={roomId:'room',players:[],myId:'me',isHost:false,canStart:false,autoOffer:false,compact:true};
 const flush=()=>new Promise(setImmediate);
 h.render('PartyBreak',props);assert.ok([...h.timers.values()].some(t=>t.ms===5000));assert.ok(![...h.timers.values()].some(t=>t.ms===1000));
 h.fire(0);await flush();h.render('PartyBreak',props);const previous=calls;native.currentState='background';h.fire(5000);await flush();assert.equal(calls,previous);
 native.currentState='active';event={id:'eye',kind:'eye_duel',created_at:new Date(0).toISOString(),votes:[]};h.fire(5000);await flush();h.render('PartyBreak',props);
 assert.ok([...h.timers.values()].some(t=>t.ms===2500));assert.ok([...h.timers.values()].some(t=>t.ms===1000));h.close();assert.equal(h.timers.size,0);
});
test('Tug status runs at one second, reflex animation owns 40ms, and pause/result stop visual clocks',()=>{
 const channel={on(){return this;},subscribe(){return this;}};
 const modules={'../lib/i18n':{useLanguage(){},getLanguage:()=> 'tr'},'react-native':{StyleSheet:{create:x=>x},useWindowDimensions:()=>({width:390,height:844})},'../lib/api':{api:{}},'../lib/supabase':{supabase:{channel:()=>channel,removeChannel:()=>Promise.resolve()}},'./ui':{View:'View',Card:'Card',Text:'Text',Title:'Title',Muted:'Muted'},'./PlayLayout':{usePlaySize:()=>({active:true,width:390,height:500})},'../lib/theme':{colors:{},teamColor:()=> '#fff'},'../lib/serverTime':{serverNow:()=>5000}};
 const h=mount('components/TugOfWar.tsx',modules);
 const props={event:{id:'tug',created_at:new Date(0).toISOString(),status:'live',target_num:60},players:[{id:'me',team_side:'A'}],myId:'me',isHost:true,main:true};
 h.render('TugOfWar',props);assert.ok([...h.timers.values()].some(t=>t.ms===1000&&t.repeat));assert.ok(![...h.timers.values()].some(t=>t.ms===40));
 h.render('TugOfWar',{...props,paused:true,pausedAt:new Date(3000).toISOString()});assert.ok(![...h.timers.values()].some(t=>t.ms===1000));
 h.render('TugOfWar',{...props,event:{...props.event,status:'done'}});assert.ok(![...h.timers.values()].some(t=>t.ms===1000));h.close();assert.equal(h.timers.size,0);
 const action=mount('components/TugOfWar.tsx',modules),controls={eventId:'tug',startedAt:new Date(0).toISOString(),blue:0,red:0,main:true,paused:false,side:'A',areaHeight:500};
 action.render('TugActionArea',controls);assert.ok([...action.timers.values()].some(t=>t.ms===40));
 action.render('TugActionArea',{...controls,paused:true,pausedAt:new Date(3000).toISOString()});assert.equal(action.timers.size,0);action.close();
});
