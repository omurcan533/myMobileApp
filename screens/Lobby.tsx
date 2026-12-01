import { translate, useLanguage, format } from '../lib/i18n';
import { useRoomSafety } from '../lib/roomSafetyContext';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  Avatar, Btn, Card, Chip, Eyebrow, IconBtn, Muted, Pulse, ProgressBar, Reveal, Screen, Sheet, Tap, Text, Title, useToast,
} from '../components/ui';
import { api } from '../lib/api';
import { FriendFactsLobby } from '../components/FriendFactsLobby';
import { avatarFor } from '../lib/art';
import { alpha, colors, gradients } from '../lib/theme';
import type { Ctx } from '../lib/types';
import { GAME_TITLE, HOME_APPEARANCE_KEY, readHomeAppearance, type HomeAppearance } from './Home';

const MAX_PLAYERS = 12;
const MIN_SLOTS = 4;
const getGameStyles = () => [
  { id: 'anagram', name: translate("Harf Bulmacası"), description: translate("Kelimeleri çöz, parçaları kazan"), icon: 'text' },
  { id: 'riddle', name: translate("Bilmece"), description: translate("Takımca düşün, doğru cevabı bul"), icon: 'bulb' },
  { id: 'memory', name: translate("Hızlı eşleştirme"), description: translate("Gösterilen sırayı hatırla ve aynı sırayla dokun"), icon: 'albums' },
  { id: 'reflex', name: translate("Refleks"), description: translate("En hızlı tepkiyi ver"), icon: 'flash' },
  { id: 'math_guess', name: translate("Sayı Tahmini"), description: translate("Sayılarla yarış"), icon: 'calculator' },
  { id: 'social_guess', name: translate("Sosyal Tahmin"), description: translate("Arkadaşların hakkında tahmin et"), icon: 'people' },
  { id: 'survivor_memory', name: translate("Survivor Hafıza Parkuru"), description: translate("Yeşil fayansları ezberle; kaptan sırayla güvenli yolu bulsun"), icon: 'grid' },
  { id: 'line_connect', name: translate("Çizgi Birleştirme"), description: translate("Aynı renkleri kesişmeden birleştir, süre sonunda en hızlı oyuncu takımına puan kazandırır"), icon: 'git-merge' },
  // Şarkı Tamamlama şimdilik kapalı. İleride nakarat tamamlama olarak yeniden açılabilir.
  // { id: 'song_complete', name: 'Şarkı Tamamlama', description: 'Şarkı adının eksik kısmını bul', icon: 'musical-notes' },
  { id: 'tug_of_war', name: translate("🪢 Halat Çekme"), description: translate("Takım halinde refleksle halatı çek; süreyi kurucu belirler"), icon: 'fitness' },
  { id: 'pong', name: translate("Pong Düellosu (2v2)"), description: translate("Her takımdan iki oyuncu canlı maç yapar, diğerleri izler"), icon: 'game-controller' },
] as const;
const DEFAULT_GAMES = getGameStyles().map((game) => game.id);

function RoomMenuRow({label,icon,onPress,disabled=false,danger=false,divider=false,expanded}:{label:string;icon:React.ComponentProps<typeof Ionicons>['name'];onPress:()=>void;disabled?:boolean;danger?:boolean;divider?:boolean;expanded?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{disabled,expanded}} disabled={disabled} onPress={onPress} style={({pressed})=>[s.roomMenuRow,divider&&s.roomMenuDivider,(pressed||disabled)&&{opacity:disabled?0.4:0.65}]}>
  <Ionicons name={icon} size={23} color={danger?'#E78396':colors.textSoft}/>
  <Text style={[s.roomMenuLabel,danger&&{color:'#E78396'}]}>{label}</Text>
 </Pressable>;
}


