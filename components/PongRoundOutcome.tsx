import React, { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { format, translate } from '../lib/i18n';
import { alpha, colors, teamName } from '../lib/theme';
import type { Ctx, Side } from '../lib/types';
import { Muted, Text, Title } from './ui';

export function PongRoundOutcome({ ctx, winner, reason, reward, children }: {
  ctx: Ctx; winner: Side | null; reason: string; reward?: string; children?: ReactNode;
}) {
  const won = winner !== null && winner === ctx.me.team_side;
  const title = winner ? (won ? translate('Takımınız kazandı!') : translate('Rakip takım kazandı')) : translate('Berabere!');
  const scores: Record<Side, number> = {
    A: ctx.data.teams.find(team => team.side === 'A')?.score ?? 0,
    B: ctx.data.teams.find(team => team.side === 'B')?.score ?? 0,
  };
  const sides: Side[] = ['A', 'B'];
  return (
    <View testID="pong-round-outcome" style={styles.body}>
      <View pointerEvents="none" style={styles.waveClip}>
        <View style={styles.waveOne} />
        <View style={styles.waveTwo} />
        <View style={styles.waveThree} />
      </View>
      <View style={styles.award}>
        <View style={styles.awardIcon}>
          <MaterialCommunityIcons name="trophy" size={28} color={colors.gold} />
        </View>
        <Title size={27} style={styles.title}>{title}</Title>
        <Muted style={styles.reason}>{reason}</Muted>
      </View>
      <View style={styles.scoreRow}>
        {sides.map(side => {
          const isWinner = side === winner;
          const mine = ctx.me.team_side === side;
          return (
            <React.Fragment key={side}>
              {side === 'B' && <Text accessibilityLabel={translate('Skor')} style={styles.separator}>—</Text>}
              <View testID={'score-card-' + side} style={[styles.panel, side === 'A' ? styles.panelA : styles.panelB,
                isWinner ? styles.winningPanel : styles.losingPanel]}>
                {isWinner
                  ? <LinearGradient colors={['#693BE7', '#352078', '#201746']} start={{x:0,y:0}} end={{x:1,y:1}} style={StyleSheet.absoluteFill} />
                  : <View style={styles.loserWash} />}
                <View style={[styles.panelContent, side === 'A' ? styles.contentA : styles.contentB]}>
                  <View style={styles.labelRow}>
                    {isWinner && side === 'A' && <MaterialCommunityIcons name="crown" size={25} color="#B99AFF" />}
                    <View style={styles.labels}>
                      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.teamName}>{teamName(side)}</Text>
                      <Text style={[styles.teamRole, isWinner && styles.winnerRole]}>{mine ? translate('Senin takımın') : translate('Rakip takım')}</Text>
                    </View>
                    {isWinner && side === 'B' && <MaterialCommunityIcons name="crown" size={25} color="#B99AFF" />}
                  </View>
                  <Text display adjustsFontSizeToFit numberOfLines={1} style={[styles.score, isWinner && styles.winnerScore]}>{scores[side]}</Text>
                  <Text style={styles.totalLabel}>{translate('Toplam puan')}</Text>
                  <View style={[styles.roundBadge, isWinner && winner ? styles.roundBadgeWinner : styles.roundBadgeLoser]}>
                    <Text style={[styles.roundPoints, isWinner && winner ? styles.roundPointsWinner : null]}>
                      {format('Bu tur: {0}', isWinner && winner ? (reward ?? translate('+2 puan')) : translate('+0 puan'))}
                    </Text>
                  </View>
                </View>
              </View>
            </React.Fragment>
          );
        })}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  body:{position:'relative',overflow:'hidden',gap:18,paddingVertical:20,paddingHorizontal:4,borderRadius:22,backgroundColor:'#080D20'},
  waveClip:{...StyleSheet.absoluteFillObject,overflow:'hidden',borderRadius:22},
  waveOne:{position:'absolute',width:420,height:105,left:-116,top:72,borderRadius:100,backgroundColor:alpha('#5B32CB',0.24),transform:[{rotate:'-12deg'}]},
  waveTwo:{position:'absolute',width:370,height:78,right:-155,top:21,borderRadius:100,backgroundColor:alpha('#7547F2',0.2),transform:[{rotate:'-26deg'}]},
  waveThree:{position:'absolute',width:330,height:70,right:-120,bottom:-29,borderRadius:100,backgroundColor:alpha('#5732BA',0.17),transform:[{rotate:'-16deg'}]},
  award:{alignItems:'center',gap:5,paddingHorizontal:8},
  awardIcon:{width:62,height:62,borderRadius:31,alignItems:'center',justifyContent:'center',backgroundColor:alpha('#743FF0',0.2),borderWidth:1.5,borderColor:alpha('#A986FF',0.65),shadowColor:'#885BFF',shadowOpacity:0.7,shadowRadius:16,shadowOffset:{width:0,height:0},elevation:9},
  title:{textAlign:'center',fontSize:27,lineHeight:34},
  reason:{textAlign:'center',maxWidth:330},
  scoreRow:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},
  panel:{flex:1,minWidth:0,minHeight:126,borderRadius:21,borderWidth:1.5,overflow:'hidden'},
  panelA:{transform:[{skewX:'-4deg'}]},
  panelB:{transform:[{skewX:'4deg'}]},
  winningPanel:{borderColor:'#895DFF',shadowColor:'#8456FF',shadowOpacity:0.68,shadowRadius:16,shadowOffset:{width:0,height:0},elevation:8},
  losingPanel:{borderColor:'#293252',backgroundColor:'#111A32'},
  loserWash:{...StyleSheet.absoluteFillObject,backgroundColor:alpha('#233256',0.18)},
  panelContent:{flex:1,alignItems:'center',justifyContent:'center',gap:1,paddingVertical:11,paddingHorizontal:7},
  contentA:{transform:[{skewX:'4deg'}]},
  contentB:{transform:[{skewX:'-4deg'}]},
  labelRow:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:4,minHeight:31,width:'100%'},
  labels:{alignItems:'center',flexShrink:1},
  teamName:{color:colors.text,fontSize:15,fontWeight:'800'},
  teamRole:{color:'#AAB6D0',fontSize:11,fontWeight:'600',textAlign:'center'},
  winnerRole:{color:'#E1D7FF'},
  score:{color:'#EAF0FF',fontSize:44,lineHeight:49,fontWeight:'900',textAlign:'center'},
  winnerScore:{color:'#FFFFFF',textShadowColor:'#B394FF',textShadowRadius:12},
  totalLabel:{color:'#B4BED8',fontSize:11,fontWeight:'600'},
  roundBadge:{alignSelf:'stretch',alignItems:'center',paddingHorizontal:3,paddingVertical:7,marginTop:6,borderRadius:100},
  roundBadgeWinner:{backgroundColor:'#5632C5'},
  roundBadgeLoser:{backgroundColor:'#1B2745'},
  roundPoints:{color:'#C5CEE5',fontSize:11,fontWeight:'700',textAlign:'center'},
  roundPointsWinner:{color:'#FFFFFF'},
});
