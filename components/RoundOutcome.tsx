import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import { format, translate } from '../lib/i18n';
import { colors } from '../lib/theme';
import type { Ctx, Piece, Side } from '../lib/types';
import { Btn, Muted, RoomExitButton, Text, Title } from './ui';
import { OutcomeCard } from './OutcomeCard';

export function RoundOutcome({ ctx, winner, title, reason, nextLabel, onContinue, disabled, busy, children, reward, prize, hideNext = false,nextCard=false }: {
  ctx: Ctx; winner: Side | null; title?: string; reason: string; nextLabel: string;
  onContinue?: () => void; disabled?: boolean; busy?: boolean; children?: ReactNode; reward?: string; prize?: Piece | null; hideNext?: boolean; compact?: boolean;nextCard?:boolean;
}) {
  return <View style={styles.body}>
    <View style={styles.header}><Title size={20}>{translate('Tur sonucu')}</Title><RoomExitButton onExit={ctx.exitRoom} /></View>
    <OutcomeCard mySide={ctx.me.team_side} winner={winner} title={title} reason={reason}
      scores={{ A: ctx.data.teams.find(team => team.side === 'A')?.score ?? 0, B: ctx.data.teams.find(team => team.side === 'B')?.score ?? 0 }}
      badge={winner && reward ? format('Bu tur: {0}', reward) : undefined} />
    {prize && winner && <Text style={styles.prize}>{prize.emoji} {translate(prize.name_tr)}</Text>}
    {children}
    {!hideNext && <View style={[styles.next,nextCard&&styles.nextCard]}>
      {nextCard?<View style={{flexDirection:'row',alignItems:'center',gap:10}}><Ionicons name="time-outline" size={23} color={colors.textSoft}/><Title size={18}>{translate('Sıradaki aşama')}</Title></View>:<><Muted>{translate('Sıradaki')}</Muted><Title size={21}>{nextLabel}</Title></>}
      {onContinue ? <Btn title={translate('Devam Et')} disabled={disabled} loading={busy} onPress={onContinue} />
        : <Muted>{translate('Sonraki aşama için kurucu bekleniyor.')}</Muted>}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  body: { gap: 16, paddingVertical: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  next: { gap: 10, marginTop: 8 },
  nextCard:{marginTop:0,padding:16,borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33'},
  prize: { color: colors.text, fontSize: 18, textAlign: 'center' },
});
