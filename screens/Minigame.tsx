import { GamePreparation } from '../components/GamePreparation';
import { RoundOutcome } from '../components/RoundOutcome';
import { PongRoundOutcome } from '../components/PongRoundOutcome';
import { CountdownOverlay } from '../components/CountdownOverlay';
import { getLanguage, translate, useLanguage, format } from '../lib/i18n';
import React, { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { PongDuel } from '../components/PongDuel';
import { TugOfWar } from '../components/TugOfWar';
import { SurvivorMemoryGame } from '../components/SurvivorMemoryGame';
import { LineConnectGame } from '../components/LineConnectGame';
import { SongCompleteGame } from '../components/SongCompleteGame';
import { FriendMemoryQuiz } from '../components/FriendMemoryQuiz';
import { PongRematch,PongRematchHandle,PongShortcutState } from '../components/PongRematch';
import {NextShortcut,useNextShortcut} from '../components/NextShortcut';
import {PlayHeader,PlayArea,usePlaySize} from '../components/PlayHeader';
import { Scoreboard } from '../components/Scoreboard';
import {
  Avatar, Btn, Card, Chip, Sheet, Eyebrow, IconName, Muted, ProgressBar, Pulse, Screen, SectionLabel, Tap, Title, Text, useToast,
} from '../components/ui';
import { useNow } from '../hooks/useNow';
import { serverNow } from '../lib/serverTime';
import { minigameVariant } from '../lib/minigameVariant';
import { memoryFrame } from '../lib/memoryTimeline';
import { mathGuessSeconds } from '../lib/mathGuessTiming';
import { api, GameError } from '../lib/api';
import { avatarFor } from '../lib/art';
import { latestMinigame, secondsLeft } from '../lib/selectors';
import { alpha, colors, gradients, teamColor, teamName } from '../lib/theme';
import { soundFx } from '../lib/soundEffects';
import { haptic } from '../lib/haptics';
import type {PongTiming} from '../lib/pongConnection';
import type { Ctx, MinigameEntry, Player, Side } from '../lib/types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function MinigameScreen({ ctx }: { ctx: Ctx }) {
  return <MinigameRound key={latestMinigame(ctx.data.minigames)?.id ?? 'waiting'} ctx={ctx}/>;
}

