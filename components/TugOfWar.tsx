import { getLanguage, useLanguage } from '../lib/i18n';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {StyleSheet,View,Pressable,useWindowDimensions} from 'react-native';
import {api} from '../lib/api';
import {TugArena} from './TugArena';
import {supabase} from '../lib/supabase';
import {Card,Muted,Text,Title} from './ui';
import type {Player} from '../lib/types';
import {usePlaySize} from './PlayLayout';
import {colors,teamColor} from '../lib/theme';
import {serverNow} from '../lib/serverTime';

type TugState={a:number;b:number;players:{nickname:string;side:string;force:number}[]};
export function TugOfWar({event,players,myId,isHost,main=false,paused=false,pausedAt=null}:{event:any;players:Player[];myId:string;isHost:boolean;main?:boolean;paused?:boolean;pausedAt?:string|null}){
 useLanguage();
 const en=getLanguage()==='en';
 const loc=(tr:string,enText:string)=>en?enText:tr;
 const team=(side:string)=>loc(`Takım ${side}`,`Team ${side}`);
 const {width,height}=useWindowDimensions();
 const wide=width>height&&width>=600;
 const area=usePlaySize(); const compact=area.active;
 const [now,setNow]=useState(serverNow);
 const [startedAt,setStartedAt]=useState<string>(event.created_at);
 const [state,setState]=useState<TugState>({a:0,b:0,players:[]});
 const [feedback,setFeedback]=useState('');
 const [lastHit,setLastHit]=useState<boolean|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const lastPull=useRef(0);
 useEffect(()=>{
  if(event.created_at!==startedAt){const initial=setTimeout(()=>{setStartedAt(event.created_at);setFeedback('');setError('');setNow(serverNow());},0);return()=>clearTimeout(initial);}
 },[event.created_at,startedAt]);
 const channel=useRef<ReturnType<typeof supabase.channel>|null>(null);
 const refreshInFlight=useRef(false);
 const refreshQueued=useRef(false);
 const mounted=useRef(true);
 const refresh=useCallback(async()=>{
  if(refreshInFlight.current){refreshQueued.current=true;return;}
  refreshInFlight.current=true;
  try{
   do{
    refreshQueued.current=false;
    try{
     const s=main?await api.minigameTugState(event.id):await api.partyTugState(event.id);
     if(mounted.current&&s)setState({a:s.a,b:s.b,players:'players' in s&&Array.isArray(s.players)?s.players:[]});
    }catch{}
   }while(mounted.current&&refreshQueued.current);
  }finally{refreshInFlight.current=false;}
 },[main,event.id]);
 useEffect(()=>{
  mounted.current=true;
  const initial=setTimeout(()=>{void refresh();},0);
  // Broadcasts trigger prompt refreshes; polling remains a reconnect/fallback path.
  const sync=setInterval(()=>{void refresh();},2000);
  const ch=supabase.channel('tug:'+event.id);
  ch.on('broadcast',{event:'pull'},()=>{refresh();}).subscribe();
  channel.current=ch;
  return()=>{mounted.current=false;refreshQueued.current=false;clearTimeout(initial);clearInterval(sync);supabase.removeChannel(ch);channel.current=null;};
 },[event.id,refresh]);
 const durationMatch=String(event.prompt??'').match(/^Halat çekme süresi: (30|60|90|120) saniye\./);
 const duration=main?(event.target_num||60):(durationMatch?Number(durationMatch[1]):60);
 const clockNow=main&&paused&&pausedAt?Date.parse(pausedAt):now;
 const elapsed=Math.max(0,(clockNow-Date.parse(startedAt))/1000);
 const remaining=event.status==='done'?0:Math.max(0,Math.ceil(duration-elapsed));
 const finished=remaining===0;
 useEffect(()=>{
  if(finished||(main&&paused))return;
  const timer=setInterval(()=>setNow(serverNow()),1000);
  const boundary=setTimeout(()=>setNow(serverNow()),Math.max(0,Date.parse(startedAt)+duration*1000-serverNow())+1);
  return()=>{clearInterval(timer);clearTimeout(boundary);};
 },[finished,main,paused,startedAt,duration]);
 const me=players.find(p=>p.id===myId);
 const side=me?.team_side;
 const difference=state.a-state.b;
 const leading=difference===0?null:difference>0?'A':'B';
 const pull=async(force:number)=>{
  if(serverNow()>=Date.parse(startedAt)+duration*1000)return;
  if(busy||(main&&paused)||remaining===0||!side||(main&&serverNow()<Date.parse(startedAt))||Date.now()-lastPull.current<470)return;
  lastPull.current=Date.now();
  const hit=force>0;
  setFeedback(hit?loc('İsabet · +','Hit · +')+force+loc(' kuvvet',' force'):loc('Iskaladın · −45 kuvvet','Missed · −45 force'));
  setLastHit(hit);
  setBusy(true);setError('');
  try{
   if(main)await api.minigameTugPull(event.id,force);else await api.partyTugPull(event.id,force);
   channel.current?.send({type:'broadcast',event:'pull',payload:{at:Date.now()}}).catch(()=>{});
   await refresh();
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 };
 const replay=async()=>{
  if(!isHost||busy||remaining>0)return;
  setBusy(true);setError('');
  try{
   const next=await api.partyTugReplay(event.id);
   setStartedAt(next);setNow(serverNow());setState({a:0,b:0,players:[]});setFeedback('');lastPull.current=0;
   channel.current?.send({type:'broadcast',event:'pull',payload:{replay:true}}).catch(()=>{});
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 if(remaining===0)return <View style={{gap:14}} testID="tug-final-details">
  <Title size={22}>{loc('Halat Arenası','Tug Arena')}</Title>
  <Card gradient={['#1B1E33','#1B1E33']} style={{gap:16,padding:16,borderRadius:18,borderColor:'#34364D'}}>
   <View style={{gap:6}}>
    <Title size={21} color={leading?teamColor(leading):colors.text}>{leading?loc(`Takım ${leading} kazandı`,`Team ${leading} won`):loc('Berabere','Draw')}</Title>
    <Muted>{leading?`${Math.abs(difference)} ${loc('kuvvet fark','force difference')}`:loc('Kuvvetler eşit','Forces are equal')}</Muted>
   </View>
   <View style={{height:1,backgroundColor:'#34364D'}}/>
   <View style={{flexDirection:'row'}}>{(['A','B'] as const).map((key,index)=><View key={key} style={{flex:1,minWidth:0,gap:7,alignItems:'center',borderLeftWidth:index===1?1:0,borderLeftColor:'#44425E'}}>
    <Muted>{team(key)}</Muted><Text display style={{fontSize:28,lineHeight:38,fontWeight:'700',color:colors.text,fontVariant:['tabular-nums']}}>{key==='A'?state.a:state.b}</Text>
   </View>)}</View>
   <View style={{borderRadius:12,overflow:'hidden'}}><TugArena blue={state.a} red={state.b} time={Number.isFinite(Date.parse(event.resolved_at))?Date.parse(event.resolved_at):clockNow} wide={wide} height={wide?200:155}/></View>
   <Text style={{color:colors.text,fontSize:14,fontWeight:'600'}}>{loc('Sen:','You:')} {side?team(side):loc('Seyirci','Spectator')}</Text>
   <Muted style={{fontSize:13,lineHeight:20}}>{loc('Sonuç toplam kuvvete göre belirlendi.','The result is based on total force.')}</Muted>
  </Card>
  {!main&&<Muted>{loc('Etkinliği oda kurucusu bitirdiğinde ana oyun devam eder.','The main game continues when the host ends this event.')}</Muted>}
  {isHost&&!main&&<Pressable accessibilityRole="button" onPress={replay} disabled={busy} style={{padding:17,alignItems:'center',borderRadius:15,backgroundColor:busy?'#394467':'#5633CA'}}><Text style={{color:'#FFFFFF',fontSize:16,fontWeight:'700'}}>{busy?loc('Hazırlanıyor…','Preparing…'):loc('🔁 TEKRAR OYNA','🔁 PLAY AGAIN')}</Text></Pressable>}
  {!isHost&&!main&&<Muted>{loc('Tekrar oynamak için kurucuyu bekle.','Wait for the host to replay.')}</Muted>}
  {!!error&&<Text style={{color:'#FF8592'}}>{error}</Text>}
 </View>;
 return <View style={styles.live} testID="tug-live-game">
  {!main&&<View style={styles.statusRow}><Title size={20}>{loc('Halat Arenası','Tug Arena')}</Title><Text style={styles.force}>{remaining} {loc('sn','sec')}</Text></View>}
  <View style={styles.statusRow}>
   <View style={{flex:1,minWidth:0,gap:4}}><Text style={styles.leader}>{leading?loc(`Takım ${leading} önde`,`Team ${leading} leads`):loc('Kuvvetler eşit','Forces are equal')}</Text><Muted style={styles.small}>{Math.abs(difference)} {loc('kuvvet fark','force difference')}</Muted></View>
   <View style={styles.statusBadge}><View style={styles.statusDot}/><Text style={styles.badgeText}>{main&&paused?loc('Duraklatıldı','Paused'):loc('Devam ediyor','In progress')}</Text></View>
  </View>
  <View style={styles.forceStrip}>
   <Text style={styles.affiliation}>{loc('Sen:','You:')} {side?team(side):loc('Seyirci','Spectator')}</Text>
   <View style={styles.forcePair}><Muted style={styles.small}>{team('A')}</Muted><Text style={styles.force}>{state.a}</Text></View>
   <View style={styles.forcePair}><Muted style={styles.small}>{team('B')}</Muted><Text style={styles.force}>{state.b}</Text></View>
  </View>
  <TugActionArea eventId={event.id} startedAt={startedAt} blue={state.a} red={state.b} wide={wide} compact={compact} areaHeight={area.height} main={main} paused={paused} pausedAt={pausedAt} side={side} busy={busy} feedback={feedback} lastHit={lastHit} onPull={pull} en={en}/>
  {!!error&&<Text style={{color:'#FF8592'}}>{error}</Text>}
 </View>;
}
function TugActionArea({eventId,startedAt,blue,red,wide,compact,areaHeight,main,paused,pausedAt,side,busy,feedback,lastHit,onPull,en}:{eventId:string;startedAt:string;blue:number;red:number;wide:boolean;compact:boolean;areaHeight:number;main:boolean;paused:boolean;pausedAt:string|null;side:string|null|undefined;busy:boolean;feedback:string;lastHit:boolean|null;onPull:(force:number)=>Promise<void>;en:boolean}){
 const [now,setNow]=useState(serverNow);
 useEffect(()=>{if(main&&paused)return;const timer=setInterval(()=>setNow(serverNow()),40);return()=>clearInterval(timer);},[main,paused]);
 const loc=(tr:string,english:string)=>en?english:tr;
 const clockNow=main&&paused&&pausedAt?Date.parse(pausedAt):now;
 // Her telefonda akıcı yerel ibre. Dokunma sonucu ağ beklemeden gösterilir.
 const elapsedMs=Math.max(0,clockNow-Date.parse(startedAt));
 const cycle=Math.floor(elapsedMs/2800);
 const phase=(elapsedMs%2800)/2800;
 const seed=[...(eventId+startedAt+cycle)].reduce((n,ch)=>(Math.imul(n,31)+ch.charCodeAt(0))|0,17)>>>0;
 const target=0.13+(seed%74)/100;
 const narrow=seed%4===0;
 const low=narrow?0.3:0.06,high=narrow?0.7:0.94;
 const position=low+(high-low)*(1-Math.cos(phase*2*Math.PI))/2;
 const distance=Math.abs(position-target);
 const hit=distance<=0.085;
 const force=hit?Math.round(35+65*(1-distance/0.085)):-45;

 return <View style={{gap:14}}>
  <View style={styles.arena}><TugArena blue={blue} red={red} time={clockNow} wide={wide} height={compact?Math.max(110,Math.min(180,areaHeight*0.28)):180}/></View>
  <Card gradient={['#1B1E33','#1B1E33']} style={styles.controlCard}>
   <View style={styles.statusRow}><Title size={18}>{loc('Hedefi yakala','Catch the target')}</Title><Text style={{color:hit?'#85D6B3':'#E6BC70',fontSize:13}}>{hit?loc('● Hedefte','● On target'):loc('● Bekle','● Wait')}</Text></View>
   <View style={styles.track}>
    <View style={{position:'absolute',left:`${(target-0.085)*100}%`,width:'17%',height:'100%',backgroundColor:'#119F78',borderLeftWidth:2,borderRightWidth:2,borderColor:'#8DFFDC'}}/>
    <View style={{position:'absolute',left:`${position*95}%`,width:8,height:'100%',backgroundColor:'#FFFFFF',borderRadius:5}}/>
   </View>
   <Pressable accessibilityRole="button" accessibilityLabel={loc('Halatı Çek','Pull the rope')} onPress={()=>onPull(force)} disabled={busy||(main&&paused)||!side||(main&&clockNow<Date.parse(startedAt))} style={({pressed})=>[styles.pullButton,(busy||(main&&paused)||!side)&&{opacity:0.5},pressed&&{opacity:0.8}]}><Text style={styles.pullText}>{loc('Halatı Çek','Pull the rope')}</Text></Pressable>
   {!!feedback&&<Text accessibilityLiveRegion="polite" style={{color:lastHit?'#85D6B3':'#E78396',fontSize:14,lineHeight:21,fontWeight:'600',textAlign:'center'}}>{feedback}</Text>}
   <Muted style={[styles.small,{textAlign:'center'}]}>{loc('İbre yeşildeyken dokun.','Tap while the marker is in the green zone.')}</Muted>
  </Card>

 </View>;
}
const styles=StyleSheet.create({
 live:{gap:14},statusRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
 leader:{fontSize:16,lineHeight:23,fontWeight:'700',color:colors.text},small:{fontSize:12,lineHeight:18},
 statusBadge:{flexDirection:'row',alignItems:'center',gap:5,borderRadius:12,paddingHorizontal:8,paddingVertical:5,backgroundColor:'#24263D'},statusDot:{width:6,height:6,borderRadius:3,backgroundColor:colors.violet},badgeText:{fontSize:11,color:colors.textSoft},
 forceStrip:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',paddingVertical:12,borderTopWidth:1,borderTopColor:'#34364D'},affiliation:{fontSize:12,lineHeight:18,fontWeight:'600',color:colors.text},forcePair:{flexDirection:'row',alignItems:'center',gap:6},force:{fontSize:14,lineHeight:21,fontWeight:'700',color:colors.text,fontVariant:['tabular-nums']},
 arena:{borderRadius:14,overflow:'hidden',borderWidth:1,borderColor:'#34364D'},controlCard:{gap:14,padding:14,borderRadius:18,borderColor:'#34364D'},
 track:{height:28,backgroundColor:'#34364D',borderRadius:14,overflow:'hidden',justifyContent:'center',borderWidth:1,borderColor:'#55536D'},pullButton:{minHeight:64,paddingVertical:16,alignItems:'center',justifyContent:'center',borderRadius:14,backgroundColor:'#6840D8'},pullText:{fontSize:21,lineHeight:29,fontWeight:'700',color:colors.text},
});
