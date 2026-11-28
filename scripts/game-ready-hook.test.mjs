import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { coalescedTask } from '../lib/coalescedTask.ts';

const source = ts.transpileModule(readFileSync(new URL('../hooks/useGameReady.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(setImmediate); };
const equal = (a, b) => a?.length === b?.length && a.every((value, i) => value === b[i]);

function backend() {
  const ready = new Map();
  const channels = new Set();
  const requests = [], writes = [];
  let loadMode = 'ok', saveMode = 'ok';
  const rows = (room, stage) => [...(ready.get(room + ':' + stage) ?? [])].map(player_id => ({ player_id }));
  const request = (kind, mode, result, signal, commit) => new Promise(resolve => {
    const entry = {
      kind, signal,
      release() { commit?.(); resolve({ data: typeof result === 'function' ? result() : result, error: null }); },
    };
    requests.push(entry);
    if (mode !== 'late') {
      const abort = () => resolve({ data: null, error: { message: 'aborted' } });
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
    }
    if (mode === 'ok') entry.release();
  });
  return {
    requests, writes, ready,
    setMode(kind, value) { if (kind === 'load') loadMode = value; else saveMode = value; },
    notify() { for (const channel of channels) channel.changed(); },
    client(player) {
      return {
        channel() {
          const channel = {
            changed() {},
            on(_, __, changed) { this.changed = changed; return this; },
            subscribe(fn) { this.subscribed = fn; channels.add(this); return this; },
          };
          return channel;
        },
        async removeChannel(channel) { channels.delete(channel); },
        from() {
          const filters = {};
          return {
            select() { return this; },
            eq(key, value) { filters[key] = value; return this; },
            abortSignal(signal) {
              return request('load', loadMode, rows(filters.room_id, filters.stage_key), signal);
            },
          };
        },
        rpc(name, args) {
          writes.push({ player, name, args });
          return {
            abortSignal(signal) {
              return request('save', saveMode, null, signal, () => {
                const key = args.p_room + ':' + args.p_stage_key;
                const ids = new Set(ready.get(key));
                if (args.p_ready) ids.add(player); else ids.delete(player);
                ready.set(key, [...ids]);
                for (const channel of channels) channel.changed();
              });
            },
          };
        },
      };
    },
  };
}

function mount(server, player = 'me', initialStage = 'round:one') {
  const slots = [], effects = new Map(), timers = new Map();
  let index = 0, timerId = 0, stage = initialStage, appState;
  const react = {
    useState(initial) {
      const i = index++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef(initial) { const i = index++; return slots[i] ??= { current: initial }; },
    useCallback(fn, deps) {
      const i = index++;
      if (!slots[i] || !equal(slots[i].deps, deps)) slots[i] = { deps, fn };
      return slots[i].fn;
    },
    useEffect(fn, deps) {
      const i = index++;
      if (!slots[i] || !equal(slots[i].deps, deps)) effects.set(i, { fn, deps, prior: slots[i] });
    },
  };
  class GameError extends Error { constructor(code) { super(code); } }
  const modules = {
    react,
    'react-native': { AppState: { addEventListener(_, fn) { appState = fn; return { remove() {} }; } } },
    '../lib/supabase': { supabase: server.client(player) },
    '../lib/api': { GameError },
    '../lib/coalescedTask': { coalescedTask },
  };
  const exports = {};
  const timer = (fn, ms, repeat = false) => { const id = ++timerId; timers.set(id, { fn, ms, repeat }); return id; };
  vm.runInNewContext(source, {
    exports, require(name) { assert.ok(name in modules, name); return modules[name]; }, AbortController, console,
    setTimeout: (fn, ms) => timer(fn, ms), clearTimeout: id => timers.delete(id),
    setInterval: (fn, ms) => timer(fn, ms, true), clearInterval: id => timers.delete(id),
  });
  return {
    render(nextStage = stage) {
      stage = nextStage;
      index = 0;
      const result = exports.useGameReady('room', stage, player);
      for (const [i, effect] of effects) {
        effect.prior?.cleanup?.();
        slots[i] = { deps: effect.deps, cleanup: effect.fn() };
      }
      effects.clear();
      return result;
    },
    fire(ms) {
      for (const [id, item] of [...timers]) {
        if (item.ms !== ms) continue;
        if (!item.repeat) timers.delete(id);
        item.fn();
      }
    },
    resume() { appState('active'); },
    close() { for (const slot of slots) slot?.cleanup?.(); },
  };
}

test('two players see server readiness changes and duplicate taps produce one write', async () => {
  const server = backend(), a = mount(server, 'alice'), b = mount(server, 'bob');
  try {
    a.render(); b.render(); await flush();
    assert.equal(a.render().mineReady, false);
    server.setMode('save', 'late');
    const current = a.render();
    const pending = current.setReady(true);
    await current.setReady(true);
    assert.equal(server.writes.length, 1);
    server.requests.findLast(request => request.kind === 'save').release();
    await pending; await flush();
    assert.equal(a.render().mineReady, true);
    assert.deepEqual([...b.render().readyIds], ['alice']);
    server.setMode('save', 'ok');
    await b.render().setReady(true); await flush();
    assert.deepEqual([...a.render().readyIds].sort(), ['alice', 'bob']);
    assert.equal(b.render().mineReady, true);
  } finally { a.close(); b.close(); }
});

test('late old-stage loads and saves cannot overwrite or block new-stage readiness', async () => {
  const server = backend(), h = mount(server);
  try {
    h.render(); await flush();
    server.setMode('save', 'late');
    const oldSave = h.render().setReady(true);
    const oldSaveRequest = server.requests.findLast(request => request.kind === 'save');
    server.setMode('load', 'late');
    h.fire(3000); await flush();
    const oldLoad = server.requests.findLast(request => request.kind === 'load');
    server.setMode('load', 'ok');
    h.render('round:two'); await flush();
    assert.equal(oldSaveRequest.signal.aborted, true);
    assert.equal(oldLoad.signal.aborted, true);
    assert.equal(h.render().saving, false);
    const newSave = h.render().setReady(true);
    const newSaveRequest = server.requests.findLast(request => request.kind === 'save');
    assert.equal(server.writes.length, 2);
    oldLoad.release(); oldSaveRequest.release();
    await oldSave; await flush();
    assert.equal(h.render().saving, true);
    assert.equal(h.render().mineReady, false);
    newSaveRequest.release(); await newSave; await flush();
    assert.equal(h.render().mineReady, true);
    assert.equal(h.render().saving, false);
  } finally { h.close(); }
});

test('deadline-aborted loads and writes release their slots and later polling or retries recover', async () => {
  const server = backend(), h = mount(server);
  try {
    h.render(); await flush();
    server.setMode('load', 'hang');
    h.fire(3000); await flush();
    const load = server.requests.findLast(request => request.kind === 'load');
    h.fire(8000); await flush();
    assert.equal(load.signal.aborted, true);
    assert.equal(h.render().error, 'readiness_unavailable');
    server.setMode('load', 'ok');
    h.fire(3000); await flush();
    assert.equal(h.render().error, '');
    server.setMode('save', 'hang');
    const pending = h.render().setReady(true);
    const save = server.requests.findLast(request => request.kind === 'save');
    h.fire(8000); await pending; await flush();
    assert.equal(save.signal.aborted, true);
    assert.equal(h.render().saving, false);
    server.setMode('save', 'ok');
    await h.render().setReady(true); await flush();
    assert.equal(h.render().mineReady, true);
  } finally { h.close(); }
});
