import { OutcomeCard } from '../components/OutcomeCard';
import { getLanguage, translate, useLanguage, format, languageLocale } from '../lib/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { CanvasBoard } from '../components/Canvas';
import {
  Btn, Float, Muted, RoomExitButton, Screen, Title, Text, useToast,
} from '../components/ui';
import { api } from '../lib/api';
import { shortMatchRecap, shortPlayerQuip } from '../lib/resultsRecap';
// Gizli görevler geçici olarak kapalı.
// import { PARTY_MISSIONS } from '../lib/partyMissions';
import { recordGame } from '../lib/profile';
import { alpha, colors, teamColor, teamName } from '../lib/theme';
import { soundFx } from '../lib/soundEffects';
import { haptic } from '../lib/haptics';
import type { Ctx, GameResults, Side } from '../lib/types';

type MatchMoment={at:string;type:'round'|'minigame'|'highlight';data:{player_id?:string|null;leading?:Side;diff?:number;a?:number;b?:number;streak?:number;seconds_to_deadline?:number;round?:number;winner?:Side|null;question?:string;correct_players?:{id:string;name:string;side:Side}[];wrong_players?:{id:string;name:string;side:Side}[];kind?:string;tug_a?:number;tug_b?:number;top_tug_player?:{id:string;name:string;force:number}|null}};
type CeremonyAward={id:string;icon:string;title:string;player:string;playerId:string;reason:string;color:string};
function DetailsSection({title,subtitle,icon,initialOpen=false,children}:{title:string;subtitle?:string;icon:React.ComponentProps<typeof Ionicons>['name'];initialOpen?:boolean;children:React.ReactNode}){
 const [open,setOpen]=useState(initialOpen);
 return <View style={s.detailsSection}>
  <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{expanded:open}} aria-expanded={open} onPress={()=>setOpen(value=>!value)} style={({pressed})=>[s.detailsHeading,pressed&&{opacity:0.65}]}>
   <Ionicons name={icon} size={23} color={colors.violet}/>
   <View style={{flex:1,minWidth:0,gap:4}}><Text style={s.sectionTitle}>{title}</Text>{subtitle&&!open&&<Muted style={s.small}>{subtitle}</Muted>}</View>
   <Ionicons name={open?'chevron-up':'chevron-down'} size={18} color={colors.textSoft}/>
  </Pressable>
  {open&&<View style={s.detailsContent}>{children}</View>}
 </View>;
}
function buildCeremonyAwards(
 data:Ctx['data'],story:MatchMoment[],
 friendScores:{player_id:string;correct:number;attempts:number}[],
 ageScores:{player_id:string;correct:number;total:number}[],
):CeremonyAward[]{
 const players=data.players.filter(p=>!p.is_bot);
 const awards:CeremonyAward[]=[];
 const add=(id:string,icon:string,title:string,playerId:string,reason:string,color:string)=>{
  const p=players.find(p=>p.id===playerId);
  if(p)awards.push({id,icon,title,player:p.nickname,playerId:p.id,reason,color});
 };
 // Each prize requires a measurable achievement; ties are resolved by player id for stable results.
 const stats=players.map(p=>{
  const answers=data.answers.filter(a=>a.player_id===p.id&&a.is_correct!==null);
  const correct=answers.filter(a=>a.is_correct===true).length;
  const wrong=answers.filter(a=>a.is_correct===false).length;
  const friend=friendScores.find(x=>x.player_id===p.id);
  const age=ageScores.find(x=>x.player_id===p.id);
  const reactions=data.entries.filter(x=>x.player_id===p.id&&typeof x.reaction_ms==='number'&&(x.reaction_ms as number)>0).map(x=>x.reaction_ms as number);
  return {id:p.id,correct,wrong,friendCorrect:friend?.correct??0,friendAttempts:friend?.attempts??0,ageCorrect:age?.correct??0,ageTotal:age?.total??0,reaction:reactions.length?Math.min(...reactions):null};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 const bestCorrect=[...stats].sort((a,b)=>b.correct-a.correct||a.wrong-b.wrong||a.id.localeCompare(b.id))[0];
 if(bestCorrect?.correct>0)add('hero','👑',getLanguage()==='en'?'Match Hero':'Maçın Kahramanı',bestCorrect.id,getLanguage()==='en'?`${bestCorrect.correct} correct; the answer key is on speed dial.`:`${bestCorrect.correct} doğru; cevap anahtarıyla aranız fazla iyi.`,'#FFDB8A');
 const bestBrain=[...stats].filter(x=>x.friendAttempts>0||x.ageTotal>0).sort((a,b)=>(b.friendCorrect+b.ageCorrect)-(a.friendCorrect+a.ageCorrect)||a.id.localeCompare(b.id))[0];
 if(bestBrain&&(bestBrain.friendCorrect+bestBrain.ageCorrect)>0)add('brain','🧠',getLanguage()==='en'?'Team Brain':'Takımın Beyni',bestBrain.id,getLanguage()==='en'?`${bestBrain.friendCorrect+bestBrain.ageCorrect} hits; the group’s walking backup.`:`${bestBrain.friendCorrect+bestBrain.ageCorrect} isabet; grubun yürüyen yedeği.`,'#A3E7FF');
 const fastest=[...stats].filter(x=>x.reaction!==null).sort((a,b)=>(a.reaction??Infinity)-(b.reaction??Infinity)||a.id.localeCompare(b.id))[0];
 if(fastest&&fastest.reaction!==null)add('reflex','⚡',getLanguage()==='en'?'Reflex Monster':'Refleks Canavarı',fastest.id,getLanguage()==='en'?`${fastest.reaction} ms; those fingers need a speed limit.`:`${fastest.reaction} ms; parmaklara hız sınırı lazım.`,'#B6FFD8');
 const mistakes=story.filter(x=>x.type==='highlight'&&x.data.kind==='wrong_streak'&&x.data.player_id);
 if(mistakes.length){
  const counts=new Map<string,number>();
  for(const m of mistakes)counts.set(m.data.player_id!,1+(counts.get(m.data.player_id!)??0));
  const [id,count]=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0];
  add('unlucky','🤡',getLanguage()==='en'?'Unluckiest Player':'Maçın Talihsizi',id,getLanguage()==='en'?`${count} triple-miss streaks; consistency has many forms.`:`${count} kez üçlü yanlış serisi; istikrarın böylesi de var.`,'#FFC3D7');
 }else{
  const mostWrong=[...stats].sort((a,b)=>b.wrong-a.wrong||a.id.localeCompare(b.id))[0];
  if(mostWrong?.wrong>=3)add('unlucky','🤡',getLanguage()==='en'?'Unluckiest Player':'Maçın Talihsizi',mostWrong.id,getLanguage()==='en'?`${mostWrong.wrong} misses; confidence clearly wasn’t the problem.`:`${mostWrong.wrong} yanlış; özgüvende sorun yok belli ki.`,'#FFC3D7');
 }
 const comeback=story.filter(x=>x.type==='highlight'&&x.data.kind==='tug_lead_change');
 if(comeback.length){
  const lead=comeback[comeback.length-1].data.leading;
  const bestTug=story.filter(x=>x.type==='minigame'&&x.data.kind==='tug_of_war'&&x.data.top_tug_player).map(x=>x.data.top_tug_player!).sort((a,b)=>b.force-a.force)[0];
  if(bestTug){
   const player=players.find(p=>p.id===bestTug.id);
   if(player?.team_side===lead)add('comeback','🔥',getLanguage()==='en'?'Comeback Master':'Geri Dönüş Ustası',bestTug.id,getLanguage()==='en'?`${bestTug.force} force in a comeback; the rope has filed a complaint.`:`Geri dönüşte ${bestTug.force} kuvvet; halat senden şikâyetçi.`,'#FFBC88');
  }
 }
 return awards;
}

/** Accessible, skippable client-side ceremony; each phone can watch at its own pace. */
/** Responsive, skippable award stage with animated spotlights and confetti. */
function AwardStage({awards,players,closing,onFinish,onExit}:{awards:CeremonyAward[];players:Ctx['data']['players'];closing:string;onFinish:()=>void;onExit:()=>Promise<void>}){
 const [step,setStep]=useState(0);
 const [stageHeight,setStageHeight]=useState(400);
 const total=awards.length+2;
 const opening=step===0,closingScene=step===total-1;
 const award=!opening&&!closingScene?awards[step-1]:null;
 const player=award?players.find(p=>p.id===award.playerId):null;
 const color=player?.team_side?teamColor(player.team_side):colors.mint;
 const avatarSize=Math.max(44,Math.min(100,stageHeight*0.23));
 const tight=stageHeight<420;
 const isAward=!!award;
 useEffect(()=>{if(isAward){soundFx.victory();haptic.success();}},[isAward,step]);
 return <Screen>
  <View style={{flexDirection:'row',gap:12,alignItems:'center',paddingBottom:12}}>
   <Title size={22} style={{flex:1}}>{translate('Ödül töreni')}</Title>
   <Btn size="sm" tone="ghost" title={translate('Atla')} onPress={onFinish}/>
   <RoomExitButton onExit={onExit} returnLabel={translate('Sonuçlara dön')}/>
  </View>
  <View style={{flexDirection:'row',gap:5}}>{Array.from({length:total},(_,i)=><View key={i} style={{flex:1,height:4,borderRadius:3,backgroundColor:i<=step?color:colors.border}}/>)}</View>
  <View style={{flex:1,minHeight:0,justifyContent:'center',gap:tight?7:12,alignItems:'center',paddingHorizontal:8}}
    onLayout={event=>setStageHeight(event.nativeEvent.layout.height)}>
   <Text style={{fontSize:tight?28:38,display:award?'none':'flex'}}>{opening?'🎭':closingScene?'👏':award?.icon}</Text>
   <Text style={{fontSize:14,color,fontWeight:'600',textAlign:'center'}}>{opening?translate('Sahne sizin'):closingScene?translate('Maç tamamlandı'):award?.title}</Text>
   {award&&<View style={{width:avatarSize,height:avatarSize,borderRadius:avatarSize/2,borderWidth:3,borderColor:color,backgroundColor:alpha(color,0.12),alignItems:'center',justifyContent:'center'}}>
    <Text style={{fontSize:avatarSize*0.42,color,fontWeight:'600'}}>{award.player.trim().slice(0,1).toLocaleUpperCase(languageLocale())}</Text>
   </View>}
   <Text display numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7} style={{fontSize:tight?24:30,color:colors.text,fontWeight:'700',textAlign:'center'}}>
    {opening?translate('Alkışlar oyunculara!'):closingScene?translate('Birlikte güzel oynadınız.'):award?.player}
   </Text>
   {player?.team_side&&<Text style={{fontSize:12,color}}>{teamName(player.team_side)}</Text>}
   <Text numberOfLines={tight?4:6} adjustsFontSizeToFit minimumFontScale={0.72} style={{flexShrink:1,fontSize:tight?13:15,lineHeight:tight?19:23,fontWeight:'400',color:colors.textSoft,textAlign:'center'}}>
    {opening?translate('Ödüller hazır. Her sahneyi kendi hızında ilerlet.'):closingScene?closing:award?.reason}
   </Text>
  </View>
  <View style={{paddingTop:12,gap:6}}>
   <Muted style={{textAlign:'center',fontSize:11}}>{step+1} / {total}</Muted>
   <Btn title={closingScene?translate('Sonuçlara dön'):translate('Sıradaki ödül')} onPress={closingScene?onFinish:()=>setStep(value=>Math.min(total-1,value+1))}/>
  </View>
 </Screen>;
}

