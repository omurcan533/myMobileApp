import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { secondsLeft } from '../lib/selectors.ts';
import { mathGuessSeconds } from '../lib/mathGuessTiming.ts';

const source = ts.transpileModule(readFileSync(new URL('../components/GamePreparation.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const flush = async () => { for (let i = 0; i < 3; i++) await new Promise(setImmediate); };
const nodes = tree => !tree || typeof tree !== 'object' ? [] : Array.isArray(tree)
  ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
const button = (tree, title) => {
  const found = nodes(tree).find(node => node.type === 'Btn' && node.props.title === title);
  assert.ok(found, title);
  return found.props;
};
const press = props => { if (!props.disabled && !props.loading) props.onPress(); };

function mount({ host = true, paused = false, readyIds = ['alice'], loading = false, error = '' } = {}) {
  const slots = [], writes = [];
  let index = 0, starts = 0, refreshes = 0;
  const ready = {
    readyIds, loading, error, saving: false,
    setReady: async value => { writes.push(value); },
    refresh: async () => { refreshes++; },
  };
  const ctx = {
    me: { id: host ? 'alice' : 'bob', is_host: host, is_captain: false },
    data: {
      room: { id: 'room', paused }, minigames: [],
      players: [
        { id: 'alice', nickname: 'Alice', team_side: 'A' },
        { id: 'bob', nickname: 'Bob', team_side: 'B' },
        { id: 'bot', nickname: 'Bot', team_side: 'A', is_bot: true },
        { id: 'spectator', nickname: 'Spectator', team_side: null },
      ],
    },
  };
  const element = (type, props) => ({ type, props });
  const modules = {
    react: { useState(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    } },
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-native': { View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', StyleSheet: { create: styles => styles } },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '../lib/api': { api: { togglePause: async () => {} } },
    '../hooks/useGameReady': { useGameReady(room, stage, player) {
      assert.equal(room, 'room');
      assert.equal(stage, 'round:one');
      return { ...ready, mineReady: ready.readyIds.includes(player) };
    } },
    '../lib/i18n': { translate: text => text, format: (text, ...values) => text.replace(/\{(\d+)\}/g, (_, i) => values[i]) },
    '../lib/theme': { colors: {} },
    './ui': Object.fromEntries(['Btn', 'Muted', 'Sheet', 'Text', 'Title'].map(name => [name, name])),
    './GameInstructions': { GameInstructions: 'GameInstructions' },
    './GamePractice': { GamePractice: 'GamePractice' },
    '../lib/roomSafetyContext': { useRoomSafety: () => null },
    './Scoreboard': { Scoreboard: 'Scoreboard' },
  };
  const exports = {};
  vm.runInNewContext(source, { exports, require(name) { assert.ok(name in modules, name); return modules[name]; } });
  // Expand the actual exported wrapper and its private PreparationStage; leaf
  // controls stay inspectable so a press follows their disabled/loading state.
  const expand = node => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props?.children) } };
  };
  return {
    ready, ctx, writes,
    get starts() { return starts; }, get refreshes() { return refreshes; },
    render() {
      index = 0;
      return expand(exports.GamePreparation({ ctx, stageKey: 'round:one', title: 'Bilmece', task: 'Cevabını gönder.', rules: 'Kurallar', onStart: async () => { starts++; } }));
    },
  };
}

test('host waits for every seated human, then starts once everybody is ready', async () => {
  const h = mount();
  const tree = h.render();
  assert.ok(nodes(tree).some(node=>node.props?.children==='Diğer oyuncular bekleniyor…'));
  assert.equal(nodes(tree).some(node=>node.type==='Btn'&&/Başlat|bekleniyor/.test(node.props.title)),false);
  const progress=nodes(tree).find(node=>node.props?.accessibilityRole==='progressbar');
  assert.equal(progress.props.accessibilityValue.now,1);
  assert.equal(progress.props.accessibilityValue.max,2); // Bots and spectators are excluded.
  await flush();
  assert.equal(h.starts, 0);
  h.ready.readyIds = ['alice', 'bob'];
  const start = button(h.render(), 'Herkes hazır · Başlat');
  assert.equal(start.disabled, false);
  press(start);
  await flush();
  assert.equal(h.starts, 1); // Bots and spectators require no readiness vote.
});

test('non-host can ready themselves but never receives the start control', async () => {
  const h = mount({ host: false });
  press(button(h.render(), 'Hazırım'));
  await flush();
  assert.deepEqual(h.writes, [true]);
  h.ready.readyIds = ['alice', 'bob'];
  const tree = h.render();
  assert.equal(nodes(tree).some(node => node.type === 'Btn' && /Başlat|bekleniyor/.test(node.props.title)), false);
  assert.ok(nodes(tree).some(node => node.props?.children === 'Herkes hazır. Kurucu başlatacak.'));
  assert.equal(h.starts, 0);
});

