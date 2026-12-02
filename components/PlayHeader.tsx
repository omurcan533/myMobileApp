import { translate, format } from '../lib/i18n';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Scoreboard } from './Scoreboard';
import { PartyBreak } from './PartyBreak';
import { Btn, Muted, Sheet, Text, Title } from './ui';
import { colors, teamColor } from '../lib/theme';
import type { Ctx } from '../lib/types';
import { useRoomSafety } from '../lib/roomSafetyContext';

export { PlayArea, usePlaySize } from './PlayLayout';

export function PlayHeader({ ctx, left, label, instructions, onPause, onJoker, busy = false, hideLabel=false, timerPending=false }: {
  ctx: Ctx; left: number; label: string; instructions: string; onPause: () => void; onJoker?: () => void; busy?: boolean; hideLabel?:boolean; timerPending?:boolean;
}) {
  const [open, setOpen] = useState(false);
  const openSafety = useRoomSafety();
  const mine = ctx.me.team_side ?? 'A';
  const other = mine === 'A' ? 'B' : 'A';
  const seconds = Math.max(0, Math.ceil(left));
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  return <>
    <View style={styles.header}>
    <View style={styles.row} testID="play-timer-bar">
      <Pressable accessibilityRole="button" accessibilityLabel={translate("Takım bilgilerini aç")}
        style={styles.scoreGroup} onPress={() => setOpen(true)}>
        <Text style={[styles.team, { color: teamColor(mine) }]}>{translate("Biz")} {ctx.data.teams.find(team => team.side === mine)?.score ?? 0}</Text>
        <Text style={styles.separator}>–</Text>
        <Text style={[styles.team, { color: teamColor(other) }]}>{translate("Rakip")} {ctx.data.teams.find(team => team.side === other)?.score ?? 0}</Text>
      </Pressable>
      <Text accessibilityLabel={timerPending?translate('Maç süresi sunucu hazır olunca başlayacak'):format("Kalan süre {0} saniye", seconds)}
        style={[styles.time, !timerPending&&seconds < 10 && { color: colors.red }]}>{timerPending?'—:—':time}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={translate("Oyun menüsü ve kurallar")}
        onPress={() => setOpen(true)} style={styles.menu}>
        <Ionicons name="ellipsis-horizontal" color={colors.text} size={22} />
      </Pressable>
    </View>
    {!hideLabel&&<Text style={styles.label} testID="play-game-label">{label}</Text>}
    {onJoker && <View style={styles.tools}>
      <Btn title={format("Joker ({0})", ctx.data.teams.find(team => team.side === mine)?.jokers_left ?? 0)}
        icon="sparkles" size="sm" tone="ghost" disabled={busy || ctx.data.room.paused} onPress={onJoker} />
    </View>}
    </View>
    <Sheet visible={open} onClose={() => setOpen(false)}>
      <Title size={22}>{translate("Oyun Menüsü")}</Title>
      <Muted>{instructions}</Muted>
      <Scoreboard ctx={ctx} />
      <PartyBreak roomId={ctx.data.room.id} players={ctx.data.players} myId={ctx.me.id} isHost={ctx.me.is_host} canStart={false} />
      {ctx.me.is_captain && <Btn title={ctx.data.room.paused ? translate("Devam Et") : translate("Mola")}
        disabled={busy} onPress={() => { setOpen(false); onPause(); }} />}
      {onJoker && <Btn title={translate("Joker Kullan")} tone="gold" disabled={busy || ctx.data.room.paused}
        onPress={() => { setOpen(false); onJoker(); }} />}
      <Btn title={translate("Oyuna Dön")} tone="ghost" onPress={() => setOpen(false)} />
      {openSafety && <Btn title={translate('Güvenlik · Bildir / Engelle')} icon="shield-checkmark-outline" tone="ghost"
        onPress={() => { setOpen(false); openSafety(); }} />}
    </Sheet>
  </>;
}
const styles = StyleSheet.create({
  header:{marginBottom:12,flexShrink:0},
  row: { minHeight: 52, flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  scoreGroup: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  team: { fontSize: 13, fontWeight: '600' },
  separator: { color: colors.muted, fontSize: 13 },
  time: { color: colors.text, fontSize: 23, fontWeight: '700', fontVariant: ['tabular-nums'] },
  label: { color: colors.muted, fontSize: 13, lineHeight:20, marginTop:10 },
  menu: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tools: { alignItems: 'flex-end', marginBottom: 6 },
});
