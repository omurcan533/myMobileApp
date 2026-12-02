import { translate, format } from '../lib/i18n';
import React, { forwardRef,useEffect,useImperativeHandle,useRef,useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { api } from '../lib/api';
import { Btn, Card, Muted, Text, Title, useToast } from './ui';
import { colors } from '../lib/theme';
import type { Ctx, Minigame } from '../lib/types';

type Vote = { player_id: string; yes: boolean };
type PongState = Record<string, any>;

export type PongShortcutState={id:string;available:boolean;busy:boolean};
export type PongRematchHandle={continueGame:()=>Promise<void>};
type Props={ctx:Ctx;mg:Minigame;continueReady:boolean;continueWait:number;anchorRef?:React.RefObject<View|null>;onAnchorLayout?:()=>void;onShortcutStateChange?:(state:PongShortcutState)=>void};
export const PongRematch=forwardRef<PongRematchHandle,Props>(function PongRematch({ctx,mg,continueReady,continueWait,anchorRef,onAnchorLayout,onShortcutStateChange},ref){
 const { me, data } = ctx;
 const [votes, setVotes] = useState<Vote[]>([]);
 const [state, setState] = useState<PongState>((mg as Minigame & { pong_state?: PongState }).pong_state ?? {});
 const [busy, setBusy] = useState(false);
 const [approved, setApproved] = useState(!!mg.rematch_approved_at);
 const advancing=useRef<string|null>(null);
 const { toast, show } = useToast();
 const myVote = votes.find(v => v.player_id === me.id);
 const yes = votes.filter(v => v.yes).length;
 const needed = Math.floor(data.players.length / 2) + 1;
 const myRole = (['a1','a2','b1','b2'] as const).find(k => state[k] === me.id);
 const mySide = myRole?.startsWith('a') ? 'A' : 'B';
 const occupied = new Set(['a1','a2','b1','b2'].map(k => state['rematch_' + k] ?? state[k]));
 const candidates = data.players.filter(p => p.team_side === mySide && p.id !== me.id && !occupied.has(p.id));
 useEffect(() => {
  let alive = true;
  const refresh = async () => {
   const [v, m] = await Promise.all([
    supabase.from('pong_rematch_votes').select('player_id,yes').eq('minigame_id',mg.id),
    supabase.from('room_minigames').select('pong_state,rematch_approved_at').eq('id',mg.id).single(),
   ]);
   if (!alive) return;
   if (v.data) setVotes(v.data as Vote[]);
   if (m.data?.pong_state) setState(m.data.pong_state as PongState);
   if (m.data) setApproved(!!m.data.rematch_approved_at);
  };
  void refresh();
  const timer = setInterval(refresh, 1500);
  return () => { alive = false; clearInterval(timer); };
 }, [mg.id]);
 const vote = async (value: boolean) => {
  if (busy || approved) return;
  setBusy(true);
  const { error } = await supabase.rpc('pong_vote_rematch',{ p_minigame: mg.id,p_yes:value });
  if (error) show(error.message,'error');
  else {
   setVotes(old => [...old.filter(v=>v.player_id!==me.id),{player_id:me.id,yes:value}]);
  }
  setBusy(false);
 };
 const transfer = async (target: string) => {
  if (busy || !myRole) return;
  setBusy(true);
  const { error } = await supabase.rpc('pong_transfer_role',{p_minigame:mg.id,p_target:target});
  if (error) show(error.message,'error');
  else {
   setState(old => ({...old,['rematch_'+myRole]:target}));
   show(translate("Rövanş rolün takım arkadaşına devredildi."),'success');
  }
  setBusy(false);
 };
 const continueAfterVote = async () => {
  if (!me.is_host || busy || approved || !continueReady || data.room.paused || advancing.current===mg.id) return;
  advancing.current=mg.id;
  setBusy(true);
  try { const result=await api.advanceHost(data.room.id);if(!result.advanced)advancing.current=null; } catch (e) { advancing.current=null;show((e as Error).message,'error'); }
  setBusy(false);
 };
 const start = async () => {
  if (!me.is_host || busy || !approved) return;
  setBusy(true);
  const { error } = await supabase.rpc('pong_start_rematch',{p_minigame:mg.id});
  if (error) show(error.message,'error');
  setBusy(false);
 };
 useImperativeHandle(ref,()=>({continueGame:continueAfterVote}));
 useEffect(()=>{onShortcutStateChange?.({id:mg.id,available:me.is_host&&!approved,busy})},[mg.id,me.is_host,approved,busy,onShortcutStateChange]);
 return (
  <View style={{ gap: 12 }}>
   <Card accent={colors.cyan} style={{ gap: 12 }}>
    <Text style={{ color: colors.text, fontWeight: '800' }}>{format("Rövanş için evet oyu: {0}/{1}", yes, needed)}</Text>
    {approved ? <View style={{ gap: 8 }}><Title size={18}>{translate("🎉 Rövanş kabul edildi!")}</Title><Muted>{translate("Oyuncular şimdi rollerini takım arkadaşlarına devredebilir. Yönetici hazır olduğunda rövanşı başlatır.")}</Muted>{me.is_host && <Btn title={translate("Rövanşı Hazırla")} tone="success" disabled={busy} onPress={start} />}</View> : (
     <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ flex: 1 }}><Btn title={myVote?.yes === true ? translate("✓ EVET") : translate("EVET")} tone="success" disabled={busy} onPress={() => vote(true)} /></View>
      <View style={{ flex: 1 }}><Btn title={myVote?.yes === false ? translate("✓ HAYIR") : translate("HAYIR")} tone="ghost" disabled={busy} onPress={() => vote(false)} /></View>
     </View>
    )}
   </Card>
   {me.is_host && !approved && <View ref={anchorRef} collapsable={false} onLayout={onAnchorLayout}><Btn title={continueReady?translate("Rövanşı Atla · Sonraki Oyuna Geç"):format("Sonuçları İncele · {0} sn", continueWait)} tone="primary" disabled={busy||!continueReady||data.room.paused} onPress={continueAfterVote} /></View>}
   {myRole && (
    <Card gradient={['#1B1E33','#1B1E33']} style={styles.transferCard}>
     <View style={styles.heading}><Ionicons name="swap-horizontal-outline" size={25} color={colors.violet}/><Title size={18}>{translate("Rolü Devret")}</Title></View>
     <Muted style={styles.note}>{translate('Yalnızca rövanş için geçerlidir.')}</Muted>
     <View style={styles.currentRole} testID="pong-current-role">
      <Text style={styles.roleLabel}>{myRole.endsWith('1') ? translate("▲ YUKARI") : translate("▼ AŞAĞI")}</Text>
      <View style={styles.owner}><Text style={styles.ownerText}>{translate('Mevcut oyuncu:')} <Text style={{fontWeight:'700'}}>{data.players.find(p=>p.id===(state['rematch_'+myRole] ?? state[myRole]))?.nickname ?? translate("Oyuncu")}</Text></Text></View>
     </View>
     <Muted>{translate('Rolünü aynı takımdan başka bir oyuncuya devredebilirsin.')}</Muted>
     {candidates.length ? candidates.map(p=>(
      <Btn key={p.id} title={p.nickname + translate(" oyuncusuna devret")} tone="ghost" disabled={busy} onPress={()=>transfer(p.id)} />
     )) : <View style={styles.noCandidate}><Ionicons name="information-circle-outline" size={22} color={colors.textSoft}/><Muted style={{flex:1,minWidth:0}}>{translate("Takımında rolü devredebileceğin uygun oyuncu bulunmuyor.")}</Muted></View>}
    </Card>
   )}
   {toast}
  </View>
 );
});

const styles=StyleSheet.create({
 transferCard:{gap:14,borderRadius:18,borderColor:'#34364D',padding:16},
 heading:{flexDirection:'row',alignItems:'center',gap:10},
 note:{fontSize:12,lineHeight:18},
 currentRole:{flexDirection:'row',alignItems:'center',gap:12,flexWrap:'wrap',padding:12,borderRadius:12,borderWidth:1,borderColor:'#4A4762',backgroundColor:'#25283E'},
 roleLabel:{fontSize:13,lineHeight:20,fontWeight:'700',color:colors.violet},
 owner:{flexGrow:1,flexBasis:130,minWidth:0,borderLeftWidth:1,borderLeftColor:'#555069',paddingLeft:12},
 ownerText:{fontSize:13,lineHeight:20,color:colors.textSoft},
 noCandidate:{flexDirection:'row',alignItems:'center',gap:10,padding:12,borderRadius:12,borderWidth:1,borderColor:'#4A4762',backgroundColor:'#202338'},
});
