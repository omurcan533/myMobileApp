import { getGameStyles } from '../lib/gameStyles';
import { translate, useLanguage, format } from '../lib/i18n';
import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Animated, Easing, Image, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Avatar, Btn, Eyebrow, Pulse, Reveal, RoomExitButton, Screen, Muted, Text, Title, useToast } from '../components/ui';
import { api } from '../lib/api';
import { avatarFor, teamMascot } from '../lib/art';
import { alpha, colors, teamColor, teamName } from '../lib/theme';
import { soundFx } from '../lib/soundEffects';
import { haptic } from '../lib/haptics';
import type { CaptainDuelRoll, CaptainDuelState, Ctx, Player, Side } from '../lib/types';

// Multi-stage sequential animation timeline constants
const PLAYER_START_MS = 800;
const PLAYER_INTERVAL_MS = 3200;
const STAGE_REVEAL_MS = 900;
const STAGE_SHAKE_MS = 650;
const STAGE_FLIGHT_MS = 950;

const DIE_PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function DieFace({ value, rolling = false, size = 88 }: { value: number; rolling?: boolean; size?: number }) {
  const [displayVal, setDisplayVal] = useState(value);

  useEffect(() => {
    if (!rolling) return;
    const interval = setInterval(() => {
      setDisplayVal(Math.floor(Math.random() * 6) + 1);
    }, 65);
    return () => clearInterval(interval);
  }, [rolling, value]);

  const faceValue = rolling ? displayVal : value;
  const pips = DIE_PIPS[faceValue] || [4];
  const dotSize = Math.max(5, Math.floor(size * 0.19));
  const radius = Math.max(8, Math.floor(size * 0.22));
  const borderWidth = Math.max(1.5, Math.floor(size * 0.03));
  const bevelWidth = Math.max(3.5, Math.floor(size * 0.07));

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: '#F1E9FF',
        borderWidth,
        borderColor: '#B893FF',
        borderBottomWidth: bevelWidth,
        borderBottomColor: '#7545CF',
        padding: Math.max(3, Math.floor(size * 0.08)),
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#A16BFF',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.66,
        shadowRadius: 6,
        elevation: 6,
      }}
    >
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((idx) => {
        const hasDot = pips.includes(idx);
        return (
          <View
            key={idx}
            style={{
              width: '33.33%',
              height: '33.33%',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {hasDot && (
              <View
                style={{
                  width: dotSize,
                  height: dotSize,
                  borderRadius: dotSize / 2,
                  backgroundColor: faceValue === 1 ? '#DC2626' : '#0F172A',
                  shadowColor: faceValue === 1 ? '#DC2626' : 'transparent',
                  shadowOpacity: 0.3,
                  shadowRadius: 2,
                }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

/**
 * 5 Aşamalı Profesyonel Oyun UI Animasyonu:
 * 1. The Reveal: 0.3'ten 1.14'e hızlı yaylı pop + beyaz neon ışıma
 * 2. The Decision / Shake: Karar anında 250ms yatay titreme / açısal salınım
 * 3. Curved Path (Arc Motion): Düz çizgi yerine dışa doğru kavis çizerek (parabolik yay) iniş
 * 4. Squash & Stretch: Hıza bağlı genişlikte daralma, boyda uzama ve ulaşılan yuvaya ölçeklenme
 * 5. The Impact: Hedefe çarptığında elastik yay etkisi + kutunun 1.06 genişlemesi ve neon patlaması
 */
function PlayerSpotlight({
  player,
  onImpact,
}: {
  player: Player;
  onImpact?: (side: Side) => void;
}) {
  const { width } = useWindowDimensions();
  const side = player.team_side as Side;
  const color = teamColor(side);
  const isTeamA = side === 'A';
  const targetX = (isTeamA ? -1 : 1) * Math.min(106, width * 0.25);
  const targetY = 135;

  // Animasyon Değerleri
  const [revealScale] = useState(() => new Animated.Value(0.4));
  const [revealOpacity] = useState(() => new Animated.Value(0));
  const [neonGlow] = useState(() => new Animated.Value(0));
  const [shakeVal] = useState(() => new Animated.Value(0));
  const [flightVal] = useState(() => new Animated.Value(0));
  const [impactBounce] = useState(() => new Animated.Value(1));

  const [phaseText, setPhaseText] = useState<'reveal' | 'shake' | 'flight'>('reveal');
  const hasImpacted = useRef(false);
  const notifyImpact = useEffectEvent((impactSide: Side) => onImpact?.(impactSide));

  useEffect(() => {
    // 1. AŞAMA: The Reveal (0 - 900ms)
    // 0.4 -> 1.04 dengeli yay + neon parıltı (ekran dışına taşmaz)
    haptic.light();
    Animated.parallel([
      Animated.timing(revealOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.sequence([
        Animated.timing(revealScale, {
          toValue: 1.04,
          duration: 250,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.spring(revealScale, { toValue: 1.0, friction: 6, tension: 100, useNativeDriver: true }),
      ]),
      Animated.sequence([
        Animated.timing(neonGlow, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.timing(neonGlow, { toValue: 0.1, duration: 320, useNativeDriver: true }),
      ]),
    ]).start();

    // 2. AŞAMA: The Decision / Shake (900 - 1550ms)
    const shakeTimer = setTimeout(() => {
      setPhaseText('shake');
      haptic.light();
      Animated.sequence([
        Animated.timing(shakeVal, { toValue: -1, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeVal, { toValue: 1, duration: 58, useNativeDriver: true }),
        Animated.timing(shakeVal, { toValue: -0.8, duration: 58, useNativeDriver: true }),
        Animated.timing(shakeVal, { toValue: 0.8, duration: 58, useNativeDriver: true }),
        Animated.timing(shakeVal, { toValue: -0.4, duration: 55, useNativeDriver: true }),
        Animated.timing(shakeVal, { toValue: 0, duration: 50, useNativeDriver: true }),
      ]).start();
    }, STAGE_REVEAL_MS);

    // 3. & 4. AŞAMA: Arc Motion (Kavisli Yol) + Squash & Stretch (1550 - 2500ms)
    let cancelled = false;
    const flightTimer = setTimeout(() => {
      setPhaseText('flight');
      Animated.timing(flightVal, {
        toValue: 1,
        duration: STAGE_FLIGHT_MS,
        easing: Easing.bezier(0.2, 0.0, 0.15, 1.0),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (cancelled || !finished) return;
        // 5. AŞAMA: The Impact (2500ms - Çarpma anı)
        if (!hasImpacted.current) {
          hasImpacted.current = true;
          notifyImpact(side);

          Animated.sequence([
            Animated.timing(impactBounce, { toValue: 0.86, duration: 75, useNativeDriver: true }),
            Animated.spring(impactBounce, { toValue: 1, friction: 3.2, tension: 100, useNativeDriver: true }),
          ]).start();
        }
      });
    }, STAGE_REVEAL_MS + STAGE_SHAKE_MS);

    return () => {
      cancelled = true;
      clearTimeout(shakeTimer);
      clearTimeout(flightTimer);
      flightVal.stopAnimation();
    };
  }, [side, revealScale, revealOpacity, neonGlow, shakeVal, flightVal, impactBounce]);

  // Kavisli Yol (Arc Motion / Bezier Curve):
  // X: Düz gitmek yerine dışa doğru geniş kavis çizer (Team A için sola, Team B için sağa savrulur)
  const arcTranslateX = flightVal.interpolate({
    inputRange: [0, 0.28, 0.68, 1.0],
    outputRange: [0, targetX * 0.45, targetX * 1.32, targetX],
  });

  // Y: Başlangıçta havada asılı kalır gibi az iner, sonra hızla yerçekimiyle aşağı dalar
  const arcTranslateY = flightVal.interpolate({
    inputRange: [0, 0.28, 0.68, 1.0],
    outputRange: [0, 18, 92, targetY],
  });

  // Yatay Karar Titremesi (Stage 2)
  const shakeTranslateX = shakeVal.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [-8, 0, 8],
  });

  const shakeRotate = shakeVal.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-3.5deg', '0deg', '3.5deg'],
  });

  // Uçuş Sırasında Yörüngeye Göre Eğilme (Stage 4)
  const flightTilt = flightVal.interpolate({
    inputRange: [0, 0.28, 0.68, 1.0],
    outputRange: ['0deg', isTeamA ? '-6deg' : '6deg', isTeamA ? '-11deg' : '11deg', '0deg'],
  });

  // Birleşik X ve Rotasyon
  const combinedX = Animated.add(arcTranslateX, shakeTranslateX);

  // Squash & Stretch: Uçuş sırasında genişlik basılır (0.84), boy uzar (1.12), inişte hedefe oturur (0.52)
  const scaleX = Animated.multiply(
    revealScale,
    Animated.multiply(
      impactBounce,
      flightVal.interpolate({
        inputRange: [0, 0.28, 0.68, 0.95, 1.0],
        outputRange: [1.0, 0.92, 0.84, 0.58, 0.52],
      })
    )
  );

  const scaleY = Animated.multiply(
    revealScale,
    Animated.multiply(
      impactBounce,
      flightVal.interpolate({
        inputRange: [0, 0.28, 0.68, 0.95, 1.0],
        outputRange: [1.0, 1.08, 1.14, 0.52, 0.52],
      })
    )
  );

  // Kart hedefe oturduğunda saydamlaşıp takım listesine entegre olur
  const cardOpacity = Animated.multiply(
    revealOpacity,
    flightVal.interpolate({
      inputRange: [0, 0.88, 1.0],
      outputRange: [1.0, 1.0, 0.1],
    })
  );

  return (
    <Animated.View
      style={[
        s.spotlightReveal,
        {
          opacity: cardOpacity,
          transform: [
            { translateX: combinedX },
            { translateY: arcTranslateY },
            { rotate: phaseText === 'shake' ? shakeRotate : flightTilt },
            { scaleX },
            { scaleY },
          ],
        },
      ]}
    >
      <View
        style={[
          s.spotlightCard,
          {
            borderColor: phaseText === 'reveal' ? '#FFFFFF' : alpha(color, 0.85),
            shadowColor: phaseText === 'reveal' ? '#FFFFFF' : color,
            shadowOpacity: 0.6,
            shadowRadius: 16,
          },
        ]}
      >
        <LinearGradient
          colors={[alpha(color, 0.35), 'rgba(5,10,20,0.96)']}
          style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
        />

        {/* 1. Aşama Beyaz Neon Patlama Işıması */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: 20,
              borderWidth: 2,
              borderColor: '#FFFFFF',
              backgroundColor: '#FFFFFF',
              opacity: neonGlow.interpolate({
                inputRange: [0, 0.4, 1],
                outputRange: [0, 0.35, 0],
              }),
              shadowColor: '#FFFFFF',
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: 0.85,
              shadowRadius: 14,
            },
          ]}
        />

        <Avatar source={avatarFor(player.nickname, player.avatar_id)} size={70} ring={color} glow />

        <View style={s.spotlightInfo}>
          <Text style={[s.assignment, { color }]}>
            {phaseText === 'shake'
              ? translate("HESAPLANIYOR… ⚡")
              : phaseText === 'flight'
              ? format("TAKIM {0}'YE GİDİYOR!", side)
              : translate("YENİ OYUNCU")}
          </Text>
          <Text numberOfLines={1} display style={s.spotlightName}>
            {player.nickname}
          </Text>
          <Text style={[s.assignment, { color }]}>
            {phaseText === 'shake'
              ? translate("SİSTEM TARAF SEÇİYOR…")
              : format("TAKIM {0}'YE KATILIYOR", side)}
          </Text>
        </View>

        <Ionicons
          name={isTeamA ? 'arrow-back-circle' : 'arrow-forward-circle'}
          size={28}
          color={color}
        />
      </View>
    </Animated.View>
  );
}

function PlayerRowItem({ player, color, rolls }: { player: Player; color: string; rolls?: CaptainDuelRoll[] }) {
  const [scale] = useState(() => new Animated.Value(0.72));
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 3.8, tension: 90, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }),
    ]).start();
  }, [opacity, scale]);

  return (
    <Animated.View style={[s.playerRow, { transform: [{ scale }], opacity }]}>
      <Avatar
        source={avatarFor(player.nickname, player.avatar_id)}
        size={30}
        ring={player.is_captain ? colors.gold : alpha(color, 0.75)}
      />
      <View style={{ flex: 1, paddingVertical: 6, gap: 3 }}>
        <Text numberOfLines={1} style={[s.playerName, { flex: 0 }]}>{player.nickname}</Text>
        {rolls && <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '800' }}>
           {translate("Zar:")} {rolls.length ? rolls.map((roll) => roll.total).join(' → ') : translate("Atılmadı")}
        </Text>}
      </View>
      {player.is_captain && <Ionicons name="star" size={13} color={colors.gold} />}
    </Animated.View>
  );
}

