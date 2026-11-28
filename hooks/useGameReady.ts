import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { supabase } from '../lib/supabase';
import { GameError } from '../lib/api';
import { coalescedTask } from '../lib/coalescedTask';

export function useGameReady(roomId: string, stageKey: string, playerId: string) {
  const key = JSON.stringify([roomId, stageKey]);
  const [snapshot, setSnapshot] = useState<{ key: string; ids: string[] } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const loadRef = useRef<() => Promise<void>>(async () => {});
  const activeKey = useRef(key);
  const saveRequest = useRef<{ key: string; controller: AbortController } | null>(null);

  useEffect(() => {
    activeKey.current = key;
    let active = true;
    let controller: AbortController | undefined;
    const load = coalescedTask(async () => {
      const requestController = new AbortController();
      controller = requestController;
      const deadline = setTimeout(() => requestController.abort(), 8000);
      try {
        const result = await supabase.from('game_ready').select('player_id')
          .eq('room_id', roomId).eq('stage_key', stageKey).eq('ready', true)
          .abortSignal(requestController.signal);
        if (result.error) throw result.error;
        if (active) {
          setSnapshot({ key, ids: (result.data ?? []).map(row => row.player_id) });
          setFailure(null);
        }
      } catch {
        if (active) setFailure({ key, message: new GameError('readiness_unavailable').message });
      } finally {
        clearTimeout(deadline);
      }
    }, () => active);
    loadRef.current = load;
    void load();
    const channel = supabase.channel('ready:' + roomId + ':' + stageKey);
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'game_ready', filter: 'room_id=eq.' + roomId },
      () => { void load(); }).subscribe(status => { if (status === 'SUBSCRIBED') void load(); });
    const poll = setInterval(() => { void load(); }, 3000);
    const appState = AppState.addEventListener('change', value => { if (value === 'active') void load(); });
    return () => {
      active = false;
      if (activeKey.current === key) activeKey.current = '';
      controller?.abort();
      if (saveRequest.current?.key === key) saveRequest.current.controller.abort();
      clearInterval(poll);
      appState.remove();
      void supabase.removeChannel(channel);
    };
  }, [key, roomId, stageKey]);

  const setReady = useCallback(async (ready: boolean) => {
    if (activeKey.current !== key || saveRequest.current?.key === key) return;
    const request = { key, controller: new AbortController() };
    saveRequest.current = request;
    setSavingKey(key);
    const deadline = setTimeout(() => request.controller.abort(), 8000);
    try {
      const result = await supabase.rpc('set_game_ready', {
        p_room: roomId, p_stage_key: stageKey, p_ready: ready,
      }).abortSignal(request.controller.signal);
      if (result.error) throw new GameError(result.error.message);
      if (activeKey.current !== key || request.controller.signal.aborted) return;
      await loadRef.current();
    } catch (cause) {
      if (activeKey.current === key) {
        setFailure({ key, message: !request.controller.signal.aborted && cause instanceof Error ? cause.message : new GameError('readiness_unavailable').message });
      }
    } finally {
      clearTimeout(deadline);
      if (saveRequest.current === request) {
        saveRequest.current = null;
        if (activeKey.current === key) setSavingKey(null);
      }
    }
  }, [key, roomId, stageKey]);

  const readyIds = snapshot?.key === key ? snapshot.ids : [];
  return {
    readyIds,
    mineReady: readyIds.includes(playerId),
    loading: snapshot?.key !== key,
    saving: savingKey === key,
    error: failure?.key === key ? failure.message : '',
    setReady,
    refresh: () => loadRef.current(),
  };
}