export function LobbyScreen({ ctx }: { ctx: Ctx }) {
  useLanguage();
  const { data, me, exitRoom } = ctx;
  const GAME_STYLES = getGameStyles();
  const { room, players } = data;
  const [closeConfirm, setCloseConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [kickTarget, setKickTarget] = useState<{ id: string; nickname: string } | null>(null);
  const [botBusy,setBotBusy]=useState(false);
  const botCount=players.filter(p=>(p as any).is_bot).length;
  const [draftBotCount,setDraftBotCount]=useState<number|null>(null);
  const [factsReady, setFactsReady] = useState(false);
  const [factsToggleBusy, setFactsToggleBusy] = useState(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  const factsEnabled = room.friend_facts_enabled === true;
  const [factsReviewed, setFactsReviewed] = useState(false);
  const [savingGames, setSavingGames] = useState(false);
  const { toast, show } = useToast();
  const [appearance, setAppearance] = useState<HomeAppearance | null>(null);
  const [savingAppearance, setSavingAppearance] = useState(false);
  const appearanceWrite = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const simple = appearance === 'simple';

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(HOME_APPEARANCE_KEY).catch(() => null).then(value => {
      if (mounted) setAppearance(readHomeAppearance(value));
    });
    return () => { mounted = false; };
  }, []);

  const changeAppearance = async () => {
    if (appearanceWrite.current || appearance === null) return;
    appearanceWrite.current = true;
    const next = simple ? 'normal' : 'simple';
    setSavingAppearance(true);
    try {
      await AsyncStorage.setItem(HOME_APPEARANCE_KEY, next);
      if (next === 'simple') {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
      setAppearance(next);
    } catch {
      show(translate("Görünüm tercihi kaydedilemedi."), 'error');
    } finally {
      appearanceWrite.current = false;
      setSavingAppearance(false);
    }
  };


  const selectedGames = room.selected_games ?? DEFAULT_GAMES;
  const [editedGames, setDraftGames] = useState<string[]>(() => [...selectedGames]);
  const [editingGames, setEditingGames] = useState(false);
  const [lockConfirmed,setLockConfirmed]=useState(false);
  const gamesLocked = room.selected_games_locked === true || lockConfirmed;
  useEffect(()=>{if(room.selected_games_locked===true)setLockConfirmed(false);},[room.selected_games_locked]);
  const [gamesExpanded, setGamesExpanded] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const openSafety = useRoomSafety();
  const [managePlayers, setManagePlayers] = useState(false);
  const canEditGames = room.mode === 'custom' && me.is_host && (!gamesLocked || editingGames) && !savingGames && !busy;

  // Locked selections come straight from the server; edits remain local until saved.
  const draftGames = gamesLocked && !editingGames && !savingGames ? selectedGames : editedGames;
  const visibleSelectedGames = canEditGames ? draftGames : selectedGames;

  const toggleGame = (gameId: string) => {
    if (room.mode !== 'custom' || !me.is_host || gamesLocked && !editingGames || savingGames || busy) return;
    setDraftGames((current) => current.includes(gameId)
      ? current.filter((id) => id !== gameId)
      : [...current, gameId]);
  };

  const selectAllGames = () => { if (canEditGames) setDraftGames([...DEFAULT_GAMES]); };
  const clearAllGames = () => { if (canEditGames) setDraftGames([]); };

  const lockGames = async () => {
    if (room.mode !== 'custom' || !me.is_host || savingGames || busy) return;
    if (draftGames.length === 0) {
      show(translate("En az bir bulmaca türü seçmelisin."), 'error');
      return;
    }
    setSavingGames(true);
    try {
      await api.setRoomGames(room.id, draftGames);
      setLockConfirmed(true);
      setEditingGames(false);
      setGamesExpanded(false);
      show(translate("Oyun seçimleri kaydedildi ve kilitlendi."), 'success');
    } catch (e) {
      show((e as Error).message, 'error');
    } finally {
      setSavingGames(false);
    }
  };

  const reopenGames = async () => {
    if (!me.is_host || savingGames || busy) return;
    setSavingGames(true);
    try {
      await api.unlockRoomGames(room.id);
      setLockConfirmed(false);
      setDraftGames([...selectedGames]);
      setEditingGames(true);
    } catch (e) {
      show((e as Error).message, 'error');
    } finally {
      setSavingGames(false);
    }
  };

  const assignTeams = async () => {
    if (factsEnabled && (!factsReady || !factsReviewed)) { show(translate("Önce herkes kişisel sorularını tamamlamalı ve cevapları okumalı."), 'error'); return; }
    if (room.mode === 'custom' && !gamesLocked) {
      show(translate("Önce oyun seçimlerini yapıp kilitlemelisin."), 'error');
      return;
    }
    setBusy(true);
    try {
      await api.assignTeams(room.id);
    } catch (e) {
      show((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleFriendFacts = async () => {
    if (!me.is_host || factsToggleBusy || busy) return;
    setFactsToggleBusy(true);
    try {
      await api.setFriendFactsEnabled(room.id, !factsEnabled);
      setFactsReady(false);
      setFactsReviewed(false);
      show(!factsEnabled ? translate("Beni Ne Kadar Tanıyorsun? etkinleştirildi.") : translate("Kişisel sorular kapatıldı; doldurmak gerekmiyor."), 'success');
    } catch (e) {
      show((e as Error).message, 'error');
    } finally {
      setFactsToggleBusy(false);
    }
  };

  const confirmKick = (playerId: string, nickname: string) => {
    if (!me.is_host || room.phase !== 'lobby' || kickingId) return;
    setKickTarget({ id: playerId, nickname });
  };

  const executeKick = async () => {
    if (!kickTarget || !me.is_host || room.phase !== 'lobby' || kickingId) return;
    const { id, nickname } = kickTarget;
    setKickingId(id);
    try {
      await api.kickRoomPlayer(room.id, id);
      setFactsReviewed(false);
      setKickTarget(null);
      show(`${nickname} ${translate('odadan çıkarıldı.')}`, 'success');
    } catch (e) {
      show((e as Error).message, 'error');
    } finally {
      setKickingId(null);
    }
  };

  const leave = async () => {
    try {
      await exitRoom();
    } catch (e) {
      show((e as Error).message, 'error');
    }
  };

  const share = () =>
    Share.share({ message: format("{0}'ne gel! Oda kodu: {1}", translate(GAME_TITLE), room.code) }).catch(() => undefined);

  const empties = Math.max(0, Math.min(MAX_PLAYERS, Math.max(MIN_SLOTS, players.length + 1)) - players.length);
  const canStart = players.length >= 2;

  if (appearance === null) return <Screen>{null}</Screen>;

  const languageSettings = (
    <View style={{ gap: 8 }}>
      <Text style={{color:colors.text,fontWeight:'700'}}>{translate('Oyun dili')}</Text>
      <Muted>{translate('Odadaki herkes aynı soruları bu dilde görür.')}</Muted>
      <View style={{flexDirection:'row',gap:8}}>
        {(['tr','en'] as const).map(language => <Btn key={language}
          title={language === 'tr' ? 'Türkçe' : 'English'}
          tone={(room.game_language ?? 'tr') === language ? 'primary' : 'ghost'}
          disabled={!me.is_host || languageBusy || busy} loading={languageBusy && room.game_language !== language}
          onPress={async()=>{setLanguageBusy(true);try{await api.setRoomGameLanguage(room.id,language);show(translate('Oyun dili kaydedildi.'),'success');}catch(error){show((error as Error).message,'error');}finally{setLanguageBusy(false);}}} />)}
      </View>
    </View>
  );

  const codeCard = (
    <Reveal>
      <View style={s.codeCard}>
        <LinearGradient colors={['#28204F', '#10132C', '#21194F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <Eyebrow live color={colors.mint} dot={colors.mint}>{translate("Bekleme odası")}</Eyebrow>
        <Text style={s.codeLabel}>{translate("KATILIM KODU")}</Text>
        <Pulse amount={1.025}>
          <Text display style={s.code}>{room.code}</Text>
        </Pulse>
        <View style={s.chipsRow}>
          <Chip icon={room.mode === 'quick' ? 'flash' : 'construct'} label={room.mode === 'quick' ? translate("Hızlı mod") : room.mode === 'standard' ? translate("Standart mod") : room.mode === 'long' ? translate("Epik mod") : translate("Özel mod")} color={room.mode === 'quick' ? colors.yellow : colors.violet} />
          <Chip icon="people" label={translate("2 Takım")} color={colors.cyan} />
        </View>
        <Btn title={translate("Arkadaşlarına Gönder")} tone="ghost" icon="share-social" size="md" onPress={share} style={{ marginTop: 14, alignSelf: 'stretch' }} />
      </View>
    </Reveal>
  );

  const playersPanel = (
    <Reveal delay={100}>
      <Card style={{ gap: 14 }}>
        <View style={s.playersHead}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Title size={20}>{translate("Oyuncular")}</Title>
            <Muted style={{ marginTop: 2 }}>{translate("Kurucu takımları belirleyince herkes sonucu görecek")}</Muted>
          </View>
          <View style={s.countBadge}>
            <Text display style={s.countText}>{players.length}</Text>
            <Text style={s.countMax}>/{MAX_PLAYERS}</Text>
          </View>
        </View>
        {!simple && languageSettings}
        <ProgressBar pct={players.length / MAX_PLAYERS} colors={gradients.primary} height={8} />

        <View style={[s.grid, simple && s.compactGrid]}>
          {players.map((p) => {
            const isMe = p.id === me.id;
            return (
              <View key={p.id} style={[s.player, simple && s.compactPlayer, isMe && s.playerMe]}>
                {p.is_host && (
                  <View style={s.crown}>
                    <Ionicons name="star" size={12} color="#3A2100" />
                  </View>
                )}
                <Avatar source={avatarFor(p.nickname, p.avatar_id)} size={simple ? 32 : 58} ring={isMe ? colors.cyan : colors.borderLight} glow={isMe} />
                <Text numberOfLines={1} style={[s.pName, isMe && { color: colors.cyan }]}>{p.nickname}</Text>
                <Text style={s.pRole}>{p.is_host ? translate("KURUCU") : (p as any).is_bot ? '🤖 BOT' : isMe ? translate("SEN") : translate("OYUNCU")}</Text>
                {me.is_host && !isMe && !p.is_host && !p.is_bot && (simple ? (
                  <IconBtn
                    icon="person-remove-outline"
                    accessibilityLabel={translate("Çıkar") + ' ' + p.nickname}
                    disabled={!!kickingId || busy}
                    onPress={() => confirmKick(p.id, p.nickname)}
                  />
                ) : (
                  <Btn title={translate("Çıkar")} icon="person-remove-outline" size="sm" tone="ghost" disabled={!!kickingId || busy} loading={kickingId === p.id} onPress={() => confirmKick(p.id, p.nickname)} />
                ))}
              </View>
            );
          })}
          {!simple && Array.from({ length: empties }).map((_, i) => (
            <View key={`e${i}`} style={[s.player, s.playerEmpty]}>
              <View style={s.emptyAvatar}>
                <Ionicons name="person-add" size={20} color={colors.subtle} />
              </View>
              <Text style={[s.pName, { color: colors.subtle }]}>{translate("Bekleniyor…")}</Text>
              <Text style={s.pRole}> </Text>
            </View>
          ))}
        </View>
      </Card>
    </Reveal>
  );
  const gamesPanel = (
    room.mode === 'custom' ? <Reveal delay={80}>
      <Card style={{ gap: 12 }}>
        <View style={s.gameSelectionHeading}>
          <Title size={20} style={{flexGrow:1,flexBasis:180,minWidth:0}}>{translate("Oynamak istediğin oyunları seç")}</Title>
          <Muted style={s.gameSelectionCount}>{format('{0} / {1} seçili',GAME_STYLES.filter(game=>visibleSelectedGames.includes(game.id)).length,GAME_STYLES.length)}</Muted>
        </View>
        {!me.is_host && <Muted>{translate("Oyun kurucusunun seçtiği türler aşağıda görünüyor.")}</Muted>}
        {me.is_host && (
          <View style={s.selectionActions}>
            <Pressable accessibilityRole="button" disabled={!canEditGames || DEFAULT_GAMES.every(gameId=>draftGames.includes(gameId))} onPress={selectAllGames} style={({pressed})=>[s.selectionAction,(!canEditGames||DEFAULT_GAMES.every(gameId=>draftGames.includes(gameId)))&&s.selectionActionDisabled,pressed&&{opacity:0.6}]}><Text style={s.selectionActionText}>{translate('Tümünü Seç')}</Text></Pressable>
            <View style={s.selectionActionDivider}/>
            <Pressable accessibilityRole="button" disabled={!canEditGames||draftGames.length===0} onPress={clearAllGames} style={({pressed})=>[s.selectionAction,(!canEditGames||draftGames.length===0)&&s.selectionActionDisabled,pressed&&{opacity:0.6}]}><Text style={s.selectionActionText}>{translate('Tümünü Kaldır')}</Text></Pressable>
          </View>
        )}
        <View style={s.selectionList} testID="game-selection-list">
          {GAME_STYLES.map((game,index) => {
            const enabled = visibleSelectedGames.includes(game.id);
            return (
              <Tap key={game.id} accessibilityRole="checkbox" accessibilityLabel={game.name} accessibilityState={{checked:enabled,disabled:!canEditGames}} aria-checked={enabled} aria-disabled={!canEditGames} disabled={!canEditGames} scaleTo={0.99} onPress={() => toggleGame(game.id)} style={[s.selectionRow,index>0&&s.selectionRowDivider]}>
                {enabled&&<View style={s.selectionAccent} pointerEvents="none"/>}
                <Ionicons name={game.icon} size={21} color={colors.textSoft} />
                <Text style={s.selectionGameName}>{game.name}</Text>
                <Ionicons name={enabled ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={enabled ? colors.violet : colors.muted} />
              </Tap>
            );
          })}
        </View>
        {me.is_host ? (
          gamesLocked && !editingGames ? (
            <Btn title={translate("Yeniden Belirle")} icon="create-outline" tone="ghost" disabled={savingGames || busy} onPress={reopenGames} />
          ) : (
            <Btn title={translate("Seçimleri Yap ve Kilitle")} icon="lock-closed" tone="success" loading={savingGames} disabled={busy || draftGames.length === 0} onPress={lockGames} />
          )
        ) : null}
        <Muted style={{fontSize:12,lineHeight:18}}>{savingGames ? translate("Seçimler kaydediliyor…") : gamesLocked && !editingGames ? translate("Seçimler kilitlendi. Değiştirmek için Yeniden Belirle butonunu kullan.") : me.is_host ? translate('En az bir oyun seç.') : translate("Seçimleri yalnızca oda kurucusu değiştirebilir.")}</Muted>
      </Card>
    </Reveal> : <Card style={{gap:8}}><Title size={20}>{translate("🎲 Rastgele Oyunlar")}</Title><Muted>{translate("Bu modda oyunlar oda açılırken otomatik seçildi. Her yeni odada farklı bir karışım oluşur.")}</Muted><View style={s.gameGrid}>{GAME_STYLES.filter(g=>selectedGames.includes(g.id)).map(g=><View key={g.id} style={[s.gameStyleRow,simple && s.compactGame,s.gameStyleSelected]}><Ionicons name={g.icon} size={18} color={colors.cyan}/><Text style={s.gameStyleTitle}>{g.name}</Text></View>)}</View></Card>
  );
  const settingsPanel = (
    <>
      {simple && <Card>{languageSettings}</Card>}
      {me.is_host && <Card style={{gap:12}}><Title size={20}>{translate("🤖 Test Botları")}</Title><Muted>{translate("İkinci cihaz olmadan lobi, takım dağılımı ve sosyal oylamaları test et. Botlar gerçek oyuncu değildir; refleks veya Pong gibi canlı kontrolleri otomatik oynamazlar.")}</Muted><Text style={{color:colors.text,fontWeight:'700'}}>{translate('Bot sayısı:')} {draftBotCount??botCount} · {translate('Toplam oyuncu:')} {players.length}</Text><View style={{flexDirection:'row',gap:10}}><Btn title="−" tone="ghost" disabled={botBusy||(draftBotCount??botCount)===0} onPress={()=>setDraftBotCount(Math.max(0,(draftBotCount??botCount)-1))}/><Btn title="+" tone="ghost" disabled={botBusy||(draftBotCount??botCount)>=Math.min(11,12-players.length+botCount)} onPress={()=>setDraftBotCount(Math.min(11,(draftBotCount??botCount)+1))}/><View style={{flex:1}}><Btn title={translate("Botları Uygula")} tone="success" loading={botBusy} disabled={botBusy||(draftBotCount??botCount)===botCount} onPress={async()=>{setBotBusy(true);try{await api.setTestBots(room.id,draftBotCount??botCount);setDraftBotCount(null);setFactsReviewed(false);show(translate("Test botları güncellendi."),'success');}catch(e){show((e as Error).message,'error');}finally{setBotBusy(false);}}}/></View></View></Card>}

        <Reveal delay={130}>
          <Card style={{ gap: 10 }}>
            <Title size={19}>{translate("🧠 Beni Ne Kadar Tanıyorsun?")}</Title>
            <Muted>{factsEnabled ? translate("Etkin. Herkes kişisel soruları cevaplar; cevaplar okunduktan sonra hafıza soruları oyunlarda kullanılabilir.") : translate("İsteğe bağlıdır. Kapalıyken kişisel sorular gösterilmez ve doldurmak gerekmez.")}</Muted>
            {me.is_host && <Btn title={factsEnabled ? translate("Kişisel Soruları Kapat") : translate("Kişisel Soruları Etkinleştir")} icon={factsEnabled ? 'toggle' : 'toggle-outline'} tone={factsEnabled ? 'success' : 'ghost'} loading={factsToggleBusy} disabled={factsToggleBusy || busy} onPress={toggleFriendFacts} />}
            {!me.is_host && <Muted>{factsEnabled ? translate("Oda kurucusu bu özelliği etkinleştirdi.") : translate("Bu özellik oda kurucusu tarafından etkinleştirilmedi.")}</Muted>}
          </Card>
        </Reveal>
    </>
  );
  const personalQuestions = (
    <>
      {factsEnabled && <FriendFactsLobby roomId={room.id} players={players} onReady={setFactsReady} />}

        {factsEnabled && factsReady && me.is_host && <Btn title={factsReviewed ? translate("Cevaplar İncelendi ✓") : translate("Herkes Cevapları Okudu, Devam Et")} icon="book" tone="success" onPress={() => setFactsReviewed(true)} disabled={factsReviewed} />}
    </>
  );
  const startAction = (
    me.is_host ? (
        <Btn
          title={canStart ? translate("Başlayalım") : translate("En az 2 kişi gerekli")}
          icon={canStart ? 'people' : 'hourglass'}
          disabled={!canStart || savingGames || (room.mode === 'custom' && !gamesLocked) || (factsEnabled && (!factsReady || !factsReviewed))}
          loading={busy}
          tone="success"
          onPress={assignTeams}
        />
      ) : (
        <Card style={s.waiting}>
          <Ionicons name="hourglass" size={22} color={colors.cyan} />
          <Muted style={{ flex: 1 }}>{translate("Kurucunun takımları belirlemesi bekleniyor…")}</Muted>
        </Card>
      )
  );
  const exitActions = (
    <>
      {me.is_host && <><Btn title={translate("Odayı Kapat")} tone="danger" icon="close-circle" disabled={busy} onPress={() => setCloseConfirm(true)} /><Muted>{translate("Tek kişilik bekleme odaları 10 dakika sonra otomatik kapanır.")}</Muted></>}
          <Btn title={translate("Odadan Ayrıl")} tone="ghost" icon="exit-outline" size="md" onPress={leave} />
    </>
  );

  return (
    <Screen>
      {!simple && (
        <Pressable
          testID="lobby-simple-view"
          accessibilityRole="button"
          disabled={savingAppearance}
          onPress={() => { void changeAppearance(); }}
          style={({ pressed }) => [
            s.normalViewLink,
            s.simpleViewLink,
            (pressed || savingAppearance) && s.normalViewLinkPressed,
          ]}
        >
          <Text style={s.normalViewLabel}>{translate("Normal görünüme geç")}</Text>
        </Pressable>
      )}
      {!simple && <View style={s.welcomeHeader}><Text style={s.welcomeEyebrow}>{translate('Bekleme odası')}</Text><IconBtn icon="ellipsis-horizontal" accessibilityLabel={translate('Oda menüsü')} onPress={()=>setMenuOpen(true)} /></View>}
      <ScrollView ref={scrollRef} style={{flex:1,minHeight:0}} contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {simple ? <>
          <View style={s.welcomeHeader}>
            <Text style={s.welcomeEyebrow}>{translate("Bekleme odası")}</Text>
            <IconBtn icon="ellipsis-horizontal" accessibilityLabel={translate("Oda menüsü")} onPress={()=>{setManagePlayers(false);setMenuOpen(true);}} />
          </View>
          <View style={{gap:10}}>
            <Title size={32}>{translate("Herkes burada mı?")}</Title>
            <Muted>{translate("Arkadaşların gelince başlayın.")}</Muted>
          </View>
          <View style={s.inviteCodeRow}>
              <Text style={s.inviteCode}>{translate('Oda kodu')}: {room.code}</Text>
              <Pressable accessibilityRole="button" onPress={share} style={s.inviteLink}>
                <Ionicons name="share-outline" size={19} color={colors.textSoft} />
                <Text style={s.inviteLinkText}>{translate("Davet et")}</Text>
              </Pressable>
          </View>
            <View style={s.playersHead}>
              <Text style={s.playerCountLabel}>{format("{0} oyuncu", players.length)}</Text>
              <Muted numberOfLines={1} style={s.hostNickname}>{translate("Kurucu:")} {players.find(player=>player.is_host)?.nickname}</Muted>
            </View>
            <View style={s.welcomePlayerGrid} testID="lobby-player-card">
              {players.map((player,index)=><View key={player.id} style={[s.welcomePlayer,index>=2&&s.welcomePlayerNextRow]}>
                <Avatar source={avatarFor(player.nickname,player.avatar_id)} size={34} ring={player.id===me.id?colors.violet:colors.borderLight} glow={false} />
                <View style={{flex:1,minWidth:0,gap:3}}>
                  <Text numberOfLines={1} style={s.welcomePlayerName}>{player.nickname}</Text>
                  {(player.id===me.id||player.is_host)&&<Text style={s.welcomePlayerRole}>{player.id===me.id?translate("Sen"):translate("Kurucu")}</Text>}
                </View>
              </View>)}
            </View>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:gamesExpanded}}
            onPress={()=>setGamesExpanded(value=>!value)} style={s.expandRow}>
            <View style={{flex:1,minWidth:0,gap:5}}>
              <Text style={s.expandLabel}>{translate("Oyun seçimi")} · {room.mode==='quick'?translate("Kısa maç"):room.mode==='standard'?translate("Standart"):room.mode==='long'?translate("Epik"):translate("Özel")}</Text>
              {room.mode==='custom'&&gamesLocked&&!editingGames&&<View style={s.gamesLockedStatus} accessibilityLiveRegion="polite"><Ionicons name="checkmark-circle" size={16} color={colors.violet}/><Text style={s.gamesLockedText}>{translate('Seçimler kilitlendi')}</Text></View>}
            </View>
            <Ionicons name={gamesExpanded?'chevron-up':'chevron-down'} size={18} color={colors.muted}/>
          </Pressable>
          {gamesExpanded&&gamesPanel}
          {room.mode==='custom'&&!gamesLocked&&!gamesExpanded&&<Btn title={translate("Oyun seçimini tamamla")} tone="ghost" size="md" onPress={()=>setGamesExpanded(true)}/>}
          <Pressable accessibilityRole="button" accessibilityState={{expanded:settingsExpanded}}
            onPress={()=>setSettingsExpanded(value=>!value)} style={s.expandRow}>
            <Text style={s.expandLabel}>{translate("Oda ayarları")}</Text>
            <Ionicons name={settingsExpanded?'chevron-up':'chevron-down'} size={18} color={colors.muted}/>
          </Pressable>
          {settingsExpanded&&settingsPanel}
          {personalQuestions}
        </> : <>
          {playersPanel}
          {gamesPanel}
          {codeCard}
          {settingsPanel}
          {personalQuestions}
          <Reveal delay={180} style={{ gap: 12 }}>
            {startAction}
            {exitActions}
          </Reveal>
        </>}
      </ScrollView>
      {simple&&<View style={s.welcomeStart}>
        <Muted style={{textAlign:'center'}}>{translate("Başlayınca takımın ve görevin gösterilecek.")}</Muted>
        {startAction}
      </View>}
      <Sheet visible={menuOpen || !!kickTarget || closeConfirm} onClose={()=>{
        if(busy||kickingId)return;
        setMenuOpen(false);
        setKickTarget(null);
        setCloseConfirm(false);
      }}>
        {kickTarget ? (
          <View style={{gap:12}}>
            <Title size={22}>{translate("Oyuncuyu Çıkar")}</Title>
            <Muted>{kickTarget.nickname}: {translate('adlı oyuncuyu odadan çıkarmak istediğinize emin misiniz?')}</Muted>
            <Btn title={translate("Odadan Çıkar")} icon="person-remove-outline" tone="danger"
              loading={!!kickingId} disabled={!!kickingId} onPress={executeKick} />
            <Btn title={translate("Vazgeç")} tone="ghost" disabled={!!kickingId} onPress={()=>setKickTarget(null)} />
          </View>
        ) : closeConfirm ? (
          <View style={{gap:12}}>
            <Title size={22}>{translate("Odayı kapat?")}</Title>
            <Muted>{translate("Odadaki herkes ana ekrana döner. Bu oda koduyla tekrar katılınamaz.")}</Muted>
            <Btn title={translate("Odayı Kapat")} tone="danger" disabled={busy} loading={busy}
              onPress={async()=>{
                if(busy)return;
                setBusy(true);
                try{await api.closeRoom(room.id);ctx.onLeave();}
                catch(error){show((error as Error).message,'error');}
                finally{setBusy(false);}
              }} />
            <Btn title={translate("Vazgeç")} tone="ghost" disabled={busy} onPress={()=>setCloseConfirm(false)} />
          </View>
        ) : (
          <>
            <Title size={23} style={{textAlign:'center',paddingBottom:8}}>{translate("Oda menüsü")}</Title>
            <View style={s.roomMenuGroup} testID="room-menu-options">
              {openSafety&&<RoomMenuRow label={translate('Güvenlik · Bildir / Engelle')} icon="shield-checkmark-outline" onPress={()=>{setMenuOpen(false);openSafety();}}/>}
              {me.is_host&&<RoomMenuRow label={translate('Oyuncuları yönet')} icon="people-outline" divider={!!openSafety} expanded={managePlayers} onPress={()=>setManagePlayers(value=>!value)}/>}
              <RoomMenuRow label={simple?translate('Detaylı görünüme geç'):translate('Normal görünüme geç')} icon="layers-outline" divider={!!openSafety||me.is_host} disabled={savingAppearance} onPress={()=>{setMenuOpen(false);void changeAppearance();}}/>
            </View>
            {managePlayers&&playersPanel}
            <View style={[s.roomMenuGroup,{marginTop:8}]} testID="lobby-exit-actions">
              {me.is_host&&<>
                <RoomMenuRow label={translate('Odayı Kapat')} icon="close-circle-outline" danger disabled={busy} onPress={()=>setCloseConfirm(true)}/>
                <Muted style={s.roomMenuHint}>{translate('Tek kişilik bekleme odaları 10 dakika sonra otomatik kapanır.')}</Muted>
              </>}
              <RoomMenuRow label={translate('Odadan Ayrıl')} icon="exit-outline" divider={me.is_host} onPress={leave}/>
            </View>
          </>
        )}
      </Sheet>
      {toast}
    </Screen>
  );
}

const s = StyleSheet.create({
  gamesLockedStatus:{flexDirection:'row',alignItems:'center',gap:6},
  gamesLockedText:{fontSize:12,lineHeight:18,color:colors.textSoft},
  roomMenuGroup:{borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33',paddingHorizontal:16,overflow:'hidden'},
  roomMenuRow:{minHeight:58,flexDirection:'row',alignItems:'center',gap:14,paddingVertical:15},
  roomMenuDivider:{borderTopWidth:1,borderTopColor:'#34364D'},
  roomMenuLabel:{flex:1,minWidth:0,fontSize:15,lineHeight:22,color:colors.text},
  roomMenuHint:{paddingLeft:37,paddingBottom:16,fontSize:12,lineHeight:18},
  gameSelectionHeading:{flexDirection:'row',alignItems:'center',gap:12,flexWrap:'wrap'},
  gameSelectionCount:{fontSize:12,fontVariant:['tabular-nums']},
  selectionActions:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',columnGap:10},
  selectionAction:{minHeight:44,justifyContent:'center',paddingHorizontal:2},
  selectionActionText:{fontSize:13,color:colors.textSoft},
  selectionActionDisabled:{opacity:0.4},
  selectionActionDivider:{width:1,height:15,backgroundColor:colors.borderLight},
  selectionList:{borderRadius:16,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33',overflow:'hidden'},
  selectionRow:{position:'relative',flexDirection:'row',alignItems:'center',gap:12,minHeight:54,paddingVertical:13,paddingLeft:18,paddingRight:12},
  selectionRowDivider:{borderTopWidth:1,borderTopColor:'#34364D'},
  selectionAccent:{position:'absolute',left:7,top:15,bottom:15,width:3,borderRadius:2,backgroundColor:colors.violet},
  selectionGameName:{flex:1,minWidth:0,fontSize:14,lineHeight:21,color:colors.text},
  scroll: { gap: 16, paddingBottom: 30, paddingTop: 6 },
  welcomeHeader: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},
  welcomeEyebrow: {color:colors.muted,fontSize:13},
  inviteCodeRow: {flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10,paddingBottom:8,borderBottomWidth:1,borderBottomColor:colors.border},
  inviteCode: {flex:1,minWidth:0,fontSize:13,lineHeight:20,color:colors.textSoft},
  inviteLink: {flexDirection:'row',alignItems:'center',gap:6,minHeight:44,paddingHorizontal:4},
  inviteLinkText: {color:colors.textSoft,fontSize:13,fontWeight:'600'},
  playerCountLabel: {color:colors.text,fontWeight:'700',flexShrink:0},
  hostNickname: {flex:1,minWidth:0,textAlign:'right',marginLeft:8},
  welcomePlayerGrid: {flexDirection:'row',flexWrap:'wrap',columnGap:12,paddingHorizontal:12,paddingVertical:4,borderRadius:18,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33'},
  welcomePlayer: {width:'48%',flexGrow:0,flexBasis:'47%',flexDirection:'row',alignItems:'center',gap:8,paddingVertical:12,minWidth:0},
  welcomePlayerNextRow: {borderTopWidth:1,borderTopColor:'#34364D'},
  welcomePlayerName: {fontSize:13,color:colors.text},
  welcomePlayerRole: {fontSize:11,color:colors.muted},
  expandRow: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,paddingVertical:14,paddingHorizontal:15,minHeight:52,borderRadius:14,backgroundColor:'#1B1E33',borderWidth:1,borderColor:'#2C2F46'},
  expandLabel: {color:colors.textSoft,fontSize:14,flex:1},
  welcomeStart: {gap:12,paddingTop:10,paddingBottom:8},
  lobbyExitActions: { gap: 12 },
  normalViewLink: { minHeight: 44, maxWidth: '48%', justifyContent: 'center' },
  simpleViewLink: { alignSelf: 'flex-end' },
  normalViewLinkPressed: { opacity: 0.65 },
  normalViewLabel: { color: colors.mint, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  compactPlayer: { width: '48%', paddingVertical: 8 },
  compactGrid: { gap: 0, rowGap: 7, justifyContent: 'space-between' },
  compactGame: { width: '100%', minHeight: 44 },
  compactGameActions: { flexDirection: 'column' },
  gameActions: { flexDirection: 'row', gap: 8 },
  gameGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 },
  gameStyleRow: { width: '48.5%', minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 9, borderWidth: 1, borderColor: colors.border, borderRadius: 13 },
  gameStyleSelected: { borderColor: colors.cyan, backgroundColor: alpha(colors.cyan, 0.08) },
  gameStyleDisabled: { opacity: 0.65 },
  gameStyleTitle: { color: colors.text, fontWeight: '700', fontSize: 12, flex: 1 },
  codeCard: {
    borderRadius: 28,
    borderWidth: 1,
    borderColor: alpha(colors.cyan, 0.35),
    padding: 22,
    alignItems: 'center',
    gap: 4,
    overflow: 'hidden',
    shadowColor: colors.cyan,
    shadowOpacity: 0.3,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  codeLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', letterSpacing: 2, marginTop: 10 },
  code: {
    color: colors.yellow,
    fontSize: 64,
    fontWeight: '900',
    letterSpacing: 10,
    marginVertical: 2,
    textShadowColor: alpha(colors.gold, 0.7),
    textShadowRadius: 18,
    paddingLeft: 10,
  },
  chipsRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  playersHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: alpha(colors.cyan, 0.1),
    borderWidth: 1,
    borderColor: alpha(colors.cyan, 0.38),
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    flexShrink: 0,
  },
  countText: { color: colors.cyan, fontSize: 22, fontWeight: '900' },
  countMax: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  player: {
    width: '31.5%',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 20,
    backgroundColor: colors.inset,
    borderWidth: 1,
    borderColor: colors.border,
  },
  playerMe: { borderColor: alpha(colors.cyan, 0.55), backgroundColor: alpha(colors.cyan, 0.08) },
  playerEmpty: { borderStyle: 'dashed', borderColor: colors.borderLight, backgroundColor: 'transparent', opacity: 0.8 },
  emptyAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderLight,
  },
  crown: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    shadowColor: colors.gold,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  pName: { color: colors.text, fontWeight: '700', fontSize: 12.5, maxWidth: '100%' },
  pRole: { color: colors.subtle, fontSize: 9, fontWeight: '700', letterSpacing: 1.2 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16 },
});
