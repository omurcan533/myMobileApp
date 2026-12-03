import {useState,type ReactNode} from 'react';
import {Pressable,StyleSheet,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {avatarFor} from '../lib/art';
import {format,translate} from '../lib/i18n';
import {colors,teamName} from '../lib/theme';
import type {Ctx,MinigameEntry} from '../lib/types';
import {Avatar,Muted,Text,Title} from './ui';

export function LineConnectDetails({ctx,entries,live,children}:{ctx:Ctx;entries:MinigameEntry[];live:boolean;children?:ReactNode}){
 const [boardOpen,setBoardOpen]=useState(false);
 const [rulesOpen,setRulesOpen]=useState(false);
 const rows=ctx.data.players.map(player=>{
  const value=entries.find(entry=>entry.player_id===player.id)?.reaction_ms;
  return {player,time:typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null};
 }).sort((a,b)=>(a.time??Infinity)-(b.time??Infinity));
 const fastest=rows[0]?.time;
 const leaders=!live&&fastest!=null?rows.filter(row=>row.time===fastest):[];
 const others=rows.filter(row=>!leaders.includes(row));
 const renderRow=(row:typeof rows[number],highlight=false)=>{
  const rank=row.time===null?'—':rows.filter(other=>other.time!==null&&other.time<row.time!).length+1;
  return <View key={row.player.id} style={[styles.row,!highlight&&styles.divider]}>
   {!highlight&&<Text style={styles.rank}>{rank}</Text>}
   <Avatar source={avatarFor(row.player.nickname,row.player.avatar_id)} size={highlight?42:32} ring={colors.borderLight} glow={false}/>
   <View style={styles.identity}><Text style={[styles.name,highlight&&{fontSize:18}]}>{row.player.nickname}</Text><Muted style={styles.small}>{teamName(row.player.team_side)}</Muted></View>
   <View style={styles.result}>{highlight&&<View style={styles.badge}><Ionicons name="checkmark" size={13} color={colors.violet}/><Text style={styles.badgeText}>{translate('En hızlı')}</Text></View>}<Text style={[styles.time,highlight&&{fontSize:21,lineHeight:29}]}>{row.time!==null?format('{0} sn',(row.time/1000).toFixed(2)):live?translate('Çözüyor…'):translate('Tamamlayamadı')}</Text></View>
  </View>;
 };
 return <View style={{gap:14}} testID="line-connect-details">
  {!live&&leaders.length>0&&<View style={styles.card} testID="line-fastest-card">
   <View style={styles.heading}><Ionicons name="stopwatch-outline" size={23} color={colors.textSoft}/><Title size={18} style={{flex:1}}>{translate(leaders.length>1?'En hızlı oyuncular':'En hızlı oyuncu')}</Title></View>
   {leaders.length?leaders.map(row=>renderRow(row,true)):<Muted>{translate('Tamamlayan oyuncu yok.')}</Muted>}
  </View>}
  {!!others.length&&<View style={styles.card}><Title size={18}>{translate(live?'Bitirme Süreleri · Yarış Devam Ediyor':leaders.length?'Diğer oyuncular':'Bu turda tamamlayan olmadı.')}</Title>{others.map(row=>renderRow(row))}</View>}
  {live&&entries.some(entry=>entry.player_id===ctx.me.id)&&<Muted>{translate('Süren kaydedildi. Herkes tamamlayınca veya 30 saniye dolunca sonuçlar açılır.')}</Muted>}
  {!live&&children&&<View style={styles.boardCard}>
   <Pressable accessibilityRole="button" accessibilityLabel={translate('Oyun alanı')} accessibilityState={{expanded:boardOpen}} aria-expanded={boardOpen} style={({pressed})=>[styles.boardHeading,pressed&&{opacity:0.65}]} onPress={()=>setBoardOpen(value=>!value)}><Ionicons name="grid-outline" size={22} color={colors.textSoft}/><Title size={18} style={{flex:1}}>{translate('Oyun alanı')}</Title><Ionicons name={boardOpen?'chevron-up':'chevron-down'} size={18} color={colors.muted}/></Pressable>
   {boardOpen&&<View style={{padding:8,paddingTop:0}}>{children}</View>}
  </View>}
  {!live&&<View style={styles.boardCard}>
   <Pressable accessibilityRole="button" accessibilityLabel={translate('Oyun kuralları')} accessibilityState={{expanded:rulesOpen}} aria-expanded={rulesOpen} style={({pressed})=>[styles.boardHeading,pressed&&{opacity:0.65}]} onPress={()=>setRulesOpen(value=>!value)}><Ionicons name="list-outline" size={22} color={colors.textSoft}/><Title size={18} style={{flex:1}}>{translate('Oyun kuralları')}</Title><Ionicons name={rulesOpen?'chevron-up':'chevron-down'} size={18} color={colors.muted}/></Pressable>
   {rulesOpen&&<Muted style={{paddingHorizontal:14,paddingBottom:14}}>{translate('6 renkli nokta çiftini boş alanda birleştir. Çizgiler birbirini kesemez ve başka renkteki noktalardan geçemez. Parmağını sürükle; gerekirse bir renge yeniden başla.')}</Muted>}
  </View>}
 </View>;
}
const styles=StyleSheet.create({
 card:{gap:12,padding:14,borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33'},heading:{flexDirection:'row',alignItems:'center',gap:10},
 row:{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:10},divider:{borderTopWidth:1,borderTopColor:'#34364D'},rank:{width:18,fontSize:13,color:colors.textSoft},
 identity:{flex:1,minWidth:0,gap:4},name:{fontSize:14,lineHeight:22,fontWeight:'600',color:colors.text},small:{fontSize:11,lineHeight:16},
 result:{alignItems:'flex-end',maxWidth:'43%',gap:5},time:{fontSize:13,lineHeight:20,color:colors.text,fontWeight:'600',textAlign:'right',fontVariant:['tabular-nums']},
 badge:{flexDirection:'row',alignItems:'center',gap:3,paddingVertical:3,paddingHorizontal:7,borderRadius:12,backgroundColor:'#35294F'},badgeText:{fontSize:10,lineHeight:15,color:colors.violet},
 boardCard:{borderRadius:16,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33',overflow:'hidden'},boardHeading:{flexDirection:'row',alignItems:'center',gap:10,minHeight:58,padding:14},
});