function MinigameRound({ ctx }: { ctx: Ctx }) {
  useLanguage();
  const { data, me } = ctx;
  const originalMg = latestMinigame(data.minigames);
  const [pongShortcut,setPongShortcut]=useState<PongShortcutState|null>(null);
  const pongRematchRef=useRef<PongRematchHandle>(null);
  const {anchorRef,viewportRef,measure,show:showShortcut}=useNextShortcut(me.is_host&&originalMg?.status==='done'&&(originalMg.kind!=='pong'||(pongShortcut?.id===originalMg.id&&pongShortcut.available&&!originalMg.rematch_approved_at)),originalMg?.id);
  const advancing=useRef<string|null>(null);
  const now = useNow(originalMg?.kind === 'pong' || originalMg?.kind === 'survivor_memory' ? 1000 : 100);
  const mg = originalMg;
  const [showDetails,setShowDetails]=useState(false);
  const [friendQuizOpen,setFriendQuizOpen]=useState(false);
  const [pongHolding, setPongHolding] = useState(false);
  const [pongClockOffset,setPongClockOffset]=useState<number|null>(null);
  const pongNow=useNow(1000,pongClockOffset);
  const [pongTiming,setPongTiming]=useState<PongTiming|null>(null);
  const [pongStartRequested,setPongStartRequested]=useState(false);
  const [lineDrawing, setLineDrawing] = useState(false);
  const pongWebStyle = Platform.OS === 'web' && originalMg?.kind === 'pong'
    ? ({ userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } as any)
    : undefined;
  const scrollRef = useRef<ScrollView>(null);
  // Do not programmatically scroll during Pong: score and goal changes must
  // never shift the user's viewport while they are controlling a paddle.
  const [busy, setBusy] = useState(false);
  const [tugDuration,setTugDuration]=useState<30|60|90|120>(60);
  const [mathSelection,setMathSelection]=useState<{id:string;count:1|3|5}|null>(null);
  const { toast, show } = useToast();
  const resultSoundId = useRef<string | null>(null);
  useEffect(() => {
    if (!mg || mg.status === 'live' || !mg.resolved_at || resultSoundId.current === mg.id) return;
    resultSoundId.current = mg.id;
    if (!mg.winner_side) soundFx.timeUp();
    else if (mg.winner_side === me.team_side) soundFx.victory();
    else soundFx.defeat();
  }, [mg, me.team_side]);


  if (!mg) {
    return (
      <Screen>
        <Scoreboard ctx={ctx} />
        <View style={s.center}>
          <View style={s.bigIcon}><Ionicons name="happy" size={40} color={colors.magenta} /></View>
          <Title size={26}>{translate("Devre Arası!")}</Title>
          <Muted>{translate("Mini oyun hazırlanıyor…")}</Muted>
        </View>
      </Screen>
    );
  }

  const entries = data.entries.filter((e) => e.minigame_id === mg.id);
  const mine = entries.find((e) => e.player_id === me.id);
  const live = mg.status === 'live';
  const isPreparing = live && !mg.starts_at && !pongStartRequested;
  const mathCount=mathSelection?.id===mg.id?mathSelection.count:(mg.math_state?.count??1);
  const mathIndex=mg.math_state?.index??1;
  const goAt = mg.starts_at ? Date.parse(mg.starts_at) : 0;
  const go = !isPreparing && (mg.starts_at ? now >= goAt : false);
  const total = data.players.length;
  const pongDeadline=mg.kind==='pong'&&pongTiming?.matchId===mg.id?pongTiming.endsAt:null;
  const phaseEndsAt=pongDeadline??data.room.phase_ends_at;
  const timerNow = data.room.paused && data.room.paused_at
    ? Date.parse(data.room.paused_at) : mg.kind==='pong'&&pongClockOffset!==null?pongNow:now;
  const timerStart = mg.kind==='pong'&&pongTiming?.matchId===mg.id ? pongTiming.startsAt : mg.starts_at;
  const left = secondsLeft(phaseEndsAt, timerNow, timerStart);
  const continueAt = mg.resolved_at ? Date.parse(mg.resolved_at) + 6000 : 0;
  const continueReady = !live && !!mg.resolved_at && now >= continueAt;
  const continueWait = Math.max(0, Math.ceil((continueAt - now) / 1000));

  const variant = minigameVariant(mg.kind, mg.id);

  const tap = async (target?: string, guess?: number) => {
    if (mine || busy || data.room.paused) return;
    setBusy(true);
    try {
      for (let i = 0; i < 8; i++) {
        try {
          await api.minigameEntry(mg.id, target, guess);
          soundFx.correct();
          haptic.success();
          return;
        } catch (e) {
          if (!(e instanceof GameError) || e.code !== 'too_early') throw e;
          await sleep(120);
        }
      }
    } catch (e) {
      show((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const togglePause = async () => {
    if (!me.is_captain || busy) return;
    setBusy(true);
    try {
      await api.togglePause(data.room.id);
    } catch (error) {
      show((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const continueGame = async () => {
    if (!me.is_host || !continueReady || busy || data.room.paused || advancing.current===mg.id) return;
    advancing.current=mg.id;
    setBusy(true);
    try {
      if(mg.kind==='tug_of_war')await api.minigameTugContinue(mg.id);
      const result=await api.advanceHost(data.room.id);
      if(!result.advanced)advancing.current=null;
    } catch (error) {
      advancing.current=null;
      show((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const startMinigame = async () => {
    if (!me.is_host || data.room.paused || busy) return;
    setBusy(true);
    try {
      if(mg.kind==='tug_of_war')await api.minigameTugDuration(mg.id,tugDuration);
      if(mg.kind==='math_guess'&&mathIndex===1){
        if(!mathCount)throw new Error(translate("Önce 1, 3 veya 5 soru seç."));
        await api.configureMathQuestions(mg.id,mathCount);
      }
      if(mg.kind==='pong'&&process.env.EXPO_PUBLIC_PONG_SERVER_URL?.trim()){
        await api.requestPongStart(data.room.id);
        setPongStartRequested(true);
      }
      else await api.confirmBriefing(data.room.id);
    } catch (error) {
      show((error as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const reflexMs = mine?.reaction_ms;

  const mode: { icon: IconName; label: string; color: string } =
    mg.kind === 'tug_of_war' ? { icon: 'fitness', label: translate("Halat Çekme"), color: colors.mint }
    : mg.kind === 'survivor_memory' ? { icon: 'grid', label: translate("Survivor Hafıza Parkuru"), color: colors.mint }
    : mg.kind === 'song_complete' ? { icon: 'musical-notes', label: translate("Şarkı Tamamlama"), color: colors.magenta }
    : mg.kind === 'line_connect' ? { icon: 'git-merge', label: translate("Çizgi Birleştirme"), color: colors.mint }
    : mg.kind === 'pong' ? { icon: 'game-controller', label: translate("Pong Düellosu"), color: colors.cyan }
    : mg.kind === 'social_guess' ? { icon: 'people', label: translate("Grup içi itiraf"), color: colors.violet }
    : mg.kind === 'math_guess' ? { icon: 'calculator', label: translate("Hızlı Matematik & Tahmin"), color: colors.cyan }
    : variant === 'memory' ? { icon: 'bulb', label: translate("Hızlı eşleştirme"), color: colors.cyan }
    : variant === 'balance' ? { icon: 'options', label: translate("Hassas denge"), color: colors.mint }
    : { icon: 'flash', label: translate("Refleks basma"), color: colors.yellow };
  const briefingInstructions =
    mg.kind === 'tug_of_war' ? translate("İki takımın tüm oyuncuları halatı aynı anda çeker. İbre yeşil alandayken basarak kuvvet kazan; dışarıda basarsan takımın kuvvet kaybeder. Kurucu süreyi seçer ve oyunu başlatır. Kazanan takım +2 puan ve bonus parça kazanır.")
    : mg.kind === 'survivor_memory' ? translate("7 sırada yeşil fayansı ezberle. Başlangıçta 9 saniye tüm renkler gösterilir, sonra kapanır. Her takımın yalnızca kaptanı seçim yapar. Beyaz fayans ek deneme hakkı verir. İlk bitiren takım +2 puan ve parça kazanır.")
    : mg.kind === 'song_complete' ? translate("Sanatçıya ve eksik şarkı adına bakarak tam şarkı adını yaz. Doğru cevabı bulana kadar tekrar deneyebilirsin. İlk doğru yanıt takımına +2 puan ve bonus parça kazandırır. Süre 65 saniye.")
    : mg.kind === 'line_connect' ? translate("Herkes aynı bulmacayı süre sonuna kadar çözmeye çalışır. Aynı renkli noktaları kesişmeden birleştir. Her oyuncunun bitirme süresi kaydedilir; 30 saniye dolunca veya herkes tamamlayınca en hızlı tamamlayan oyuncu takımına +2 puan ve bonus parça kazandırır.")
    : mg.kind === 'pong' ? translate("Her takım TEK çubuğu yönetir. Tek kişilik takımın oyuncusu hem ▲ YUKARI hem ▼ AŞAĞI kullanır. 2 kişilik takım, iki oyuncunun ortak seçimiyle tek kişi veya iki kişi olarak oynar. İki kişi oynarsa biri ▲ YUKARI, diğeri ▼ AŞAĞI tuşunu kullanır. Butona basılı tutarak çubuğu hareket ettirirsiniz. Diğer oyuncular canlı izler ve emojilerle tezahürat yapar. İlk 5 golü atan takım kazanır (+2 puan ve bonus parça). Yönetici Başlat dediğinde 3 saniye geri sayılır; maç en fazla 5 dakika sürer.")
    : mg.kind === 'math_guess' ? translate("Tahminini gir. Doğru sayıya en yakın cevap kazanır. Fark eşitse hızlı gönderen kazanır.")
    : mg.kind === 'social_guess' ? translate("Sorudaki durumu en iyi karşılayan oyuncuyu seç. Takımların seçim oranı karşılaştırılır.")
    : variant === 'memory' ? translate("Parçaların yanma sırasını izle. Sıra sende olduğunda aynı parçaları aynı sırayla seç.")
    : variant === 'balance' ? translate("Göstergeyi takip et ve doğru anda dokunarak dengeyi koru.")
    : translate("Yeşil sinyali bekle ve dokun. Beş deneme yapacaksın; ortalama tepki süren takımına yazılır.");
  const lineWinner = data.players.find(player => player.id === mg.line_connect_state?.winner_player_id);
  const task = mg.kind === 'tug_of_war' ? translate("İbre hedefteyken Çek düğmesine dokun.")
    : mg.kind === 'pong' ? translate("Kendi çubuğunu yukarı ve aşağı hareket ettir.")
    : mg.kind === 'survivor_memory' ? me.is_captain
      ? translate("Kaptansın. Yeşil fayansları ezberle, sonra sırayla seç.")
      : translate("Fayansları ezberle ve kaptanına doğru yolu söyle.")
    : mg.kind === 'song_complete' ? translate("Eksik şarkı adını tamamlayıp gönder.")
    : mg.kind === 'line_connect' ? translate("Aynı renkli noktaları kesişmeden birleştir.")
    : mg.kind === 'math_guess' ? translate("Tahminini yaz. Doğru sayıya en yakın cevap kazanır.")
    : mg.kind === 'social_guess' ? translate("Sorudaki duruma en uygun oyuncuyu seç.")
    : variant === 'memory' ? translate("Sırayı izle, sonra aynı parçaları aynı sırayla seç.")
    : variant === 'balance' ? translate("Göstergeyi yeşil bölgede tut.")
    : translate("Yeşil olunca dokun. Beş denemenin ortalaması alınır.");
  const social = mg.kind === 'social_guess';
  const distances = (['A','B'] as const).map(side => entries.filter(e=>data.players.find(p=>p.id===e.player_id)?.team_side===side && e.guess_num!=null)
    .map(e=>Math.abs(e.guess_num!-(mg.target_num??0))));
  const mathTied=mg.kind==='math_guess' && !live && distances.every(values=>values.length>0) && Math.min(...distances[0])===Math.min(...distances[1]);
  const resultReason = social ? translate('Bu oylama eğlence içindir. Puan veya parça verilmez.')
    : mathTied ? translate('Takımlar eşit uzaklıkta. Bu turda puan verilmedi.')
    : !mg.winner_side ? translate("Süre doldu veya takımlar eşit kaldı.") : mg.kind === 'line_connect' && lineWinner
    ? format("{0} bulmacayı en hızlı tamamladı.", lineWinner.nickname)
    : mg.kind === 'math_guess' ? translate('Doğru sayıya en yakın takım kazandı.')
    : mg.kind === 'tug_of_war' ? translate("Süre sonunda daha güçlü olan takım kazandı.")
    : mg.kind === 'pong' ? translate("Maç sonunda daha çok gol atan takım kazandı.")
    : mg.kind === 'survivor_memory' ? translate('Tamamlanan parkurların süreleri karşılaştırıldı. En kısa süre kazandı.')
    : mg.kind === 'song_complete' ? translate("Şarkı adını ilk doğru tamamlayan takım kazandı.")
    : translate("Takımların ortalama tamamlama süreleri karşılaştırıldı.");
  const mathGame = mg.kind === 'math_guess' && (
    <MathGuessGame
      key={mg.id}
      ctx={ctx}
      entries={entries}
      questionLabel={mg.math_state?format("Soru {0}/{1}", mathIndex, mg.math_state.count):undefined}
      prompt={(mg.prompt ?? translate("Sayıyı tahmin et")).replace(/(\d)\s+[.·⋅*]\s+(?=\d)/g, "$1 × ")}
      targetNum={mg.target_num ?? null}
      live={live}
      mineGuess={mine?.guess_num ?? null}
      onSubmit={(guess) => tap(undefined, guess)}
      busy={busy}
    />
  );
  if (isPreparing) return <Screen>
    <GamePreparation ctx={ctx} stageKey={'minigame:' + mg.id} title={mode.label}
      task={task} rules={briefingInstructions} busy={busy}
      disabled={data.room.paused || (mg.kind==='math_guess' && mathIndex===1 && !mathCount)}
      onStart={startMinigame}>
      {mg.kind==='math_guess' && <View style={{gap:10}}>
        <Title size={18}>{mathIndex===1 ? translate("Kaç tahmin sorusu oynansın?") : format("Soru {0} / {1}",mathIndex,mg.math_state?.count??1)}</Title>
        {me.is_host && mathIndex===1 ? <View style={{flexDirection:'row',gap:10}}>
          {([1,3,5] as const).map(count=><Btn key={count} title={format("{0} soru",count)}
            tone={mathCount===count?'success':'ghost'} style={{flex:1}} size="sm"
            onPress={()=>setMathSelection({id:mg.id,count})}/>)}
        </View> : mathIndex===1 ? <Muted>{translate("Oda kurucusu 1, 3 veya 5 soru seçecek.")}</Muted> : null}
      </View>}
      {mg.kind==='tug_of_war' && me.is_host && <View style={{gap:8}}>
        <Muted>{translate("Oyun süresi")}</Muted>
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
          {([30,60,90,120] as const).map(seconds=><Btn key={seconds} title={format("{0} sn",seconds)} size="sm"
            tone={tugDuration===seconds?'success':'ghost'} onPress={()=>setTugDuration(seconds)}/>)}
        </View>
      </View>}
      {mg.kind==='pong' && <PongDuel setupOnly ctx={ctx} mg={mg} live={live} onControlHoldChange={setPongHolding}/>}
    </GamePreparation>
    {toast}
  </Screen>;
  return (
    <Screen key={mg.id+String(isPreparing)} active={live&&!isPreparing}>
      {live&&!isPreparing&&<PlayHeader ctx={ctx} left={left} timerPending={mg.kind==='pong'&&!pongDeadline&&(mg.pong_bootstrap_pending||pongStartRequested)} label={mode.label} instructions={briefingInstructions} onPause={togglePause} busy={busy}/>}
      <PlayArea active={live&&!isPreparing} viewportRef={viewportRef} onLayout={measure}>
      <ScrollView key={mg.id+':'+String(isPreparing)+':'+String(mg.kind === 'math_guess' && !live)} ref={scrollRef} onScroll={measure} onContentSizeChange={measure} scrollEventThrottle={16} scrollEnabled={!pongHolding && !(mg.kind === 'line_connect' && lineDrawing)} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={[{ flex: 1,minHeight:0 }, pongWebStyle]} contentContainerStyle={[s.scroll,live&&!isPreparing&&{gap:8,paddingTop:0,paddingBottom:4},pongWebStyle]} showsVerticalScrollIndicator={false}>
        {!live && <View ref={mg.kind==='pong'?undefined:anchorRef} collapsable={false} onLayout={measure}>
          {mg.kind==='pong' ? <PongRoundOutcome ctx={ctx} winner={mg.winner_side} reason={resultReason} reward={translate("+2 puan")} /> :
          <RoundOutcome ctx={ctx} winner={social?null:mg.winner_side} title={social?translate('Grup seçimini yaptı'):undefined} reason={resultReason} reward={translate("+2 puan")} compact={mg.kind==='math_guess'}
            nextLabel={mg.kind==='math_guess' && mathIndex<(mg.math_state?.count??1) ? translate("Sıradaki soru") : translate("Sıradaki aşamaya geç")}
            onContinue={me.is_host ? continueGame : undefined}
            disabled={!continueReady || busy || data.room.paused} busy={busy}>
            {mg.kind==='math_guess' && mathGame}
            {mg.kind==='math_guess' && !mg.winner_side && me.is_host && <Btn title={translate('Yeni soru ile tekrar oyna')} tone="ghost" disabled={busy||data.room.paused} onPress={async()=>{if(busy)return;setBusy(true);try{await api.replayMathTie(mg.id);}catch(e){show((e as Error).message,'error');}finally{setBusy(false);}}}/>}
            {social && <SocialGuess ctx={ctx} prompt={mg.prompt??''} live={false} entriesCount={entries.length} mineTarget={mine?.target_player_id??null} tap={tap} busy={busy}/>}
            {mg.kind==='survivor_memory' && (['A','B'] as const).map(side=><Text key={side} style={{color:teamColor(side),fontSize:16}}>{teamName(side)} · {mg.survivor_state?.[side]?.finished_ms!=null ? format('{0} sn',(mg.survivor_state[side].finished_ms/1000).toFixed(2)) : translate('Tamamlayamadı')}</Text>)}
          </RoundOutcome>}
        </View>}
        {live && mg.kind!=='pong' && mg.kind!=='tug_of_war' && <View style={[s.taskBand,mg.kind==='math_guess'&&s.mathTaskBand]}>
          <Ionicons name={mg.kind==='survivor_memory'&&me.is_captain?'ribbon':'bulb-outline'} size={20} color={colors.mint}/>
          <Text style={s.taskText}>{task}</Text>
        </View>}
        {!live && <Btn title={showDetails ? translate("Ayrıntıları gizle") : translate("Oyun ayrıntılarını gör")} tone="ghost" size="sm" onPress={()=>setShowDetails(value=>!value)}/>}
        {(live || showDetails && !social) && (mg.kind === 'tug_of_war' ? (

          <View style={{gap:12}}>
           <TugOfWar key={mg.id} main paused={data.room.paused} pausedAt={data.room.paused_at} event={{...mg,created_at:mg.starts_at}} players={data.players} myId={me.id} isHost={me.is_host}/>
           {!live&&<Card style={{gap:12}}>
            <Title size={21}>{translate("🔁 Rövanş süresi")}</Title>
            <Muted>{translate("Yeniden oynamak için yeni bir süre seçebilirsin.")}</Muted>
            {me.is_host?<><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{([30,60,90,120] as const).map(seconds=><Pressable key={seconds} onPress={()=>setTugDuration(seconds)} style={{padding:12,borderRadius:12,borderWidth:2,borderColor:tugDuration===seconds?'#A77BFF':'#69739F',backgroundColor:tugDuration===seconds?'#302071':'#202744'}}><Text style={{color:'#FFFFFF',fontWeight:'900'}}>{seconds}  {translate("sn")}</Text></Pressable>)}</View>
            <Btn title={busy?translate("Başlatılıyor…"):format("🔁 Tekrar Oyna · {0} sn", tugDuration)} disabled={busy} onPress={async()=>{setBusy(true);try{await api.minigameTugReplay(mg.id,tugDuration);}catch(e){show((e as Error).message,'error');}finally{setBusy(false);}}}/></>:<Muted>{translate("Oda kurucusu yeni tur başlatabilir.")}</Muted>}
           </Card>}
          </View>
        ) : mg.kind === 'pong' ? (
          <View>
            <PongDuel ctx={ctx} mg={mg} live={live} startRequested={pongStartRequested} onControlHoldChange={setPongHolding} onTimingChange={setPongTiming} onClockSync={setPongClockOffset} />
          </View>
        ) : mg.kind === 'survivor_memory' ? (
          <SurvivorMemoryGame key={mg.id} id={mg.id} startsAt={mg.starts_at} live={live} paused={data.room.paused} isCaptain={me.is_captain} side={me.team_side} state={mg.survivor_state as any} onError={message=>show(message,'error')} />
        ) : mg.kind === 'song_complete' ? (
          <SongCompleteGame key={mg.id} id={mg.id} prompt={mg.prompt ?? ''} live={live} canPlay={go} paused={data.room.paused} winner={mg.winner_side} side={me.team_side} onError={message=>show(message,'error')} />
        ) : mg.kind === 'line_connect' ? (
          <LineConnectGame key={mg.id} onDrawingChange={setLineDrawing} board={mg.line_connect_state as any} disabled={!!mine || !live || !go || data.room.paused} onWin={async (paths) => {
            try { await api.submitLineConnect(mg.id, paths); soundFx.correct(); haptic.success(); }
            catch (error) { show((error as Error).message, 'error'); throw error; }
          }} />
        ) : mg.kind === 'math_guess' ? (
          live ? mathGame : null
        ) : (mg.kind === 'reflex' || mg.kind === 'memory') ? (
          variant === 'memory' ? (
            <MemoryGame
              seed={mg.id || ''}
              live={live}
              go={go}
              mineDone={!!mine}
              reactionMs={reflexMs ?? null}
              onComplete={() => tap()}
            />
          ) : variant === 'balance' ? (
            <BalanceGame
              live={live}
              go={go}
              mineDone={!!mine}
              reactionMs={reflexMs ?? null}
              onComplete={() => tap()}
            />
          ) : (
            <ReflexTrials key={mg.id + mg.starts_at} id={mg.id} live={live} paused={data.room.paused}
              reactionMs={reflexMs ?? null} onError={message=>show(message,'error')} />
          )
        ) : (
          <SocialGuess
            ctx={ctx}
            prompt={mg.prompt ?? ''}
            live={live}
            entriesCount={entries.length}
            mineTarget={mine?.target_player_id ?? null}
            tap={tap}
            busy={busy}
          />
        ))}

        {live && mg.kind==='social_guess' && <Btn title={showDetails ? translate("Ayrıntıları gizle") : translate("Dostluk Hafızası")} tone="ghost" size="sm" onPress={()=>{setShowDetails(value=>!value);setFriendQuizOpen(true);}}/>}
        {mg.kind === 'social_guess' && showDetails && <>{!live&&<Btn size="sm" tone="ghost" title={translate("Dostluk Hafızası")} onPress={()=>setFriendQuizOpen(true)}/>}<Sheet visible={friendQuizOpen} onClose={()=>setFriendQuizOpen(false)}><FriendMemoryQuiz key={mg.id} minigameId={mg.id} players={data.players} live={live} canPlay={go && !data.room.paused}/><Btn title={translate("Oyuna Dön")} onPress={()=>setFriendQuizOpen(false)}/></Sheet></>}

        {!live && mg.kind === 'pong' && <PongRematch ref={pongRematchRef} ctx={ctx} mg={mg} continueReady={continueReady} continueWait={continueWait} anchorRef={anchorRef} onAnchorLayout={measure} onShortcutStateChange={setPongShortcut}/>}

        {!live&&showDetails&&mg.kind==='math_guess'&&<Card style={{gap:12}}>
          <Title size={18}>{translate('Cevap süreleri')}</Title>
          <Muted>{translate('Sorunun başlangıcından itibaren geçen süre.')}</Muted>
          {data.players.map(player=>{
            const entry=entries.find(item=>item.player_id===player.id);
            const seconds=mathGuessSeconds(entry,mg.starts_at);
            return <View key={player.id} style={s.mathTimingRow}>
              <View style={{flex:1,minWidth:0,gap:4}}><Text style={{color:colors.text,fontWeight:'600'}}>{player.nickname}</Text><Muted style={{fontSize:12}}>{entry?.guess_num!=null?format('Tahmin: {0}',entry.guess_num):translate('Yanıt yok')}</Muted></View>
              <Text style={{color:colors.textSoft,fontSize:14}}>{seconds!==null?format('{0} sn',seconds.toFixed(2)):entry?.guess_num!=null?translate('Süre kaydı yok'): '—'}</Text>
            </View>;
          })}
        </Card>}
        {live && mg.kind==='line_connect' && <Btn title={showDetails ? translate("Ayrıntıları gizle") : translate("Oyuncu durumunu gör")} tone="ghost" size="sm" onPress={()=>setShowDetails(value=>!value)}/>}
        {mg.kind === 'line_connect' && showDetails && <Card style={{gap:8}}>
          <Title size={18}>{live ? translate("Bitirme Süreleri · Yarış Devam Ediyor") : translate("Bitirme Sıralaması")}</Title>
          {[...data.players].sort((a,b)=>(entries.find(e=>e.player_id===a.id)?.reaction_ms??Infinity)-(entries.find(e=>e.player_id===b.id)?.reaction_ms??Infinity)).map((player,index)=>{
            const entry=entries.find(e=>e.player_id===player.id);
            return <Text key={player.id} style={{color:colors.text}}>{index+1}. {player.nickname} · {entry?.reaction_ms!=null ? format("{0} sn", (entry.reaction_ms/1000).toFixed(2)) : live ? translate("Çözüyor…") : translate("Tamamlayamadı")}{!live&&player.id===lineWinner?.id?' 🏆':''}</Text>;
          })}
          {!!mine&&live&&<Muted>{translate("Süren kaydedildi. Herkes tamamlayınca veya 30 saniye dolunca sonuçlar açılır.")}</Muted>}
        </Card>}

        {/* Katılım Durumu */}
        {live && mg.kind !== 'pong' && <View style={s.progressWrap}>
          <View style={s.progressHead}>
            <Eyebrow icon="people" color={colors.muted}>{translate("Tamamlayan")}</Eyebrow>
            <Text display style={s.statusText}>{entries.length} / {total}</Text>
          </View>
          <ProgressBar pct={total ? entries.length / total : 0} colors={gradients.success} height={8} />
        </View>}

        {!live && showDetails && (mg.kind === 'reflex' || mg.kind === 'memory') && (
          <ReflexResults
            title={getLanguage()==='en'?(variant === 'memory' ? 'Memory Results' : variant === 'balance' ? 'Balance Results' : 'Reflex Results'):(variant === 'memory' ? 'Hafıza Sonuçları' : variant === 'balance' ? 'Denge Sonuçları' : 'Refleks Sonuçları')}
            players={data.players}
            entries={entries}
            winnerSide={mg.winner_side}
          />
        )}

        {!live && showDetails && mg.kind !== 'pong' && <View style={{gap:10}}>
          {(mg.kind==='memory'||mg.kind==='reflex'&&variant==='memory') && me.is_host && <Btn title={translate("Tekrar Oyna")} icon="refresh" tone="ghost"
            disabled={busy||data.room.paused} onPress={async()=>{if(busy)return;setBusy(true);try{await api.replayMemory(mg.id);}catch(error){show((error as Error).message,'error');}finally{setBusy(false);}}}/>}
          {mg.kind==='survivor_memory' && me.is_host && <Btn title={translate("Tekrar Oyna")} icon="refresh" tone="ghost"
            disabled={busy||data.room.paused} onPress={async()=>{if(busy)return;setBusy(true);try{await api.survivorReplay(mg.id);}catch(error){show((error as Error).message,'error');}finally{setBusy(false);}}}/>}
        </View>}

      </ScrollView>
      {live && mg.kind!=='pong' && <CountdownOverlay
        now={now}
        until={mg.kind==='survivor_memory' && mg.starts_at ? new Date(Date.parse(mg.starts_at)-9000).toISOString() : mg.starts_at}
        paused={data.room.paused} pausedAt={data.room.paused_at}/>}
      </PlayArea>
      <NextShortcut visible={mg.kind==='pong'&&showShortcut&&!data.room.paused} ready={continueReady} wait={continueWait} busy={mg.kind==='pong'?!!pongShortcut?.busy:busy}
        onPress={()=>{if(mg.kind==='pong')void pongRematchRef.current?.continueGame();else void continueGame()}}/>
      {data.room.paused && (
        <View style={s.paused}>
          <View style={s.bigIcon}><Ionicons name="pause" size={40} color={colors.cyan} /></View>
          <Title size={26}>{translate("Mini Oyun Duraklatıldı")}</Title>
          <Muted>{translate("Kaptanlardan biri devam ettirebilir.")}</Muted>
          {me.is_captain && (
            <Btn title={translate("Devam Et")} icon="play" tone="success" disabled={busy} onPress={togglePause} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          )}
        </View>
      )}
      {toast}
    </Screen>
  );
}

function ReflexResults({ title, players, entries, winnerSide }: {
  title: string; players: Player[]; entries: MinigameEntry[]; winnerSide: Side | null;
}) {
  const teamResults = (['A', 'B'] as const).map((side) => {
    const teammates = players.filter((player) => player.team_side === side);
    const total = teammates.reduce((sum, player) => {
      const entry = entries.find((item) => item.player_id === player.id);
      return sum + (entry?.reaction_ms ?? 30000);
    }, 0);
    return { side, average: teammates.length ? total / teammates.length : 30000 };
  });

  return (
    <Card accent={colors.cyan} style={{ gap: 10 }}>
      <SectionLabel>{title}</SectionLabel>
      <Muted>{translate("En düşük takım ortalaması kazanır. Yanıt vermeyen oyuncu 30 sn olarak hesaplanır.")}</Muted>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {teamResults.map(({ side, average }) => {
          const color = teamColor(side);
          const won = winnerSide === side;
          return (
            <View key={side} style={{ flex: 1, alignItems: 'center', gap: 3, padding: 8, borderRadius: 12, borderWidth: won?3:1, borderColor: color, backgroundColor: alpha(color, 0.12) }}>
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{teamName(side)}</Text>
              <Text display style={{ color: color, fontSize: 20, fontWeight: '900' }}>{(average / 1000).toFixed(2)} {translate('sn')}</Text>
              <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600' }}>{won?translate('KAZANAN · +2 PUAN'):translate('takım ortalaması')}</Text>
            </View>
          );
        })}
      </View>
      <View style={{ gap: 5 }}>
        {players.map((player) => {
          const time = entries.find((entry) => entry.player_id === player.id)?.reaction_ms;
          return (
            <View key={player.id} style={[s.memoryResultRow,{borderLeftWidth:3,borderLeftColor:teamColor(player.team_side)}]}>
              <Text numberOfLines={1} style={{ flex: 1, color: colors.textSoft, fontSize: 13, fontWeight: '400' }}>{player.nickname}</Text>
              <Text style={{ color: teamColor(player.team_side), fontSize: 14, fontWeight: '600' }}>
                {time === null || time === undefined ? translate('Yanıt yok · 30 sn ceza') : `${(time / 1000).toFixed(2)} ${translate('sn')}`}
              </Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

// =================================================================
// 1. REFLEKS OYUNU
// =================================================================
function ReflexTrials({id,live,paused,reactionMs,onError}: {
  id:string;live:boolean;paused:boolean;reactionMs:number|null;onError:(message:string)=>void;
}) {
  const [trial,setTrial]=useState<Awaited<ReturnType<typeof api.reflexTrial>>|null>(null);
  const [signal,setSignal]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  const sending=useRef(false);
  const report=useEffectEvent(onError);

  useEffect(()=>{
    if(!live||paused||reactionMs!==null)return;
    let active=true;
    api.reflexTrial(id).then(result=>{
      if(active)setTrial(result);
    }).catch(error=>{
      if(active)report((error as Error).message);
    });
    return ()=>{active=false;};
  },[id,live,paused,reactionMs,retry]);

  const readyAt=trial?.ready_at;
  useEffect(()=>{
    if(!readyAt||!live||paused)return;
    const timer=setTimeout(()=>setSignal(readyAt),Math.max(0,Date.parse(readyAt)-serverNow()));
    return ()=>clearTimeout(timer);
  },[readyAt,live,paused]);

  const average=reactionMs??trial?.average_ms??null;
  const go=!!readyAt&&signal===readyAt&&!paused;
  const onEarly=()=>{
    soundFx.wrong();
    haptic.error();
    onError(translate('Çok erken! Bekle…'));
  };
  const submit=async()=>{
    if(!trial||sending.current||paused||!go)return;
    sending.current=true;
    try{
      const result=await api.reflexTrial(id,trial.attempts+1);
      setTrial(result);
      soundFx.pop();
      haptic.medium();
    }catch(error){
      onError((error as Error).message);
    }finally{
      sending.current=false;
    }
  };
  return <View style={{gap:4,alignItems:'center'}}>
    <Title size={18}>{average!==null?translate("Beş denemenin ortalaması"):format("Deneme {0} / {1}",Math.min(5,(trial?.attempts??0)+1),5)}</Title>
    <ReflexGame live={live&&!paused&&!!trial} go={go} mineDone={average!==null} reactionMs={average}
      onTap={submit} onEarly={onEarly} />
    {live&&!paused&&!trial&&<Btn title={translate("Tepki denemesini yeniden yükle")} tone="ghost" size="sm" onPress={()=>setRetry(value=>value+1)}/>}
  </View>;
}

function ReflexGame({
  live, go, mineDone, reactionMs, onTap, onEarly,
}: {
  live: boolean; go: boolean; mineDone: boolean; reactionMs: number | null;
  onTap: () => void; onEarly: () => void;
}) {
  const idle = !live || mineDone;
  const tint = idle ? colors.cyan : go ? colors.mint : colors.red;
  const grad: readonly [string, string] = idle ? ['#1A2D4E', '#0E1A30'] : go ? gradients.success : gradients.danger;
  return (
    <View style={s.reflexWrap}>
      <Text style={[s.gameInstruction, { color: go && !idle ? colors.mint : colors.textSoft }]}>
        {translate(idle ? (mineDone ? 'Tepki süren kaydedildi' : 'Bekle…') : go ? 'ŞİMDİ DOKUN!' : 'Ekran yeşil olunca dokun, erken dokunma!')}
      </Text>
      <Pulse active={live && go && !mineDone} amount={1.05}>
        <View style={s.ringOuter}>
          <View style={[s.ringMid, { borderColor: alpha(tint, 0.18), backgroundColor: alpha(tint, 0.05) }]}>
            <Tap
              onPress={() => (go ? onTap() : onEarly())}
              disabled={!live || mineDone}
              color={alpha(tint, 0.4)}
              accent="#FFFFFF"
              scaleTo={0.93}
              style={[s.reflexBtn, { shadowColor: tint }]}
            >
              <LinearGradient colors={grad} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={s.reflexFill}>
                <View style={s.reflexSheen} />
                {idle ? (
                  <>
                    <Ionicons name={mineDone ? 'speedometer' : 'flag'} size={34} color={colors.textSoft} />
                    <Text display style={s.reflexMs}>{mineDone ? `${reactionMs} ms` : translate('Bitti')}</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name={go ? 'hand-left' : 'hourglass'} size={36} color={go ? '#05281A' : '#fff'} />
                    <Text display style={[s.reflexText, go && { color: '#05281A' }]}>{translate(go ? 'BAS!' : 'BEKLE')}</Text>
                  </>
                )}
              </LinearGradient>
            </Tap>
          </View>
        </View>
      </Pulse>
    </View>
  );
}

// =================================================================
// 2. HAFIZA & SIRALAMA (SIMON SAYS)
// =================================================================
const MEMORY_PIECES = [
  { id: 0, emoji: '🦄', name: 'Boynuz' },
  { id: 1, emoji: '👁️', name: 'Göz' },
  { id: 2, emoji: '🛞', name: 'Teker' },
  { id: 3, emoji: '🧦', name: 'Çorap' },
  { id: 4, emoji: '🦷', name: 'Diş' },
  { id: 5, emoji: '🪽', name: 'Kanat' },
  { id: 6, emoji: '🐙', name: 'Dokunaç' },
];

// mg.id'den deterministik karıştırma: her turda iki takım için aynı 7 adımlı sıra
function seededSequence(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const arr = MEMORY_PIECES.map((p) => p.id);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, 7);
}

function MemoryGame({
  seed, live, go, mineDone, reactionMs, onComplete,
}: {
  seed: string; live: boolean; go: boolean; mineDone: boolean; reactionMs: number | null;
  onComplete: () => void;
}) {
  const sequence = useMemo(() => seededSequence(seed), [seed]);
  const [demoStarted, setDemoStarted] = useState<number|null>(null);
  const [playerIdx, setPlayerIdx] = useState(0);
  const [errorFlash, setErrorFlash] = useState(false);
  const [lastCorrect, setLastCorrect] = useState<number | null>(null);
  const clock = useNow(80);
  const frame = memoryFrame(sequence,demoStarted,clock);
  const showing = !mineDone && frame.showing;
  const activeStep = mineDone ? null : frame.activeStep;
  const showingStep = mineDone ? null : frame.showingStep;
  const flashTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>{
    if (!live || !go || mineDone || demoStarted !== null) return;
    // Start the timed demonstration after commit, and cancel it if play stops.
    const timer = setTimeout(() => { setDemoStarted(serverNow()); setPlayerIdx(0); setLastCorrect(null); }, 0);
    return () => clearTimeout(timer);
  },[live,go,mineDone,demoStarted]);
  useEffect(()=>{
    const replay=()=>{if(live&&go&&!mineDone){setDemoStarted(serverNow());setPlayerIdx(0);}};
    const listener=AppState.addEventListener('change',state=>{if(state==='active')replay();});
    const visible=()=>{if(document.visibilityState==='visible')replay();};
    if(Platform.OS==='web')document.addEventListener('visibilitychange',visible);
    return()=>{listener.remove();if(Platform.OS==='web')document.removeEventListener('visibilitychange',visible);};
  },[live,go,mineDone]);
  useEffect(()=>()=>{if(flashTimer.current)clearTimeout(flashTimer.current);},[]);

  const handleTap = (id: number) => {
    if (showing || mineDone || !live || !go) return;

    if (id === sequence[playerIdx]) {
      // Doğru parça
      setErrorFlash(false);
      setLastCorrect(id);
      soundFx.click();
      haptic.light();
      const next = playerIdx + 1;
      setPlayerIdx(next);

      if (next === sequence.length) {
        // Tüm parçalar başarıyla tamamlandı!
        soundFx.correct();
        haptic.success();
        onComplete();
      }
    } else {
      // Hatalı dokunuş
      soundFx.wrong();
      haptic.error();
      setErrorFlash(true);
      setLastCorrect(null);
      if(flashTimer.current)clearTimeout(flashTimer.current);
      flashTimer.current=setTimeout(() => setErrorFlash(false), 800);
      setPlayerIdx(0); // Baştan başla
    }
  };

  const status: { icon: IconName; text: string; color: string } = showing
    ? { icon: 'eye', text: `${translate('Sıralamayı aklında tut')} (${showingStep ?? 1}/${sequence.length})`, color: colors.cyan }
    : mineDone
    ? { icon: 'checkmark-circle', text: translate('Harika! Başarıyla tamamlandı'), color: colors.mint }
    : errorFlash
    ? { icon: 'close-circle', text: translate('Hatalı! Baştan başla…'), color: colors.red }
    : playerIdx > 0
    ? { icon: 'checkmark-circle', text: `${translate('Doğru! Devam et')} (${playerIdx}/${sequence.length})`, color: colors.mint }
    : { icon: 'finger-print', text: `${translate('Sıra sende! Dokun')} (${playerIdx}/${sequence.length})`, color: colors.yellow };

  const isClickable = !showing && !mineDone && live && go;

  return (
    <Card style={s.gameContainer}>
      <View style={[s.statusBanner, { backgroundColor: alpha(status.color, 0.12), borderColor: alpha(status.color, 0.4) }]}>
        <Ionicons name={status.icon} size={18} color={status.color} />
        <Text style={[s.statusBannerText, { color: status.color }]}>{status.text}</Text>
      </View>

      {!showing && live && go && !mineDone && (
        <View style={{ flexDirection: 'row', gap: 6, width: '100%', marginVertical: 8 }}>
          {sequence.map((_, index) => (
            <View key={index} style={{ flex: 1, height: 9, borderRadius: 8, backgroundColor: index < playerIdx ? colors.mint : alpha(colors.cyan, 0.2) }} />
          ))}
        </View>
      )}
      <View style={s.memoryGrid}>
        {MEMORY_PIECES.map((item) => {
          const isHighlighted = activeStep === item.id;
          const isCorrect = isClickable && !errorFlash && lastCorrect === item.id && playerIdx > 0;
          return (
            <Tap
              key={item.id}
              disabled={!isClickable}
              onPress={() => handleTap(item.id)}
              color={alpha(colors.cyan, 0.34)}
              accent={colors.mint}
              scaleTo={0.9}
              style={[
                s.memoryCard,
                isHighlighted && s.memoryCardActive,
                isClickable && { borderColor: alpha(colors.cyan, 0.45) },
                isCorrect && { borderColor: colors.mint, backgroundColor: alpha(colors.mint, 0.22), borderWidth: 3 },
              ]}
            >
              {isHighlighted && showingStep && (
                <View style={s.stepBadge}>
                  <Text display style={s.stepBadgeText}>{showingStep}</Text>
                </View>
              )}
              {isCorrect && <Ionicons name="checkmark-circle" size={23} color={colors.mint} style={{ position: 'absolute', top: 5, right: 5 }} />}
              <Text style={{ fontSize: 40 }}>{item.emoji}</Text>
              <Text style={[s.memoryName, isHighlighted && { color: colors.mint }]}>{translate(item.name)}</Text>
            </Tap>
          );
        })}
      </View>
      {live&&go&&!mineDone&&<Btn title={translate("Sıralamayı Tekrar Göster")} tone="ghost" size="sm" onPress={()=>{setPlayerIdx(0);setLastCorrect(null);setErrorFlash(false);setDemoStarted(serverNow());}}/>}
      {mineDone && reactionMs != null && <Chip icon="speedometer" label={`${reactionMs} ms`} color={colors.mint} />}
    </Card>
  );
}

// =================================================================
// 3. DENGE / ÇEKMECE OYUNU
// =================================================================
function BalanceGame({
  live, go, mineDone, reactionMs, onComplete,
}: {
  live: boolean; go: boolean; mineDone: boolean; reactionMs: number | null;
  onComplete: () => void;
}) {
  const [balance, setBalance] = useState({ pos: 50, score: 0 });
  const { pos, score } = balance;
  const isDoneRef = useRef(false);
  const complete = useEffectEvent(onComplete);

  useEffect(() => {
    if (!live || !go || mineDone) return;
    isDoneRef.current = false;

    const interval = setInterval(() => {
      const drift = (Math.random() - 0.5) * 8;
      setBalance(previous => {
        const next = Math.max(5, Math.min(95, previous.pos + drift));
        return { pos: next, score: next >= 35 && next <= 65 ? Math.min(100, previous.score + 4) : previous.score };
      });
    }, 80);

    return () => clearInterval(interval);
  }, [live, go, mineDone]);

  // Updaters may run during render or be replayed by React. Award completion
  // only after the committed score reaches the target, once per active game.
  useEffect(() => {
    if (!live || !go || mineDone || score < 100 || isDoneRef.current) return;
    isDoneRef.current = true;
    soundFx.correct();
    haptic.success();
    complete();
  }, [live, go, mineDone, score]);

  const nudge = (dir: -1 | 1) => {
    if (mineDone || !live) return;
    soundFx.pop();
    haptic.light();
    setBalance(previous => ({ ...previous, pos: Math.max(5, Math.min(95, previous.pos + dir * 14)) }));
  };

  const isBalanced = pos >= 35 && pos <= 65;
  const pointerColor = isBalanced ? colors.mint : colors.red;

  return (
    <Card style={s.gameContainer}>
      <Text style={s.gameInstruction}>
        {translate(mineDone ? 'Denge başarıyla korundu!' : 'Göstergeyi yeşil bölgede tut!')}
      </Text>

      {/* Denge İlerleme Sayacı */}
      <View style={{ width: '100%', gap: 6 }}>
        <View style={s.progressHead}>
          <Eyebrow color={colors.muted}>{translate("Denge ilerlemesi")}</Eyebrow>
          <Text display style={s.statusText}>%{score}</Text>
        </View>
        <ProgressBar pct={score / 100} colors={gradients.success} height={10} duration={120} />
      </View>

      {/* Denge Tahtası */}
      <View style={s.balanceTrack}>
        <View style={s.safeZone} />
        <View
          style={[
            s.balancePointer,
            { left: `${pos}%`, backgroundColor: pointerColor, shadowColor: pointerColor },
          ]}
        />
      </View>

      {/* Dokunma Butonları */}
      <View style={s.nudgeRow}>
        <Btn title={translate("Sola")} icon="chevron-back" tone="ghost" size="md" disabled={mineDone || !live} onPress={() => nudge(-1)} style={{ flex: 1 }} />
        <Btn title={translate("Sağa")} icon="chevron-forward" tone="ghost" size="md" disabled={mineDone || !live} onPress={() => nudge(1)} style={{ flex: 1 }} />
      </View>
      {mineDone && reactionMs != null && <Chip icon="speedometer" label={`${reactionMs} ms`} color={colors.mint} />}
    </Card>
  );
}

// =================================================================
// 4. GRUP İÇİ İTİRAF
// =================================================================
function SocialGuess({
  ctx, prompt, live, entriesCount, mineTarget, tap, busy,
}: {
  ctx: Ctx; prompt: string; live: boolean; entriesCount: number;
  mineTarget: string | null; tap: (target?: string) => void; busy: boolean;
}) {
  const { data, me } = ctx;
  const area=usePlaySize();
  const mgEntries = data.entries.filter((e) => e.minigame_id === data.minigames[data.minigames.length - 1]?.id);
  const counts = data.players.map((p) => ({ p, n: mgEntries.filter((e) => e.target_player_id === p.id).length }));
  const mostVotes=Math.max(0,...counts.map(item=>item.n));
  const chosen=counts.filter(item=>item.n===mostVotes&&item.n>0);
  const totalVotes = Math.max(1, mgEntries.length);

  const onSelect = (targetId: string) => {
    soundFx.vote();
    haptic.medium();
    tap(targetId);
  };

  return (
    <View style={{ gap: 14 }}>
      {!live && <View style={{gap:8}}><Title size={23}>{chosen.length===1?chosen[0].p.nickname:translate('Oylar eşit dağıldı')}</Title>
        {chosen.length>1&&<Text style={{color:colors.textSoft}}>{chosen.map(item=>item.p.nickname).join(' · ')}</Text>}
        {mostVotes>0&&<Muted>{format('{0} oy',mostVotes)}</Muted>}
      </View>}
      <Card accent={colors.violet} style={[s.promptCard,area.active&&{padding:10,gap:6}]}>
        <Chip icon="chatbubbles" label={translate("Grup oylaması")} color={colors.violet} />
        <Text display style={[s.prompt,area.active&&{fontSize:18,lineHeight:24}]}>{prompt}</Text>
        <Muted style={{ textAlign: 'center' }}>
          {translate('Kendin dahil herkese oy verebilirsin. Bu tur puansızdır.')}
        </Muted>
      </Card>

      {live ? (
<ScrollView nestedScrollEnabled style={{maxHeight:Math.max(140,area.height-300)}} contentContainerStyle={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
          {data.players.map((p) => {
            const isSelected = mineTarget === p.id;
            const isMe = p.id === me.id;
            const tColor = teamColor(p.team_side);
            const pVotes = counts.find((c) => c.p.id === p.id)?.n ?? 0;
            const pHasVoted = mgEntries.some((e) => e.player_id === p.id);
            return (
              <Tap
                key={p.id}
                disabled={!!mineTarget || busy}
                onPress={() => onSelect(p.id)}
                color={alpha(tColor, 0.3)}
                accent={tColor}
                scaleTo={0.96}
                style={[
                  s.playerVoteCard,area.active&&{width:'48%',padding:6,minHeight:64,gap:5},
                  isSelected && s.playerVoteCardSelected,
                ]}
              >
                <Avatar source={avatarFor(p.nickname, p.avatar_id)} size={area.active?24:46} ring={tColor} glow={isSelected} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={{ alignItems: 'flex-start', gap: 3 }}>
                    <Text numberOfLines={2} style={[s.playerNickText,area.active&&{fontSize:12}]}>
                      {p.nickname}{isMe ? translate(' (Sen)') : ''}
                    </Text>
                    {pHasVoted && (
                      <Text style={{color:colors.mint,fontSize:10}}>{translate("Oy Verdi")}</Text>
                    )}
                  </View>
                  <Text style={[s.playerTeamText, { color: tColor }]}>
                    {teamName(p.team_side)}{mineTarget ? ' · ' + pVotes + ' ' + translate("oy") : ''}
                  </Text>
                </View>
                <View style={[s.voteRadio, isSelected && s.voteRadioSelected]}>
                  {isSelected && <Ionicons name="checkmark" size={14} color="#05281A" />}
                </View>
              </Tap>
            );
          })}
        </ScrollView>
      ) : (
        <Card style={{ gap: 14 }}>
          <Title size={20}>{translate("Oylama Sonuçları")}</Title>
          {counts.sort((a, b) => b.n - a.n).map(({ p, n }) => {
            const pct = Math.round((n / totalVotes) * 100);
            const tColor = teamColor(p.team_side);
            return (
              <View key={p.id} style={{ gap: 6 }}>
                <View style={s.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Avatar source={avatarFor(p.nickname, p.avatar_id)} size={30} ring={tColor} glow={false} />
                    <Text style={s.resName}>{p.nickname} <Text style={{ color: colors.muted }}>({n} {translate("oy")})</Text></Text>
                  </View>
                  <Text display style={[s.resPct, { color: tColor }]}>{pct}%</Text>
                </View>
                <ProgressBar pct={pct / 100} colors={[alpha(tColor, 0.85), tColor]} height={8} />
              </View>
            );
          })}
        </Card>
      )}
    </View>
  );
}

// =================================================================
// 5. HIZLI MATEMATİK & TAHMİN OYUNU
// =================================================================
function MathGuessGame({
  ctx, entries, prompt, questionLabel, targetNum, live, mineGuess, onSubmit, busy,
}: {
  ctx: Ctx; entries: MinigameEntry[]; prompt: string; questionLabel?:string; targetNum: number | null; live: boolean;
  mineGuess: number | null; onSubmit: (val: number) => void; busy: boolean;
}) {
  const { data, me } = ctx;
  const area=usePlaySize();
  const compact=area.active;
  const [val, setVal] = useState('');

  const pressDigit = (d: string) => {
    if (val.length >= 6) return;
    soundFx.click();
    haptic.light();
    setVal((prev) => (prev === '0' ? d : prev + d));
  };
  const backspace = () => {
    soundFx.click();
    haptic.light();
    setVal((prev) => prev.slice(0, -1));
  };
  const clear = () => {
    soundFx.click();
    haptic.light();
    setVal('');
  };

  const handleSend = () => {
    const num = parseInt(val, 10);
    if (isNaN(num)) return;
    onSubmit(num);
  };

  const done = mineGuess !== null;

  // Tüm oyuncuların tahminleri
  const playerGuesses = data.players.map((p) => {
    const entry = entries.find((e) => e.player_id === p.id);
    const guess = entry?.guess_num ?? null;
    const isMe = p.id === me.id;
    const diff = guess !== null && targetNum !== null ? Math.abs(guess - targetNum) : null;
    return { player: p, guess, isMe, diff, submittedAt: entry?.created_at ?? null };
  });

  const validDiffs = playerGuesses.filter((g) => g.diff !== null).map((g) => g.diff!);
  const bestDiff = validDiffs.length > 0 ? Math.min(...validDiffs) : null;
  const closest = playerGuesses.filter(guess=>guess.diff!==null && guess.diff===bestDiff);
  const equalDistance = closest.some(guess=>guess.player.team_side==='A') && closest.some(guess=>guess.player.team_side==='B');


  const guessesCard = (
    <Card gradient={['#1B1E33','#1B1E33']} style={{gap:8,padding:14,borderColor:'#34364D'}}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <SectionLabel>{translate("Tüm Tahminler")}</SectionLabel>
        <Text style={{ fontSize: 12, color: colors.muted, fontWeight: '700' }}>
          {playerGuesses.filter((g) => g.guess !== null).length} / {data.players.length} {translate("Cevap")}
        </Text>
      </View>

      {!live && targetNum !== null && (
        <View style={s.mathAnswerRow}>
          <Ionicons name="checkmark-circle" size={18} color={colors.mint} />
          <Text style={s.mathAnswerLabel}>{translate("DOĞRU CEVAP")}</Text>
          <Text display style={s.mathAnswerValue}>{targetNum}</Text>
        </View>
      )}
      {!live && equalDistance && <Muted>{translate('Eşit uzaklık · Puan verilmedi')}</Muted>}
      {live && done && <Muted>{translate("Tahminin Alındı")}</Muted>}
      <View style={{ gap: live ? 8 : 4 }}>
        {playerGuesses.map(({ player: p, guess, isMe, diff }) => {
          const tColor = teamColor(p.team_side);
          const isWinner = !live && diff !== null && diff === bestDiff ;
          return (
            <View
              key={p.id}
              style={[
                s.guessRow,
                !live && {paddingVertical:8},
                isWinner && { borderWidth:1,borderRadius:12,paddingVertical:10,borderColor: alpha(tColor,0.35), backgroundColor: alpha(tColor, 0.12) },
              ]}
            >
              <Avatar source={avatarFor(p.nickname, p.avatar_id)} size={live ? 36 : 26} ring={tColor} />
              <View style={{ flex: 1, minWidth:0, gap: 2 }}>
                <Text numberOfLines={1} style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>
                  {p.nickname} {isMe ? translate('(Sen)') : ''}
                </Text>
                <Text style={{ color: tColor, fontSize: 11, fontWeight: '600' }}>
                  {teamName(p.team_side)}
                </Text>
              </View>

              {guess !== null && live && !isMe ? (
                <Chip label={translate("Tahmin gönderildi")} color={colors.mint} size="sm" icon="checkmark-circle" />
              ) : guess !== null ? (
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <View style={[s.guessBadge, { backgroundColor: alpha(tColor, 0.18), borderColor: alpha(tColor, 0.5) }]}>
                    <Text display style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>
                      {guess}
                    </Text>
                  </View>
                  {!live && targetNum !== null && diff !== null && (
                    <Text style={{ color: isWinner ? tColor : colors.muted, fontSize: 11, fontWeight: '700' }}>
                      {isWinner ? `${equalDistance?'＝':'✓'} ${translate('En Yakın')} (${translate('Fark:')} ${diff})` : `${translate('Fark:')} ${diff}`}
                    </Text>
                  )}
                </View>
              ) : (
                <Chip label={live ? translate("Düşünüyor...") : translate("Yanıt yok")} color={colors.muted} size="sm" icon="time-outline" />
              )}
            </View>
          );
        })}
      </View>
    </Card>
  );

  return (
    <View style={{gap:14}} testID="math-guess-game">
      {!live && guessesCard}
      <Card gradient={['#1B1E33','#1B1E33']} style={s.mathGameCard}>
        <View style={[s.mathQuestion,live&&!done&&s.mathQuestionDivider]}>
        {questionLabel&&<Muted style={{fontSize:12,lineHeight:18}}>{questionLabel}</Muted>}
        <Text display style={s.mathPrompt}>{prompt}</Text>
        {!compact&&<Muted>{translate("Fark eşitse daha hızlı gönderen kazanır.")}</Muted>}
        </View>
      {live && !done && (
        <View style={{gap:12}}>
          {/* Giriş Ekranı */}
          <View style={s.mathDisplay} testID="math-display">
            <Text display style={[s.mathDisplayText,!val&&s.mathPlaceholder]}>
              {val || translate("Tahminini gir…")}
            </Text>
          </View>

          {/* Sayısal Tuş Takımı */}
          <View style={s.numPadGrid}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
              <Tap
                key={k}
                accessibilityRole="button"
                accessibilityLabel={k==='⌫'?translate('Son rakamı sil'):k==='C'?translate('Temizle'):k}
                disabled={busy||data.room.paused}
                color={alpha(colors.cyan, 0.34)}
                accent={colors.cyan}
                scaleTo={0.88}
                onPress={() => (k === 'C' ? clear() : k === '⌫' ? backspace() : pressDigit(k))}
                style={[
                  s.numPadKey,
                  (k === 'C' || k === '⌫') && s.numPadActionKey,
                ]}
              >
                <Text display style={[s.numPadKeyText, (k === 'C' || k === '⌫') && { color: colors.cyan }]}>
                  {k}
                </Text>
              </Tap>
            ))}
          </View>

          <Btn
            size="md" title={translate("Tahmini Gönder")}
            icon="send"
            tone="success"
            disabled={!val||data.room.paused}
            loading={busy}
            onPress={handleSend}
          />
        </View>
      )}
      </Card>
      {live && guessesCard}
    </View>
  );
}

const s = StyleSheet.create({
  mathTimingRow:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:10,borderTopWidth:1,borderTopColor:colors.border},
  mathTaskBand:{backgroundColor:'transparent',padding:0,paddingBottom:4},
  mathGameCard:{gap:14,padding:14,borderRadius:18,borderColor:'#34364D'},
  mathQuestion:{gap:8},
  mathQuestionDivider:{paddingBottom:14,borderBottomWidth:1,borderBottomColor:'#34364D'},
  mathPrompt:{color:colors.text,fontSize:20,lineHeight:28,fontWeight:'700',textAlign:'left'},
  mathPlaceholder:{fontSize:16,lineHeight:24,fontWeight:'400',color:colors.muted},
  taskBand: {flexDirection:'row',alignItems:'flex-start',gap:10,backgroundColor:alpha(colors.mint,0.09),borderRadius:16,padding:14},
  taskText: {flex:1,color:colors.textSoft,fontSize:15,lineHeight:22},
  lineResultOverlay: { marginTop: 14, borderWidth: 2, borderRadius: 24, paddingVertical: 30, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', gap: 14, overflow: 'hidden', minHeight: 280 },
  lineResultIcon: { width: 84, height: 84, borderRadius: 42, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0A1727' },
  lineResultText: { color: '#F1F5FF', fontSize: 17, lineHeight: 25, fontWeight: '700', textAlign: 'center' },
  lineResultTeam: { fontSize: 15, fontWeight: '800', textAlign: 'center' },

  scroll: { gap: 14, paddingBottom: 36, paddingTop: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  header: { gap: 4, marginTop: 2 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  bigIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: alpha(colors.magenta, 0.12),
    borderWidth: 1,
    borderColor: alpha(colors.magenta, 0.4),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  pongBriefingHeader: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 12 },
  pongBriefingTitle: { flex: 1, minWidth: 0 },
  briefingCard: { alignItems: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 16 },
  briefingCountdown: { color: colors.text, fontSize: 58, fontWeight: '900', lineHeight: 66 },

  // Refleks
  reflexWrap: { alignItems: 'center', gap: 20, paddingVertical: 10 },
  ringOuter: { padding: 10 },
  ringMid: { width: 270, height: 270, borderRadius: 135, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  reflexBtn: {
    width: 218,
    height: 218,
    borderRadius: 109,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.35)',
    shadowOpacity: 0.7,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 0 },
    elevation: 14,
  },
  reflexFill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  reflexSheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '45%', backgroundColor: 'rgba(255,255,255,0.18)' },
  reflexText: { color: '#FFFFFF', fontSize: 38, fontWeight: '900', letterSpacing: 1 },
  reflexMs: { color: colors.text, fontSize: 32, fontWeight: '900' },

  // Genel oyun konteyneri
  gameContainer: { alignItems: 'center', gap: 16, padding: 20 },
  gameInstruction: { color: colors.textSoft, fontSize: 15, fontWeight: '700', textAlign: 'center', paddingHorizontal: 12 },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 100,
    borderWidth: 1,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  statusBannerText: { fontSize: 13, fontWeight: '700' },
  memoryResultRow: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, borderRadius: 8, backgroundColor: colors.inset },
  paused: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10, backgroundColor: 'rgba(5, 10, 20, 0.95)', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 },

  // Hafıza grid
  memoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', width: '100%' },
  memoryCard: {
    width: '30%',
    backgroundColor: colors.inset,
    borderWidth: 1.5,
    borderColor: colors.borderLight,
    borderRadius: 20,
    paddingVertical: 16,
    alignItems: 'center',
    gap: 6,
  },
  memoryCardActive: {
    backgroundColor: alpha(colors.mint, 0.2),
    borderColor: colors.mint,
    shadowColor: colors.mint,
    shadowOpacity: 0.8,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
    transform: [{ scale: 1.06 }],
  },
  memoryName: { color: colors.muted, fontSize: 12.5, fontWeight: '700' },
  stepBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  stepBadgeText: { color: '#05281A', fontSize: 13, fontWeight: '900' },

  // Denge
  balanceTrack: {
    width: '100%',
    height: 54,
    backgroundColor: colors.inset,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 27,
    position: 'relative',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  safeZone: {
    position: 'absolute',
    left: '35%',
    width: '30%',
    top: 0,
    bottom: 0,
    backgroundColor: alpha(colors.mint, 0.16),
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: alpha(colors.mint, 0.5),
  },
  balancePointer: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    marginLeft: -13,
    borderWidth: 3,
    borderColor: '#fff',
    shadowOpacity: 0.9,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  nudgeRow: { flexDirection: 'row', gap: 12, width: '100%' },

  // Ortak elemanlar
  progressWrap: { gap: 8, marginTop: 2 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusText: { color: colors.textSoft, fontSize: 16, fontWeight: '800' },
  winnerCard: { alignItems: 'center', gap: 10, paddingVertical: 24, marginTop: 4 },
  playerVoteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 14,
  },
  playerVoteCardSelected: {
    borderColor: alpha(colors.mint, 0.7),
    backgroundColor: alpha(colors.mint, 0.1),
  },
  playerNickText: { color: colors.text, fontSize: 15, fontWeight: '700' },
  playerTeamText: { fontSize: 11, fontWeight: '700' },
  voteRadio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.borderLight,
    backgroundColor: colors.inset,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voteRadioSelected: { borderColor: colors.mint, backgroundColor: colors.mint },
  promptCard: { alignItems: 'center', gap: 12 },
  prompt: { color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center', lineHeight: 30 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resName: { color: colors.text, fontWeight: '700', fontSize: 14 },
  resPct: { fontWeight: '900', fontSize: 16 },

  // Matematik ve sayı tahmini
  mathAnswerRow: {flexDirection:'row',alignItems:'center',gap:8,padding:8,borderRadius:10,backgroundColor:alpha(colors.mint,0.12)},
  mathAnswerLabel: {flex:1,color:colors.mint,fontSize:12,fontWeight:'900'},
  mathAnswerValue: {color:colors.text,fontSize:23,fontWeight:'900'},
  mathDisplay: {
    backgroundColor: colors.inset,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'flex-start',
    justifyContent: 'center',
    minHeight: 48,
  },
  mathDisplayText: { fontSize: 26, fontWeight: '700', color: colors.text },
  numPadGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  numPadKey: {
    width: '30%',
    height: 48,
    borderRadius: 11,
    backgroundColor: '#292C43',
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numPadActionKey: {
    backgroundColor: '#292C43',
  },
  numPadKeyText: { fontSize: 22, fontWeight: '800', color: colors.text },
  guessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'transparent',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 0,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  guessBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
});

