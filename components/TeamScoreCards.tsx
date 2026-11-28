import { StyleSheet, View } from 'react-native';
import { format, translate } from '../lib/i18n';
import { alpha, colors, teamColor, teamName } from '../lib/theme';
import type { Side } from '../lib/types';
import { Text } from './ui';

export function TeamScoreCards({ mySide, scores, winner, roundReward }: {
  mySide: Side | null; scores: Record<Side, number>; winner?: Side | null; roundReward?: string;
}) {
  const sides: Side[] = mySide === 'B' ? ['B','A'] : ['A','B'];
  return <View style={styles.row}>
    {sides.map(side => {
      const mine=side===mySide;
      const won=side===winner;
      const color=teamColor(side);
      return <View key={side} testID={'score-card-'+side} style={[styles.card,{borderColor:color,borderWidth:won?2:1,backgroundColor:alpha(color,won?0.16:0.05)}]}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.role}>
          {mySide ? mine?translate('Senin takımın'):translate('Rakip takım') : teamName(side)}
        </Text>
        {mySide&&<Text style={[styles.team,{color}]}>{teamName(side)}</Text>}
        <Text display style={[styles.score,{color}]}>{scores[side]}</Text>
        <Text style={styles.caption}>{translate('Toplam puan')}</Text>
        {roundReward ? <View style={[styles.badge,{backgroundColor:won?color:colors.bg2}]}>
          <Text style={[styles.delta,{color:won?colors.bg:colors.muted}]}>{format('Bu tur: {0}',won?roundReward:translate('+0 puan'))}</Text>
        </View> : won&&<Text style={{color,fontSize:12,fontWeight:'600'}}>{translate('Kazanan')}</Text>}
      </View>;
    })}
  </View>;
}
const styles=StyleSheet.create({
  row:{flexDirection:'row',gap:10},
  card:{flex:1,minWidth:0,padding:12,borderRadius:16,alignItems:'center',gap:6},
  role:{color:colors.text,fontSize:15,fontWeight:'700',textAlign:'center'},
  team:{fontSize:13,fontWeight:'500'},
  score:{fontSize:36,fontWeight:'700',lineHeight:42},
  caption:{color:colors.muted,fontSize:11},
  badge:{alignSelf:'stretch',paddingVertical:8,paddingHorizontal:4,borderRadius:9,marginTop:3},
  delta:{fontSize:12,fontWeight:'600',textAlign:'center'},
});