function TeamColumn({
  side,
  players,
  visibleAt,
  impactScale,
  impactGlow,
  rolls,
}: {
  side: Side;
  players: Player[];
  visibleAt?: (player: Player) => boolean;
  impactScale?: Animated.Value;
  impactGlow?: Animated.Value;
  rolls?: CaptainDuelRoll[];
}) {
  const color = teamColor(side);

  return (
    <Animated.View
      style={[
        s.teamPanel,
        {
          borderColor: alpha(color, 0.45),
          transform: [{ scale: impactScale ?? 1 }],
        },
      ]}
    >
      <LinearGradient
        colors={[alpha(color, 0.3), alpha(color, 0.12), 'rgba(5,10,20,0.94)']}
        style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
      />

      {/* 5. Aşama: Çarpma anında yanan Neon Işıma Parıltısı */}
      {impactGlow && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: 20,
              borderWidth: 2.5,
              borderColor: color,
              backgroundColor: color,
              opacity: impactGlow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.32] }),
              shadowColor: color,
              shadowOffset: { width: 0, height: 0 },
              shadowOpacity: 0.95,
              shadowRadius: 22,
            },
          ]}
        />
      )}

      <View style={s.teamHeading}>
        <Image source={teamMascot(side)} style={s.mascot} />
        <View>
          <View style={[s.teamBadge, { backgroundColor: alpha(color, 0.2), borderColor: '#9B67F5' }]}>
            <View style={[s.teamDot, { backgroundColor: color }]} />
            <Text display style={s.teamTitle}>{translate("TAKIM")} {side}</Text>
          </View>
          <Text style={s.teamSubtitle}>{players.length}  {translate("oyuncu")}</Text>
        </View>
      </View>

      <ScrollView style={s.rosterScroll} contentContainerStyle={s.roster} showsVerticalScrollIndicator={false}>
        {players.map((player) => {
          const isVisible = !visibleAt || visibleAt(player);
          if (!isVisible) return null;
          return <PlayerRowItem key={player.id} player={player} color={color} rolls={rolls?.filter((roll) => roll.player_id === player.id)} />;
        })}
      </ScrollView>
    </Animated.View>
  );
}

