import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { translate } from '../lib/i18n';
import { colors, teamName } from '../lib/theme';
import type { Side } from '../lib/types';
import { Text } from './ui';

export function TeamScoreCards({ mySide, scores, winner }: {
  mySide: Side | null; scores: Record<Side, number>; winner?: Side | null;
}) {
  const sides: Side[] = ['A', 'B'];
  return (
      <View style={styles.scoreRow}>
        {sides.map(side => {
          const isWinner = side === winner;
          const role = mySide ? (mySide === side ? translate('Senin takımın') : translate('Rakip takım')) : translate('Toplam puan');
          return (
            <React.Fragment key={side}>
              {side === 'B' && <Text style={styles.separator}>–</Text>}
              <View testID={'score-card-' + side} style={styles.panel}>
                <View
                  pointerEvents="none"
                  style={[styles.panelSurface, side === 'A' ? styles.panelA : styles.panelB, isWinner && styles.winningPanel]}
                >
                  <LinearGradient
                    colors={isWinner ? ['#5633CA', '#302071', '#21194F'] : ['#232B4B', '#1A223B', '#11182D']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={[styles.panelSheen, side === 'B' && styles.panelSheenB]} />
                </View>
                <View style={[styles.panelContent, side === 'B' && styles.panelContentB]}>
                  <View style={styles.labels}>
                    {isWinner && <MaterialCommunityIcons name="crown" size={18} color="#A77BFF" />}
                    <View style={styles.labelText}>
                      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.teamName}>{teamName(side)}</Text>
                      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.teamRole, isWinner && styles.winnerRole]}>{role}</Text>
                    </View>
                  </View>
                  <View style={styles.scoreGroup}>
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


  );
}
const styles = StyleSheet.create({
  scoreRow: {
    flexDirection: 'row', alignSelf: 'center', alignItems: 'stretch',
    width: '100%', maxWidth: 620, gap: 9, paddingHorizontal: 4,
  },
  panel: { flex: 1, minWidth: 0, justifyContent: 'center', minHeight: 66 },
  panelSurface: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden', borderRadius: 16,
    borderWidth: 1, borderColor: '#394467',
  },
  panelA: { transform: [{ skewX: '-7deg' }] },
  panelB: { transform: [{ skewX: '-7deg' }] },
  winningPanel: {
    borderColor: '#8054ED',
  },
  panelSheen: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '42%', backgroundColor: '#080C2429' },
  panelSheenB: { right: 'auto', left: 0, backgroundColor: '#C3AAFF1C' },
  panelContent: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 10, paddingHorizontal: 8 },
  panelContentB: { flexDirection: 'row-reverse' },
  labels: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  labelText: { flex: 1, minWidth: 0, alignItems: 'center' },
  teamName: { color: colors.text, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  teamRole: { color: '#BDCAE5', fontSize: 10, textAlign: 'center' },
  winnerRole: { color: '#E6DEFF' },
  scoreGroup: { marginHorizontal: 6, flexShrink: 1, minWidth: 24, maxWidth: '48%', alignItems: 'center', justifyContent: 'center' },
  score: { color: '#ECF0FF', fontSize: 36, lineHeight: 44, fontVariant: ['tabular-nums'], textAlign: 'center' },
  winnerScore: { color: '#FFFFFF' },
  separator: { alignSelf: 'center', color: '#A39ACF', fontSize: 18, fontWeight: '800' },
});
