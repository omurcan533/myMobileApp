import { TeamScoreCards } from './TeamScoreCards';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { format, translate } from '../lib/i18n';
import { colors, teamColor, teamName } from '../lib/theme';
import type { Ctx, Piece, Side } from '../lib/types';
import { Btn, Muted, Text, Title } from './ui';

export function RoundOutcome({ ctx, winner, title, reason, nextLabel, onContinue, disabled, busy, children, reward, prize, hideNext = false, compact = false }: {
  ctx: Ctx; winner: Side | null; title?: string; reason: string; nextLabel: string;
  onContinue?: () => void; disabled?: boolean; busy?: boolean; children?: ReactNode; reward?: string; prize?: Piece | null; hideNext?: boolean; compact?: boolean;
}) {
  const won = winner !== null && winner === ctx.me.team_side;
  return <View style={[styles.body, compact && {paddingVertical:8,gap:10}]}>
    {winner && <View style={{borderRadius:14,padding:12,backgroundColor:teamColor(winner)}}><Text style={{color:colors.bg,fontWeight:'700',fontSize:16,textAlign:'center'}}>{format('Kazanan: {0}',won?translate('Senin takımın'):translate('Rakip takım'))}</Text></View>}
    {!compact && <Text style={styles.emoji}>{won ? '🎉' : winner ? '👏' : '🤝'}</Text>}
    <Title size={compact ? 23 : 32} style={{ textAlign: 'center' }}>
      {title ?? (won ? translate("Takımınız kazandı!") : winner ? translate("Rakip takım kazandı") : translate("Berabere!"))}
    </Title>
    <Muted style={{ textAlign: 'center' }}>{reason}</Muted>
    {winner && compact && <Text style={[styles.reward, { color: teamColor(winner) }]}>
      {reward ? format("{0} · {1}", teamName(winner), reward) : teamName(winner)}
    </Text>}
    {!compact && <TeamScoreCards mySide={ctx.me.team_side} winner={winner} roundReward={reward}
      scores={{A:ctx.data.teams.find(team=>team.side==='A')?.score??0,B:ctx.data.teams.find(team=>team.side==='B')?.score??0}}/>}
    {prize && winner && <Text style={styles.prize}>{prize.emoji} {translate(prize.name_tr)}</Text>}
    {children}
    {!hideNext && <View style={styles.next}>
      <Muted>{translate("Sıradaki")}</Muted>
      <Title size={21}>{nextLabel}</Title>
      {onContinue ? <Btn title={translate("Devam Et")} tone="success" disabled={disabled} loading={busy} onPress={onContinue} />
        : <Muted>{translate("Sonraki aşama için kurucu bekleniyor.")}</Muted>}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  body: { gap: 16, paddingVertical: 22 },
  emoji: { fontSize: 50, textAlign: 'center' },
  reward: { fontSize: 22, fontWeight: '700', textAlign: 'center' },
  next: { gap: 10, marginTop: 12 },
  prize: { color: colors.text, fontSize: 20, textAlign: 'center' },
});
