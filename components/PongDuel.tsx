import { getLanguage, useLanguage, translate } from '../lib/i18n';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { PongArena, PongFrameState } from './PongArena';
import { serverNow } from '../lib/serverTime';
import { usePongControls } from '../hooks/usePongControls';
import { pongDirections } from '../lib/pongPresentation';
import { api } from '../lib/api';
import { Card, Btn, Eyebrow, Muted, Text, Title, Tap } from './ui';
import { alpha, colors } from '../lib/theme';
import type { Ctx, Minigame } from '../lib/types';
import {usePlaySize} from './PlayLayout';
import { createPongDiagnostics } from '../lib/pongDiagnostics';
import {pongHealthUrl,readPongTiming,type PongTiming} from '../lib/pongConnection';

type State = PongFrameState & {
 a1:string; a2:string; b1:string; b2:string;
 modeA?:'solo'|'duo'; modeB?:'solo'|'duo';
 modeVotes?:Record<string,string>;
 savesA?:number; savesB?:number; goalsByPlayer?:Record<string,number>;
};
type Props = {ctx:Ctx;mg:Minigame;live:boolean;setupOnly?:boolean;startRequested?:boolean;onControlHoldChange?:(holding:boolean)=>void;onTimingChange?:(timing:PongTiming)=>void;onClockSync?:(offset:number)=>void};
const emojiList=['👏','🔥','😂','😱','❤️'];
const dirs=[-1,1];
const pongServerUrl=process.env.EXPO_PUBLIC_PONG_SERVER_URL?.trim();

export const PongDuel=memo(function PongDuel(props:Props){
 return <PongMatch key={props.mg.id} {...props}/>;
});