function CaptainCard({ player, side, winningRoll }: { player: Player; side: Side; winningRoll?: CaptainDuelRoll | null }) {
  const color = teamColor(side);
  return (
    <View style={[s.captainCard, { borderColor: alpha(color, 0.55) }]}>
      <LinearGradient colors={[alpha(color, 0.34), 'rgba(5,10,20,0.94)']} style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
      <Avatar source={avatarFor(player.nickname, player.avatar_id)} size={46} ring={colors.gold} glow />
      <View style={s.captainInfo}>
        <Text style={[s.captainTeam, { color }]}>{translate("TAKIM")} {side}  {translate("KAPTANI")}</Text>
        <Text numberOfLines={1} style={s.captainName}>{player.nickname}</Text>
        {winningRoll && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
            <Text style={{ fontSize: 11 }}>🎲</Text>
            <Text style={{ color: colors.gold, fontSize: 11, fontWeight: '800' }}>
              {winningRoll.total}
            </Text>
          </View>
        )}
      </View>
      <MaterialCommunityIcons name="crown" size={26} color={colors.gold} />
    </View>
  );
}

function GiantDiceDuelArena({
  duel,
  players,
  me,
  onRoll,
  onContinue,
  busy,
}: {
  duel: CaptainDuelState;
  players: Player[];
  me: Player;
  onRoll: () => Promise<void>;
  onContinue: () => void;
  busy: boolean;
}) {
  const isDuelDone = duel.active_side === 'done';
  const turnPlayer = players.find((p) => p.id === duel.turn_player_id);
  const isMyTurn = !isDuelDone && duel.turn_player_id === me.id;
  const isHost = me.is_host;
  const isTiebreaker = duel.round > 1;
  const lastTiebreak = useRef(duel.round);
  useEffect(() => {
    if (duel.round > lastTiebreak.current) soundFx.tiebreak();
    lastTiebreak.current = duel.round;
  }, [duel.round]);

  const currentRoundRolls = (duel.rolls || []).filter((r) => r.round === duel.round);
  const maxRollInRound = currentRoundRolls.length > 0 ? Math.max(...currentRoundRolls.map((r) => r.total)) : 0;

  const [rollRequested, setIsRolling] = useState(false);
  const [settledRollKey, setSettledRollKey] = useState<string | null>(null);
  const [shakeAnim] = useState(() => new Animated.Value(0));
  const [scaleAnim] = useState(() => new Animated.Value(1));

  const currentKey = duel.current_roll ? `${duel.current_roll.player_id}-${duel.current_roll.rolled_at}` : null;
  const isRolling = rollRequested || currentKey !== settledRollKey;

  useEffect(() => {
    if (currentKey) {
      soundFx.diceRoll();
      haptic.light();

      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -1, duration: 180, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: -1, duration: 180, useNativeDriver: true }),
        Animated.timing(shakeAnim, { toValue: 0, duration: 180, useNativeDriver: true }),
      ]).start();

      const timer = setTimeout(() => {
        setIsRolling(false);
        setSettledRollKey(currentKey);
        haptic.heavy();
        soundFx.diceStop();
        scaleAnim.setValue(1.15);
        Animated.spring(scaleAnim, { toValue: 1, friction: 4, tension: 70, useNativeDriver: true }).start();
      }, 1400);

      return () => clearTimeout(timer);
    }
  }, [currentKey, scaleAnim, shakeAnim]);

  const lastRoll = duel.current_roll;
  const lastRoller = lastRoll ? players.find((p) => p.id === lastRoll.player_id) : null;
  const animatingServerRoll = currentKey !== settledRollKey;
  const featuredPlayer = animatingServerRoll ? lastRoller ?? turnPlayer : turnPlayer;
  const activeDisplaySide = featuredPlayer?.team_side ?? (isDuelDone ? 'B' : duel.active_side);
  const featuredId = featuredPlayer?.id;
  const roundScores = new Map(currentRoundRolls.map(roll => [roll.player_id, roll.total]));
  const contenders = players.filter(player =>
    player.team_side === activeDisplaySide &&
    (!isTiebreaker || duel.tied_player_ids.includes(player.id) || roundScores.has(player.id) || player.id === featuredId),
  );
  const { width } = useWindowDimensions();
  const diceSize = Math.min(96, Math.max(60, Math.floor((width - 120) / 2.4)));

  const shakeInterpolate = shakeAnim.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-14deg', '0deg', '14deg'],
  });

  const handleRollPress = async () => {
    if (busy || isRolling) return;
    setIsRolling(true);
    soundFx.diceRoll();
    haptic.light();

    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -1, duration: 180, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -1, duration: 180, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start();

    try {
      await onRoll();
    } catch {
      setIsRolling(false);
    }
  };

  return (
    <View style={s.arenaCard} testID="neon-captain-arena">
      <LinearGradient colors={['#160B36', '#26134C', '#100922']} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[s.arenaBeam, s.arenaBeamLeft]} />
        <View style={[s.arenaBeam, s.arenaBeamRight]} />
      </View>

      <View style={s.arenaHeader}>
        <Text display style={s.arenaTitle}>
          {format("TAKIM {0} KAPTANLIK DÜELLOSU", activeDisplaySide)}
        </Text>
        <View style={s.roundBadge}>
          <Text style={s.roundBadgeText}>{format("{0}. TUR", duel.round)}</Text>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={contenders.length > 2}
        contentContainerStyle={s.contenders} accessibilityLabel={translate("Bu Turun Zarları:")}>
        {contenders.map(player => {
          const active = player.id === featuredId && (!isDuelDone || isRolling);
          const score = roundScores.get(player.id);
          const leading = score !== undefined && score === maxRollInRound;
          const accent = active ? '#CA83FF' : '#68D8F7';
          return <View key={player.id} style={[s.contender, {borderColor: accent}, active && s.contenderActive]}>
            <LinearGradient colors={active ? ['#512480', '#211141'] : ['#172C56', '#131634']}
              style={[StyleSheet.absoluteFill, {borderRadius: 16}]} />
            <Avatar source={avatarFor(player.nickname, player.avatar_id)} size={54} ring={accent} glow={active} />
            <Text numberOfLines={2} style={s.contenderName}>{player.nickname}</Text>
            <View style={s.contenderScore}>
              <Text display style={s.contenderNumber}>{score ?? '–'}</Text>
              {leading && <Ionicons name="star" size={13} color={colors.gold} />}
            </View>
          </View>;
        })}
      </ScrollView>

      <View style={[s.turnBanner, isMyTurn && s.turnBannerMine]}>
        <Ionicons name={isDuelDone && !isRolling ? 'trophy' : isMyTurn ? 'sparkles' : 'time-outline'}
          size={19} color={isDuelDone ? colors.gold : '#D9AAFF'} />
        <Text style={s.turnLabel} accessibilityLiveRegion="polite">
          {isRolling ? translate("Zarlar Dönüyor…")
            : isDuelDone ? translate("👑 KAPTANLAR BELLİ OLDU")
            : isMyTurn ? translate("👉 SENİN SIRAN!")
            : format("SIRA: {0}", turnPlayer?.nickname ?? translate("Oyuncu"))}
        </Text>
      </View>

      {/* GIANT DICE TABLE (Ekranın Büyük Kısmı) */}
      <View style={s.diceTable}>
        <LinearGradient colors={['#1C103433', '#381A66', '#160C2C']} style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={s.arenaFloor} />
        <Animated.View
          style={[
            s.diceRow,
            {
              transform: [{ rotate: shakeInterpolate }, { scale: scaleAnim }],
            },
          ]}
        >
          <DieFace value={lastRoll?.d1 ?? 6} rolling={isRolling} size={diceSize} />
          <View style={{ width: 14 }} />
          <DieFace value={lastRoll?.d2 ?? 6} rolling={isRolling} size={diceSize} />
        </Animated.View>

        {/* Big Score Bubble */}
        <View style={s.scoreRow}>
          {isRolling ? (
            <View style={s.rollingBadge}>
              <Ionicons name="refresh-circle" size={18} color={colors.cyan} />
              <Text style={s.rollingText}>{translate("Zarlar Dönüyor…")}</Text>
            </View>
          ) : lastRoll ? (
            <View style={s.totalBadge}>
              <Text style={s.lastRollerName} numberOfLines={1}>{lastRoller?.nickname ?? translate("Oyuncu")}</Text>
              <Text style={s.totalNumber} numberOfLines={1}>
                {`${lastRoll.d1}\u00a0+\u00a0${lastRoll.d2}\u00a0=\u00a0${lastRoll.total}`}
              </Text>
              {lastRoll.total === maxRollInRound && (
                <Ionicons name="star" size={16} color={colors.gold} style={{ marginLeft: 4 }} />
              )}
            </View>
          ) : (
            <View style={s.waitingBadge}>
              <Text style={s.waitingBadgeText}>{translate("Zar atmak için butona basın!")}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Action Button: "ZARLARI AT 🎲🎲" */}
      <View style={s.actionRow}>
        {isDuelDone ? (!isRolling && (
          <>
            <Text display style={s.resultsTitle}>{translate("Zar sonuçları")}</Text>
            {duel.rolls.map(roll => {
              const player = players.find(candidate => candidate.id === roll.player_id);
              const captain = Object.values(duel.captains ?? {}).includes(roll.player_id);
              return <View key={`${roll.player_id}:${roll.round}:${roll.rolled_at}`} style={s.resultRoll}>
                {player && <Avatar source={avatarFor(player.nickname, player.avatar_id)} size={32}
                  ring={captain ? colors.gold : teamColor(player.team_side)} />}
                <View style={s.resultPlayer}>
                  <Text numberOfLines={1} style={s.lastRollerName}>{player?.nickname ?? translate("Oyuncu")}</Text>
                  <Text style={s.resultRound}>
                    {player?.team_side ? `${teamName(player.team_side)} · ` : ''}{format("{0}. TUR", roll.round)}
                  </Text>
                </View>
                <Text style={s.totalNumber} numberOfLines={1}>
                  {`${roll.d1}\u00a0+\u00a0${roll.d2}\u00a0=\u00a0${roll.total}`}
                </Text>
              </View>;
            })}
            <Btn title={translate("İlerle")} icon="arrow-forward" tone="violet" size="lg" onPress={onContinue} />
          </>
        )) : isMyTurn ? (
          <Pulse amount={1.03}>
            <Btn
              title={translate("ZARLARI AT 🎲🎲")}
              tone="violet"
              size="lg"
              loading={busy || isRolling}
              onPress={handleRollPress}
              style={s.rollBtn}
            />
          </Pulse>
        ) : isHost ? (
          <View style={{ gap: 6 }}>
            <View style={s.spectatorRow}>
              <Ionicons name="eye" size={16} color={colors.cyan} />
              <Text style={s.spectatorText}>
                {turnPlayer?.nickname}  {translate("zarlarını atıyor… Canlı izleniyor")} </Text>
            </View>
            <Btn
              title={format("{0} Yerine At (Kurucu)", turnPlayer?.nickname ?? translate("Oyuncu"))}
              tone="ghost"
              size="md"
              loading={busy || isRolling}
              onPress={handleRollPress}
            />
          </View>
        ) : (
          <View style={s.spectatorRow}>
            <Ionicons name="eye" size={18} color={colors.cyan} />
            <Text style={s.spectatorText}>
              {turnPlayer?.nickname}  {translate("zarlarını atıyor… Canlı izleniyor")} </Text>
          </View>
        )}
      </View>

      {/* Tie notice */}
      {isTiebreaker && !isDuelDone && (
        <View style={s.tieNotice}>
          <Ionicons name="flash" size={14} color={colors.gold} />
          <Text style={s.tieNoticeText}>
             {translate("Önceki tur berabere bitti! En yüksek atanlar arasında tekrar zar atılıyor.")} </Text>
        </View>
      )}
    </View>
  );
}

