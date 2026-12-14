import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function harness({deferredSeek=false}={}){
 const players=[],state={currentState:'active'},listeners=[],pendingSeeks=[];
 let resolveMode;
 const mode=new Promise(resolve=>{resolveMode=resolve;});
 const context={exports:{},Date,Map,Set,Object,Number,Promise,require:name=>{
  if(name==='react-native')return {AppState:{...state,addEventListener:(_,callback)=>listeners.push(callback)}};
  if(name==='expo-audio')return {setAudioModeAsync:()=>mode,createAudioPlayer:source=>{
   const player={source,plays:0,removed:0,play(){this.plays++;},pause(){},remove(){this.removed++;},async seekTo(){if(deferredSeek)await new Promise(resolve=>pendingSeeks.push(resolve));}};
   players.push(player);return player;
  }};
  return name;
 }};
 vm.runInNewContext(ts.transpileModule(readFileSync('lib/soundEffects.native.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
 return {sound:context.exports.soundFx,players,resolveMode,pendingSeeks,resolveSeek:()=>pendingSeeks.shift()?.(),background:()=>listeners.forEach(fn=>fn('background'))};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('native sounds cancel pending playback on mute, reuse players and release on background',async()=>{
 const h=harness();h.sound.click();h.sound.setEnabled(false);h.resolveMode();await flush();assert.equal(h.players.length,0);
 h.sound.setEnabled(true);h.sound.click();await flush();assert.equal(h.players.length,1);assert.equal(h.players[0].plays,1);
 h.sound.click();await flush();assert.equal(h.players.length,1);assert.equal(h.players[0].plays,2);
 h.background();assert.equal(h.players[0].removed,1);
});
test('rapid navigation audio retains a latest replay while the audio player is seeking',async()=>{
 const h=harness({deferredSeek:true});h.sound.click();h.resolveMode();await flush();
 assert.equal(h.pendingSeeks.length,1);
 h.sound.click();await flush();
 assert.equal(h.pendingSeeks.length,1,'a second tap must not seek concurrently on one player');
 h.resolveSeek();await flush();
 assert.equal(h.players[0].plays,1);
 assert.equal(h.pendingSeeks.length,1,'the queued tap should trigger a second seek');
 h.resolveSeek();await flush();
 assert.equal(h.players[0].plays,2,'both taps should eventually play');
 h.sound.setEnabled(false);assert.equal(h.players[0].removed,1);
});
test('all native effects exist and countdown ignores out-of-range values',async()=>{
 const h=harness();h.resolveMode();h.sound.countdown(0);h.sound.countdown(6);h.sound.countdown(1.5);h.sound.playByName('constructor');await flush();assert.equal(h.players.length,0);
 for(const name of ['pop','click','correct','wrong','tick','vote','horn','boing','whistle','cheer','laugh','teamLaunch','teamLanding','diceRoll','diceStop','tiebreak','timeUp','victory','defeat','suspense','drumRoll','piecePlace','pieceComplete']){h.sound[name]();await flush();}
 for(let i=1;i<=5;i++){h.sound.countdown(i);await flush();}
 assert.equal(h.players.length,28);
 for(const player of h.players){const wav=readFileSync(player.source.replace('../',''));assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.toString('ascii',8,12),'WAVE');assert.ok(wav.length>1000);assert.equal(player.plays,1);}
 h.sound.setEnabled(false);assert.ok(h.players.every(player=>player.removed===1));
});