test('paused preparation disables readiness and prevents starting an all-ready game', async () => {
  const h = mount({ paused: true, readyIds: [] });
  const ready = button(h.render(), 'Hazırım');
  assert.equal(ready.disabled, true);
  press(ready);
  assert.deepEqual(h.writes, []);
  h.ready.readyIds = ['alice', 'bob'];
  const start = button(h.render(), 'Herkes hazır · Başlat');
  assert.equal(start.disabled, true);
  start.onPress();
  await flush();
  assert.equal(h.starts, 0);
});

test('unavailable initial readiness exposes an error and retry instead of an unusable ready action', async () => {
  const h = mount({ readyIds: [], loading: true, error: 'Hazırlık yüklenemedi.' });
  const tree = h.render();
  assert.ok(nodes(tree).some(node => node.props?.accessibilityRole === 'alert' && node.props.children === h.ready.error));
  assert.equal(nodes(tree).some(node => node.type === 'Btn' && node.props.title === 'Hazırım'), false);
  press(button(tree, 'Yeniden yükle'));
  await flush();
  assert.equal(h.refreshes, 1);
  assert.equal(h.starts, 0);
});
test('readiness can be undone from a visible secondary button',async()=>{
 const h=mount();const undo=button(h.render(),'Hazırlığımı geri al');
 assert.equal(undo.tone,'ghost');assert.equal(undo.disabled,false);
 press(undo);await flush();assert.deepEqual(h.writes,[false]);
});

test('the game clock holds the full duration throughout 3-2-1 and only consumes active time',()=>{
 const start=Date.parse('2026-12-02T12:00:03Z');
 const until=new Date(start).toISOString();
 const end=new Date(start+30000).toISOString();
 for(const offset of [-3000,-2000,-1000,-1,0])assert.equal(secondsLeft(end,start+offset,until),30);
 assert.equal(secondsLeft(end,start+1000,until),29);
 assert.equal(secondsLeft(end,start+35000,until),0);
 assert.equal(secondsLeft(end,start+2500),27.5,'existing callers without a start keep their deadline behavior');
});

test('math details use recorded response timing and never invent times for missing or invalid entries',()=>{
 const start='2026-12-02T12:00:03Z';
 const entry={guess_num:384,created_at:'2026-12-02T12:00:05.250Z',reaction_ms:null};
 assert.equal(mathGuessSeconds(entry,start),2.25);
 assert.equal(mathGuessSeconds({...entry,reaction_ms:1750},start),1.75);
 assert.equal(mathGuessSeconds({...entry,guess_num:0},start),2.25);
 assert.equal(mathGuessSeconds({...entry,created_at:'invalid'},start),null);
 assert.equal(mathGuessSeconds({...entry,created_at:'2026-12-02T12:00:02Z'},start),null);
 assert.equal(mathGuessSeconds(undefined,start),null);
 assert.equal(mathGuessSeconds({...entry,guess_num:null},start),null);
});

test('countdown overlay follows the parent clock even when its own polling tick is ahead',()=>{
 const start=Date.parse('2026-12-02T12:00:03Z');
 const compiled=ts.transpileModule(readFileSync(new URL('../components/CountdownOverlay.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const element=(type,props)=>({type,props});const exports={};
 const modules={
  'react/jsx-runtime':{jsx:element,jsxs:element},
  'react-native':{View:'View',StyleSheet:{create:value=>value}},
  '../hooks/useNow':{useNow:()=>start+100},
  '../lib/i18n':{translate:value=>value},'../lib/theme':{colors:{}},'./ui':{Muted:'Muted',Text:'Text'},
 };
 vm.runInNewContext(compiled,{exports,require:name=>{assert.ok(name in modules,name);return modules[name];}});
 const props={until:new Date(start).toISOString()};
 const tree=exports.CountdownOverlay({...props,now:start-1});
 assert.equal(nodes(tree).find(node=>node.type==='Text').props.children,1);
 assert.equal(exports.CountdownOverlay({...props,now:start}),null);
 assert.equal(exports.CountdownOverlay(props),null);
 const paused=exports.CountdownOverlay({...props,now:start+1000,paused:true,pausedAt:new Date(start-1000).toISOString()});
 assert.equal(nodes(paused).find(node=>node.type==='Text').props.children,1);
});
