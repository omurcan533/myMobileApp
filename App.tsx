import 'react-native-url-polyfill/auto';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold } from '@expo-google-fonts/sora';
import { Outfit_600SemiBold, Outfit_700Bold, Outfit_800ExtraBold, Outfit_900Black } from '@expo-google-fonts/outfit';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ScreenGuide } from './components/ScreenGuide';
import { Btn, Float, Muted, Screen, Text, Title } from './components/ui';
import { AvatarSelect } from './components/AvatarSelect';
import { PartyBreak } from './components/PartyBreak';
import { art, AVATAR_OPTIONS, AvatarId } from './lib/art';
import { useGameDriver } from './hooks/useGameDriver';
import { useRoom } from './hooks/useRoom';
import { ensureAnonymousSession, supabase } from './lib/supabase';
import { api } from './lib/api';
import {CommunityGate} from './components/CommunityGate';
import {PauseOverlay} from './components/PauseOverlay';
import {RoomSafety} from './components/RoomSafety';
import { ACCOUNT_DELETED_KEY, type DeletionResult } from './lib/accountDeletion';
import { soundFx } from './lib/soundEffects';
import { syncServerTime } from './lib/serverTime';
import { alpha, colors } from './lib/theme';
import type { Ctx, Piece } from './lib/types';
import { initializeLanguage, useLanguage, translate } from './lib/i18n';
import { BuildingScreen } from './screens/Building';
import { HomeScreen } from './screens/Home';
import { LobbyScreen } from './screens/Lobby';
import { MinigameScreen } from './screens/Minigame';
import { QuestionScreen } from './screens/Question';
import { ResultsScreen } from './screens/Results';
import { VotingScreen } from './screens/Voting';
import { TeamRevealScreen } from './screens/TeamReveal';
import { GameErrorBoundary } from './components/GameErrorBoundary';

const ROOM_KEY = 'roomId';

/** Yükleme / bağlanma ekranı: süzülen maskot + parlayan halka. */
function Loading({ text }: { text: string }) {
  return (
    <Screen>
      <View style={s.center}>
        <Float amount={10}>
          <View style={s.mascotRing}>
            <Image source={art.brand} style={s.mascot} resizeMode="cover" />
          </View>
        </Float>
        <ActivityIndicator color={colors.cyan} size="small" style={{ marginTop: 22 }} />
        <Text style={s.load}>{text}</Text>
      </View>
    </Screen>
  );
}

function RoomView({ roomId, userId, catalog, onLeave, onEnter }: { roomId: string; userId: string; catalog: Record<string, Piece>; onLeave: () => void; onEnter: (id: string) => void }) {
  const { data, gone } = useRoom(roomId);
  const me = data?.players.find((p) => p.user_id === userId);
  useGameDriver(data, me?.id);
  const playerId = me?.id;
  useEffect(() => {
    if (playerId) void api.enableBuildingBriefing(roomId).catch(console.warn);
  }, [roomId, playerId]);
  const hasBots = data?.players.some(player => player.is_bot) ?? false;
  const phase = data?.room.phase;
  useEffect(()=>{
    if (!me?.is_host || !hasBots) return;
    if (phase !== 'team_reveal' && phase !== 'minigame') return;
    let running=false;
    const advance=async()=>{if(running)return;running=true;try{await api.advanceTestBots(roomId);await api.botSurvivorStep(roomId);}catch(e){console.warn('Test bot action:',e);}finally{running=false;}};
    advance();const timer=setInterval(advance,1800);return()=>clearInterval(timer);
  },[roomId, me?.is_host, phase, hasBots]);
  const exitRoom = useCallback(async () => {
    await api.leaveRoom(roomId);
    onLeave();
  }, [roomId, onLeave]);

  useEffect(() => {
    if (gone) { onLeave(); return; }
    if (data && !me) {
      onLeave();
      Alert.alert(translate('Odadan Çıkarıldın'), translate('Oda kurucusu seni odadan çıkardı.'));
    }
  }, [gone, data, me, onLeave]);

  if (!data || !me) {
    return <Loading text={translate("Odaya bağlanılıyor…")} />;
  }
  const ctx: Ctx = { data, me, catalog, onLeave, exitRoom };

  const activeRound=data.rounds.find(r=>r.status==='open');
  const lastGame=data.minigames[data.minigames.length-1];
  const activePlay=(data.room.phase==='question'&&!!activeRound?.opens_at)||(data.room.phase==='minigame'&&lastGame?.status==='live'&&!!lastGame.starts_at);
  const withBreak=(screen:React.ReactNode)=><View style={{flex:1}}>
    <View style={{flex:1}}>{screen}</View>
    {!activePlay&&data.room.phase!=='lobby'&&data.room.phase!=='results'&&data.room.phase!=='building'&&
      <View style={{paddingHorizontal:14,paddingTop:8,paddingBottom:6}}>
        <PartyBreak compact autoOffer={false} roomId={data.room.id} players={data.players} myId={me.id}
          isHost={me.is_host} canStart={data.minigames.some(game=>game.status==='done')&&
            (data.room.phase==='minigame'&&lastGame?.status==='done')}/>
      </View>}
  </View>;
  const safe=(screen:React.ReactNode)=><RoomSafety ctx={ctx}><View style={{flex:1}}><ScreenGuide key={data.room.phase} screen={data.room.phase} eligible={!activePlay && !data.room.paused && data.room.phase !== 'building'} deferChildren={data.room.phase === 'team_reveal'}>{screen}</ScreenGuide>{data.room.paused && <PauseOverlay ctx={ctx}/>}</View></RoomSafety>;
  switch (data.room.phase) {
    case 'lobby': return safe(<LobbyScreen ctx={ctx} />);
    case 'team_reveal':
      return safe(data.players.every((player) => player.team_side !== null)
        ? <TeamRevealScreen ctx={ctx} />
        : <Loading text={translate("Takımlar belirleniyor…")} />);
    case 'question': return safe(withBreak(<QuestionScreen ctx={ctx} />));
    case 'minigame': return safe(withBreak(<MinigameScreen ctx={ctx} />));
    case 'building': return safe(withBreak(<BuildingScreen ctx={ctx} />));
    case 'voting': return safe(withBreak(<VotingScreen ctx={ctx} />));
    case 'results': return safe(<ResultsScreen ctx={ctx} onEnter={onEnter} />);
  }
}