export function ResultsScreen({ ctx, onEnter }: { ctx: Ctx; onEnter: (roomId: string) => void }) {
  useLanguage();
  const { data, me, catalog, exitRoom } = ctx;
  const { width } = useWindowDimensions();
  const colW = Math.min(320,(Math.min(width-28,680)-44)/2);
  const [res, setRes] = useState<GameResults | null>(null);
  const [matchStory,setMatchStory]=useState<MatchMoment[]>([]);
  // const [secretResults,setSecretResults]=useState<{player_id:string;key:number;status:string}[]>([]);
  const [revealing, setRevealing] = useState(false);
  const [friendScores,setFriendScores]=useState<{player_id:string;nickname:string;correct:number;attempts:number}[]>([]);
  const [ceremonyDismissed,setCeremonyDismissed]=useState(true);
  const [detailsOpen,setDetailsOpen]=useState(false);
  const [ceremonyReady,setCeremonyReady]=useState(false);
  const [ageScores,setAgeScores]=useState<{player_id:string;correct:number;total:number}[]>([]);
  const { toast, show } = useToast();
  const [rematchBusy, setRematchBusy] = useState(false);
  const rematchPending = useRef(false);
  const enterRematch = async () => {
    if (rematchPending.current) return;
    rematchPending.current = true;
    setRematchBusy(true);
    try {
      const next = await api.enterRoomRematch(data.room.id);
      onEnter(next.room_id);
    } catch (error) {
      show((error as Error).message, 'error');
    } finally {
      rematchPending.current = false;
      setRematchBusy(false);
    }
  };

  const leave = async () => {
    try {
      await exitRoom();
    } catch (error) {
      show((error as Error).message, 'error');
    }
  };

  useEffect(() => {
    let active = true;
    let revealTimer: ReturnType<typeof setTimeout> | undefined;
    api.results(data.room.id).then((r) => {
      if (!active) return;
      setRevealing(true);
      soundFx.drumRoll();
      revealTimer = setTimeout(() => {
        if (!active) return;
        setRes(r);
        setRevealing(false);
        soundFx.victory();
        haptic.success();
        recordGame(data.room.id, !!r.official_winner && r.official_winner === me.team_side);
      }, 1400);
    }).catch(() => { if (active) setRevealing(false); });
    return () => { active = false; if (revealTimer) clearTimeout(revealTimer); };
  }, [data.room.id, me.team_side]);

  useEffect(()=>{
    api.matchStory(data.room.id).then(setMatchStory).catch(()=>{});
    // Gizli görevler kapalı: api.partySecretMissionResults(data.room.id).then(setSecretResults).catch(()=>{});
  },[data.room.id]);
  useEffect(()=>{const timer=setTimeout(()=>setCeremonyReady(true),1300);return ()=>clearTimeout(timer);},[data.room.id]);

  useEffect(()=>{api.friendMemoryLeaderboard(data.room.id).then(setFriendScores).catch(()=>{});api.partyLastAgeEvent(data.room.id).then(id=>id?api.partyAgeResults(id).then(setAgeScores):undefined).catch(()=>{});},[data.room.id]);

  if (!res) {
    return (
      <Screen>
        <View style={s.center}>
          <View style={{ alignSelf: 'flex-end', width: '100%', alignItems: 'flex-end' }}>
            <RoomExitButton onExit={exitRoom} returnLabel={translate('Sonuçlara dön')} />
          </View>
          <Float amount={8}>
            <View style={s.bigIcon}><Ionicons name="flag" size={42} color={colors.gold} /></View>
          </Float>
          <Title size={24}>{revealing ? translate("Kazanan Açıklanıyor…") : translate("Sonuçlar Hesaplanıyor…")}</Title>
          <Muted>{revealing ? translate("Davullar çalıyor! Hazır mısınız?") : translate("Puanlar toplanıyor, lütfen bekle.")}</Muted>
        </View>
      </Screen>
    );
  }

  const ceremonyAwards=buildCeremonyAwards(data,matchStory,friendScores,ageScores);
  const champ=res.official_winner;
  if(ceremonyReady&&!ceremonyDismissed){return <AwardStage awards={ceremonyAwards} players={data.players} closing={shortMatchRecap(res,getLanguage()==='en')} onFinish={()=>setCeremonyDismissed(true)} onExit={exitRoom}/>;}

  return <Screen>
    <View style={s.header}>
      <Title size={30}>{translate('Sonuçlar')}</Title>
      <RoomExitButton onExit={exitRoom} returnLabel={translate('Sonuçlara dön')}/>
    </View>
    <ScrollView style={{flex:1,minHeight:0}} contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
      <OutcomeCard testID="match-outcome" mySide={me.team_side} winner={champ}
        scores={{ A: res.teams.A.score, B: res.teams.B.score }} badge={translate('Maç tamamlandı')}
        reason={champ ? (champ === me.team_side ? translate('Tebrikler, sizin takımınız kazandı.') : translate('Bu maç rakibin. Rövanşta yeniden deneyin.')) : translate('İki takım da aynı puanı topladı.')} />
      <View style={s.summaryCard} testID="match-summary-card">
        <LinearGradient colors={['#202744', '#151831']} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={s.summaryAccent} pointerEvents="none" />
        <Text style={s.sectionTitle}>{translate('Maçın özeti')}</Text>
        <View style={s.summaryHeadline}>
          <Text display numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={s.summaryScore}
            accessibilityLabel={format('Takım A: {0}, Takım B: {1}', res.teams.A.score, res.teams.B.score)}>
            {res.teams.A.score}–{res.teams.B.score}
          </Text>
          <View style={s.summaryDivider} />
          <Text style={s.summaryWinner}>{champ ? format('{0} kazandı', teamName(champ)) : translate('Berabere!')}</Text>
        </View>
        <Text style={s.body}>{shortMatchRecap(res,getLanguage()==='en')}</Text>
      </View>
      <View style={s.designCard} testID="design-vote-card">
        <LinearGradient colors={['#302052', '#211A41']} start={{x:0,y:0}} end={{x:1,y:1}}
          style={StyleSheet.absoluteFill} pointerEvents="none" />
        <Text style={s.sectionTitle}>{translate('Tasarım oylaması')}</Text>
        <View style={s.designWinnerRow}>
          <View style={s.designIcon}><Ionicons name="sparkles-outline" size={28} color={colors.teamB} /></View>
          <View style={s.designWinnerText}>
            <Title size={24}>{res.funny_winner ? teamName(res.funny_winner) : translate('Oylar eşit')}</Title>
            {res.funny_winner && <Muted>{translate('Tasarımın favorisi')}</Muted>}
          </View>
        </View>
        <View style={s.designInfo}>
          <Ionicons name="information-circle-outline" size={18} color={colors.textSoft} />
          <Muted style={s.designInfoText}>{translate('Bu seçim eğlence içindir; maç puanını değiştirmez.')}</Muted>
        </View>
      </View>
      <Btn title={translate('Ödül törenini izle')} size="md" tone="ghost" icon="play-outline" onPress={()=>setCeremonyDismissed(false)}/>
      <Btn title={detailsOpen?translate('Ayrıntıları gizle'):translate('Maç ayrıntıları')} size="md" tone="ghost" icon={detailsOpen?'chevron-up':'chevron-down'} onPress={()=>setDetailsOpen(value=>!value)}/>
      {detailsOpen&&<View style={{gap:12}}>
        <DetailsSection title={translate('Yaratık sergisi')} icon="image-outline" initialOpen>
          <View style={{flexDirection:'row',gap:12}}>{(['A','B'] as const).map(side=><View key={side} style={{flex:1,minWidth:0,gap:8}}>
            <Text style={{color:teamColor(side),fontSize:14,fontWeight:'600'}}>{teamName(side)}</Text>
            <CanvasBoard ctx={ctx} side={side} size={colW}/>
            <Text style={s.body}>{res.teams[side].creature_name??translate('İsimsiz Ucube')}</Text>
            <Text style={s.small}>{res.teams[side].pieces} {translate('Parça')} · {res.teams[side].funny_votes} {translate('oy')}</Text>
            {!!res.teams[side].creature_title&&<Text style={s.small}>{res.teams[side].creature_title}</Text>}
          </View>)}</View>
        </DetailsSection>
        <DetailsSection title={translate('Oyuncu notları')} subtitle={translate('Oyuncuların maç notları')} icon="person-outline">
          {data.players.filter(player=>!player.is_bot).map((player,index)=><View key={player.id} style={s.note}>
            <Text style={{fontSize:16,fontWeight:'600',color:teamColor(player.team_side)}}>{player.nickname}</Text>
            <Text style={s.body}>{shortPlayerQuip(player,index,data,friendScores,ageScores,getLanguage()==='en')}</Text>
          </View>)}
        </DetailsSection>
        <DetailsSection title={translate('Ödüller')} subtitle={translate('Maçın öne çıkanları')} icon="medal-outline">
          {ceremonyAwards.map(award=><View key={award.id} style={s.note}>
            <Text style={{fontSize:13,color:colors.muted}}>{award.icon} {award.title}</Text>
            <Text style={{fontSize:20,fontWeight:'600'}}>{award.player}</Text>
            <Text style={s.body}>{award.reason}</Text>
          </View>)}
          {!ceremonyAwards.length&&<Muted>{translate('Ödül için yeterli kayıt bulunmuyor.')}</Muted>}
        </DetailsSection>
        {friendScores.some(score=>score.attempts>0)&&<DetailsSection title={translate('Dostluk hafızası')} subtitle={translate('Doğru / deneme')} icon="people-outline">
          {[...friendScores].filter(score=>score.attempts>0).sort((a,b)=>b.correct-a.correct).map(score=><View key={score.player_id} style={s.statRow}><Text style={s.body}>{score.nickname}</Text><Text style={s.body}>{score.correct}/{score.attempts}</Text></View>)}
        </DetailsSection>}
        {ageScores.some(score=>score.total>0)&&<DetailsSection title={translate('Yaş Tahmini')} subtitle={translate('Doğru / toplam')} icon="calendar-outline">
          {ageScores.filter(score=>score.total>0).map(score=><View key={score.player_id} style={s.statRow}><Text style={s.body}>{score.correct===score.total?'🏅 ':''}{data.players.find(player=>player.id===score.player_id)?.nickname??translate('Oyuncu')}</Text><Text style={s.body}>{score.correct}/{score.total}</Text></View>)}
        </DetailsSection>}
        {/* Gizli görev sonuçları geçici olarak kapalı.
        {!!secretResults.length&&<View style={{gap:14}}><Text style={s.sectionTitle}>{translate('Gizli görevler')}</Text>
          <Muted>{translate('Tamamlama oyuncunun kendi beyanına dayanır.')}</Muted>
          {secretResults.map(mission=><View key={mission.player_id} style={s.note}>
            <Text style={{fontSize:16,fontWeight:'600'}}>{data.players.find(player=>player.id===mission.player_id)?.nickname??translate('Oyuncu')}</Text>
            <Text style={s.body}>{translate(PARTY_MISSIONS[mission.key]??'')}</Text>
            <Muted>{translate(mission.status==='done'?'Tamamlandı':mission.status==='skipped'?'Pas geçildi':'Tamamlanmadı')}</Muted>
          </View>)}
        </View>}
        */}
      </View>}
    </ScrollView>
    <View style={s.actions}>
      {(me.is_host||data.room.rematch_room_id)&&<Btn title={me.is_host?translate('Aynı Grupla Tekrar Oyna'):translate('Yeni Lobiye Katıl')} icon="refresh" loading={rematchBusy} disabled={rematchBusy} onPress={enterRematch}/>}
      <Btn title={translate('Ana Menüye Dön')} tone="ghost" size="sm" onPress={leave}/>
    </View>
    {toast}
  </Screen>;
}
const s=StyleSheet.create({
  detailsSection:{borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33',overflow:'hidden'},
  detailsHeading:{minHeight:64,flexDirection:'row',alignItems:'center',gap:10,padding:14},
  detailsContent:{paddingHorizontal:14,paddingBottom:16,gap:14},
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingBottom:14},
  scroll:{gap:18,paddingBottom:20,maxWidth:680,width:'100%',alignSelf:'center'},
  center:{flex:1,gap:14,alignItems:'center',justifyContent:'center'},
  bigIcon:{width:80,height:80,borderRadius:40,alignItems:'center',justifyContent:'center',backgroundColor:colors.surface},
  winner:{gap:10,borderWidth:2,borderRadius:20,padding:20},
  body:{fontSize:14,lineHeight:23,fontWeight:'400',color:colors.textSoft},
  small:{fontSize:12,lineHeight:18,fontWeight:'400',color:colors.muted},
  sectionTitle:{fontSize:18,lineHeight:24,fontWeight:'600',color:colors.text},
  summaryCard:{position:'relative',overflow:'hidden',borderRadius:20,borderWidth:1,borderColor:colors.border,padding:18,paddingLeft:22,gap:12},
  summaryAccent:{position:'absolute',top:0,bottom:0,left:0,width:4,backgroundColor:colors.violet},
  summaryHeadline:{flexDirection:'row',alignItems:'center',gap:14},
  summaryScore:{fontSize:36,lineHeight:44,fontWeight:'700',color:colors.text,fontVariant:['tabular-nums'],flexShrink:1,maxWidth:'48%'},
  summaryDivider:{width:1,height:32,backgroundColor:colors.borderLight},
  summaryWinner:{flex:1,minWidth:0,fontSize:16,lineHeight:23,fontWeight:'700',color:colors.text},
  designCard:{position:'relative',overflow:'hidden',borderRadius:20,borderWidth:1,borderColor:'#57417B',padding:18,gap:16},
  designWinnerRow:{flexDirection:'row',alignItems:'center',gap:16},
  designIcon:{width:58,height:58,borderRadius:29,borderWidth:1,borderColor:'#705298',backgroundColor:'#483064',alignItems:'center',justifyContent:'center'},
  designWinnerText:{flex:1,minWidth:0,gap:4,paddingLeft:16,borderLeftWidth:1,borderLeftColor:'#705298'},
  designInfo:{flexDirection:'row',alignItems:'flex-start',gap:9,paddingTop:12,borderTopWidth:1,borderTopColor:'#57417B'},
  designInfoText:{flex:1,minWidth:0,fontSize:12,lineHeight:18},
  note:{gap:7,paddingBottom:14,borderBottomWidth:1,borderColor:colors.border},
  statRow:{flexDirection:'row',justifyContent:'space-between',gap:12},
  actions:{gap:8,paddingTop:12},
});
