import { AppState } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { coalescedTask } from '../lib/coalescedTask';
import { syncServerTime } from '../lib/serverTime';
import type { Answer, CanvasItem, Minigame, MinigameEntry, Player, Room, RoomData, Round, RoundReveal, TeamPiece, TeamState, Vote } from '../lib/types';

/** Room-scoped, serialized refreshes; transient errors never eject a player. */
export function useRoom(roomId: string) {
  const [data,setData]=useState<RoomData|null>(null);
  const [goneRoom,setGoneRoom]=useState<string|null>(null);
  const refreshRef=useRef<()=>Promise<void>>(async()=>{});
  const refresh=useCallback(()=>refreshRef.current(),[]);
  useEffect(()=>{
    let active=true;
    let timer:ReturnType<typeof setTimeout>|undefined;
    let games:Minigame[]=[];
    let snapshot:RoomData|null=null;
    let forceFull=true,lastFull=0;
    const dirty=new Set<string>();
    const cache=new Map<string,{data:any[]|null;error:unknown}>();
    let request:AbortController|undefined;
    const fetchRoom=async()=>{
      const controller=new AbortController();
      request=controller;
      const deadline=setTimeout(()=>controller.abort(),10000);
      // Keep Pong's full refresh path unchanged. Other phases reuse inactive
      // history, with a full fallback every 30s even if a change event was lost.
      const pong=snapshot?.room.phase==='minigame'&&games.at(-1)?.kind==='pong';
      const full=forceFull||!snapshot||pong||Date.now()-lastFull>=30000;
      forceFull=false;
      const requested=new Set(dirty);dirty.clear();
      const fetched=new Map<string,{data:any[]|null;error:unknown}>();
      const needed=new Set(['rooms','players','room_teams','room_rounds','room_minigames','minigame_entries',...requested]);
      if(snapshot?.room.phase==='question'){needed.add('round_answers');needed.add('round_reveals');needed.add('team_pieces');}
      if(snapshot?.room.phase==='building'){needed.add('team_pieces');needed.add('canvas_items');}
      if(snapshot?.room.phase==='voting'){needed.add('canvas_items');needed.add('votes');}
      try {
        const q=<T,>(table:string,order='id')=>{
          if(!full&&snapshot?.room.phase!=='results'&&!needed.has(table)&&cache.has(table))return Promise.resolve({...cache.get(table)!}) as Promise<{data:T[]|null;error:unknown}>;
          const query=supabase.from(table).select('*');
          return Promise.resolve((table==='rooms'?query.eq('id',roomId):query.eq('room_id',roomId)).order(order).abortSignal(controller.signal)).then(result=>{fetched.set(table,result);return result;}) as Promise<{data:T[]|null;error:unknown}>;
        };
        const results=await Promise.all([
          q<Room>('rooms'),q<Player>('players','joined_at'),q<TeamState>('room_teams','side'),
          q<Round>('room_rounds','idx'),q<Answer>('round_answers','created_at'),q<TeamPiece>('team_pieces','created_at'),
          q<Minigame>('room_minigames','created_at'),q<CanvasItem>('canvas_items','z_index'),q<Vote>('votes','created_at'),q<RoundReveal>('round_reveals','created_at'),
        ] as const);
        if(!active||controller.signal.aborted)return;
        if(results.some(r=>r.error))throw new Error('Room refresh failed');
        const [rooms,players,teams,rounds,answers,teamPieces,minigames,canvas,votes,reveals]=results;
        const room=rooms.data?.[0];
        if(!room||room.closed_at){setGoneRoom(roomId);return;}
        if(snapshot&&(room.phase!==snapshot.room.phase||room.phase_started_at!==snapshot.room.phase_started_at||
          (minigames.data??[]).map(m=>m.id).join(',')!==games.map(m=>m.id).join(','))){
          // Never publish a new phase with data cached from its predecessor.
          for(const table of ['round_answers','team_pieces','canvas_items','votes','round_reveals'])if(!fetched.has(table))needed.add(table);
          const extra=await Promise.all([...needed].filter(table=>cache.has(table)&&!fetched.has(table)).map(table=>q(table,table==='canvas_items'?'z_index':'created_at')));
          if(extra.some(result=>result.error))throw new Error('Phase refresh failed');
          if(!active||controller.signal.aborted)return;
          answers.data=fetched.get('round_answers')?.data??answers.data;
          teamPieces.data=fetched.get('team_pieces')?.data??teamPieces.data;
          canvas.data=fetched.get('canvas_items')?.data??canvas.data;
          votes.data=fetched.get('votes')?.data??votes.data;
          reveals.data=fetched.get('round_reveals')?.data??reveals.data;
        }
        const ids=(minigames.data??[]).map(m=>m.id);
        let entries:MinigameEntry[]=[];
        if(ids.length){
          const res=await supabase.from('minigame_entries').select('*').in('minigame_id',ids).abortSignal(controller.signal);
          if(res.error)throw res.error;
          entries=res.data??[];
        }
        if(!active||controller.signal.aborted)return;
        games=minigames.data??[];
        for(const [table,result] of fetched)cache.set(table,result);
        if(full)lastFull=Date.now();
        setGoneRoom(null);
        const next={room,players:players.data??[],teams:teams.data??[],rounds:rounds.data??[],answers:answers.data??[],teamPieces:teamPieces.data??[],minigames:games,canvas:canvas.data??[],votes:votes.data??[],reveals:reveals.data??[],entries};
        if(pong||JSON.stringify(snapshot)!==JSON.stringify(next)){snapshot=next;setData(next);}
      } catch(error) { forceFull=true;for(const table of requested)dirty.add(table);if(active&&!controller.signal.aborted)console.warn('Room refresh will retry:',error); }
      finally { clearTimeout(deadline);if(request===controller)request=undefined; }
    };
    const load=coalescedTask(fetchRoom,()=>active);
    refreshRef.current=()=>{forceFull=true;return load();};
    const schedule=(table?:string)=>{if(table)dirty.add(table);if(timer)return;timer=setTimeout(()=>{timer=undefined;void load();},120);};
    const syncClock=coalescedTask(syncServerTime,()=>active);
    const recover=()=>{
      if(!active)return;
      // A fetch started before connectivity returned must not block recovery or
      // publish an obsolete round/team snapshot after the reconnect signal.
      request?.abort();
      forceFull=true;
      void load();
      void syncClock().catch(error=>console.warn('Clock sync will retry:',error));
    };
    void load();
    const ch=supabase.channel(`room-${roomId}`);
    for(const table of ['players','room_teams','room_rounds','round_answers','team_pieces','canvas_items','votes','round_reveals']){
      ch.on('postgres_changes',{event:'*',schema:'public',table,filter:`room_id=eq.${roomId}`},()=>schedule(table));
    }
    ch.on('postgres_changes',{event:'*',schema:'public',table:'rooms',filter:`id=eq.${roomId}`},()=>schedule('rooms'));
    ch.on('postgres_changes',{event:'*',schema:'public',table:'room_minigames',filter:`room_id=eq.${roomId}`},payload=>{
      const next=payload.new as Partial<Minigame>;
      const old=games.find(g=>g.id===next.id);
      // Pong already has its frame channel. Do not refetch eleven tables for each physics tick.
      if(payload.eventType==='UPDATE'&&next.kind==='pong'&&next.status==='live'&&next.starts_at&&old?.status===next.status&&old.starts_at===next.starts_at)return;
      schedule();
    });
    ch.on('postgres_changes',{event:'*',schema:'public',table:'minigame_entries'},payload=>{
      const entry=(payload.eventType==='DELETE'?payload.old:payload.new) as Partial<MinigameEntry>;
      // PostgreSQL DELETE events may only contain the primary key (REPLICA IDENTITY
      // DEFAULT). Without minigame_id we cannot determine the affected room, so
      // refresh rather than leaving a removed player's entry visible until polling.
      if(payload.eventType==='DELETE'&&!entry.minigame_id){
        schedule();
        return;
      }
      if(entry.minigame_id&&games.some(g=>g.id===entry.minigame_id))schedule();
    });
    ch.subscribe(status=>{if(status==='SUBSCRIBED')recover();});
    const poll=setInterval(()=>void load(),6000);
    // Background timers can be suspended on mobile; refresh immediately on return.
    const appState=AppState.addEventListener('change',state=>{
      if(state==='active')recover();
    });
    return()=>{active=false;request?.abort();appState.remove();if(timer)clearTimeout(timer);clearInterval(poll);void supabase.removeChannel(ch);};
  },[roomId]);
  return {data:data?.room.id===roomId?data:null,gone:goneRoom===roomId,refresh};
}