export function TeamRevealScreen({ ctx }: { ctx: Ctx }) {
  return <TeamReveal key={ctx.data.room.phase_started_at ?? ctx.data.room.id} ctx={ctx} />;
}

function TeamReveal({ ctx }: { ctx: Ctx }) {
  useLanguage();
  const phaseStartedAt = ctx.data.room.phase_started_at;
  const [startedAt] = useState(Date.now);
  const [clock, setClock] = useState(Date.now);
  const elapsed = Math.max(0, clock - startedAt);
  const { height } = useWindowDimensions();
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();

  // 5. Aşama: Hedef takım kutusu için Elastik Çarpma & Neon Parlama animasyonları
  const [impactA] = useState(() => new Animated.Value(1));
  const [glowA] = useState(() => new Animated.Value(0));
  const [impactB] = useState(() => new Animated.Value(1));
  const [glowB] = useState(() => new Animated.Value(0));

  const handleImpact = (side: Side) => {
    haptic.heavy();
    soundFx.teamLanding();
    const impactVal = side === 'A' ? impactA : impactB;
    const glowVal = side === 'A' ? glowA : glowB;

    impactVal.setValue(1);
    glowVal.setValue(1);

    Animated.parallel([
      Animated.sequence([
        Animated.timing(impactVal, { toValue: 1.06, duration: 75, useNativeDriver: true }),
        Animated.spring(impactVal, { toValue: 1, friction: 3.5, tension: 90, useNativeDriver: true }),
      ]),
      Animated.timing(glowVal, { toValue: 0, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  };

  useEffect(() => {
    const endAt=startedAt+Math.max(10000,PLAYER_START_MS+ctx.data.players.length*PLAYER_INTERVAL_MS+STAGE_REVEAL_MS+STAGE_SHAKE_MS+STAGE_FLIGHT_MS);
    if(Date.now()>=endAt)return;
    const timer = setInterval(() => setClock(Date.now()), 80);
    const stop=setTimeout(()=>{setClock(Date.now());clearInterval(timer);},Math.max(0,endAt-Date.now()));
    return () => {clearInterval(timer);clearTimeout(stop);};
  }, [startedAt,ctx.data.players.length]);

  const players = [...ctx.data.players].sort((a, b) => a.joined_at.localeCompare(b.joined_at) || a.id.localeCompare(b.id));
  const playersBySide = {
    A: players.filter((player) => player.team_side === 'A'),
    B: players.filter((player) => player.team_side === 'B'),
  };

  const captainDuel = ctx.data.room.captain_duel;
  const hasInteractiveDuel = !!captainDuel;
  const hasAnyRoll = (captainDuel?.rolls?.length ?? 0) > 0;
  const totalPlacementDuration = PLAYER_START_MS + players.length * PLAYER_INTERVAL_MS;
  const isPlacingTeams = elapsed < totalPlacementDuration && !hasAnyRoll;

  const activeIndex = Math.floor((elapsed - PLAYER_START_MS) / PLAYER_INTERVAL_MS);
  const activePlayer = isPlacingTeams && activeIndex >= 0 && activeIndex < players.length
    ? players[activeIndex]
    : null;

  // Her oyuncu için hızlanma sesi yalnızca bir kez çalar.
  // Takım animasyonu ilerlerken veri yenilemeleri sesi yeniden tetiklemez.
  const lastLaunchKey = useRef<string | null>(null);
  useEffect(() => {
    if (!activePlayer) return;
    const key = `${phaseStartedAt}:${activePlayer.id}`;
    if (lastLaunchKey.current === key) return;
    lastLaunchKey.current = key;
    soundFx.teamLaunch();
  }, [activePlayer, phaseStartedAt]);

  // Kurucu "Zar Düellosuna Başla" butonuna bastı mı?
  const isDuelStarted = captainDuel?.started === true || hasAnyRoll;

  const [summaryRollKey, setSummaryRollKey] = useState<string | null>(null);
  const completedRollKey = captainDuel?.active_side === 'done' && hasAnyRoll
    ? captainDuel.current_roll?.rolled_at ?? captainDuel.rolls.at(-1)?.rolled_at ?? null
    : null;
  const showCaptainsSummary = completedRollKey !== null && summaryRollKey === completedRollKey;

  const isDuelActive = hasInteractiveDuel && isDuelStarted && !showCaptainsSummary;
  const captainsFinished = hasInteractiveDuel ? captainDuel.active_side === 'done' : elapsed >= 10000;

  // Oyuncunun takım kutusuna çarptığı tam an
  const visibleAt = (player: Player) => {
    const idx = players.findIndex((p) => p.id === player.id);
    return elapsed >= PLAYER_START_MS + idx * PLAYER_INTERVAL_MS + (STAGE_REVEAL_MS + STAGE_SHAKE_MS + STAGE_FLIGHT_MS);
  };

  const captains = (['A', 'B'] as const)
    .map((side) => playersBySide[side].find((player) => player.is_captain))
    .filter((player): player is Player => !!player);

  const handleRollDice = async () => {
    if (busy) return;
    setBusy(true);
    try {
      haptic.medium();
      soundFx.click();
      await api.rollCaptainDice(ctx.data.room.id);
    } catch (error) {
      show((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStartDuel = async () => {
    if (!ctx.me.is_host || busy) return;
    setBusy(true);
    try {
      haptic.medium();
      soundFx.click();
      await api.startCaptainDuel(ctx.data.room.id);
    } catch (error) {
      show((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const [anagramCount, setAnagramCount] = useState<3 | 5 | 7>(5);
  const [riddleCount, setRiddleCount] = useState<3 | 5 | 7>(5);
  const selectedGames = ctx.data.room.selected_games;
  const hasAnagram = selectedGames?.includes('anagram') ?? ctx.data.room.mode !== 'custom';
  const briefingGames = getGameStyles().filter(game => selectedGames?.includes(game.id));
  const hasRiddle = selectedGames?.includes('riddle') ?? ctx.data.room.mode !== 'custom';

  const startGame = async () => {
    if (!ctx.me.is_host || !captainsFinished || busy) return;
    setBusy(true);
    try {
      if (hasRiddle || hasAnagram) {
        await api.startGameWithPuzzleCounts(ctx.data.room.id, anagramCount, riddleCount);
      } else {
        await api.startGame(ctx.data.room.id);
      }
    } catch (error) {
      show((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const shuffleTeams = async () => {
    if (!ctx.me.is_host || busy) return;
    setBusy(true);
    try {
      await api.shuffleTeams(ctx.data.room.id);
    } catch (error) {
      show((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!isPlacingTeams && captainsFinished && (!hasInteractiveDuel || !hasAnyRoll || showCaptainsSummary)) {
    const myTeam = players.filter(player => player.team_side === ctx.me.team_side);
    const captain = myTeam.find(player => player.is_captain);
    const teammates = myTeam.filter(player => player.id !== ctx.me.id);
    const color = teamColor(ctx.me.team_side);
    return (
      <Screen>
        <View style={s.roleHeader}>
          <Muted>{translate("Takımın belli oldu")}</Muted>
          <RoomExitButton onExit={ctx.exitRoom} />
        </View>
        <ScrollView style={{flex:1,minHeight:0}} contentContainerStyle={s.roleContent}>
          <Avatar source={avatarFor(ctx.me.nickname,ctx.me.avatar_id)} size={112} ring={color} glow={false} />
          <Text style={[s.roleTeam,{color}]}>{teamName(ctx.me.team_side)}</Text>
          <Title size={32} style={{textAlign:'center'}}>
            {ctx.me.is_captain ? translate("Sen kaptansın.") : translate("Bu takım senin.")}
          </Title>
          <Muted style={s.roleCopy}>
            {teammates.length ? format("Takım arkadaşların: {0}",teammates.map(player=>player.nickname).join(', ')) : translate("Takımının tek oyuncususun.")}
          </Muted>
          {!ctx.me.is_captain && captain && <Text style={s.roleCaptain}>{format("Kaptanın {0}.",captain.nickname)}</Text>}
          <View style={[s.roleTask,{borderColor:alpha(color,0.35)}]}>
            <Ionicons name={ctx.me.is_captain?'ribbon-outline':'bulb-outline'} size={22} color={color} />
            <View style={{flex:1,gap:8}}>
              {(hasRiddle || hasAnagram) && <Text style={s.roleTaskText}>{translate("Her oyuncu cevabını doğrudan gönderir. İlk doğru cevap takımına puan ve parça kazandırır.")}</Text>}
              {briefingGames.filter(game => game.id !== 'riddle' && game.id !== 'anagram').map(game => (
                <View key={game.id} style={{gap:3}}>
                  <Text style={s.roleTaskText}>{game.name}</Text>
                  <Muted>{game.description}</Muted>
                </View>
              ))}
              {ctx.me.is_architect && <Text style={s.roleTaskText}>{translate("Mimar da sensin. Kazandığınız parçaları yaratığınıza sen yerleştireceksin.")}</Text>}
            </View>
          </View>
          {ctx.me.is_host && [
            {enabled: hasAnagram, label: "Harf Bulmacası", count: anagramCount, setCount: setAnagramCount},
            {enabled: hasRiddle, label: "Bilmece", count: riddleCount, setCount: setRiddleCount},
          ].filter(option => option.enabled).map(option => (
            <View key={option.label} style={{alignSelf:'stretch', gap:8}}>
              <Text>{translate(option.label)}</Text>
              <View style={{flexDirection:'row', flexWrap:'wrap', gap:8}}>
                {([3, 5, 7] as const).map(count => <Btn key={count} size="sm"
                  title={format("{0} soru", count)} tone={option.count === count ? 'violet' : 'ghost'}
                  onPress={() => option.setCount(count)} />)}
              </View>
            </View>
          ))}
          <Muted style={s.roleCopy}>{translate("Kazandığınız her tur, yaratığınız için yeni bir parça getirir.")}</Muted>
        </ScrollView>
        <View style={s.roleFooter}>
          {ctx.me.is_host ? <Btn title={translate("Görevimi anladım · Başlat")} tone="success" loading={busy} disabled={busy} onPress={startGame} />
            : <Muted style={s.roleCopy}>{translate("Kurucu ilk oyunu başlatınca hazırlık ekranını göreceksin.")}</Muted>}
        </View>
        {toast}
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView style={{flex:1,minHeight:0}} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {/* Header Row */}
        <View style={s.headerRow}>
          <View style={s.heading}>
            {(!isDuelActive || isPlacingTeams) && <Eyebrow color={colors.mint}>{isPlacingTeams ? translate("Takım dağılımı") : translate("Kaptan seçimi")}</Eyebrow>}
            <Text display style={[s.title,{fontSize:28}]}>
              {isPlacingTeams ? translate("Takımın belirleniyor") : isDuelActive ? translate("Kaptan seçimi") : translate("Sırayla zar atın")}
            </Text>
            <Text style={s.subtitle}>{isPlacingTeams ? translate("Birazdan takımını ve görevini göreceksin.") : translate("En yüksek zarı atan takım kaptanı olur.")}</Text>
          </View>
          <RoomExitButton onExit={ctx.exitRoom} />
        </View>

        {/* 1. AŞAMA: TAKIM DAĞILIMI (Animasyon Aşaması) */}
        {isPlacingTeams ? (
          <View style={{ gap: 10 }}>
            <View style={s.spotlight}>
              {activePlayer ? (
                <PlayerSpotlight
                  key={activePlayer.id}
                  player={activePlayer}
                  onImpact={handleImpact}
                />
              ) : (
                <View style={s.waitingSpotlight}>
                  <Ionicons name="people" size={22} color={colors.cyan} />
                  <Text style={s.waitingText}>{translate("Takımlar belirleniyor…")}</Text>
                </View>
              )}
            </View>

            <View style={[s.teams, { height: Math.max(160, Math.min(250, height - 460)) }]}>
              <TeamColumn
                side="A"
                players={playersBySide.A}
                visibleAt={visibleAt}
                impactScale={impactA}
                impactGlow={glowA}
              />
              <TeamColumn
                side="B"
                players={playersBySide.B}
                visibleAt={visibleAt}
                impactScale={impactB}
                impactGlow={glowB}
              />
            </View>
          </View>
        ) : !isDuelStarted ? (
          /* 1.5. AŞAMA: TAKIMLAR OLUŞTURULDU - ZAR DÜELLOSU ÖNCESİ KADRO İNCELEME */
          <View style={{ gap: 10 }}>
            <View style={s.spotlight}>
              <View style={s.readySpotlight}>
                <LinearGradient
                  colors={[alpha(colors.cyan, 0.16), 'rgba(5, 10, 20, 0.94)']}
                  style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
                />
                <Ionicons name="shield-checkmark" size={28} color={colors.cyan} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text display style={s.readyTitle}>{translate("Takımlar Belirlendi! ⚔️")}</Text>
                  <Text style={s.readySubtitle}>
                    {ctx.me.is_host
                      ? translate("Kaptanlık zar düellosunu başlatmak için aşağıdaki butona tıklayın")
                      : translate("Kurucunun kaptanlık zar düellosunu başlatması bekleniyor…")}
                  </Text>
                </View>
              </View>
            </View>

            <View style={[s.teams, { height: Math.max(160, Math.min(260, height - 440)) }]}>
              <TeamColumn side="A" players={playersBySide.A} />
              <TeamColumn side="B" players={playersBySide.B} />
            </View>
          </View>
        ) : isDuelActive && captainDuel ? (
          /* 2. AŞAMA: BÜYÜK ZAR DÜELLOSU (Takımlar oturduktan ve kurucu başlattıktan sonra) */
          <Reveal key="giant-arena" style={{ width: '100%' }}>
            <GiantDiceDuelArena
              duel={captainDuel}
              players={players}
              me={ctx.me}
              onRoll={handleRollDice}
              onContinue={() => setSummaryRollKey(completedRollKey)}
              busy={busy}
            />
          </Reveal>
        ) : (
          /* 3. AŞAMA: KAPTANLAR BELLİ OLDU (Oyun başlatmaya hazır) */
          <View style={{ gap: 10 }}>
            <View style={[s.teams, { height: Math.max(160, Math.min(260, height - 440)) }]}>
              <TeamColumn side="A" players={playersBySide.A} rolls={captainDuel?.rolls} />
              <TeamColumn side="B" players={playersBySide.B} rolls={captainDuel?.rolls} />
            </View>

            <View style={s.captainsSection}>
              <Reveal>
                <Pulse amount={1.025}>
                  <View style={s.captainsReveal}>
                    <View style={s.captainsTitleRow}>
                      <Ionicons name="ribbon" size={20} color={colors.gold} />
                      <Text display style={s.captainsTitle}>{translate("SEÇİLEN KAPTANLARINIZ")}</Text>
                      <Ionicons name="ribbon" size={20} color={colors.gold} />
                    </View>
                    <View style={s.captainGrid}>
                      {captains.map((player) => {
                        const side = player.team_side as Side;
                        const lastRoll = captainDuel?.rolls
                          ?.filter((r) => r.player_id === player.id)
                          ?.slice(-1)[0];
                        return (
                          <CaptainCard
                            key={player.id}
                            player={player}
                            side={side}
                            winningRoll={lastRoll}
                          />
                        );
                      })}
                    </View>
                  </View>
                </Pulse>
              </Reveal>
            </View>
          </View>
        )}

        {/* Alt Aksiyon / Bilgilendirme Bölümü */}
        <View style={s.actionSection}>
          {isPlacingTeams ? (
            <View style={s.hostWaiting}>
              <Ionicons name="sparkles" size={18} color={colors.gold} />
              <Text style={s.hostWaitingText}>
                 {translate("Takım yerleşimi yapılıyor… Sırayla takımlar oluşturuluyor")} </Text>
            </View>
          ) : !isDuelStarted ? (
            ctx.me.is_host ? (
              <View style={s.hostActions}>
                <Btn
                  title={translate("Takımları Yeniden Karıştır")}
                  icon="shuffle"
                  tone="ghost"
                  size="md"
                  loading={busy}
                  onPress={shuffleTeams}
                />
                <Btn
                  title={translate("Kaptanlık Zar Düellosuna Başla")}
                  icon="dice"
                  tone="success"
                  size="lg"
                  loading={busy}
                  onPress={handleStartDuel}
                />
              </View>
            ) : (
              <View style={s.hostWaiting}>
                <Ionicons name="hourglass" size={18} color={colors.cyan} />
                <Text style={s.hostWaitingText}>
                   {translate("Takımlar oluşturuldu! Kurucunun zar düellosunu başlatması bekleniyor…")} </Text>
              </View>
            )
          ) : isDuelActive || !captainsFinished ? null : ctx.me.is_host ? (
            <View style={s.hostActions}>
              <Btn
                title={translate("Takımları Karıştır")}
                icon="shuffle"
                tone="ghost"
                size="md"
                loading={busy}
                onPress={shuffleTeams}
              />
              <Btn
                title={translate("Oyuna Başla")}
                icon="rocket"
                tone="success"
                loading={busy}
                onPress={startGame}
              />
            </View>
          ) : (
            <View style={s.hostWaiting}>
              <Ionicons name="hourglass" size={18} color={colors.cyan} />
              <Text style={s.hostWaitingText}>{translate("Kurucunun oyunu başlatması bekleniyor…")}</Text>
            </View>
          )}
        </View>
      </ScrollView>
      {toast}
    </Screen>
  );
}

const s = StyleSheet.create({
  roleHeader: {flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12,paddingBottom:12},
  roleContent: {flexGrow:1,alignItems:'center',justifyContent:'center',gap:18,paddingHorizontal:6,paddingVertical:24},
  roleTeam: {fontSize:14,fontWeight:'700'},
  roleCopy: {textAlign:'center',lineHeight:23},
  roleCaptain: {color:colors.textSoft,fontSize:15},
  roleTask: {flexDirection:'row',alignItems:'flex-start',gap:12,padding:16,borderWidth:1,borderRadius:18,backgroundColor:colors.surface,width:'100%'},
  roleTaskText: {color:colors.textSoft,fontSize:14,lineHeight:22},
  roleFooter: {paddingTop:12,paddingBottom:10},

  content: { flexGrow: 1, justifyContent: 'flex-start', gap: 10, paddingBottom: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heading: { flex: 1, alignItems: 'center', gap: 2, paddingTop: 2 },
  title: { color: colors.text, fontSize: 23, fontWeight: '900', textAlign: 'center' },
  subtitle: { color: colors.muted, fontSize: 11.5, textAlign: 'center' },

  spotlight: { minHeight: 122, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 },
  spotlightReveal: { width: '100%', maxWidth: 350, alignSelf: 'center' },
  spotlightCard: { minHeight: 108, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 20, borderWidth: 1.8, backgroundColor: colors.glassStrong, overflow: 'hidden' },
  spotlightInfo: { flex: 1, gap: 3 },
  spotlightName: { color: colors.text, fontSize: 23, fontWeight: '900' },
  assignment: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  waitingSpotlight: { width: '100%', maxWidth: 350, alignSelf: 'center', height: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.glass },
  waitingText: { color: colors.textSoft, fontSize: 13, fontWeight: '700' },
  readySpotlight: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: alpha(colors.cyan, 0.45),
    backgroundColor: colors.glassStrong,
    overflow: 'hidden',
    width: '100%',
    maxWidth: 350,
    alignSelf: 'center',
  },
  readyTitle: { color: colors.cyan, fontSize: 17, fontWeight: '900' },
  readySubtitle: { color: colors.textSoft, fontSize: 11.5, fontWeight: '600', lineHeight: 16 },

  /* Giant Arena Styles */
  arenaCard: {
    borderRadius: 24, borderWidth: 1, borderColor: '#8F4EE4', backgroundColor: '#160B36',
    padding: 14, gap: 14, overflow: 'hidden',
  },
  arenaBeam: {
    position: 'absolute', width: '72%', height: 42, top: 72, borderRadius: 28,
    borderWidth: 2, borderColor: '#C377FF55', backgroundColor: '#853AFB26',
  },
  arenaBeamLeft: {left: '-36%', transform: [{rotate: '31deg'}]},
  arenaBeamRight: {right: '-36%', transform: [{rotate: '-31deg'}]},
  arenaHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10},
  arenaTitle: {flex: 1, color: '#E7C6FF', fontSize: 13, fontWeight: '900'},
  roundBadge: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20,
    backgroundColor: '#42216C', borderWidth: 1, borderColor: '#9557DA',
  },
  roundBadgeText: {color: '#F5E7FF', fontSize: 11, fontWeight: '900'},
  contenders: {flexGrow: 1, gap: 10, paddingVertical: 5, paddingHorizontal: 4},
  contender: {
    flex: 1, minWidth: 110, alignItems: 'center', justifyContent: 'space-between', gap: 6,
    padding: 9, borderRadius: 16, borderWidth: 1, backgroundColor: '#20133A',
  },
  contenderActive: {
    borderWidth: 2, shadowColor: '#C076FF', shadowOpacity: 0.75,
    shadowRadius: 9, shadowOffset: {width: 0, height: 0}, elevation: 4,
  },
  contenderName: {color: colors.text, fontSize: 13, fontWeight: '800', textAlign: 'center'},
  contenderScore: {
    flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 44, justifyContent: 'center',
    borderRadius: 18, paddingHorizontal: 8, backgroundColor: '#100B30',
  },
  contenderNumber: {color: '#F5E7FF', fontSize: 19, fontWeight: '900'},
  turnBanner: {
    alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 24, borderWidth: 1,
    borderColor: '#8F4EE4', backgroundColor: '#291249', maxWidth: '100%',
  },
  turnBannerMine: {borderColor: '#E0A2FF', backgroundColor: '#4B1E80'},
  turnLabel: {flexShrink: 1, color: '#F4E4FF', fontSize: 13, fontWeight: '900', textAlign: 'center'},
  diceTable: {
    alignItems: 'center', justifyContent: 'center', paddingTop: 21, paddingBottom: 12,
    borderRadius: 19, overflow: 'hidden', gap: 14,
  },
  arenaFloor: {
    position: 'absolute', top: 63, height: 55, width: '90%', borderRadius: 120,
    borderWidth: 3, borderColor: '#C468FF', backgroundColor: '#7731D04A',
    shadowColor: '#C468FF', shadowRadius: 13, shadowOpacity: 0.8, shadowOffset: {width: 0, height: 0},
  },
  diceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rollingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(167, 123, 255, 0.16)',
  },
  rollingText: { color: colors.cyan, fontSize: 13, fontWeight: '800' },
  totalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#261040',
    borderWidth: 1,
    borderColor: '#9651D4',
    maxWidth: '96%', gap: 7,
  },
  lastRollerName: { color: colors.textSoft, flexShrink: 1, fontSize: 13, fontWeight: '700' },
  totalNumber: { color: colors.gold, flexShrink: 0, fontSize: 16, fontWeight: '900' },
  waitingBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  waitingBadgeText: { color: colors.muted, fontSize: 11, fontWeight: '700' },

  actionRow: { gap: 8 },
  resultsTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  resultRoll: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12,
    padding: 8, backgroundColor: '#251441',
  },
  resultPlayer: { flex: 1, minWidth: 0 },
  resultRound: { color: colors.textSoft, fontSize: 11 },
  rollBtn: {
    height: 56, borderWidth: 1, borderColor: '#D792FF',
  },
  spectatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 6,
  },
  spectatorText: { color: colors.textSoft, fontSize: 12, fontWeight: '700', textAlign: 'center' },

  tieNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  tieNoticeText: { color: colors.gold, fontSize: 11, fontWeight: '800', textAlign: 'center' },

  /* Team Panels */
  teams: { flexDirection: 'row', alignItems: 'stretch', gap: 8, minHeight: 0 },
  teamPanel: { flex: 1, overflow: 'hidden', padding: 10, gap: 8, borderWidth: 1, borderRadius: 20, backgroundColor: colors.glassStrong },
  teamHeading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  mascot: { width: 36, height: 36, borderRadius: 18 },
  teamBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderRadius: 10 },
  teamDot: { width: 7, height: 7, borderRadius: 4 },
  teamTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  teamSubtitle: { color: colors.textSoft, fontSize: 11, fontWeight: '700', marginTop: 2 },
  rosterScroll: { flex: 1, minHeight: 0 },
  roster: { gap: 6, paddingBottom: 2 },
  playerRow: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 7, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(5,10,20,0.82)' },
  playerName: { color: colors.text, flex: 1, fontSize: 13, fontWeight: '800' },

  /* Captains Section */
  captainsSection: { minHeight: 76, justifyContent: 'center' },
  captainsReveal: { gap: 8 },
  captainsTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  captainsTitle: { color: colors.gold, fontSize: 16, fontWeight: '900' },
  captainGrid: { flexDirection: 'row', gap: 8 },
  captainCard: { flex: 1, minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, backgroundColor: colors.glassStrong, overflow: 'hidden' },
  captainInfo: { flex: 1, gap: 2 },
  captainTeam: { color: colors.textSoft, fontSize: 10, fontWeight: '800' },
  captainName: { color: colors.text, fontSize: 14, fontWeight: '900' },

  actionSection: { flexGrow: 1, minHeight: 46, justifyContent: 'flex-end' },
  hostActions: { gap: 7 },
  hostWaiting: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  hostWaitingText: { color: colors.muted, fontSize: 11, fontWeight: '700', textAlign: 'center' },
});

