import { translate } from '../lib/i18n';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppState,Keyboard,KeyboardAvoidingView,Platform,ScrollView,View,TextInput,Modal,Pressable} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {api} from '../lib/api';
// Gizli görevler geçici olarak kapalı; yeniden açmak için ilgili blokları etkinleştir.
// import {PARTY_MISSIONS} from '../lib/partyMissions';
// import {UcubeCourt} from './UcubeCourt'; // Ucube Mahkemesi şimdilik devre dışı.
import {Btn,Card,Muted,Sheet,Text,Title} from './ui';
import type {Player} from '../lib/types';
const UCUBE_QUESTIONS=[
 'Kim gizlice ünlü olsa ilk gün viral olup rezil olur?',
 'Kim bir adaya düşse ilk gün liderliğe soyunur?',
 'Kim bir yarışmada kuralları yanlış anlayıp yine de kazanır?',
 'Kim kendi doğum gününü yanlış tarihte kutlar?',
 'Kim yanlışlıkla herkese sesli mesaj gönderir?',
 'Kim bir uzaylıyla ilk arkadaş olan kişi olur?',
 'Kim bir günlüğüne müdür olsa en garip kuralı koyar?',
 'Kim gizli bir ajan olsa kimliğini ilk beş dakikada ele verir?',
 'Kim bir yemek yarışmasında mutfağı birbirine katar?',
 'Kim arkadaş grubunun en komik bahanesini üretir?',
];
const TASKS=[
'60 saniyede aranızdan en az iki kişiyi güldür!',
'Tek ayak üzerinde 10 kere zıpla!',
'30 saniye ünlü birini taklit et!',
'Şimdi komik bir selfie çek! İstersen 10 dakikalığına Instagram hikâyende paylaş.',
'30 saniye uydurma bir ürünün reklamını yap!',
'Bir şarkıyı sadece mırıldanarak anlat!',
'60 saniye hiç gülmeden dayan!',
'Güvenli ve uygun bir ortamdaysanız, tanımadığın birine nazikçe bir soru sor. İstemiyorsan pas geçebilirsin.',
'En çok oy alan 3 kişi el ele tutuşup sesli bir şekilde Selana’yı çağırsın!'
];
// Ucube Mahkemesi şimdilik menüde gösterilmiyor.
const EVENTS=[['challenge','Şanslı Kişi'],['first_word','İlk Aklına Gelen'],['age_guess','Yaş Tahmini'],['eye_duel','Göz Göze Düello'],['who_is_ucube','Kim Daha Ucube?']] as const;
export function PartyBreak({roomId,players,myId,isHost,canStart,autoOffer=true,compact=false}:{roomId:string;players:Player[];myId:string;isHost:boolean;canStart:boolean;autoOffer?:boolean;compact?:boolean}){
const insets=useSafeAreaInsets();
const [compactOpen,setCompactOpen]=useState(false);
const [breakPanel,setBreakPanel]=useState<{roomId:string;open:boolean}|null>(null);
useEffect(()=>{
 if(!canStart||!isHost||!autoOffer)return;
 let active=true;
 const key='party-offer:'+roomId;
 AsyncStorage.getItem(key).then(seen=>{
  if(!active)return;
  setBreakPanel(current=>current?.roomId===roomId?current:{roomId,open:!seen});
  if(!seen)void AsyncStorage.setItem(key,'seen').catch(()=>{});
 }).catch(()=>{if(active)setBreakPanel({roomId,open:false});});
 return()=>{active=false;};
},[canStart,isHost,roomId,autoOffer]);
/* Gizli görev atama, sorgulama ve tamamlama geçici olarak kapalı.
const [mission,setMission]=useState<{key:number;status:'active'|'done'|'skipped'}|null>(null);
const [missionOpen,setMissionOpen]=useState(false);
const [missionBusy,setMissionBusy]=useState(false);
const refreshMission=()=>api.partyMySecretMission(roomId).then(setMission).catch(()=>{});
const hasMission=mission!==null;
useEffect(()=>{
 let active=true;
 const check=async()=>{try{const result=await api.partyMySecretMission(roomId);if(active)setMission(result);}catch{}};
 check();
 const timer=setInterval(()=>{if(!hasMission)check();},3500);
 return ()=>{active=false;clearInterval(timer);};
},[roomId,hasMission]);
const finishMission=async(status:'done'|'skipped')=>{setMissionBusy(true);try{await api.partySecretMissionFinish(roomId,status);await refreshMission();}catch(e){setError((e as Error).message);}finally{setMissionBusy(false);}};
*/

const [tick,setTick]=useState(Date.now);
const [event,setEvent]=useState<any>(null),[showMenu,setShowMenu]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[age,setAge]=useState<Record<string,string>>({}),[winner,setWinner]=useState<string|null>(null);
const scope=useRef({roomId,active:true,pending:false,queued:false});
useEffect(()=>{const current={roomId,active:true,pending:false,queued:false};scope.current=current;return()=>{current.active=false;};},[roomId]);
const refresh=useCallback(async()=>{const current=scope.current;if(!current.active||current.roomId!==roomId)return;if(current.pending){current.queued=true;return;}current.pending=true;try{do{current.queued=false;try{const e=await api.partyEventCurrent(roomId);if(!current.active)return;setEvent((old:any)=>JSON.stringify(old)===JSON.stringify(e)?old:e);if(!e)setWinner(null);}catch{}}while(current.active&&current.queued);}finally{current.pending=false;}},[roomId]);
const hasEvent=!!event;
useEffect(()=>{const first=setTimeout(()=>{void refresh();},0);const t=setInterval(()=>{if(AppState.currentState===null||AppState.currentState==='active')void refresh();},hasEvent?2500:5000);const listener=AppState.addEventListener('change',state=>{if(state==='active')void refresh();});return()=>{clearTimeout(first);clearInterval(t);listener.remove();};},[refresh,hasEvent]);
useEffect(()=>{if(event?.kind!=='eye_duel')return;const first=setTimeout(()=>setTick(Date.now()),0);const t=setInterval(()=>setTick(Date.now()),1000);return()=>{clearTimeout(first);clearInterval(t);};},[event?.id,event?.kind]);
const run=async(fn:()=>Promise<any>)=>{setBusy(true);setError('');try{await fn();await refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
const start=(kind:string)=>run(async()=>{
// Ucube Mahkemesi başlatma akışı şimdilik devre dışı:
// if(kind==='ucube_court'){
//  const charge=COURT_CHARGES[Math.floor(Math.random()*COURT_CHARGES.length)];
//  await api.partyCourtStart(roomId,charge);
//  setShowMenu(false);return;
// }
const prompt=kind==='who_is_ucube'?UCUBE_QUESTIONS[Math.floor(Math.random()*UCUBE_QUESTIONS.length)]:kind==='challenge'?(players.length>=4?TASKS:TASKS.slice(0,-1))[Math.floor(Math.random()*(players.length>=4?TASKS.length:TASKS.length-1))]:kind==='first_word'?"Herkes seçilen kişiye baksın ve aklına gelen ilk kelimeyi sırayla söylesin!":kind==='age_guess'?"Herkes diğer oyuncuların yaşını tahmin etsin!":"Eşleşen oyuncular 60 saniye göz göze baksın. İlk gülen kaybeder!";const eventId=await api.partyEventStart(roomId,kind,prompt);if(kind==='challenge'||kind==='who_is_ucube'||kind==='age_guess')await api.testBotsVote(eventId);setShowMenu(false);setBreakPanel({roomId,open:false});setAge({});setWinner(null);});
const votes=event?.votes??[];
const paired=[...players].sort((a,b)=>{const hash=(v:string)=>[...v].reduce((n,ch)=>((n*31+ch.charCodeAt(0))|0),0);return hash((event?.id??'')+a.id)-hash((event?.id??'')+b.id);});
const mine=votes.find((v:any)=>v.player_id===myId);
const voteCount=Number(event?.vote_count??votes.length);
const allVoted=voteCount>=players.length;
const count=(id:string)=>votes.filter((v:any)=>v.target_id===id).length;
const top=players.filter(p=>count(p.id)>0&&count(p.id)===Math.max(...players.map(x=>count(x.id))));
const chosen=top.length===1?top[0]:null;
const threeWinners=event?.prompt?.includes('3 kişi')?[...players].sort((a,b)=>count(b.id)-count(a.id)).slice(0,3):[];
const submit=(target:string|null,txt:string|null=null)=>{Keyboard.dismiss();return run(()=>api.partyEventVote(event.id,target,txt));};
const finish=()=>run(()=>api.partyEventFinish(event.id));
/* Gizli görev kartı geçici olarak kapalı.
const secretCard=mission?(missionOpen ?
 <Pressable accessibilityRole="button" accessibilityLabel={translate("Gizli görevi gizle")} onPress={()=>setMissionOpen(false)} style={{width:'100%'}}><Card style={{gap:9,backgroundColor:'#18253D',borderWidth:1,borderColor:'#7057A6',width:'100%'}}>
  <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingVertical:5}}>
   <Text style={{color:'#F1E5FF',fontSize:17,fontWeight:'900'}}>{translate("🕵️ Gizli Görevin")} {mission.status==='done'?'✓':mission.status==='skipped'?'—':'🔒'}</Text>
   <Text style={{color:'#D4B8FF',fontWeight:'800'}}>{translate("Gizle ▲")}</Text>
  </View>
  <View style={{gap:10}}>
   <Text style={{color:'#FFFFFF',fontSize:15,lineHeight:23}}>{translate(PARTY_MISSIONS[mission.key] ?? 'Gizli görev')}</Text>
   <Muted>{translate("Görevini kimseye gösterme! Oyun boyunca deneyebilirsin. Başardığını kendin işaretlersin; puan verilmez, finalde açıklanır. İstediğin zaman pas geçebilirsin.")}</Muted>
   {mission.status==='active'?<View style={{gap:8}}><Btn title={missionBusy?translate("Kaydediliyor…"):translate("✓ Görevi Başardım")} disabled={missionBusy} onPress={()=>finishMission('done')}/><Btn title={translate("Pas Geç")} tone="ghost" disabled={missionBusy} onPress={()=>finishMission('skipped')}/></View>:<Text style={{color:'#B8FFD9',fontWeight:'800'}}>{mission.status==='done'?translate("🎉 Tamamlandı! Finalde herkes öğrenecek."):translate("Görev pas geçildi.")}</Text>}
  </View>
 </Card></Pressable>
 :<Pressable accessibilityRole="button" accessibilityLabel={translate("Gizli görevi göster")} onPress={()=>setMissionOpen(true)} style={{alignSelf:'flex-start',marginRight:0,flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:12,paddingVertical:9,borderRadius:22,backgroundColor:'#18253D',borderWidth:1,borderColor:'#7057A6',shadowColor:'#000',shadowOpacity:0.22,shadowRadius:8,elevation:6}}>
  <Text style={{fontSize:14}}>🕵️</Text>
  <Text style={{color:'#F1E5FF',fontSize:12,fontWeight:'900'}}>{translate("Gizli Görev")}</Text>
  <Text style={{color:'#D4B8FF',fontSize:12,fontWeight:'900'}}>{mission.status==='done'?'✓':mission.status==='skipped'?'—':'🔒'}</Text>
 </Pressable>
):null;
*/
if(compact&&!event)return /* hasMission|| */ (canStart&&isHost) ? <View>
 <Btn title={translate("🎉 Eğlence Molası")} tone="ghost" size="sm" onPress={()=>setCompactOpen(true)}/>
 <Sheet visible={compactOpen} onClose={()=>setCompactOpen(false)}>
  {/* Gizli görevler kapalı: {secretCard} */}
  {canStart&&isHost&&<View style={{gap:8}}>
   <Title size={20}>{translate("🎉 Eğlence Molası")}</Title>
   {EVENTS.map(([kind,label])=><Btn key={kind} title={translate(label)} tone="ghost"
    disabled={busy||(kind==='eye_duel'&&players.length%2!==0)} onPress={()=>{void start(kind);}}/>)}
  </View>}
  {!!error&&<Muted>{error}</Muted>}
  <Btn title={translate("Oyuna Dön")} tone="ghost" onPress={()=>setCompactOpen(false)}/>
 </Sheet>
</View> : null;
if(!event&&(!canStart||!isHost||(autoOffer&&breakPanel?.roomId!==roomId)))return null; // Gizli görevler kapalı: return secretCard;
if(!event&&!breakPanel?.open)return <View pointerEvents="box-none" style={{gap:8}}>
 {/* Gizli görevler kapalı: {secretCard} */}
 <View style={{alignSelf:'flex-end'}}>
  <Btn title={translate("🎉 Eğlence Molası")} size="sm" tone="ghost" onPress={()=>{
    setBreakPanel({roomId,open:true});
    void AsyncStorage.setItem('party-offer:'+roomId,'seen').catch(()=>{});
  }}/>
 </View>
</View>;
return <View style={{gap:10}}>
{/* Gizli görevler kapalı: {secretCard} */}
{!event ? (
 <Card
  gradient={['rgba(221, 233, 255, 0.14)', 'rgba(221, 233, 255, 0)']}
  style={{
   gap:10,
   backgroundColor:'rgba(15, 24, 42, 0.97)',
   borderColor:'rgba(202, 220, 249, 0.34)',
   borderTopColor:'rgba(224, 235, 255, 0.46)',
  }}
 >
  <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12}}>
   <Title size={18} style={{flex:1}}>{translate("🎉 Eğlence Molası")}</Title>
   <Pressable
    accessibilityRole="button"
    accessibilityLabel={translate("Eğlence molasını kapat")}
    hitSlop={8}
    onPress={()=>{setShowMenu(false);setBreakPanel({roomId,open:false});}}
    style={{
     width:36,height:36,borderRadius:18,alignItems:'center',justifyContent:'center',
     backgroundColor:'rgba(221, 233, 255, 0.10)',borderWidth:1,borderColor:'rgba(221, 233, 255, 0.24)',
    }}
   >
    <Text style={{fontSize:18,fontWeight:'700',color:'#F1F5FF'}}>✕</Text>
   </Pressable>
  </View>
  <Muted style={{color:'#D6E4FA'}}>{translate("Ana oyunun arasında arkadaşlarını şaşırtacak bir etkinlik başlat.")}</Muted>
  {isHost&&<Btn title={showMenu?translate("Etkinlikleri Gizle"):translate("Sürpriz Etkinlik Başlat")} onPress={()=>setShowMenu(v=>!v)}/>}
  {showMenu&&isHost&&EVENTS.map(([kind,label])=><Btn key={kind} title={translate(label)} tone="ghost" disabled={busy||(kind==='eye_duel'&&players.length%2!==0)} onPress={()=>start(kind)}/>)}
 </Card>
) :
<Modal visible transparent animationType="slide"><KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':'height'} style={{flex:1,backgroundColor:'rgba(0,0,0,0.9)',paddingTop:insets.top,paddingBottom:insets.bottom}}><ScrollView style={{flex:1}} contentContainerStyle={{flexGrow:1,justifyContent:'center',paddingHorizontal:14,paddingTop:16,paddingBottom:Math.max(28,insets.bottom+24)}} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}><Card style={{gap:12}}><Title size={23}>🎲 {translate(EVENTS.find(x=>x[0]===event.kind)?.[1] ?? '')}</Title><Text style={{fontSize:17,color:'#E8F1FF',lineHeight:24}}>{translate(event.prompt ?? '')}</Text>
{/* Ucube Mahkemesi ekranı şimdilik devre dışı: <UcubeCourt eventId={event.id} players={players} myId={myId}/> */}
{event.kind==='who_is_ucube'&&<View style={{gap:10}}>
 <Muted>{translate("Herkes en uygun arkadaşını seçsin. Kendine oy veremezsin. Sonuçlar bütün oylar geldikten sonra açılır.")}</Muted>
 {!mine?players.filter(p=>p.id!==myId).map(p=><Btn key={p.id} title={p.nickname} tone="ghost" disabled={busy} onPress={()=>submit(p.id)}/>):<Text style={{color:'#B6FFE5',fontWeight:'800'}}>{translate("✓ Oyun kaydedildi. Diğerleri bekleniyor:")} {voteCount}/{players.length}</Text>}
 {allVoted&&<Card style={{gap:10,backgroundColor:'#182943'}}>
  <Title size={21}>{translate("🎉 Kim Daha Ucube? Sonuçları")}</Title>
  {top.length?<Title size={19}>{top.length===1?translate("👑 En çok oy alan: ")+top[0].nickname:translate("🤝 Beraberlik: ")+top.map(p=>p.nickname).join(', ')}</Title>:<Muted>{translate("Bu turda oy çıkmadı.")}</Muted>}
  {[...players].sort((a,b)=>count(b.id)-count(a.id)).map(p=><Text key={p.id} style={{color:'#E9F3FF',fontSize:15}}>{p.nickname}: {count(p.id)}  {translate("oy")}</Text>)}
  <Muted>{translate("Oylar tamamlandı. Şimdi bu seçimin nedenini birbirinize sorun! 😄")}</Muted>
 </Card>}
 </View>}
 {event.kind==='challenge'&&<View style={{gap:8}}><Muted>{translate("İki takımın bütün oyuncuları oy verir. Kendine oy veremezsin.")}</Muted>{!mine?players.filter(p=>p.id!==myId).map(p=><Btn key={p.id} title={p.nickname} tone="ghost" onPress={()=>submit(p.id)}/>):<Text style={{color:'#E8F1FF',fontSize:15,lineHeight:22}}>{translate("✓ Oyun kaydedildi.")} {voteCount}/{players.length}  {translate("oy")}</Text>}
{allVoted&&<View style={{gap:8}}><Title size={20}>{threeWinners.length?translate("🎉 Seçilenler: ")+threeWinners.map(p=>p.nickname).join(', '):chosen?translate("🎉 Şanslı kişi: ")+chosen.nickname:translate("Beraberlik! Kurucu kura çekebilir.")}</Title>{top.length>1&&isHost&&<Btn title={translate("Beraberliği Kura ile Çöz")} onPress={()=>setWinner(top[Math.floor(Math.random()*top.length)].nickname)}/>}{winner&&<Title size={18}>{translate("🎲 Seçilen:")} {winner}</Title>}<Muted>{translate("Görev gönüllülük esaslıdır. İsteyen pas geçebilir.")}</Muted></View>}</View>}
{event.kind==='first_word'&&<View style={{gap:6}}><Title size={20}>{players.find(p=>p.id===event.target_id)?.nickname}</Title><Muted>{translate("Herkes sırayla ilk aklına gelen kelimeyi sesli söylesin. Puan yok.")}</Muted></View>}
{event.kind==='eye_duel'&&<View style={{gap:8}}><Title size={20}>⏱ {Math.max(0,60-Math.floor((tick-Date.parse(event.created_at))/1000))}  {translate("saniye")}</Title>{paired.filter((_,i)=>i%2===0).map((p,i)=><Text style={{color:'#E8F1FF',fontSize:15,lineHeight:22}} key={p.id}>👀 {p.nickname} ↔ {paired[i*2+1]?.nickname}</Text>)}<Muted>{translate("60 saniyeyi birlikte sayın; ilk dişlerini gösterip gülen kaybeder.")}</Muted></View>}

{event.kind==='age_guess'&&<View style={{gap:10}}>{!mine?<View style={{gap:8}}><Muted>{translate("Diğer oyuncuların yaşlarını tahmin et. Her oyuncu için bir sayı gir.")}</Muted>{players.filter(p=>p.id!==myId).map(p=><View key={p.id} style={{gap:4}}><Text style={{color:'#E8F1FF'}}>{p.nickname}</Text><TextInput contextMenuHidden value={age[p.id]??''} onChangeText={v=>setAge(s=>({...s,[p.id]:v}))} keyboardType="number-pad" maxLength={3} placeholder={translate("Yaş tahminin")} placeholderTextColor="#A8B5C8" style={{color:'white',borderWidth:1,borderColor:'#72849D',padding:10,borderRadius:10}}/></View>)}<Btn title={busy?translate("Gönderiliyor…"):translate("Tüm Yaş Tahminlerini Gönder")} disabled={busy||players.filter(p=>p.id!==myId).some(p=>!Number.isInteger(Number((age[p.id]??'').trim()))||(age[p.id]??'').trim().length===0||Number(age[p.id])<1||Number(age[p.id])>120)} onPress={()=>submit(null,JSON.stringify(age))}/></View>:<Card style={{gap:8}}><Title size={20}>{translate("✓ Yaş tahminlerin kaydedildi")}</Title>{players.filter(p=>p.id!==myId).map(p=>{let guess='—';try{guess=String(JSON.parse(mine.answer??'{}')[p.id]??'—');}catch{}return <Text style={{color:'#E8F1FF',fontSize:15,lineHeight:22}} key={p.id}>{p.nickname}: {guess}  {translate("yaş")}</Text>;})}<Muted>{voteCount}/{players.length}  {translate("oyuncu tahminini gönderdi.")} {allVoted?translate("Tüm tahminler tamamlandı!"):translate("Diğer oyuncular bekleniyor…")}</Muted></Card>}{allVoted&&<Card style={{gap:8}}><Title size={22}>{translate("🏆 Yaş Tahmini Sonuçları")}</Title><Muted>{translate("Herkes tahminini tamamladı. Oyuncuların verdiği cevaplar:")}</Muted>{players.map(p=>{const vote=votes.find((v:any)=>v.player_id===p.id);let guesses:Record<string,string>={};try{guesses=JSON.parse(vote?.answer??'{}');}catch{}return <View key={p.id} style={{gap:3}}><Title size={17}>👤 {p.nickname}</Title>{players.filter(other=>other.id!==p.id).map(other=><Text key={other.id} style={{color:'#E8F1FF',fontSize:15,lineHeight:23}}>{other.nickname}: {guesses[other.id]??'—'}  {translate("yaş")}</Text>)}</View>;})}<Muted>{translate("Bu ekranda gerçek yaşlar doğrulanmadığı için doğru/yanlış ve madalya sonucu henüz hesaplanmıyor. Kurucu etkinliği bitirene kadar sonuçlar burada kalır.")}</Muted></Card>}</View>}
{isHost&&<Btn title={translate("Etkinliği Bitir ve Oyuna Dön")} tone="success" onPress={finish} disabled={busy||((event.kind==='challenge'||event.kind==='who_is_ucube'||event.kind==='age_guess')&&!allVoted)}/>}
</Card></ScrollView></KeyboardAvoidingView></Modal>}
{!!error&&<Text style={{color:'#FF8592'}}>{error}</Text>}
</View>;
}
