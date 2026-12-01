import React, { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { format, translate } from '../lib/i18n';
import { colors, teamName } from '../lib/theme';
import type { Ctx, Side } from '../lib/types';
import { Muted, Text, Title } from './ui';

const sides: Side[] = ['A', 'B'];

export function PongRoundOutcome({ ctx, winner, reason, reward, children }: {
  ctx: Ctx; winner: Side | null; reason: string; reward?: string; children?: ReactNode;
}) {
  const won = winner !== null && winner === ctx.me.team_side;
  const title = winner ? (won ? translate('Takımınız kazandı!') : translate('Rakip takım kazandı')) : translate('Berabere!');
  const scores: Record<Side, number> = {
    A: ctx.data.teams.find(team => team.side === 'A')?.score ?? 0,
    B: ctx.data.teams.find(team => team.side === 'B')?.score ?? 0,
  };

  return (
    <View testID="pong-round-outcome" style={styles.body}>
      <LinearGradient colors={['#121331', '#090E21', '#141037']} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 700 400" preserveAspectRatio="none" accessible={false}>
          <Defs>
            <SvgGradient id="pongWave" x1="0%" y1="100%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#4D27C1" stopOpacity={0.05} />
              <Stop offset="100%" stopColor="#7850FF" stopOpacity={0.42} />
            </SvgGradient>
          </Defs>
          <Path fill="url(#pongWave)" d="M0 111 C94 59 131 109 204 120 C101 94 55 158 0 188 Z" />
          <Path fill="url(#pongWave)" d="M514 117 C603 147 658 81 700 29 L700 91 C643 132 589 140 514 117 Z" />
          <Path fill="url(#pongWave)" d="M438 400 C516 343 609 352 700 274 L700 400 Z" />
        </Svg>
      </View>
      <View style={styles.award}>
        <View style={styles.awardIcon}>
          <LinearGradient colors={['#43289E', '#191844']} style={StyleSheet.absoluteFill} />
          <MaterialCommunityIcons name={winner ? 'trophy' : 'handshake'} size={30} color={colors.gold} />
        </View>
        <Title size={27} style={styles.title}>{title}</Title>
        <Muted style={styles.reason}>{reason}</Muted>
      </View>

      <View style={styles.scoreRow}>
        {sides.map(side => {
          const isWinner = side === winner;
          const role = ctx.me.team_side === side ? translate('Senin takımın') : translate('Rakip takım');
          return (
            <React.Fragment key={side}>
              {side === 'B' && <Text style={styles.separator}>–</Text>}
              <View testID={'score-card-' + side} style={styles.panel}>
                <View
                  pointerEvents="none"
                  style={[styles.panelSurface, side === 'A' ? styles.panelA : styles.panelB, isWinner && styles.winningPanel]}
                >
                  <LinearGradient
                    colors={isWinner ? ['#603ADB', '#37247D', '#231C54'] : ['#242D50', '#1A233D', '#11182D']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={[styles.panelSheen, side === 'B' && styles.panelSheenB]} />
                </View>
                <View style={[styles.panelContent, side === 'B' && styles.panelContentB]}>
                  <View style={styles.labels}>
                    <Text style={styles.teamName}>{teamName(side)}</Text>
                    <Text style={[styles.teamRole, isWinner && styles.winnerRole]}>{role}</Text>
                  </View>
                  <View style={styles.scoreGroup}>
                    {isWinner && <MaterialCommunityIcons name="crown" size={19} color="#D3BEFF" />}
                    <Text
                      display
                      adjustsFontSizeToFit
                      numberOfLines={1}
                      accessibilityLabel={translate('Toplam puan') + ': ' + scores[side]}
                      style={[styles.score, isWinner && styles.winnerScore]}
                    >
                      {scores[side]}
                    </Text>
                  </View>
                </View>
              </View>
            </React.Fragment>
          );
        })}
      </View>

      <View style={styles.roundBadge}>
        <Text style={styles.roundPoints}>
          {format('Bu tur: {0}', winner ? (reward ?? translate('+2 puan')) : translate('+0 puan'))}
        </Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    position: 'relative', overflow: 'hidden', gap: 20, paddingVertical: 24, paddingHorizontal: 12,
    borderRadius: 24, borderWidth: 1, borderColor: '#242B4A', backgroundColor: '#090E21',
  },
  award: { alignItems: 'center', gap: 7, paddingHorizontal: 4 },
  awardIcon: {
    width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', borderWidth: 1, borderColor: '#6C48CE',
  },
  title: { textAlign: 'center' },
  reason: { textAlign: 'center', maxWidth: 410, color: '#C4C9E4' },
  scoreRow: {
    flexDirection: 'row', alignSelf: 'center', alignItems: 'stretch',
    width: '100%', maxWidth: 620, gap: 6, paddingHorizontal: 4,
  },
  panel: { flex: 1, minWidth: 0, justifyContent: 'center', minHeight: 94 },
  panelSurface: {
    ...StyleSheet.absoluteFillObject, overflow: 'hidden', borderRadius: 19,
    borderWidth: 1, borderColor: '#394467',
  },
  panelA: { transform: [{ skewX: '-7deg' }] },
  panelB: { transform: [{ skewX: '7deg' }] },
  winningPanel: {
    borderColor: '#A284FF', shadowColor: '#8A50FF', shadowOpacity: 0.72,
    shadowRadius: 14, shadowOffset: { width: 0, height: 0 }, elevation: 5,
  },
  panelSheen: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '42%', backgroundColor: '#080C2429' },
  panelSheenB: { right: 'auto', left: 0, backgroundColor: '#C3AAFF1C' },
  panelContent: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 8 },
  panelContentB: { flexDirection: 'row-reverse' },
  labels: { flex: 1, minWidth: 0, alignItems: 'center' },
  teamName: { color: colors.text, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  teamRole: { color: '#BDCAE5', fontSize: 11, textAlign: 'center' },
  winnerRole: { color: '#E6DEFF' },
  scoreGroup: { flexShrink: 1, minWidth: 24, maxWidth: '48%', alignItems: 'center', justifyContent: 'center' },
  score: { color: '#ECF0FF', fontSize: 40, fontVariant: ['tabular-nums'], textAlign: 'center' },
  winnerScore: { color: '#FFFFFF', textShadowColor: '#B394FF', textShadowRadius: 12 },
  separator: { alignSelf: 'center', color: '#A39ACF', fontSize: 18, fontWeight: '800' },
  roundBadge: {
    alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 8, borderRadius: 100,
    backgroundColor: '#242050', borderWidth: 1, borderColor: '#6543C7',
  },
  roundPoints: { color: '#F3EFFF', fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
