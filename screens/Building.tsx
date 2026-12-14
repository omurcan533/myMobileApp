import { GamePreparation } from '../components/GamePreparation';
import { PartyBreak } from '../components/PartyBreak';
import { PlayHeader } from '../components/PlayHeader';
import { CaptainTransfer } from '../components/CaptainTransfer';
import { translate, useLanguage, format } from '../lib/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CanvasStudio } from '../components/Canvas';
import {
  Avatar, Btn, Card, Chip, Eyebrow, IconBtn, Input, Muted, Screen, Sheet, Tap, Text, Title, useToast,
} from '../components/ui';
import { useNow } from '../hooks/useNow';
import { api } from '../lib/api';
import { avatarFor } from '../lib/art';
import { effNow, secondsLeft } from '../lib/selectors';
import { soundFx } from '../lib/soundEffects';
import { alpha, colors, teamColor } from '../lib/theme';
import type { Ctx } from '../lib/types';

/**
 * İnşa fazı — neon arena teması.
 * Mimar tuvali yönetir, takım canlı izler ve emoji tepkileri gönderir.
 */
export function BuildingScreen({ ctx }: { ctx: Ctx }) {
  useLanguage();
  const { data, me } = ctx;
  const { width } = useWindowDimensions();
  const preparing = !data.room.phase_ends_at;
  const now = useNow(250, null, !preparing);
  const [starting, setStarting] = useState(false);
  const left = secondsLeft(data.room.phase_ends_at, effNow(data.room, now));
  const [open, setOpen] = useState(false);
  const [workspaceHeight,setWorkspaceHeight]=useState(0);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const { toast, show } = useToast();

  const mates = data.players.filter((p) => p.team_side === me.team_side);
  const architect = mates.find((p) => p.is_architect);
  const myTeam = data.teams.find((t) => t.side === me.team_side);
  const isArchitect = me.is_architect || (mates.length === 1 && architect?.id === me.id);
  // Keep the always-visible tool grid and piece tray inside the measured stage.
  const size = Math.max(72, Math.min(width - 40, 420, (workspaceHeight||280)-(isArchitect?202:142)));

  const tColor = teamColor(me.team_side);
  const secs = Math.ceil(Math.max(0, left));
  const previousSecond = useRef(secs);
  useEffect(() => {
    if (secs !== previousSecond.current && secs > 0 && secs <= 5) soundFx.countdown(secs);
    if (secs === 0 && previousSecond.current > 0) soundFx.timeUp();
    previousSecond.current = secs;
  }, [secs]);

  const isMyTeamReady = me.team_side === 'A' ? !!data.room.building_ready_a : !!data.room.building_ready_b;
  const readyCount = (data.room.building_ready_a ? 1 : 0) + (data.room.building_ready_b ? 1 : 0);

  const guard = (fn: () => Promise<unknown>) =>
    fn().catch((e) => show((e as Error).message, 'error'));

  if (preparing) {
    return <Screen>
      <GamePreparation ctx={ctx} stageKey={'building:' + data.room.id}
        title={translate("Yaratığını geliştir")}
        task={translate("Mimar parçaları yerleştirir. Diğer oyuncular öneride bulunur. İki takım hazır olunca yaratıklar oylanır.")}
        rules={translate("İnşa süresi herkes rehberi onaylayıp kurucu başlattığında başlar.")}
        readyLabel={translate("Anladım")} busy={starting}
        onStart={async () => {
          setStarting(true);
          try { await api.confirmBriefing(data.room.id); }
          finally { setStarting(false); }
        }}
      />
    </Screen>;
  }

  return (
    <Screen active>
      <PlayHeader hideLabel ctx={ctx} left={left} label={translate("Takım atölyesi")}
        instructions={translate("Mimar parçaları yerleştirir. Diğer oyuncular öneride bulunur. İki takım hazır olunca yaratıklar oylanır.")}
        onPause={() => { void guard(() => api.togglePause(data.room.id)); }} />
      <View style={{flexDirection:'row',gap:10,alignItems:'center',paddingBottom:8}}>
        <View style={{flex:1,gap:4}}>
          <Title size={20}>{translate("Yaratığını geliştir")}</Title>
          <Text numberOfLines={2} style={{color:colors.textSoft,fontSize:13,lineHeight:19}}>
            {isArchitect ? translate('Mimarsın · Parçaları yerleştir.')
              : format('Mimar: {0} · Takımına yol göster.', architect?.nickname ?? translate("Mimar"))}
          </Text>
        </View>
        <IconBtn icon="options-outline" accessibilityLabel={translate('Takım Ayarları')} onPress={()=>setOpen(true)}/>
      </View>
      <View style={{flex:1,minHeight:0,alignItems:'center',justifyContent:'center'}} onLayout={event=>setWorkspaceHeight(Math.round(event.nativeEvent.layout.height))}>
        <CanvasStudio compact ctx={ctx} size={size}/>
      </View>

      {/* ================= HAZIRLIK BUTONU (Yalnızca Mimar) ================= */}
      <View style={s.readySection}>
        {isArchitect ? (
          <Btn
            title={
              isMyTeamReady
                ? format("Rakip Bekleniyor ({0}/2 Takım Hazır)", readyCount)
                : translate("İnşa Tamamlandı, Hazırız!")
            }
            tone={isMyTeamReady ? 'gold' : 'success'}
            icon={isMyTeamReady ? 'hourglass' : 'checkmark-circle'}
            size="md"
            onPress={() =>
              guard(async () => {
                const next = !isMyTeamReady;
                await api.setBuildingReady(data.room.id, next);
                show(
                  next ? translate("Takımınız hazır! Rakip bekleniyor…") : translate("Hazırlık geri alındı"),
                  next ? 'success' : 'info',
                );
              })
            }
          />
        ) : (
          <Card accent={isMyTeamReady ? colors.mint : colors.border} style={{ paddingVertical: 10, paddingHorizontal: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons
                name={isMyTeamReady ? 'checkmark-circle' : 'construct'}
                size={22}
                color={isMyTeamReady ? colors.mint : colors.cyan}
              />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
                  {isMyTeamReady
                    ? format("Takım Hazır! Rakip Bekleniyor ({0}/2)", readyCount)
                    : format("Mimar ({0}) inşayı tamamlıyor…", architect?.nickname ?? translate("Takım"))}
                </Text>
                <Muted style={{ fontSize: 11 }}>
                  {isMyTeamReady ? translate("Her iki takım da hazır olunca oylamaya geçilecek") : translate("İnşaat hazır butonuna sadece Mimar basabilir")}
                </Muted>
              </View>
            </View>
          </Card>
        )}
      </View>



      {/* ================= TAKIM AYARLARI ================= */}
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <View style={s.sheetHead}>
          <View>
            <Eyebrow color={colors.muted} icon="people">{translate("Takım yönetimi")}</Eyebrow>
            <Title size={24}>{translate("Takım Ayarları")}</Title>
          </View>
          <IconBtn icon="close" onPress={() => setOpen(false)} size={40} />
        </View>

        <PartyBreak compact autoOffer={false} roomId={data.room.id} players={data.players} myId={me.id} isHost={me.is_host} canStart={data.minigames.some(game=>game.status==='done')}/>
        <CaptainTransfer ctx={ctx} />
        {/* Yaratık Adı & Özel Gücü Kartı */}
        {me.is_captain ? (
          <Card style={{ gap: 12 }}>
            <Eyebrow icon="create" color={colors.muted}>{translate("Yaratık adı & unvanı (Kaptan)")}</Eyebrow>
            <Input
              icon="sparkles"
              value={name}
              onChangeText={setName}
              maxLength={60}
              placeholder={myTeam?.creature_name ?? translate("örn. Siborg Ejderi")}
            />
            <Input
              icon="flash"
              value={title}
              onChangeText={setTitle}
              maxLength={60}
              placeholder={myTeam?.creature_title ?? translate("Özel Güç / Unvan (örn. Galaksi Fatihi)")}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {[translate("Alev Püskürten"), translate("Kozmik Yıkıcı"), translate("Galaksi Fatihi"), translate("Lazer Gözlü"), translate("Uykusuz Şampiyon")].map((sug) => (
                <Tap key={sug} onPress={() => setTitle(sug)} color={alpha(colors.violet, 0.4)} accent={colors.violet} scaleTo={0.92} style={{ borderRadius: 100 }}>
                  <Chip size="sm" color={colors.violet} icon="sparkles" label={sug} />
                </Tap>
              ))}
            </View>
            <Btn
              title={translate("Kaydet")}
              icon="save"
              size="md"
              tone="primary"
              disabled={!name.trim() && !title.trim()}
              onPress={() =>
                guard(async () => {
                  await api.setCreatureName(data.room.id, name || (myTeam?.creature_name ?? translate("İsimsiz Canavar")), title || myTeam?.creature_title);
                  show(translate("Başarıyla kaydedildi"), 'success');
                })
              }
            />
          </Card>
        ) : (
          <Card style={{ gap: 6 }}>
            <Eyebrow icon="sparkles" color={colors.muted}>{translate("Yaratık adı & unvanı")}</Eyebrow>
            <Text display style={s.creatureNameDisplay}>
              {myTeam?.creature_name ?? translate("Kaptan henüz belirlemedi")}
            </Text>
            {myTeam?.creature_title && (
              <Text style={{ color: colors.cyan, fontSize: 13, fontWeight: '600' }}>
                ⚡ {myTeam.creature_title}
              </Text>
            )}
          </Card>
        )}

        {/* Mimar Seçimi Kartı */}
        {mates.length > 1 && (
          <Card style={{ gap: 12 }}>
            <Eyebrow icon="construct" color={colors.muted}>{translate("Mimarı takım kaptanı seçer")}</Eyebrow>
            <Muted>{me.is_captain?translate("Kendin dahil takımından birini seçebilirsin."):translate("Mimarı takım kaptanın değiştirebilir.")}</Muted>
            <View style={{ gap: 10 }}>
              {mates.map((p) => {
                const isArch = p.is_architect;
                return (
                  <Tap
                    key={p.id}
                    disabled={isArch||!me.is_captain}
                    color={alpha(colors.mint, 0.3)}
                    accent={colors.mint}
                    scaleTo={0.96}
                    onPress={() =>
                      guard(async () => {
                        const changed = await api.voteArchitect(data.room.id, p.id);
                        show(changed ? translate("Yeni mimar seçildi!") : translate("Bu oyuncu zaten mimar."), 'success');
                      })
                    }
                    style={[s.memberRow,width<=430&&{flexDirection:'column',alignItems:'stretch',gap:8}, isArch ? s.memberRowActive : s.memberRowInactive]}
                  >
                    <View style={s.memberInfo}>
                      <Avatar source={avatarFor(p.nickname, p.avatar_id)} size={36} ring={isArch ? colors.mint : colors.borderLight} glow={isArch} />
                      <Text numberOfLines={2} style={[s.memberName, isArch && { color: colors.mint }]}>{p.nickname}{p.id===me.id?translate(" (Sen)"):''}</Text>
                    </View>
                    <Chip
                      size="sm"
                      color={isArch ? colors.mint : colors.muted}
                      icon={isArch ? 'construct' : 'hand-right'}
                      label={isArch ? translate("Aktif Mimar") : me.is_captain?translate("Mimar Seç"):translate("Oyuncu")}
                    />
                  </Tap>
                );
              })}
            </View>
          </Card>
        )}
        {toast}
      </Sheet>

      {toast}
    </Screen>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, minHeight: 0 },
  scrollContent: { paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14, paddingTop: 4 },
  headerLeft: { flex: 1, paddingRight: 14, gap: 4 },
  badgesRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  architectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: alpha(colors.magenta, 0.1),
    borderWidth: 1,
    borderColor: alpha(colors.magenta, 0.35),
    paddingLeft: 4,
    paddingRight: 11,
    paddingVertical: 3,
    borderRadius: 100,
  },
  architectLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  architectValue: { color: colors.text, fontWeight: '700' },
  architectSelf: { color: colors.cyan, fontWeight: '700' },

  timerCard: { gap: 12, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 14 },
  timerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timerLabelGroup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timerLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.3 },
  timeBadge: { flexDirection: 'row', alignItems: 'baseline', gap: 3 },
  timeValue: { fontSize: 26, fontWeight: '900', lineHeight: 28 },
  timeUnit: { color: colors.muted, fontSize: 12, fontWeight: '600' },

  readySection: { paddingTop: 10, marginBottom: 6, zIndex: 1 },
  canvasContainer: { alignItems: 'center', paddingTop: 12, zIndex: 0 },

  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  creatureNameDisplay: { color: colors.yellow, fontSize: 20, fontWeight: '800', paddingVertical: 2 },

  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
  },
  memberRowActive: { backgroundColor: alpha(colors.mint, 0.1), borderColor: alpha(colors.mint, 0.4) },
  memberRowInactive: { backgroundColor: colors.inset, borderColor: colors.border },
  memberInfo: { flexDirection: 'row', alignItems: 'center', gap: 10,minWidth:0 },
  memberName: { flex:1,color: colors.text, fontSize: 15, fontWeight: '700' },
});
