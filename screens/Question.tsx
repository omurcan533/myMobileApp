import { GamePreparation } from '../components/GamePreparation';
import { RoundOutcome } from '../components/RoundOutcome';
import { CountdownOverlay } from '../components/CountdownOverlay';
import { translate, useLanguage, format } from '../lib/i18n';
import React, { useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {PlayHeader,PlayArea} from '../components/PlayHeader';
import { Scoreboard } from '../components/Scoreboard';
import {useNextShortcut} from '../components/NextShortcut';
import {
  Btn, Card, Chip, CoinPill, Eyebrow, Input, Muted, Screen, Sheet, Tap, Title, Text, useToast,
} from '../components/ui';
import { useNow } from '../hooks/useNow';
import { api } from '../lib/api';
import { currentRound, effNow, secondsLeft } from '../lib/selectors';
import { alpha, colors, gradients, teamColor, teamName } from '../lib/theme';
import { soundFx } from '../lib/soundEffects';
import { haptic } from '../lib/haptics';
import type { Answer, Ctx, Round } from '../lib/types';

const answerSeconds = (answer: Answer, round: Round) =>
  ((answer.elapsed_ms ?? Math.max(0, Date.parse(answer.created_at) - Date.parse(round.opens_at ?? answer.created_at))) / 1000).toFixed(2);

export function QuestionScreen({ ctx }: { ctx: Ctx }) {
  return <QuestionRound key={currentRound(ctx.data.rounds)?.id ?? 'waiting'} ctx={ctx} />;
}

function QuestionRound({ ctx }: { ctx: Ctx }) {
  useLanguage();
  const { data, me, catalog } = ctx;
  const { room } = data;
  const now = effNow(room, useNow());
  const round = useMemo(() => currentRound(data.rounds), [data.rounds]);
  const {anchorRef,viewportRef,measure}=useNextShortcut(me.is_host&&round?.status==='resolved',round?.id);
  const advancing=useRef<string|null>(null);
  const [areaHeight,setAreaHeight]=useState(500);
  const [text, setText] = useState('');
  const [final, setFinal] = useState('');
  const [showResultDetails, setShowResultDetails] = useState(false);
  const [confirmAnswer, setConfirmAnswer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();


  const myTeam = data.teams.find((t) => t.side === me.team_side);
  const prize = round ? catalog[round.piece_id] : undefined;

  if (!round) {
    return (
      <Screen>
        <Scoreboard ctx={ctx} />
        <View style={s.center}>
          <View style={s.bigIcon}><Ionicons name="film" size={40} color={colors.cyan} /></View>
          <Title size={26}>{translate("Hazır mısın?")}</Title>
          <Muted>{translate("İlk soru birazdan geliyor…")}</Muted>
        </View>
      </Screen>
    );
  }

  const isOpen = round.status === 'open';
  const isPreparing = isOpen && !round.opens_at;
  const roundTitle = round.kind === 'anagram' ? translate("Harf Bulmacası")
    : round.kind === 'social' ? translate("Grup Oylaması") : translate("Bilmece");
  const captainName = data.players.find(player => player.team_side === me.team_side && player.is_captain)?.nickname ?? translate("Kaptan");
  const task = round.kind === 'anagram'
    ? translate("Harfleri düzenle. Doğru cevabı ilk gönderen takımına parça kazandırır.")
    : me.is_captain ? translate("Kaptansın. Takımının cevabını sen gönder.")
      : format("Fikrini kaptanın {0} oyuncusuna öner.", captainName);

  if (isPreparing) {
    const instructions = round.kind === 'anagram'
      ? translate("Karışık harfleri çöz ve cevabı en hızlı şekilde yaz. İlk doğru cevap takımına parça kazandırır.")
      : round.kind === 'social'
        ? translate("Oyunculardan birini seçip takımına öner. Kaptan, takımın adına nihai cevabı gönderir.")
        : translate("Tahminini önce takımına öner. Kaptan doğru cevabı gönderir; yanlış cevap parçayı rakibe verir.");
    const startQuestion = async () => {
      if (!me.is_host || room.paused || busy) return;
      setBusy(true);
      try { await api.confirmBriefing(room.id); }
      catch (error) { show((error as Error).message, 'error'); }
      finally { setBusy(false); }
    };
    return <Screen>
      <GamePreparation ctx={ctx} stageKey={'round:' + round.id} title={roundTitle}
        task={task} rules={instructions} busy={busy} disabled={room.paused} onStart={startQuestion} />
      {toast}
    </Screen>;
  }

  const left = secondsLeft(round.closes_at, now, round.opens_at);
  const total = round.opens_at && round.closes_at ? (Date.parse(round.closes_at) - Date.parse(round.opens_at)) / 1000 : 1;
  const lockedLeft = me.locked_until ? Math.max(0, (Date.parse(me.locked_until) - now) / 1000) : 0;
  const suggestions = data.answers.filter((a) => a.round_id === round.id && a.side === me.team_side && !a.is_final);
  const showHint = isOpen && round.hints.length > 0 && left < total / 2;
  const continueAt = round.resolved_at ? Date.parse(round.resolved_at) + 3000 : 0;
  const continueReady = !isOpen && !!round.resolved_at && now >= continueAt;

  // ---- Harf kredisi: cevap maskesi + satın alınan harfler ----
  const credits = myTeam?.credits ?? 0;
  const myReveals = data.reveals.filter((r) => r.round_id === round.id && r.side === me.team_side);
  const maskChars = round.answer_mask ? Array.from(round.answer_mask) : [];
  const slots = maskChars.map((ch, i) => {
    if (ch !== '_') return { ch, known: true, bought: false, sep: !/[a-z0-9çğıöşüâîû]/i.test(ch) };
    const r = myReveals.find((x) => x.pos === i + 1);
    return { ch: r ? r.letter : '', known: !!r, bought: !!r, sep: false };
  });
  const hiddenLeft = slots.filter((x) => !x.known && !x.sep).length;
  const canBuy = isOpen && !!round.opens_at && now >= Date.parse(round.opens_at) && !room.paused && credits > 0 && hiddenLeft > 1;

  const buyLetter = () =>
    run(async () => {
      await api.buyLetter(round.id);
      soundFx.pop();
      haptic.light();
    });

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { show((e as Error).message, 'error'); } finally { setBusy(false); }
  };

  const submit = () => {
    const body = text.trim();
    if (!body || busy || room.paused || (round.opens_at && now < Date.parse(round.opens_at))) return;
    run(async () => {
      const r = await api.submitAnswer(round.id, body);
      setText('');
      if (r.correct === false) {
        soundFx.wrong();
        haptic.error();
        show(translate("Yanlış! 3 saniye bekle."), 'error');
      } else if (r.suggested) {
        soundFx.click();
        haptic.light();
        show(translate("Öneri takımına iletildi"), 'success');
      } else if (r.correct === true) {
        soundFx.correct();
        haptic.success();
      }
    });
  };

  const sendFinal = (body: string) => {
    const b = body.trim();
    if (!b) return;
    setConfirmAnswer(b);
  };

  const joker = () =>
    run(async () => {
      await api.playJoker(room.id);
      soundFx.cheer();
      haptic.success();
      show(translate("Joker kullanıldı! Soru çözüldü ve parça kazanıldı."), 'success');
    });
  const pause = () => run(async () => { await api.togglePause(room.id); });
  const continueGame = () => {
    if(!me.is_host||!continueReady||busy||room.paused||advancing.current===round.id)return;
    advancing.current=round.id;
    return run(async()=>{try{const result=await api.advanceHost(room.id);if(!result.advanced)advancing.current=null}catch(error){advancing.current=null;throw error}});
  };

  const roundAnswers = data.answers
    .filter(answer => answer.round_id === round.id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const winningAnswer = roundAnswers.find(answer => answer.is_correct && answer.side === round.winner_side);
  if (!isOpen) {
    const reason = winningAnswer
      ? format("{0} doğru cevabı gönderdi.", data.players.find(player => player.id === winningAnswer.player_id)?.nickname ?? translate("Oyuncu"))
      : round.winner_side ? translate("Yanlış son cevap nedeniyle parça diğer takıma geçti.")
        : translate("Süre içinde doğru cevap gelmedi.");
    return <Screen>
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View ref={anchorRef} collapsable={false} onLayout={measure}>
          <RoundOutcome ctx={ctx} winner={round.winner_side} reason={reason}
            reward={format("+{0} puan", {base:1,body:2,roof:3}[round.tier])} prize={prize}
            nextLabel={translate("Sıradaki aşamaya geç")}
            onContinue={me.is_host ? continueGame : undefined}
            disabled={!continueReady || busy || room.paused} busy={busy}>
            <View style={{gap:6}}>
              <Text style={s.revealedLabel}>{translate("Doğru Cevap")}</Text>
              <Text display style={s.revealedText}>{round.revealed_answer}</Text>
            </View>
          </RoundOutcome>
        </View>
        <Btn title={showResultDetails ? translate("Ayrıntıları gizle") : translate("Gönderilen Cevaplar")} tone="ghost" size="sm" onPress={()=>setShowResultDetails(value=>!value)} />
        {showResultDetails && <View style={{gap:10}}>
          {roundAnswers.map(answer=>{
            const player=data.players.find(item=>item.id===answer.player_id);
            return <Card key={answer.id} style={{gap:6}}>
              <Text style={{color:teamColor(answer.side)}}>{player?.nickname ?? translate("Oyuncu")} · {answerSeconds(answer,round)} {translate("sn")}</Text>
              <Text>{answer.body}</Text>
            </Card>;
          })}
          {!roundAnswers.length && <Muted>{translate("Bu turda kayıtlı cevap bulunmuyor.")}</Muted>}
          <Scoreboard ctx={ctx}/>
        </View>}
      </ScrollView>
      {toast}
    </Screen>;
  }
  return (
    <Screen key={round.id+String(isOpen)} active={isOpen}>
      {isOpen&&<PlayHeader ctx={ctx} left={left} label={roundTitle} instructions={translate("Cevabını yazıp gönder. Bilmece ve grup sorularında takımın nihai cevabını kaptan gönderir. Takım kartlarına dokunarak puan, parça ve kredi detaylarını görebilirsin.")} onPause={pause} onJoker={myTeam&&(myTeam.jokers_left??0)>0&&!!round.opens_at&&now>=Date.parse(round.opens_at)&&!room.paused?joker:undefined} busy={busy}/>}
      <KeyboardAvoidingView onLayout={e=>setAreaHeight(e.nativeEvent.layout.height)} style={{ flex: 1,minHeight:0 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
       <PlayArea active={isOpen} viewportRef={viewportRef} onLayout={measure}>
        <ScrollView key={round.id+':'+String(isOpen)} onScroll={measure} onContentSizeChange={measure} scrollEventThrottle={16} style={{flex:1,minHeight:0}} contentContainerStyle={[s.scroll,isOpen&&{gap:8,paddingTop:0,paddingBottom:8}]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={s.taskBand}>
            <Ionicons name={round.kind==='anagram'?'shuffle':me.is_captain?'ribbon':'bulb-outline'} size={20} color={colors.mint}/>
            <Text style={s.taskText}>{task}</Text>
          </View>
          {/* ================= SORU KARTI ================= */}
          <Card accent={colors.mint} style={[s.questionCard,isOpen&&{padding:10,gap:8}]}>

            <View style={{alignSelf:'stretch',alignItems:'center'}}>
            {round.kind === 'anagram' ? (
              <View style={s.tiles}>
                {Array.from(round.prompt.toLocaleUpperCase(room.game_language === 'en' ? 'en-US' : 'tr-TR')).map((ch, i) =>
                  ch === ' ' ? (
                    <View key={i} style={{ width: 14 }} />
                  ) : (
                    <LinearGradient key={i} colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.tile}>
                      <View style={s.tileSheen} />
                      <Text display style={s.tileText}>{ch}</Text>
                    </LinearGradient>
                  ),
                )}
              </View>
            ) : (
              <Text display style={s.riddle}>{round.prompt}</Text>
            )}

            </View>
            {isOpen && round.kind !== 'social' && slots.length > 0 && (
              <View style={s.slotsWrap}>
                <Text style={s.slotsLabel}>{translate("CEVAP")}</Text>
                <View style={s.slotsRow}>
                  {slots.map((sl, i) =>
                    sl.sep ? (
                      <Text key={i} style={s.sepChar}>{sl.ch === ' ' ? '' : sl.ch}</Text>
                    ) : (
                      <View
                        key={i}
                        style={[s.slot, sl.known && s.slotKnown, sl.bought && s.slotBought]}
                      >
                        <Text display style={[s.slotText, sl.bought && { color: colors.cyan }]}>
                          {sl.known ? sl.ch.toLocaleUpperCase(room.game_language === 'en' ? 'en-US' : 'tr-TR') : ''}
                        </Text>
                      </View>
                    ),
                  )}
                </View>
              </View>
            )}

            {isOpen && round.kind !== 'social' && (
              <View style={s.creditRow}>
                <CoinPill value={credits} label={translate("kredi")} />
                {slots.length > 0 && (
                  <Btn
                    title={translate("Harf Al (1)")}
                    icon="search"
                    tone="violet"
                    size="sm"
                    disabled={!canBuy || busy}
                    onPress={buyLetter}
                  />
                )}
              </View>
            )}

            {showHint && (
              <View style={s.hintBox}>
                <Ionicons name="bulb" size={16} color={colors.cyan} />
                <Text style={s.hintText}>{translate("İpucu:")} {round.hints[0]}</Text>
              </View>
            )}
          </Card>



          {/* ================= CEVAP GİRİŞİ ================= */}
          {
            round.kind === 'social' ? (
              <View style={{ gap: 12 }}>
                <Card style={{ gap: 12 }}>
                  <Eyebrow icon="people" color={colors.violet}>{translate("Odadaki Oyuncular (Şıklar)")}</Eyebrow>
                  <ScrollView nestedScrollEnabled style={{maxHeight:Math.max(120,areaHeight-330)}} contentContainerStyle={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
                    {data.players.map((p) => {
                      const isSelected = (me.is_captain ? final : text) === p.nickname;
                      const pColor = teamColor(p.team_side);
                      const pSuggestions = suggestions.filter((sug) => sug.body.trim().toLowerCase() === p.nickname.trim().toLowerCase()).length;
                      return (
                        <Tap
                          color={alpha(pColor, 0.3)}
                          accent={pColor}
                          scaleTo={0.96}
                          key={p.id}
                          onPress={() => {
                            soundFx.click();
                            haptic.light();
                            if (me.is_captain) {
                              setFinal(p.nickname);
                              sendFinal(p.nickname);
                            } else {
                              setText(p.nickname);
                              run(async () => {
                                const r = await api.submitAnswer(round.id, p.nickname);
                                if (r.suggested) {
                                  soundFx.pop();
                                  haptic.medium();
                                  show(format("{0} önerisi takıma iletildi", p.nickname), 'success');
                                }
                              });
                            }
                          }}
                          style={[
                            s.socialPlayerCard,{width:'48%',padding:6,minHeight:60,gap:5},
                            isSelected && s.socialPlayerCardSelected,
                          ]}
                        >
                          
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <View style={{ alignItems: 'flex-start', gap: 3 }}>
                              <Text numberOfLines={2} style={[s.socialNickText,{fontSize:12,flexShrink:1}]}>{p.nickname}{p.id === me.id ? translate(" (Sen)") : ''}</Text>
                              {pSuggestions > 0 && (
                                <Chip label={format("{0} öneri", pSuggestions)} color={colors.cyan} size="sm" icon="chatbubbles" />
                              )}
                            </View>
                            <Text style={[s.socialTeamText, { color: pColor }]}>{teamName(p.team_side)}</Text>
                          </View>
                          <View style={[s.socialRadio, isSelected && s.socialRadioSelected]}>
                            {isSelected && <Ionicons name="checkmark" size={14} color="#05281A" />}
                          </View>
                        </Tap>
                      );
                    })}
                  </ScrollView>
                  {me.is_captain ? (
                    <Muted style={{ textAlign: 'center', fontSize: 13, marginTop: 4 }}>
                       {translate("Bir oyuncuya dokunup takımının nihai cevabı olarak onayla.")} </Muted>
                  ) : (
                    <Muted style={{ textAlign: 'center', fontSize: 13, marginTop: 4 }}>
                       {translate("Bir oyuncuya dokunarak Kaptanına öneride bulun.")} </Muted>
                  )}
                </Card>
              </View>
            ) : round.kind === 'anagram' ? (
              <View style={{ gap: 12 }}>
                <Input
                  icon="create"
                  value={text}
                  onChangeText={setText}
                  onSubmitEditing={submit}
                  placeholder={translate("Cevabın…")}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={80}
                  editable={lockedLeft <= 0}
                />
                <Btn
                  title={lockedLeft > 0 ? format("{0} sn bekle", Math.ceil(lockedLeft)) : translate("Cevabı Gönder")}
                  icon={lockedLeft > 0 ? 'hourglass' : 'send'}
                  tone="success"
                  disabled={lockedLeft > 0 || !text.trim()}
                  loading={busy}
                  onPress={submit}
                />
              </View>
            ) : (
              <View style={{ gap: 12 }}>

                <Input
                  icon="create"
                  value={me.is_captain ? final : text}
                  onChangeText={me.is_captain ? setFinal : setText}
                  placeholder={me.is_captain ? translate("Nihai cevap (Kaptan)…") : translate("Tahminini yaz…")}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={80}
                />
                {me.is_captain ? (
                  <Btn
                    title={translate("Takım cevabını gönder")}
                    tone="primary"
                    icon="shield-checkmark"
                    disabled={!final.trim()}
                    loading={busy}
                    onPress={() => sendFinal(final)}
                  />
                ) : (
                  <Btn
                    title={translate("Kaptana öner")}
                    tone="violet"
                    icon="chatbubble-ellipses"
                    disabled={!text.trim()}
                    loading={busy}
                    onPress={submit}
                  />
                )}
                {suggestions.length > 0 && (
                  <Card style={{ gap: 10 }}>
                    <Eyebrow icon="chatbubbles" color={colors.muted}>{translate("Takım tahminleri")}</Eyebrow>
                    <View style={s.chips}>
                      {suggestions.map((a) => {
                        const who = data.players.find((p) => p.id === a.player_id)?.nickname ?? '?';
                        return (
                          <Tap
                            key={a.id}
                            disabled={!me.is_captain}
                            color={alpha(colors.cyan, 0.32)}
                            accent={colors.cyan}
                            scaleTo={0.93}
                            onPress={() => sendFinal(a.body)}
                            style={[s.chip, me.is_captain && { borderColor: alpha(colors.cyan, 0.5) }]}
                          >
                            <Text style={s.chipText}>{a.body}</Text>
                            <Text style={s.chipWho}>{who} · {answerSeconds(a, round)}  {translate("sn")}</Text>
                          </Tap>
                        );
                      })}
                    </View>
                    {me.is_captain && (
                      <Muted style={{ fontSize: 12 }}>{translate("Bir tahmine dokun → takım adına gönder.")}</Muted>
                    )}
                  </Card>
                )}

              </View>
            )
          }
        </ScrollView>
        <CountdownOverlay until={round.opens_at} now={now} paused={room.paused} pausedAt={room.paused_at} />
       </PlayArea>
      </KeyboardAvoidingView>

      {/* ================= OYUN DURAKLATILDI ================= */}
      {room.paused && (
        <View style={s.paused}>
          <View style={s.bigIcon}><Ionicons name="pause" size={40} color={colors.cyan} /></View>
          <Title size={26}>{translate("Oyun Duraklatıldı")}</Title>
          <Muted>{translate("Kaptanlar dilediğinde devam ettirebilir.")}</Muted>
          {me.is_captain && (
            <Btn title={translate("Devam Et")} icon="play" tone="success" onPress={pause} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          )}
        </View>
      )}

      {/* ================= KAPTAN ONAY ================= */}
      <Sheet centered visible={!!confirmAnswer} onClose={() => setConfirmAnswer(null)}>
        <View style={s.warnCircle}>
          <Ionicons name="warning" size={30} color={colors.gold} />
        </View>
        <Title size={21} style={{ textAlign: 'center' }}>{translate("Takım Adına Gönderilsin mi?")}</Title>
        <View style={s.answerPreviewBox}>
          <Text display style={s.confirmBody}>“{confirmAnswer}”</Text>
        </View>
        <Muted style={{ textAlign: 'center' }}>
          {round.kind === 'social'
            ? translate("Takımının ortak seçimi olarak onaylanacak ve parça takımına kazandırılacak!")
            : translate("Dikkat: Cevap yanlışsa bu yapı parçası doğrudan rakip takıma devredilir!")}
        </Muted>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 8, alignSelf: 'stretch' }}>
          <Btn title={translate("Vazgeç")} tone="ghost" size="md" style={{ flex: 1 }} onPress={() => setConfirmAnswer(null)} />
          <Btn
            title={translate("Gönder")}
            icon={round.kind === 'social' ? 'checkmark-circle' : 'rocket'}
            tone={round.kind === 'social' ? 'success' : 'danger'}
            size="md"
            loading={busy}
            style={{ flex: 1 }}
            onPress={() => {
              const ans = confirmAnswer;
              if (!ans) return;
              setConfirmAnswer(null);
              run(async () => {
                await api.submitFinal(round.id, ans);
                setFinal('');
              });
            }}
          />
        </View>
      </Sheet>

      {toast}
    </Screen>
  );
}

const s = StyleSheet.create({
  scroll: { gap: 14, paddingBottom: 36, paddingTop: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  bigIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: alpha(colors.cyan, 0.12),
    borderWidth: 1,
    borderColor: alpha(colors.cyan, 0.4),
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  briefingWrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 2 },
  briefingCard: { width: '100%', maxWidth: 420, alignItems: 'center', gap: 10, paddingVertical: 16 },
  briefingCountdown: { color: colors.text, fontSize: 64, fontWeight: '900', lineHeight: 72 },

  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  metaLeft: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', flexShrink: 1 },

  taskBand: {flexDirection:'row',alignItems:'flex-start',gap:10,backgroundColor:alpha(colors.mint,0.09),borderRadius:16,padding:14},
  taskText: {flex:1,color:colors.textSoft,fontSize:15,lineHeight:22},
  questionCard: { padding: 18, gap: 16, alignItems: 'center' },
  questionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 8 },
  prizeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: alpha(colors.gold, 0.12),
    borderWidth: 1,
    borderColor: alpha(colors.gold, 0.4),
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
  },
  prizeEmoji: { fontSize: 15 },
  prizeName: { color: colors.yellow, fontSize: 11, fontWeight: '700' },

  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 7, paddingVertical: 4 },
  tile: {
    width: 30,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#FFF1B8',
    shadowColor: colors.gold,
    shadowOpacity: 0.6,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  tileSheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '45%', backgroundColor: 'rgba(255,255,255,0.28)' },
  tileText: { color: '#4A2A00', fontSize: 21, fontWeight: '900' },
  riddle: { color: colors.text, fontSize: 21, fontWeight: '800', textAlign: 'center', lineHeight: 30, paddingHorizontal: 4 },

  hintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: alpha(colors.cyan, 0.08),
    borderWidth: 1,
    borderColor: alpha(colors.cyan, 0.3),
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 14,
    alignSelf: 'stretch',
  },
  hintText: { color: colors.cyan, fontWeight: '600', fontSize: 13, flex: 1 },

  slotsWrap: { alignItems: 'center', gap: 8, alignSelf: 'stretch' },
  slotsLabel: { color: colors.subtle, fontSize: 10, fontWeight: '700', letterSpacing: 2 },
  slotsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  slot: {
    width: 31,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.inset,
    borderWidth: 1.5,
    borderColor: colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotKnown: { backgroundColor: alpha(colors.gold, 0.08), borderColor: alpha(colors.gold, 0.4) },
  slotBought: { borderColor: alpha(colors.cyan, 0.6), backgroundColor: alpha(colors.cyan, 0.1) },
  slotText: { color: colors.yellow, fontSize: 18, fontWeight: '800' },
  sepChar: { color: colors.muted, fontSize: 18, fontWeight: '800', alignSelf: 'center', minWidth: 8, textAlign: 'center' },
  creditRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 10 },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: colors.inset,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chipText: { color: colors.text, fontWeight: '700', fontSize: 14 },
  chipWho: { color: colors.muted, fontSize: 11, fontWeight: '600' },

  socialPlayerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: alpha(colors.surface2, 0.7),
    borderWidth: 1,
    borderColor: alpha('#fff', 0.08),
    gap: 12,
  },
  socialPlayerCardSelected: {
    borderColor: colors.mint,
    backgroundColor: alpha(colors.mint, 0.08),
  },
  socialNickText: { color: colors.text, fontWeight: '700', fontSize: 15 },
  socialTeamText: { fontSize: 12, fontWeight: '600' },
  socialRadio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: alpha(colors.text, 0.25),
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialRadioSelected: {
    borderColor: colors.mint,
    backgroundColor: colors.mint,
  },

  resultCard: { alignItems: 'center', gap: 12, paddingVertical: 24, overflow: 'hidden' },
  finalAnswers: { width: '100%', gap: 7, marginTop: 4, padding: 10, borderRadius: 14, backgroundColor: colors.inset, borderWidth: 1, borderColor: colors.border },
  finalAnswerRow: { gap: 3, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, borderWidth: 1, backgroundColor: 'rgba(5,10,20,0.72)' },
  finalAnswerMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  finalAnswerSender: { flex: 1, color: colors.textSoft, fontSize: 10, fontWeight: '700' },
  finalAnswerBody: { fontSize: 16, fontWeight: '900' },
  resIcon: { width: 76, height: 76, borderRadius: 38, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  revealedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.inset,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  revealedLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  revealedText: { color: colors.yellow, fontSize: 17, fontWeight: '900' },

  captainRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  advanceCard: { gap: 10, paddingVertical: 12 },
  paused: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(5, 10, 20, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 10,
  },
  warnCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: alpha(colors.gold, 0.12),
    borderWidth: 1,
    borderColor: alpha(colors.gold, 0.45),
    alignItems: 'center',
    justifyContent: 'center',
  },
  answerPreviewBox: {
    backgroundColor: colors.inset,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignSelf: 'stretch',
  },
  confirmBody: { color: colors.yellow, fontSize: 22, fontWeight: '900', textAlign: 'center' },
});
