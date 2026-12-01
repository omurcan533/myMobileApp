import React, { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Defs, G, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';
import { translate } from '../lib/i18n';
import { colors } from '../lib/theme';
import { TeamScoreCards } from './TeamScoreCards';
import type { Side } from '../lib/types';
import { Muted, Text, Title } from './ui';

export function OutcomeCard({ mySide, winner, reason, title, scores, badge, children, emblem, testID = 'round-outcome' }: {
  mySide: Side | null; winner: Side | null; reason: string; title?: string;
  scores?: Record<Side, number>; badge?: string; children?: ReactNode; testID?: string; emblem?: 'trophy' | 'handshake' | 'gavel';
}) {
  const won = winner !== null && winner === mySide;
  const heading = title ?? (winner ? (won ? translate('Takımınız kazandı!') : translate('Rakip takım kazandı')) : translate('Berabere!'));
  return (
    <View testID={testID} style={styles.body}>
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
        <View style={styles.awardEmblem}>
          <Svg pointerEvents="none" width={112} height={64} viewBox="0 0 112 64" style={StyleSheet.absoluteFill} accessible={false}>
            {[false, true].map(mirrored => (
              <G key={String(mirrored)} transform={mirrored ? 'translate(112 0) scale(-1 1)' : undefined} fill="#7848E8">
                <Path d="M24 57 C12 49 7 36 10 20" fill="none" stroke="#7848E8" strokeWidth={1.2} />
                <Path d="M23 55 C13 58 12 50 13 47 C19 46 23 50 23 55 Z M17 49 C8 50 7 42 8 39 C14 40 17 44 17 49 Z M12 40 C4 38 4 31 6 28 C11 31 13 35 12 40 Z M10 30 C4 26 6 20 9 17 C13 22 12 27 10 30 Z M11 22 C7 17 10 12 13 10 C16 16 14 20 11 22 Z" />
              </G>
            ))}
          </Svg>
          <View style={styles.awardIcon}>
            <LinearGradient colors={['#43289E', '#191844']} style={StyleSheet.absoluteFill} />
            <MaterialCommunityIcons name={emblem ?? (winner ? 'trophy' : 'handshake')} size={30} color={colors.gold} />
          </View>
        </View>
        <Title size={27} style={styles.title}>{heading}</Title>
        <Muted style={styles.reason}>{reason}</Muted>
      </View>

      {scores && <TeamScoreCards mySide={mySide} winner={winner} scores={scores} />}
      {badge && <View style={styles.roundBadge}><Text style={styles.roundPoints}>{badge}</Text></View>}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    position: 'relative', overflow: 'hidden', gap: 18, paddingVertical: 20, paddingHorizontal: 16,
    borderRadius: 24, borderWidth: 1, borderColor: '#242B4A', backgroundColor: '#090E21',
  },
  award: { alignItems: 'center', gap: 7, paddingHorizontal: 4 },
  awardEmblem: { width: 112, height: 64, alignItems: 'center', justifyContent: 'center' },
  awardIcon: {
    width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center',
    overflow: 'hidden', borderWidth: 1, borderColor: '#6C48CE',
  },
  title: { textAlign: 'center', fontSize: 23, lineHeight: 29 },
  reason: { textAlign: 'center', maxWidth: 410, color: '#C4C9E4', fontSize: 12, lineHeight: 18 },
  roundBadge: {
    alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 8, borderRadius: 100,
    backgroundColor: '#211A4A', borderWidth: 1, borderColor: '#6543C7',
  },
  roundPoints: { color: '#F3EFFF', fontSize: 12, fontWeight: '700', textAlign: 'center' },
});