export default function App() {
  useLanguage();
  const [fontsLoaded] = useFonts({
    Sora_400Regular, Sora_500Medium, Sora_600SemiBold, Sora_700Bold,
    Outfit_600SemiBold, Outfit_700Bold, Outfit_800ExtraBold, Outfit_900Black,
  });
  const [userId, setUserId] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<Record<string, Piece>>({});
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [avatarId, setAvatarId] = useState<AvatarId>('fox');
  const [avatarChosen, setAvatarChosen] = useState(false);
  const [accountState, setAccountState] = useState<'active' | 'deleted' | 'signedOut'>('active');
  const [cleanupFailed, setCleanupFailed] = useState(false);
  const bootGeneration = useRef(0);

  const boot = useCallback(async () => {
    const generation = ++bootGeneration.current;
    if (await AsyncStorage.getItem(ACCOUNT_DELETED_KEY) === 'true') {
      if (generation === bootGeneration.current) setAccountState('deleted');
      return;
    }
    const [user] = await Promise.all([ensureAnonymousSession(), syncServerTime(), initializeLanguage()]);
    const [pieces, saved, soundEnabled, savedAvatar] = await Promise.all([
      supabase.from('pieces').select('*'), AsyncStorage.getItem(ROOM_KEY),
      AsyncStorage.getItem('soundEnabled'), AsyncStorage.getItem('avatarId'),
    ]);
    if (generation !== bootGeneration.current) return;
    setCatalog(Object.fromEntries(((pieces.data ?? []) as Piece[]).map((piece) => [piece.id, piece])));
    soundFx.setEnabled(soundEnabled === null || soundEnabled === 'true');
    if (AVATAR_OPTIONS.some(avatar => avatar.id === savedAvatar)) {
      setAvatarId(savedAvatar as AvatarId);
      setAvatarChosen(true);
    }
    setUserId(user.id);
    if (saved) setRoomId(saved);
    setReady(true);
  }, []);

  const accountDeleted = useCallback((result: DeletionResult) => {
    bootGeneration.current++;
    setCleanupFailed(result.localCleanupFailed); setAccountState('deleted');
    setRoomId(null); setUserId(null); setReady(false); setAvatarChosen(false);
  }, []);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        bootGeneration.current++;
        setRoomId(null); setUserId(null); setReady(false); setAvatarChosen(false);
        setAccountState(current => current === 'deleted' ? current : 'signedOut');
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => { void boot().catch(e => setError((e as Error).message)); }, [boot]);

  // Mobil web (Safari/Chrome) için rubberband, klavye kayması ve beyaz boşluk koruması
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const styleId = 'app-mobile-web-fix';
      if (!document.getElementById(styleId)) {
        const style = document.createElement('style');
        style.id = styleId;
        style.textContent = `
          html, body {
            background-color: #0C1522 !important;
            height: 100% !important;
            min-height: 100% !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow-x: hidden !important;
            overscroll-behavior-y: none !important;
            -webkit-text-size-adjust: 100% !important;
          }
          #root {
            background-color: #0C1522 !important;
            height: 100% !important;
            height: 100dvh !important;
            min-height: 100% !important;
            min-height: 100dvh !important;
            width: 100% !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
          }
          #root, #root * {
            user-select: none !important;
            -webkit-user-select: none !important;
            -webkit-touch-callout: none !important;
          }
          input, textarea, select {
            outline: none !important;
            box-shadow: none !important;
            -webkit-tap-highlight-color: transparent !important;
          }
          input:focus, textarea:focus, select:focus {
            outline: none !important;
            box-shadow: none !important;
          }
        `;
        document.head.appendChild(style);
      }
      const preventSelection = (event: Event) => {
        const root = document.getElementById('root');
        const target = event.target;
        if (target instanceof Node && root?.contains(target)) event.preventDefault();
      };
      const selectionEvents = ['selectstart', 'contextmenu', 'copy', 'cut'] as const;
      selectionEvents.forEach(type => document.addEventListener(type, preventSelection, true));
      return () => selectionEvents.forEach(type => document.removeEventListener(type, preventSelection, true));
    }
  }, []);

  const enter = useCallback((id: string) => {
    AsyncStorage.setItem(ROOM_KEY, id);
    api.setPlayerAvatar(id, avatarId).catch((e) => console.warn('Avatar kaydedilemedi:', e));
    setRoomId(id);
  }, [avatarId]);
  const leave = useCallback(() => { AsyncStorage.removeItem(ROOM_KEY); setRoomId(null); }, []);

  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }

  return (
    <SafeAreaProvider style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="light" />
      {accountState !== 'active' ? (
        <Screen>
          <View style={s.center}>
            <Title>{accountState === 'deleted' ? translate('Hesabın silindi') : translate('Oturumun kapandı')}</Title>
            <Muted style={{ textAlign: 'center' }}>{accountState === 'deleted' ? translate('Yeni bir oyuna başlamak istersen yeni bir anonim hesap oluşturabilirsin.') : translate('Devam etmek için yeni bir anonim oturum başlat.')}</Muted>
            {cleanupFailed && <Muted>{translate('Sunucudaki hesabın silindi, ancak cihaz verileri tamamen temizlenemedi. Destek adresinden yardım alabilirsin.')}</Muted>}
            <Btn title={translate('Yeni anonim hesapla başla')} icon="refresh" onPress={() => {
              void AsyncStorage.removeItem(ACCOUNT_DELETED_KEY).then(() => { setAccountState('active'); setCleanupFailed(false); setError(null); setAvatarId('fox'); return boot(); }).catch(e => { setAccountState('active'); setError((e as Error).message); });
            }} />
          </View>
        </Screen>
      ) : error ? (
        <Screen>
          <View style={s.center}>
            <View style={s.errorIcon}><Ionicons name="cloud-offline" size={40} color={colors.red} /></View>
            <Title>{translate("Bağlanamadık")}</Title>
            <Muted style={{ textAlign: 'center', maxWidth: 300 }}>{error}</Muted>
            <Btn title={translate("Tekrar dene")} icon="refresh" onPress={() => { setError(null); void boot().catch(e => setError((e as Error).message)); }} style={{ marginTop: 18, alignSelf: 'stretch' }} />
          </View>
        </Screen>
      ) : !ready || !userId ? (
        <Loading text={translate("Arena hazırlanıyor…")} />
      ) : <CommunityGate key={userId} onAccountDeleted={accountDeleted}>{roomId ? (
        <GameErrorBoundary key={roomId}><RoomView roomId={roomId} userId={userId} catalog={catalog} onLeave={leave} onEnter={enter} /></GameErrorBoundary>
      ) : !avatarChosen ? (
        <AvatarSelect selected={avatarId} onSelect={(id) => { setAvatarId(id); AsyncStorage.setItem('avatarId', id); }} onContinue={() => setAvatarChosen(true)} />
      ) : (
        <HomeScreen onEnter={enter} avatarId={avatarId} onAccountDeleted={accountDeleted} onAvatarChange={(id) => { setAvatarId(id); AsyncStorage.setItem('avatarId', id).catch(console.warn); }} />
      )}</CommunityGate>}
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  load: { color: colors.muted, fontWeight: '600', fontSize: 13, letterSpacing: 0.4, marginTop: 6 },
  mascotRing: {
    width: 150,
    height: 150,
    borderRadius: 75,
    overflow: 'hidden',
    borderWidth: 4,
    borderColor: colors.cyan,
    shadowColor: colors.cyan,
    shadowOpacity: 0.8,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 0 },
    elevation: 14,
  },
  mascot: { width: '100%', height: '100%' },
  errorIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: alpha(colors.red, 0.12),
    borderWidth: 1,
    borderColor: alpha(colors.red, 0.4),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
});
