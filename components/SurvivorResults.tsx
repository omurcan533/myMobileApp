import {Ionicons} from '@expo/vector-icons';
import {StyleSheet,View} from 'react-native';
import {format,translate} from '../lib/i18n';
import {colors,teamName} from '../lib/theme';
import type {Ctx,Minigame,Side} from '../lib/types';
import {Muted,Text,Title} from './ui';

export function SurvivorResults({ctx,game}:{ctx:Ctx;game:Minigame}){
 const rows=(['A','B'] as Side[]).map(side=>{
  const raw=game.survivor_state?.[side]?.finished_ms;
  const time=typeof raw==='number'&&Number.isFinite(raw)&&raw>=0?raw:null;
  const captain=ctx.data.players.find(player=>player.team_side===side&&player.is_captain);
  return {side,time,captain};
 });
 const completed=rows.filter(row=>row.time!==null);
 const best=completed.length?Math.min(...completed.map(row=>row.time!)):null;
 const uniqueBest=completed.filter(row=>row.time===best).length===1;
 return <View style={styles.card} testID="survivor-finish-times">
  <View style={styles.heading}><Ionicons name="stopwatch-outline" size={23} color={colors.textSoft}/><Title size={18}>{translate('Parkur süreleri')}</Title></View>
  <View style={styles.columns}>{rows.map(({side,time,captain},index)=><View key={side} style={[styles.column,index===1&&styles.divider]}>
   <Muted>{teamName(side)}</Muted>
   <Text display numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={styles.time}>{time!==null?format('{0} sn',(time/1000).toFixed(2)):translate('Tamamlayamadı')}</Text>
   {time!==null&&<View style={{gap:3}}><Muted style={styles.small}>{translate('Tamamlayan oyuncu')}</Muted><Text style={styles.player}>{captain?.nickname??translate('Oyuncu kaydı yok')}</Text></View>}
   {time!==null&&uniqueBest&&time===best&&<View style={styles.badge}><Ionicons name="checkmark" size={13} color={colors.violet}/><Text style={styles.badgeText}>{translate('En hızlı')}</Text></View>}
  </View>)}</View>
 </View>;
}
const styles=StyleSheet.create({
 card:{gap:18,padding:16,borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33'},
 heading:{flexDirection:'row',alignItems:'center',gap:10},columns:{flexDirection:'row'},
 column:{flex:1,minWidth:0,gap:8,paddingRight:10},divider:{borderLeftWidth:1,borderLeftColor:'#44425E',paddingLeft:14,paddingRight:0},
 time:{fontSize:24,lineHeight:33,fontWeight:'700',color:colors.text,fontVariant:['tabular-nums']},
 small:{fontSize:11,lineHeight:16},player:{fontSize:14,lineHeight:21,fontWeight:'600',color:colors.textSoft},
 badge:{alignSelf:'flex-start',flexDirection:'row',alignItems:'center',gap:4,borderRadius:12,paddingVertical:4,paddingHorizontal:8,backgroundColor:'#35294F'},
 badgeText:{fontSize:11,lineHeight:16,fontWeight:'600',color:colors.violet},
});

