import type { ReactNode } from 'react';
import { format, translate } from '../lib/i18n';
import type { Ctx, Side } from '../lib/types';
import { OutcomeCard } from './OutcomeCard';
import { View } from 'react-native';
import { RoomExitButton, Title } from './ui';

export function PongRoundOutcome({ ctx, winner, reason, reward, children }: {
  ctx: Ctx; winner: Side | null; reason: string; reward?: string; children?: ReactNode;
}) {
  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Title size={20}>{translate('Tur sonucu')}</Title><RoomExitButton onExit={ctx.exitRoom} />
    </View>
    <OutcomeCard testID="pong-round-outcome" mySide={ctx.me.team_side} winner={winner} reason={reason}
    scores={{ A: ctx.data.teams.find(team => team.side === 'A')?.score ?? 0, B: ctx.data.teams.find(team => team.side === 'B')?.score ?? 0 }}
    badge={format('Bu tur: {0}', winner ? (reward ?? translate('+2 puan')) : translate('+0 puan'))}>
    {children}
  </OutcomeCard></View>;
}
