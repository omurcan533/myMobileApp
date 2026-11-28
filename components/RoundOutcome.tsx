import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { format, translate } from '../lib/i18n';
import { alpha, colors, teamColor, teamName } from '../lib/theme';
import type { Ctx, Piece, Side } from '../lib/types';
import { Btn, Muted, Text, Title } from './ui';

export function RoundOutcome({ ctx, winner, title, reason, nextLabel, onContinue, disabled, busy, children, reward, prize, hideNext = false, compact = false }: {
  ctx: Ctx; winner: Side | null; title?: string; reason: string; nextLabel: string;
  onContinue?: () => void; disabled?: boolean; busy?: boolean; children?: ReactNode; reward?: string; prize?: Piece | null; hideNext?: boolean; compact?: boolean;
}) {
  const won = winner !== null && winner === ctx.me.team_side;
  return <View style={[styles.body, compact && {paddingVertical:8,gap:10}]}>
    {winner && <View style={{borderRadius:14,padding:12,backgroundColor:teamColor(winner)}}><Text style={{color:colors.bg,fontWeight:'700',fontSize:16,textAlign:'center'}}>{format('{0} kazandı',teamName(winner))}</Text></View>}
    {!compact && <Text style={styles.emoji}>{won ? '🎉' : winner ? '👏' : '🤝'}</Text>}
    <Title size={compact ? 23 : 32} style={{ textAlign: 'center' }}>
      {title ?? (won ? translate("Takımınız kazandı!") : winner ? translate("Rakip takım kazandı") : translate("Berabere!"))}
    </Title>
    <Muted style={{ textAlign: 'center' }}>{reason}</Muted>
    {winner && <Text style={[styles.reward, { color: teamColor(winner) }]}>
      {reward ? format("{0} · {1}", teamName(winner), reward) : teamName(winner)}
    </Text>}
    {!compact && <View style={styles.scores}>
      {(['A', 'B'] as const).map(side => <View key={side} style={[styles.teamScore,{flex:1,borderWidth:side===winner?2:1,borderColor:teamColor(side),backgroundColor:alpha(teamColor(side),side===winner?0.16:0.04),borderRadius:14,padding:12}]}>
        <Text style={{ color: teamColor(side), fontSize: 13 }}>{teamName(side)}</Text>
        <Text display style={[styles.score,{color:teamColor(side)}]}>{ctx.data.teams.find(team => team.side === side)?.score ?? 0}</Text>
        {side===ctx.me.team_side && <Text style={{fontSize:11,color:teamColor(side)}}>{translate('Senin takımın')}</Text>}
      </View>)}
    </View>}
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
  scores: { flexDirection: 'row', gap: 10, paddingVertical: 10 },
  teamScore: { alignItems: 'center', gap: 5 },
  score: { color: colors.text, fontSize: 28, fontWeight: '800' },
  next: { gap: 10, marginTop: 12 },
  prize: { color: colors.text, fontSize: 20, textAlign: 'center' },
});
