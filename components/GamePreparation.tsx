import { useState } from 'react';
import { useRoomSafety } from '../lib/roomSafetyContext';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../lib/api';
import { useGameReady } from '../hooks/useGameReady';
import { format, translate } from '../lib/i18n';
import { colors } from '../lib/theme';
import type { Ctx } from '../lib/types';
import { Btn, Muted, Sheet, Text, Title } from './ui';
import { GameInstructions } from './GameInstructions';
import { GamePractice } from './GamePractice';
import { Scoreboard } from './Scoreboard';

export function GamePreparation(props: {
  ctx: Ctx; stageKey: string; title: string; task: string; rules: string;
  busy?: boolean; disabled?: boolean; readyLabel?: string; onStart: () => Promise<void> | void; children?: ReactNode;
}) {
  return <PreparationStage key={props.stageKey} {...props} />;
}

function PreparationStage({ ctx, stageKey, title, task, rules, busy = false, disabled = false, readyLabel, onStart, children }: {
  ctx: Ctx; stageKey: string; title: string; task: string; rules: string;
  busy?: boolean; disabled?: boolean; readyLabel?: string; onStart: () => Promise<void> | void; children?: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const openSafety = useRoomSafety();
  const [startError, setStartError] = useState('');
  const ready = useGameReady(ctx.data.room.id, stageKey, ctx.me.id);
  const players = ctx.data.players.filter(player => player.team_side !== null && !player.is_bot);
  const waiting = players.filter(player => !ready.readyIds.includes(player.id));
  const allReady = players.length > 0 && waiting.length === 0;
  const readyCount = players.length - waiting.length;
  const minigame = ctx.data.minigames.find(game => stageKey === 'minigame:' + game.id);
  const start = async () => {
    if (busy || disabled || !allReady || ctx.data.room.paused) return;
    setStartError('');
    try { await onStart(); }
    catch (error) { setStartError((error as Error).message); }
  };
  return <View style={styles.page}>
    <View style={styles.header}>
      <Muted>{translate("Sıradaki oyun")}</Muted>
      <Pressable accessibilityRole="button" accessibilityLabel={translate("Oyun menüsü ve kurallar")}
        onPress={() => setMenu(true)} style={styles.menu}>
        <Ionicons name="ellipsis-horizontal" color={colors.text} size={22} />
      </Pressable>
    </View>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <Title size={32}>{title}</Title>
      <Text style={styles.task}>{task}</Text>
      {minigame && <GamePractice kind={minigame.kind} id={minigame.id} rotated={minigame.pong_orientation==='rotated'} />}
      {children}
      <GameInstructions text={rules} color={colors.cyan} />
    </ScrollView>
    <View style={styles.footer}>
      {ctx.data.room.paused && <Muted style={{textAlign:'center'}}>{translate("Oyun duraklatıldı. Kaptan menüden devam ettirebilir.")}</Muted>}
      <View style={styles.statusCard} testID="readiness-status-card">
       <View style={styles.statusHeading}>
        <Ionicons name="people-outline" size={28} color={colors.violet}/>
        <View style={{flex:1,minWidth:0,gap:5}}>
         <Text accessibilityLiveRegion="polite" style={styles.readiness}>
        {ready.loading ? translate("Hazırlık durumu yükleniyor…") : format("{0}/{1} oyuncu hazır", players.length - waiting.length, players.length)}
      </Text>
      {waiting.length > 0 && ready.mineReady && <Muted style={styles.waitingNames}>
        {format("Beklenen: {0}", waiting.map(player => player.nickname).join(', '))}
      </Muted>}
        </View>
       </View>
       <View accessibilityRole="progressbar" accessibilityLabel={translate('Hazırlık durumu')} accessibilityValue={ready.loading?undefined:{min:0,max:players.length,now:readyCount}} aria-valuemin={ready.loading?undefined:0} aria-valuemax={ready.loading?undefined:players.length} aria-valuenow={ready.loading?undefined:readyCount} style={styles.progressTrack}>
        <View style={[styles.progressFill,{width:`${!ready.loading&&players.length?readyCount/players.length*100:0}%`}]}/>
       </View>
       {!ready.loading&&ready.mineReady&&(!ctx.me.is_host||!allReady)&&<View style={styles.waitingStatus}>
        <Ionicons name="time-outline" size={20} color={colors.muted}/>
        <Muted style={{flex:1,minWidth:0,fontSize:13,lineHeight:20}}>{ctx.me.is_host?translate('Diğer oyuncular bekleniyor…'):allReady?translate('Herkes hazır. Kurucu başlatacak.'):translate('Hazırsın. Diğer oyuncular hazırlanıyor.')}</Muted>
       </View>}
      </View>
      {!!ready.error && <Text accessibilityRole="alert" style={styles.error}>{ready.error}</Text>}
      {!!startError && <Text accessibilityRole="alert" style={styles.error}>{startError}</Text>}
      {ready.loading && ready.error ? <Btn title={translate("Yeniden yükle")} onPress={() => { void ready.refresh(); }} /> :
        !ready.mineReady ? <Btn title={readyLabel ?? translate("Hazırım")} tone="success" loading={ready.saving}
          disabled={ready.loading || disabled || ctx.data.room.paused} onPress={() => { void ready.setReady(true); }} /> :
        ctx.me.is_host && allReady ? <Btn title={translate("Herkes hazır · Başlat")}
          tone="success" loading={busy} disabled={!allReady || disabled || ctx.data.room.paused} onPress={() => { void start(); }} /> :
        null}
      {ready.mineReady && <Btn title={translate("Hazırlığımı geri al")} tone="ghost" size="md" icon="arrow-undo-outline"
        disabled={ready.saving || busy} loading={ready.saving} style={{backgroundColor:colors.surface2,borderColor:colors.borderLight}}
        onPress={() => { void ready.setReady(false); }}/>}
    </View>
    <Sheet visible={menu} onClose={() => setMenu(false)}>
      {openSafety && <Btn title={translate('Güvenlik · Bildir / Engelle')} icon="shield-checkmark-outline" tone="ghost"
        onPress={() => { setMenu(false); openSafety(); }} />}
      <Title size={22}>{translate("Oyun Menüsü")}</Title>
      <Scoreboard ctx={ctx} />
      {ctx.me.is_captain && <Btn title={ctx.data.room.paused ? translate("Devam Et") : translate("Mola")} onPress={() => {
        void api.togglePause(ctx.data.room.id).catch(error => setStartError((error as Error).message));
      }} />}
      <Btn title={translate("Oyuna Dön")} tone="ghost" onPress={() => setMenu(false)} />
    </Sheet>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  menu: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  content: { gap: 20, paddingBottom: 16 },
  task: { color: colors.textSoft, fontSize: 21, lineHeight: 29 },
  footer: { gap: 8, paddingVertical: 8 },
  statusCard:{borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33',padding:16,gap:14},
  statusHeading:{flexDirection:'row',alignItems:'center',gap:13},
  readiness: { color: colors.text, fontSize: 16,lineHeight:23,fontWeight:'700' },
  waitingNames:{fontSize:13,lineHeight:20},
  progressTrack:{height:5,borderRadius:3,backgroundColor:'#34364D',overflow:'hidden'},
  progressFill:{height:'100%',borderRadius:3,backgroundColor:colors.violet},
  waitingStatus:{flexDirection:'row',alignItems:'center',gap:10,paddingTop:12,borderTopWidth:1,borderTopColor:'#34364D'},
  error: { color: colors.red, fontSize: 13, textAlign: 'center' },
});