function PongMatch({ctx,mg,live,setupOnly=false,startRequested=false,onControlHoldChange,onTimingChange,onClockSync}:Props){
 useLanguage();
 const en=getLanguage()==='en';
 const loc=useCallback((tr:string,english:string)=>en?english:tr,[en]);
 const {data,me}=ctx;
 const {width:screenWidth,height:screenHeight}=useWindowDimensions();
 const area=usePlaySize();
 const {controls,loaded:controlsLoaded,error:preferencesError,change:changeControls}=usePongControls();
 const rotated=mg.pong_orientation==='rotated';
 const orientation=rotated?'rotated':'classic';
 const availableWidth=Math.min(520,Math.max(120,area.active?area.width-24:screenWidth-94));
 const height=area.active?Math.max(80,Math.min(rotated?420:320,Math.round(availableWidth*(rotated?1.2:0.78)),area.height-(controls.layout==='column'?326:261))):Math.max(145,Math.min(320,Math.round(availableWidth*0.78),Math.round(screenHeight*0.34)));
 const width=rotated?Math.min(availableWidth,height*0.85):availableWidth;
 const compactControls=screenHeight<780;
 const dedicated=Boolean(pongServerUrl && live && (mg.starts_at||startRequested));
 const [socketTiming,setSocketTiming]=useState<PongTiming|null>(null);
 const timingRef=useRef<PongTiming|null>(null);
 const timingCallback=useRef(onTimingChange);
 const clockCallback=useRef(onClockSync);
 useEffect(()=>{clockCallback.current=onClockSync;},[onClockSync]);
 const bootstrapPendingRef=useRef(mg.pong_bootstrap_pending);
 useEffect(()=>{timingCallback.current=onTimingChange;bootstrapPendingRef.current=mg.pong_bootstrap_pending;},[onTimingChange,mg.pong_bootstrap_pending]);
 const waitingForServer=dedicated&&!socketTiming&&(mg.pong_bootstrap_pending===true||!mg.starts_at);
 const socketRef=useRef<WebSocket|null>(null);
 const [socketReady,setSocketReady]=useState(false);
 const [socketClockReady,setSocketClockReady]=useState(false);
 const [connectionSlow,setConnectionSlow]=useState(false);
 const [connectionAttempt,setConnectionAttempt]=useState(0);
 const pongClockOffset=useRef<number|null>(null);
 const pongNow=useCallback(()=>pongClockOffset.current===null ? serverNow() : performance.now()+pongClockOffset.current,[]);
 const [presentedScore,setPresentedScore]=useState<{a:number;b:number}|null>(null);
 const presentScore=useCallback((a:number,b:number)=>{
  setPresentedScore(old=>old?.a===a&&old.b===b?old:{a,b});
 },[]);
 const [socketPaused,setSocketPaused]=useState(false);
 const [socketEpoch,setSocketEpoch]=useState(0);
 const [state,setState]=useState<State|null>((mg.pong_state as State|null)??null);
 const [previousPongState,setPreviousPongState]=useState(mg.pong_state);
 // Reconcile changed room snapshots before commit, without an effect render.
 // Unchanged props must not overwrite a newer broadcast or a mode-choice reply.
 if(mg.pong_state!==previousPongState){
  setPreviousPongState(mg.pong_state);
  const incoming=mg.pong_state as State|null;
  if(incoming&&!dedicated)setState(old=>{
   if(!old)return incoming;
   const oldTick=Date.parse(old.tick??'');
   const newTick=Date.parse(incoming.tick??'');
   return Number.isFinite(oldTick)&&Number.isFinite(newTick)&&newTick<oldTick?old:incoming;
  });
 }
 const [reaction,setReaction]=useState<string|null>(null);
 const [goal,setGoal]=useState<{side:'A'|'B';score:number}|null>(null);
 const [controlError,setControlError]=useState<string|null>(null);
 const [gameError,setGameError]=useState<string|null>(null);
 const [serverFinished,setServerFinished]=useState(false);
 const [held,setHeld]=useState({up:false,down:false});
 const [choiceBusy,setChoiceBusy]=useState(false);
 const [clock,setClock]=useState(serverNow());
 const timerStart=Date.parse(socketTiming?.startsAt??mg.starts_at??'');
 const matchSeconds=Math.max(0,Math.ceil((Date.parse(socketTiming?.endsAt??data.room.phase_ends_at??'')-Math.max(clock,Number.isFinite(timerStart)?timerStart:clock))/1000));
 const [startedAt,setStartedAt]=useState<number|null>(null);
 const cheerChannel=useRef<ReturnType<typeof supabase.channel>|null>(null);
 const previousScores=useRef<{a:number;b:number}|null>(null);
 const activeDirections=useRef(new Set<number>());
 const heartbeats=useRef<Record<number,ReturnType<typeof setInterval>>>({});
 const sendQueue=useRef<Record<number,Promise<void>>>({});
 const stopped=useRef(false);
 const timing=useRef(createPongDiagnostics());
 const recordMetric=useCallback((metric:string,ms:number)=>{
  timing.current(metric,ms);
 },[]);
 const lastFrameArrival=useRef<number|null>(null);
 const recordFrameArrival=useCallback(()=>{
  const now=performance.now();
  if(lastFrameArrival.current!==null)recordMetric('frameArrivalInterval',now-lastFrameArrival.current);
  lastFrameArrival.current=now;
 },[recordMetric]);
 const players=useMemo(()=>data.players,[data.players]);
 const playerName=(id?:string)=>players.find(p=>p.id===id)?.nickname??loc('Oyuncu','Player');

 const goAt=socketTiming?Date.parse(socketTiming.startsAt):mg.starts_at?Date.parse(mg.starts_at):0;
 const clockReady=!dedicated||socketClockReady;
 const countdown=live&&goAt&&!waitingForServer&&startedAt!==goAt?Math.max(0,Math.ceil((goAt-clock)/1000)):0;
 const active=live&&clockReady&&!waitingForServer&&!serverFinished&&goAt>0&&countdown===0&&!data.room.paused&&(!dedicated||(socketReady&&!socketPaused));
 const visibleGoal=goal&&state?.vx===0&&state.vy===0?goal:null;
 const myIds=players.filter(p=>p.user_id===me.user_id).map(p=>p.id);
 if(!myIds.includes(me.id))myIds.push(me.id);
 const mySlot=state?(['a1','a2','b1','b2'] as const).find(k=>myIds.includes(state[k])):undefined;
 const mySide=mySlot?.startsWith('a')?'A':mySlot?.startsWith('b')?'B':null;
 const solo=!!mySide&&state?.[mySide==='A'?'modeA':'modeB']==='solo';
 const directions=useMemo(()=>mySlot?(solo?dirs:[mySlot.endsWith('1')?-1:1]):[],[mySlot,solo]);
 const teamSize=players.filter(p=>p.team_side===me.team_side).length;
 const needsModeChoice=live&&!mg.starts_at&&!startRequested&&teamSize===2&&players.length===3;

 useEffect(()=>{
  if(!live||!goAt||!clockReady||waitingForServer)return;
  const readClock=dedicated?pongNow:serverNow;
  // Clock synchronization can move the estimated boundary after scheduling.
  // Stop polling only when the current server estimate actually passes it.
  const update=()=>{
   const current=readClock();
   setClock(current);
   if(current>=goAt){setStartedAt(goAt);clearInterval(interval);clearTimeout(boundary);}
  };
  const interval=setInterval(update,120);
  const boundary=setTimeout(update,Math.max(0,goAt-readClock())+1);
  update();
  return ()=>{clearInterval(interval);clearTimeout(boundary);};
 },[live,goAt,clockReady,waitingForServer,dedicated,pongNow]);
 const scoreA=dedicated&&active ? presentedScore?.a??0 : state?.scoreA;
 const scoreB=dedicated&&active ? presentedScore?.b??0 : state?.scoreB;
 useEffect(()=>{
  if(scoreA===undefined||scoreB===undefined)return;
  const old=previousScores.current;
  if(old){
   if(scoreA>old.a)setGoal({side:'A',score:scoreA});
   else if(scoreB>old.b)setGoal({side:'B',score:scoreB});
  }
  previousScores.current={a:scoreA,b:scoreB};
 },[scoreA,scoreB,mg.id]);
 useEffect(()=>{
  if(!goal)return;
  // Leave a safety gap before the server's next serve, including late arrivals.
  const remaining=typeof state?.serveAt==='number'?state.serveAt-(dedicated?pongNow():serverNow())-100:1000;
  const duration=state?.vx!==0||state?.vy!==0?0:Math.max(0,Math.min(1000,remaining));
  const timeout=setTimeout(()=>setGoal(null),duration);
  return ()=>clearTimeout(timeout);
 },[goal,state?.serveAt,state?.vx,state?.vy,dedicated,pongNow]);
 useEffect(()=>{
  const channel=supabase.channel('pong-'+mg.id);
  channel.on('broadcast',{event:'cheer'},({payload})=>setReaction(String(payload?.emoji??'👏')));
  channel.on('broadcast',{event:'pong_frame'},({payload})=>{
   if(dedicated)return;
   const frame=payload?.state as State|undefined;
   if(!frame||typeof frame.x!=='number'||typeof frame.tick!=='string')return;
   recordMetric('broadcastSnapshotAge',serverNow()-Date.parse(frame.tick));
   recordFrameArrival();
   setState(previous=>{
    if(previous&&Date.parse(frame.tick!)<=Date.parse(previous.tick??''))return previous;
    return frame;
   });
  });
  cheerChannel.current=channel;
  channel.subscribe();
  return ()=>{cheerChannel.current=null;void supabase.removeChannel(channel);};
 },[dedicated,mg.id,recordMetric,recordFrameArrival]);

 useEffect(()=>{
  if(!pongServerUrl||!live||mg.starts_at||startRequested)return;
  // Wake an idle service while players read the rules and choose their controls.
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),20000);
  void fetch(pongHealthUrl(pongServerUrl),{mode:'no-cors',cache:'no-store',signal:controller.signal})
   .catch(()=>{}).finally(()=>clearTimeout(timeout));
  return ()=>{controller.abort();clearTimeout(timeout);};
 },[live,mg.starts_at,startRequested]);

 useEffect(()=>{
  if(!dedicated||!pongServerUrl)return;
  let closed=false, finished=false, retries=0,attempt=0;
  let socket:WebSocket|undefined;
  let retry:ReturnType<typeof setTimeout>|undefined;
  let authDeadline:ReturnType<typeof setTimeout>|undefined;
  let joinDeadline:ReturnType<typeof setTimeout>|undefined;
  let lastMessage=performance.now(),lastFrame=lastMessage;
  let slowTimeout:ReturnType<typeof setTimeout>|undefined;
  const showSlowConnection=()=>{if(!slowTimeout)slowTimeout=setTimeout(()=>setConnectionSlow(true),10000);};
  const connected=()=>{clearTimeout(slowTimeout);slowTimeout=undefined;setConnectionSlow(false);};
  showSlowConnection();
  const reconnect=(expected?:WebSocket)=>{
   if(closed||finished||retry||(expected&&socket!==expected))return;
   attempt++;
   clearTimeout(authDeadline);clearTimeout(joinDeadline);
   const retired=socket;socket=undefined;socketRef.current=null;
   if(retired){retired.onclose=null;retired.onerror=null;try{retired.close();}catch{}}
   setSocketReady(false);
   setSocketClockReady(false);
   showSlowConnection();
   retry=setTimeout(()=>{retry=undefined;void connect();},Math.min(3000,350*2**Math.min(retries++,4)));
  };
  const connect=async()=>{
   const currentAttempt=++attempt;
   let deadline:ReturnType<typeof setTimeout>|undefined;
   try{
    const sessionRequest=supabase.auth.getSession();
    const {data:{session},error}=await Promise.race([sessionRequest,new Promise<never>((_resolve,reject)=>{
     deadline=setTimeout(()=>reject(new Error('Pong session timed out')),8000);authDeadline=deadline;
    })]);
    clearTimeout(deadline);
    if(closed||currentAttempt!==attempt)return;
    if(error||!session)throw new Error('Pong session unavailable');
    const connection=new WebSocket(pongServerUrl);
    socket=connection;
    let firstFrame=true,measuredClock=false;
    const clockSamples:{rtt:number;offset:number}[]=[];
    lastMessage=performance.now();lastFrame=lastMessage;
    joinDeadline=setTimeout(()=>reconnect(connection),12000);
    connection.onopen=()=>{
     if(!closed&&socket===connection)connection.send(JSON.stringify({type:'join',match:mg.id,token:session.access_token}));
    };
    connection.onmessage=({data:payload})=>{
     if(closed||socket!==connection)return;
     let message:{type?:string;state?:State;paused?:boolean;id?:number;serverTime?:number;matchId?:string;startsAt?:string;endsAt?:string};
     try { message=JSON.parse(String(payload)); } catch { return; }
     const receivedAt=performance.now();
     const acceptTiming=()=>{
      const timing=readPongTiming(message,mg.id);
      if(!timing)return;
      const old=timingRef.current;
      if(!old||old.startsAt!==timing.startsAt||old.endsAt!==timing.endsAt){
       timingRef.current=timing;setSocketTiming(timing);timingCallback.current?.(timing);
      }
      if(!measuredClock&&typeof message.serverTime==='number'&&Number.isFinite(message.serverTime)){
       // First-frame timing is a conservative fallback if a ping reply is lost.
       pongClockOffset.current=message.serverTime-receivedAt;
       setClock(pongNow());setSocketClockReady(true);
       clockCallback.current?.(pongClockOffset.current);
       connected();
      }
     };
     if(message?.type==='pong'&&typeof message.id==='number'){
      const rtt=receivedAt-message.id;
      recordMetric('gameServerRoundTrip',rtt);
      if(typeof message.serverTime==='number'&&Number.isFinite(message.serverTime)&&rtt>=0&&rtt<5000){
       lastMessage=receivedAt;
       acceptTiming();
       clockSamples.push({rtt,offset:message.serverTime-(message.id+receivedAt)/2});
       if(clockSamples.length>10)clockSamples.shift();
       const best=clockSamples.reduce((a,b)=>a.rtt<=b.rtt?a:b);
       const current=pongClockOffset.current;
       pongClockOffset.current=!measuredClock||current===null?best.offset:current+(best.offset-current)*0.2;
       measuredClock=true;
       clockCallback.current?.(pongClockOffset.current);
       setClock(pongNow());
       setSocketClockReady(true);
       if(!bootstrapPendingRef.current||timingRef.current)connected();
      }
      return;
     }
     if(message?.type==='timing'&&!firstFrame&&readPongTiming(message,mg.id)){
      acceptTiming();setSocketPaused(message.paused===true);lastMessage=receivedAt;return;
     }
     const frame=message?.state;
     if((message?.type!=='frame'&&message?.type!=='finished')||!frame||!Number.isFinite(frame.x))return;
     lastMessage=receivedAt;lastFrame=receivedAt;acceptTiming();
     retries=0;
     if(firstFrame){
      firstFrame=false;
      clearTimeout(joinDeadline);
      socketRef.current=connection;
      setSocketEpoch(epoch=>epoch+1);
      setSocketReady(true);
      setControlError(null);
      presentScore(frame.scoreA,frame.scoreB);
      setState(frame);
      connection.send(JSON.stringify({type:'ping',id:performance.now()}));
     } else {
      setState(previous=>message.type!=='finished'&&Date.parse(frame.tick??'')<Date.parse(previous?.tick??'')?previous:frame);
     }
     if(message.type==='finished'){
      finished=true;
      setServerFinished(true);
     }
     setSocketPaused(message.paused===true);
     recordFrameArrival();
    };
    connection.onerror=()=>reconnect(connection);
    connection.onclose=()=>{
     if(socketRef.current===connection)socketRef.current=null;
     reconnect(connection);
    };
   }catch{if(!closed&&currentAttempt===attempt)reconnect();}
   finally{clearTimeout(deadline);}
  };
  void connect();
  const watchdog=setInterval(()=>{
   if(!socket||finished)return;
   if(socketRef.current===socket&&(performance.now()-lastMessage>5000||performance.now()-lastFrame>5000)){reconnect(socket);return;}
   if(socketRef.current===socket&&socket.readyState===1){
    socket.send(JSON.stringify({type:'ping',id:performance.now()}));
   }
  },1000);
  return ()=>{
   closed=true;
   clearTimeout(retry);
   clearTimeout(authDeadline);clearTimeout(joinDeadline);clearTimeout(slowTimeout);
   clearInterval(watchdog);
   socketRef.current=null;
   socket?.close();
  };
 },[dedicated,mg.id,connectionAttempt,pongNow,presentScore,recordFrameArrival,recordMetric]);

 // Ağ güncellemeleri yalnızca oyun durumunu sabitler; 60 FPS çizim PongArena içinde yapılır.
 useEffect(()=>{
  if(!live||dedicated)return;
  let mounted=true,inFlight=false,failures=0;
  stopped.current=false;
  const applySnapshot=(incoming:State)=>setState(previous=>{
   if(!previous)return incoming;
   const nextTime=Date.parse(incoming.tick??'');
   const prevTime=Date.parse(previous.tick??'');
   if(Number.isFinite(nextTime)&&Number.isFinite(prevTime)&&nextTime<=prevTime)return previous;
   return incoming;
  });
  const poll=async()=>{
   if(!mounted||inFlight||stopped.current)return;
   inFlight=true;
   try{
    if(me.is_host&&mg.starts_at){
     const sentAt=performance.now();
     const {data:updated,error}=await supabase.rpc('pong_tick',{p_minigame:mg.id});
     recordMetric('tickRoundTrip',performance.now()-sentAt);
     if(!mounted)return;
     if(error){
      failures++;
      if(failures>=3){stopped.current=true;setGameError(translate("Oyun senkronizasyonu durdu: ")+error.message);}
     }else{
      failures=0;
      if(updated){
       recordFrameArrival();
       applySnapshot(updated as State);
       void cheerChannel.current?.send({type:'broadcast',event:'pong_frame',payload:{state:updated}});
      }
      else {stopped.current=true;setServerFinished(true);}
     }
    }else{
     const {data:updated,error}=await supabase.from('room_minigames').select('pong_state,status').eq('id',mg.id).single();
     if(!mounted)return;
     if(error){failures++;if(failures>=3)setGameError(loc('Bağlantı hatası: ','Connection error: ')+error.message);}
     else{
      failures=0;
      if(updated?.pong_state)applySnapshot(updated.pong_state as State);
      if(updated?.status==='done'){stopped.current=true;setServerFinished(true);}
      // Sunucu yöneticinin sekmesi uykuya girerse, başka bir oda üyesi fiziği sürdürür.
      const lastTick=updated?.pong_state?.tick?Date.parse(updated.pong_state.tick):NaN;
      if(mg.starts_at&&!data.room.paused&&updated?.status==='live'&&Number.isFinite(lastTick)&&serverNow()-lastTick>950){
       const {data:recovered,error:failoverError}=await supabase.rpc('pong_tick',{p_minigame:mg.id});
       if(recovered&&mounted)applySnapshot(recovered as State);
       if(failoverError)console.warn('Pong host failover:',failoverError.message);
      }
     }
    }
   }catch(e){
    if(mounted)setGameError(loc('Bağlantı kesildi: ','Connection lost: ')+String(e));
   }finally{inFlight=false;}
  };
  void poll();
  const timer=setInterval(poll,me.is_host&&mg.starts_at?125:1000);
  return ()=>{mounted=false;clearInterval(timer);};
 },[dedicated,live,me.is_host,mg.id,mg.starts_at,data.room.paused,loc,recordMetric,recordFrameArrival]);

 // İstek sırası aynı düğme için korunur: basma ardından bırakma sunucuya ters sırada gitmez.
 const sendHeld=useCallback((direction:number,pressed:boolean)=>{
  if(dedicated){
   const connection=socketRef.current;
   if(connection?.readyState===1)connection.send(JSON.stringify({type:'hold',direction,pressed}));
   return;
  }
  const prev=sendQueue.current[direction]??Promise.resolve();
  const queuedAt=performance.now();
  const next=prev.catch(()=>{}).then(async()=>{
   const sentAt=performance.now();
   recordMetric('controlQueueWait',sentAt-queuedAt);
   const {error}=await supabase.rpc('pong_set_held',{p_minigame:mg.id,p_direction:direction,p_pressed:pressed});
   recordMetric('controlRoundTrip',performance.now()-sentAt);
   if(error){
    setControlError(error.message);
    console.warn('Pong control:',error.message);
   }else setControlError(null);
  });
  sendQueue.current[direction]=next;
 },[dedicated,mg.id,recordMetric]);
 const syncHolding=useCallback(()=>{
  const up=activeDirections.current.has(-1),down=activeDirections.current.has(1);
  setHeld({up,down});
  onControlHoldChange?.(up||down);
 },[onControlHoldChange]);
 const stopHold=useCallback((direction:number)=>{
  if(!activeDirections.current.has(direction))return;
  activeDirections.current.delete(direction);
  clearInterval(heartbeats.current[direction]);
  delete heartbeats.current[direction];
  syncHolding();
  sendHeld(direction,false);
 },[sendHeld,syncHolding]);
 const startHold=(direction:number)=>{
  if(!active||!directions.includes(direction)||activeDirections.current.has(direction))return;
  activeDirections.current.add(direction);
  syncHolding();
  sendHeld(direction,true);
  heartbeats.current[direction]=setInterval(()=>{
   if(activeDirections.current.has(direction))sendHeld(direction,true);
  },1200);
 };
 useEffect(()=>{
  if(active)return;
  Array.from(activeDirections.current).forEach(stopHold);
 },[active,stopHold]);
 useEffect(()=>()=>{Array.from(activeDirections.current).forEach(stopHold);},[mg.id,stopHold]);
 useEffect(()=>{
  if(Platform.OS!=='web'||typeof document==='undefined')return;
  const suppressTouchPreview=(event:Event)=>{
   if(event.cancelable&&event.target instanceof Element&&event.target.closest('#pong-paddle-up, #pong-paddle-down')){
    event.preventDefault();
   }
  };
  // A non-passive touchstart cancels Safari's preview before the hold timer starts.
  document.addEventListener('touchstart',suppressTouchPreview,{capture:true,passive:false});
  return ()=>document.removeEventListener('touchstart',suppressTouchPreview,true);
 },[]);

 const chooseMode=async(mode:'solo'|'duo')=>{
  if(choiceBusy)return;
  setChoiceBusy(true);
  const {data:updated,error}=await supabase.rpc('pong_choose_mode',{p_minigame:mg.id,p_mode:mode});
  if(updated)setState(updated as State);
  if(error)setControlError(error.message);
  setChoiceBusy(false);
 };
 const cheer=(emoji:string)=>{
  setReaction(emoji);
  void cheerChannel.current?.send({type:'broadcast',event:'cheer',payload:{emoji}});
 };
 const goals=Object.entries(state?.goalsByPlayer??{}).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]);
 const high=goals[0]?.[1]??0;
 const top=goals.filter(([,n])=>n===high);
 const modeChooser = needsModeChoice&&<View style={styles.choice}>
    <Title size={17}>{loc('Takımın kaç kişi oynasın?','How many players on your team?')}</Title>
    <Muted>{loc('İkiniz de 1 kişi seçerseniz tek oyuncu kontrol eder. Seçim tamamlanmazsa kurucu mevcut iki kişilik düzenle başlatabilir.','If both choose 1 player, one player controls the paddle. Otherwise the host can start with the current two-player setup.')}</Muted>
    <View style={styles.controls}>
     <Tap onPress={()=>void chooseMode('solo')} disabled={choiceBusy} style={styles.control}><Text style={styles.controlText}>{loc('1 KİŞİ','1 PLAYER')}</Text></Tap>
     <Tap onPress={()=>void chooseMode('duo')} disabled={choiceBusy} style={styles.control}><Text style={styles.controlText}>{loc('2 KİŞİ','2 PLAYERS')}</Text></Tap>
    </View>
    <Muted>{loc('Senin seçimin:','Your choice:')} {state?.modeVotes?.[me.id]==='solo'?loc('1 kişi','1 player'):state?.modeVotes?.[me.id]==='duo'?loc('2 kişi','2 players'):loc('Henüz yok','Not chosen yet')}</Muted>
   </View>;
 if(setupOnly)return <View style={{gap:18}}>
  <View style={styles.setupCard} testID="pong-setup-card">
  <View style={{gap:10}} testID="pong-direction-card">
   <View style={styles.setupHeading}>
     <Title size={18}>{loc('Oyun yönü','Board direction')}</Title>
     {!me.is_host&&<Muted style={{flexShrink:1,fontSize:13,lineHeight:20}}>{rotated?loc('Çubuklar üstte / altta','Paddles at the top / bottom'):loc('Çubuklar solda / sağda','Paddles on the left / right')}</Muted>}
   </View>
   <Muted style={styles.setupNote}>{loc('Kurucu yönü değiştirdiğinde herkes yeniden hazır olur.','Everyone must ready again if the host changes the board direction.')}</Muted>
   {me.is_host?<View style={{gap:8}}>{(['classic','rotated'] as const).map(value=><Btn key={value}
    title={value==='classic'?loc('Çubuklar solda / sağda','Paddles on the left / right'):loc('Çubuklar üstte / altta','Paddles at the top / bottom')}
    tone={orientation===value?'success':'ghost'} disabled={choiceBusy} onPress={async()=>{
      setChoiceBusy(true);setControlError(null);
      try{await api.setPongOrientation(mg.id,value);}catch(e){setControlError((e as Error).message);}finally{setChoiceBusy(false);}
    }}/>)}</View>:null}
  </View>
  <View style={styles.setupControlsSection} testID="pong-controls-card">
   <Title size={18}>{loc('Senin düğme düzenin','Your button layout')}</Title>
   <View style={styles.setupSegments}>{(['row','column'] as const).map(layout=><Pressable key={layout} accessibilityRole="button" accessibilityState={{selected:controls.layout===layout,disabled:!controlsLoaded}} aria-selected={controls.layout===layout} disabled={!controlsLoaded} style={({pressed})=>[styles.setupSegment,controls.layout===layout&&styles.setupSegmentActive,(pressed||!controlsLoaded)&&{opacity:0.6}]} onPress={()=>changeControls({...controls,layout})}>
    <Text style={styles.setupSegmentText}>{layout==='row'?loc('Yan yana','Side by side'):loc('Alt alta','Stacked')}</Text>
   </Pressable>)}</View>
   <View style={styles.setupControlsRow}>
    <View style={{flexDirection:controls.layout,gap:8}} testID="pong-control-preview">{pongDirections([-1,1],controls).map(direction=><View key={direction} style={styles.setupKey}><Text style={{fontSize:22,color:colors.text}}>{rotated?(direction===-1?'◀':'▶'):(direction===-1?'▲':'▼')}</Text></View>)}</View>
    <Pressable accessibilityRole="button" accessibilityLabel={loc('Yerlerini değiştir','Swap positions')} disabled={!controlsLoaded} onPress={()=>changeControls({...controls,swapped:!controls.swapped})} style={({pressed})=>[styles.setupSwap,(pressed||!controlsLoaded)&&{opacity:0.6}]}>
     <Ionicons name="swap-horizontal-outline" size={22} color={colors.textSoft}/><Text style={styles.setupSwapText}>{loc('Yerlerini değiştir','Swap positions')}</Text>
    </Pressable>
   </View>
   {preferencesError&&<Muted>{loc('Düğme düzeni bu cihazda kaydedilemedi.','The button layout could not be saved on this device.')}</Muted>}
  </View>
  </View>
  {modeChooser}{controlError&&<Muted style={styles.error}>{controlError}</Muted>}
 </View>;
 return <View style={styles.wrapper}>
  <Card accent={colors.cyan} style={[styles.gameCard,area.active&&{padding:8,gap:5}]}>
   {!area.active&&<View style={styles.matchHeading}>
    <Eyebrow color={colors.cyan}>{loc('PONG DÜELLOSU','PONG DUEL')}</Eyebrow>
    {live&&goAt>0&&!waitingForServer&&<Text style={styles.matchTime}>◷ {Number.isFinite(matchSeconds)?matchSeconds:300} {loc('sn','sec')}</Text>}
   </View>}
   {mySide&&live&&<View style={{padding:12,backgroundColor:colors.bg2,borderRadius:14,gap:4}}>
    <Text style={{color:mySide==='A'?colors.teamA:colors.teamB,fontWeight:'700',fontSize:16}}>{rotated?(mySide==='A'?loc('↑ Üstteki çubuk sende','↑ You control the top paddle'):loc('Alttaki çubuk sende ↓','You control the bottom paddle ↓')):mySide==='A'?loc('← Soldaki çubuk sende','← You control the left paddle'):loc('Sağdaki çubuk sende →','You control the right paddle →')}</Text>
    <Muted>{solo?loc('İki yönü de sen yönetiyorsun.','You control both directions.'):rotated?(directions[0]===-1?loc('Sol yönünü sen yönetiyorsun.','You control the left direction.'):loc('Sağ yönünü sen yönetiyorsun.','You control the right direction.')):directions[0]===-1?loc('Yukarı yönünü sen yönetiyorsun.','You control the up direction.'):loc('Aşağı yönünü sen yönetiyorsun.','You control the down direction.')}</Muted>
   </View>}
   <View style={styles.score}>
    {(['A','B'] as const).map(side=>{
     const color=side==='A'?colors.teamA:colors.teamB;
     const isMine=live&&mySide===side;
     return <React.Fragment key={side}>
      {side==='B'&&<View style={styles.scoreCenter}>
       <Title size={32}>{scoreA??0} : {scoreB??0}</Title>
       <Text testID={visibleGoal?'pong-goal-notice':undefined} accessibilityLiveRegion={visibleGoal?'polite':'none'} numberOfLines={1}
        style={[styles.scoreStatus,visibleGoal&&{color:visibleGoal.side==='A'?colors.teamA:colors.teamB}]}>
        {visibleGoal?`⚽ ${loc('GOL · TAKIM','GOAL · TEAM')} ${visibleGoal.side}`:loc('SKOR','SCORE')}
       </Text>
      </View>}
      <View
       accessibilityLabel={isMine?(rotated?(side==='A'?loc('Senin çubuğun üstte','Your paddle is at the top'):loc('Senin çubuğun altta','Your paddle is at the bottom')):side==='A'?loc('Senin çubuğun solda','Your paddle is on the left'):loc('Senin çubuğun sağda','Your paddle is on the right')):undefined}
       style={[
        styles.scoreSide,
        side==='B'&&styles.rightScoreSide,
        isMine&&{borderColor:color,backgroundColor:alpha(color,0.16)},
       ]}
      >
       <View style={[styles.scorePaddle,{backgroundColor:color,opacity:isMine?1:0.45}]} />
       <Text style={side==='A'?styles.teamA:styles.teamB}>
        {isMine?loc("SEN","YOU"):side==='A'?loc('TAKIM A','TEAM A'):loc('TAKIM B','TEAM B')}
       </Text>
      </View>
     </React.Fragment>;
    })}
   </View>
   {modeChooser}
   {waitingForServer?<Muted>{loc('Oyun sunucusu hazırlanıyor. Maç süresi henüz başlamadı.','Preparing the game server. The match clock has not started yet.')}</Muted>:dedicated&&!socketReady&&!serverFinished&&<Muted>{loc('Oyun sunucusuna bağlanılıyor…','Connecting to the game server…')}</Muted>}
   {dedicated&&connectionSlow&&(!socketReady||!socketClockReady||waitingForServer)&&!serverFinished&&<View style={{gap:8}}>
    <Muted>{loc('Bağlantı beklenenden uzun sürdü. Otomatik yeniden deneniyor.','The connection is taking longer than expected. Retrying automatically.')}</Muted>
    <Btn size="sm" tone="ghost" title={loc('Tekrar bağlan','Reconnect')} onPress={()=>setConnectionAttempt(value=>value+1)}/>
   </View>}
   {gameError&&<Muted style={styles.error}>{gameError}</Muted>}
   {goAt>0 && state ? (
    <View testID="pong-court" style={styles.arenaContainer}>
     <PongArena orientation={orientation} key={mg.id+':'+socketEpoch} renderDelayMs={dedicated?115:undefined} now={dedicated?pongNow:undefined} onPresentedScore={dedicated?presentScore:undefined} state={state} width={width} height={height} playing={active} waitingForStart={live&&!serverFinished&&(waitingForServer||countdown>0)} mySide={mySide} allowedDirections={directions} held={held}/>
     {countdown>0&&clockReady&&(!dedicated||socketReady)&&<View testID="pong-start-countdown" pointerEvents="none" style={styles.countdownOverlay}><Text style={styles.countdownNumber}>{countdown}</Text><Muted>{loc('Hazır ol! Maç başlıyor…','Get ready! Match starting…')}</Muted></View>}
    </View>
   ) : !state ? <Muted>{loc('Maç hazırlanıyor…','Preparing match…')}</Muted> : null}
   {!area.active&&<View style={styles.teams}>
    <View style={{flex:1}}>
     <Text style={styles.teamA}> {state?.modeA==='solo'?'▲▼':'▲'} {playerName(state?.a1)}</Text>
     {state?.modeA!=='solo'&&<Text style={styles.teamA}>▼ {playerName(state?.a2)}</Text>}
    </View>
    <View style={{flex:1,alignItems:'flex-end'}}>
     <Text style={styles.teamB}>{state?.modeB==='solo'?'▲▼':'▲'} {playerName(state?.b1)}</Text>
     {state?.modeB!=='solo'&&<Text style={styles.teamB}>▼ {playerName(state?.b2)}</Text>}
    </View>
   </View>}
   {mySlot&&live&&goAt>0?<View style={[styles.buttonsArea,Platform.OS==='web'&&({touchAction:'none',overscrollBehavior:'contain'} as any)]}>
    {!area.active&&<Title size={16} style={{textAlign:'center'}}>{solo?loc('İki yönü de sen yönetiyorsun.','You control both directions.'):rotated?(directions[0]===-1?loc('SOL yönü sende ◀','You control LEFT ◀'):loc('SAĞ yönü sende ▶','You control RIGHT ▶')):directions[0]===-1?loc('YUKARI yönü sende ▲','You control UP ▲'):loc('AŞAĞI yönü sende ▼','You control DOWN ▼')}</Title>}
    <View style={[styles.paddleControls,{flexDirection:controls.layout,gap:8}]}>
     {pongDirections(directions,controls).map(direction=><Pressable
      key={direction}
      onPressIn={()=>startHold(direction)}
      onPressOut={()=>stopHold(direction)}
      accessibilityRole="button"
      accessibilityLabel={rotated?(direction===-1?loc('Sol','Left'):loc('Sağ','Right')):direction===-1?loc('Yukarı','Up'):loc('Aşağı','Down')}
      hitSlop={4}
      pressRetentionOffset={160}
      nativeID={direction===-1?'pong-paddle-up':'pong-paddle-down'}
      disabled={!active}
      style={[styles.paddleControl,area.active&&{flex:controls.layout==='row'?1:undefined,width:controls.layout==='row'?undefined:'100%',minHeight:64},compactControls&&!area.active&&styles.compactPaddleControl,Platform.OS==='web'?({touchAction:'none',userSelect:'none',WebkitUserSelect:'none',WebkitTouchCallout:'none',WebkitTapHighlightColor:'transparent',overscrollBehavior:'none'} as any):null,
       held[direction===-1?'up':'down']&&styles.controlHeld]}
     ><View pointerEvents="none"><Text selectable={false} style={styles.paddleControlText}>{rotated?(direction===-1?loc('◀  SOL','◀  LEFT'):loc('SAĞ  ▶','RIGHT  ▶')):direction===-1?loc('▲  YUKARI','▲  UP'):loc('▼  AŞAĞI','▼  DOWN')}</Text></View></Pressable>)}
    </View>
    {!compactControls&&<Muted style={{textAlign:'center'}}>{loc('Hareket ettirmek için tuşa basılı tut.','Hold the button to move.')}</Muted>}
    {controlError&&<Muted style={styles.error}>{loc('Kontrol hatası:','Control error:')} {controlError}</Muted>}
   </View>:<Muted style={{textAlign:'center'}}>{countdown>0?loc('Geri sayım bitince kontroller açılır.','Controls unlock after the countdown.'):live&&!mg.starts_at?loc('Kuralları oku; yönetici oyunu başlatacak.','Read the rules; the host will start the game.'):live&&mySlot?loc('Kontroller hazırlanıyor…','Preparing controls…'):live?loc('Seyircisin! Arkadaşlarını destekle.','You are spectating! Cheer on your friends.'):loc('Maç tamamlandı.','Match complete.')}</Muted>}
   {(!live||serverFinished)&&state&&<View style={styles.results} testID="pong-awards-card">
    <View style={styles.awardHeading}><Ionicons name="trophy-outline" size={24} color={colors.violet}/><Title size={18}>{loc('Gol Kralı','Top Scorer')}</Title></View>
    {top.length?<View style={styles.scorerRow}><Text style={styles.scorerName}>{top.map(([id])=>playerName(id)).join(' · ')}</Text><View style={styles.goalBadge}><Text style={styles.goalBadgeText}>{high} {loc('gol katkısı','goal contributions')}</Text></View></View>:<Muted>{loc('Oyuncu bazında gol katkısı kaydı yok.','No player goal contributions recorded.')}</Muted>}
    <Muted style={styles.awardNote}>{loc('Gol katkısı son çubuk temasındaki yönlendiriciye yazılır.','Goal contributions go to the player controlling the last paddle touch.')}</Muted>
    <View style={styles.awardDivider}/>
    <View style={styles.awardHeading}><Ionicons name="medal-outline" size={24} color="#D5BD7C"/><Title size={18}>{loc('Savunma Yıldızları','Defensive Stars')}</Title></View>
    <View style={styles.saveTotals}>{(['A','B'] as const).map(side=><View key={side} style={[styles.saveColumn,side==='B'&&styles.saveColumnDivider]}><Muted>{side==='A'?loc('Takım A','Team A'):loc('Takım B','Team B')}</Muted><Text style={styles.saveCount}>{(side==='A'?state.savesA:state.savesB)??0} {loc('kurtarış','saves')}</Text></View>)}</View>
    <Text style={styles.starText}>{(state.savesA??0)===(state.savesB??0)?loc('Takımlar eşit savunma yaptı.','Both teams defended equally.'):(state.savesA??0)>(state.savesB??0)?loc('Takım A: ','Team A: ')+playerName(state.a1)+(state.a1===state.a2?'':loc(' ve ',' and ')+playerName(state.a2)):loc('Takım B: ','Team B: ')+playerName(state.b1)+(state.b1===state.b2?'':loc(' ve ',' and ')+playerName(state.b2))}</Text>
   </View>}
  </Card>
  {!area.active&&<Card style={{gap:10,padding:16}}>
   {!area.active&&<Title size={16}>{loc('Canlı Tepkiler','Live Reactions')} {reaction??''}</Title>}
   <View style={styles.reactions}>{emojiList.map(emoji=><Tap key={emoji} onPress={()=>cheer(emoji)} style={styles.reaction}><Text style={{fontSize:24}}>{emoji}</Text></Tap>)}</View>
  </Card>}
 </View>;
}
const styles=StyleSheet.create({
 setupCard:{borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33',padding:16,gap:16},
 setupHeading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'},
 setupControlsSection:{gap:16,paddingTop:16,borderTopWidth:1,borderTopColor:'#34364D'},
 setupNote:{fontSize:12,lineHeight:18},
 setupSegments:{flexDirection:'row',borderRadius:12,borderWidth:1,borderColor:'#44425E',overflow:'hidden'},
 setupSegment:{flex:1,minHeight:44,paddingHorizontal:8,paddingVertical:10,justifyContent:'center',alignItems:'center'},
 setupSegmentActive:{backgroundColor:'#6840D8',borderRadius:11},
 setupSegmentText:{fontSize:14,lineHeight:20,color:colors.text,textAlign:'center'},
 setupControlsRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'},
 setupKey:{width:48,height:48,borderRadius:11,borderWidth:1,borderColor:'#4C4A64',backgroundColor:'#25283E',alignItems:'center',justifyContent:'center'},
 setupSwap:{flexDirection:'row',alignItems:'center',gap:7,minHeight:44,paddingVertical:8,flexShrink:1},
 setupSwapText:{flexShrink:1,fontSize:12,lineHeight:18,color:colors.textSoft},
 wrapper:{gap:12},gameCard:{gap:7,paddingHorizontal:10},
 matchHeading:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
 matchTime:{color:colors.cyan,fontSize:15,fontWeight:'900'},
 compactPaddleControl:{minHeight:76},
 score:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
 scoreCenter:{alignItems:'center',minWidth:100},
 scoreStatus:{height:16,lineHeight:16,fontSize:11,fontWeight:'700',color:colors.muted},
 scoreSide:{minWidth:76,flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:8,paddingVertical:5,borderRadius:10,borderWidth:1,borderColor:'transparent'},
 rightScoreSide:{flexDirection:'row-reverse'},
 scorePaddle:{width:5,height:20,borderRadius:3},
 teamA:{color:colors.teamA,fontSize:13,fontWeight:'800'},
 teamB:{color:colors.teamB,fontSize:13,fontWeight:'800'},
 teams:{flexDirection:'row',justifyContent:'space-between',gap:12,paddingHorizontal:4},
 controls:{flexDirection:'row',gap:10},
 paddleControls:{flexDirection:'column',gap:12,width:'100%'},
 paddleControl:{width:'100%',minHeight:112,backgroundColor:'#17395C',borderColor:colors.cyan,borderWidth:2,borderRadius:18,alignItems:'center',justifyContent:'center',paddingHorizontal:12},
 paddleControlText:{color:'#FFFFFF',fontSize:23,fontWeight:'900'},
 control:{flex:1,backgroundColor:'#17395C',borderColor:colors.cyan,borderWidth:1.5,borderRadius:14,alignItems:'center',justifyContent:'center',minHeight:72,paddingHorizontal:8},
 controlHeld:{backgroundColor:alpha(colors.cyan,0.28),borderColor:colors.mint},
 controlText:{color:'#FFFFFF',fontSize:15,fontWeight:'900'},
 buttonsArea:{gap:8},
 choice:{gap:8,paddingVertical:8},
 arenaContainer:{position:'relative',alignItems:'center',justifyContent:'center'},
 countdownOverlay:{position:'absolute',top:16,alignSelf:'center',alignItems:'center',gap:4,paddingHorizontal:22,paddingVertical:10,borderRadius:14,backgroundColor:'rgba(7,23,44,0.92)',zIndex:3},
 countdownNumber:{fontSize:54,fontWeight:'900',color:colors.cyan},
 results:{gap:14,padding:16,borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33'},
 awardHeading:{flexDirection:'row',alignItems:'center',gap:10,flexWrap:'wrap'},
 scorerRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'},
 scorerName:{flexGrow:1,flexShrink:1,fontSize:20,lineHeight:28,fontWeight:'700',color:colors.text},
 goalBadge:{paddingHorizontal:10,paddingVertical:6,borderRadius:10,borderWidth:1,borderColor:'#66518E',backgroundColor:'#35294F'},
 goalBadgeText:{fontSize:13,lineHeight:19,fontWeight:'600',color:colors.text},
 awardNote:{fontSize:12,lineHeight:18},
 awardDivider:{height:1,backgroundColor:'#34364D',marginVertical:2},
 saveTotals:{flexDirection:'row'},
 saveColumn:{flex:1,minWidth:0,gap:4},
 saveColumnDivider:{borderLeftWidth:1,borderLeftColor:'#44425E',paddingLeft:14},
 saveCount:{fontSize:15,lineHeight:23,fontWeight:'700',color:colors.text,fontVariant:['tabular-nums']},
 starText:{color:colors.text,fontSize:14,lineHeight:21,fontWeight:'600'},
 reactions:{flexDirection:'row',justifyContent:'space-around',gap:5},
 reaction:{backgroundColor:'#203148',padding:8,borderRadius:12},
 error:{color:colors.gold,textAlign:'center'}
});
