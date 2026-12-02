import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { format, translate } from '../lib/i18n';
import { colors } from '../lib/theme';
import { minigameVariant } from '../lib/minigameVariant';
import type { MinigameKind } from '../lib/types';
import { Btn, Card, Muted, Text } from './ui';

export function GamePractice({ kind, id = '', rotated=false }: { kind: MinigameKind; id?: string; rotated?:boolean }) {
  const [open, setOpen] = useState(false);
  return <View style={{ gap: 10 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={translate('Puanı etkilemeyen deneme')} accessibilityState={{ expanded: open }} style={[styles.open,kind==='pong'&&{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:15,paddingVertical:14,borderRadius:14,borderWidth:1,borderColor:'#34364D',backgroundColor:'#1B1E33'}]}
      onPress={() => setOpen(value => !value)}>
      <Text style={kind==='pong'?{flex:1,color:colors.text,fontSize:14,lineHeight:21}:{color:colors.cyan}}>{translate("Puanı etkilemeyen deneme")}{kind!=='pong'&&(open ? ' ⌃' : ' ⌄')}</Text>
      {kind==='pong'&&<Ionicons name={open?'chevron-up':'chevron-down'} size={18} color={colors.muted}/>}
    </Pressable>
    {open && <PracticeBoard rotated={rotated} kind={kind} variant={minigameVariant(kind, id)} />}
  </View>;
}

function PracticeBoard({ kind, variant,rotated=false }: { kind: MinigameKind; variant: string;rotated?:boolean }) {
  const [started, setStarted] = useState(false);
  const [position, setPosition] = useState(20);
  const [feedback, setFeedback] = useState('');
  const [signal, setSignal] = useState(false);
  const [choice, setChoice] = useState<number[]>([]);
  const startedAt = useRef(0);
  const positionRef = useRef(20);
  const movement = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopMovement = () => {
    if (movement.current) clearInterval(movement.current);
    movement.current = null;
  };
  useEffect(() => () => { if (movement.current) clearInterval(movement.current); }, []);
  useEffect(() => {
    if (!started || kind !== 'tug_of_war') return;
    const timer = setInterval(() => {
      const next = 10 + ((Date.now() - startedAt.current) % 2200) / 2200 * 80;
      positionRef.current = next;
      setPosition(next);
    }, 40);
    return () => clearInterval(timer);
  }, [started, kind]);
  useEffect(() => {
    if (!started || kind !== 'reflex' || variant !== 'reflex') return;
    const timer = setTimeout(() => { startedAt.current = performance.now(); setSignal(true); }, 1200 + Math.random() * 1200);
    return () => clearTimeout(timer);
  }, [started, kind, variant]);

  const start = () => {
    startedAt.current = Date.now();
    setFeedback('');
    setSignal(false);
    setStarted(true);
  };
  const finish = (message: string) => {
    setStarted(false);
    setSignal(false);
    setFeedback(message);
  };
  if (kind === 'tug_of_war') return <Card style={{ gap: 14 }}>
    <Muted>{translate("İbre hedefteyken Çek düğmesine dokun.")}</Muted>
    <View style={styles.gauge}>
      <View style={styles.track}><View style={styles.target} /></View>
      <View style={[styles.needle, { left: position + '%' as `${number}%` }]} />
    </View>
    <Btn tone="ghost" title={started ? translate("Çek") : translate("Denemeyi başlat")} onPress={() => {
      if (!started) { start(); return; }
      finish(positionRef.current >= 58 && positionRef.current <= 82
        ? translate("İsabet! Gerçek oyunda takımına kuvvet kazandırırsın.")
        : translate("Hedefin dışında kaldı. Tekrar deneyebilirsin."));
    }} />
    {!!feedback && <Muted>{feedback}</Muted>}
  </Card>;
  if (kind === 'pong') {
    const move = (direction: number) => {
      stopMovement();
      movement.current = setInterval(() => setPosition(value => Math.max(0, Math.min(100, value + direction * 4))), 35);
    };
    return <Card style={{ gap: 12 }}>
      <Muted>{rotated?translate('Üstteki çubuğu sağa veya sola hareket ettirmek için basılı tut.'):translate('Soldaki çubuğu hareket ettirmek için basılı tut.')}</Muted>
      <View style={styles.pong}>
        <Text style={[styles.you,rotated&&{top:35}]}>{translate("SEN")}</Text>
        <View style={[styles.paddle,rotated?{top:12,left:`${8+position*0.65}%`,width:42,height:7}:{ top: 24 + position * 0.7 }]} />
        <View style={[styles.otherPaddle,rotated?{bottom:12,left:'50%',width:42,height:7}:{top:65,right:12,width:7,height:42}]} />
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {([-1, 1] as const).map(direction => <Pressable key={direction} style={styles.move}
          accessibilityRole="button" accessibilityLabel={rotated?(direction===-1?translate("Sol"):translate("Sağ")):direction === -1 ? translate("Yukarı") : translate("Aşağı")}
          onPressIn={() => move(direction)} onPressOut={stopMovement}>
          <Ionicons name={rotated?(direction===-1?'arrow-back':'arrow-forward'):direction===-1?'arrow-up':'arrow-down'} size={24} color={colors.text} style={styles.directionIcon} />
        </Pressable>)}
      </View>
    </Card>;
  }
  if (kind === 'reflex' && variant === 'reflex') return <Card style={{ gap: 12 }}>
    <Muted>{translate("Düğme yeşil olunca dokun. Gerçek oyunda beş denemenin ortalaması alınır.")}</Muted>
    <Btn title={!started ? translate("Denemeyi başlat") : signal ? translate("BAS!") : translate("BEKLE")}
      tone={signal ? 'success' : 'ghost'} onPress={() => {
        if (!started) { start(); return; }
        finish(signal ? format("Tepkin: {0} ms", Math.round(performance.now() - startedAt.current))
          : translate("Çok erken! Bekle…"));
      }} />
    {!!feedback && <Muted>{feedback}</Muted>}
  </Card>;
  if (kind === 'memory' || kind === 'reflex' && variant === 'memory') return <Card style={{ gap: 12 }}>
    <Muted>{translate("Örnekteki sırayı tekrarla: 1 → 3 → 2")}</Muted>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {[1, 2, 3].map(value => <Pressable key={value} accessibilityRole="button" style={styles.move}
        onPress={() => {
          const next = [...choice, value];
          if (next[next.length - 1] !== [1, 3, 2][next.length - 1]) {
            setChoice([]); setFeedback(translate("Sıra farklı. Tekrar dene.")); return;
          }
          setChoice(next.length === 3 ? [] : next);
          setFeedback(next.length === 3 ? translate("Doğru sıra!") : next.join(' → '));
        }}><Text style={{ color: colors.text }}>{value}</Text></Pressable>)}
    </View>
    {!!feedback && <Muted>{feedback}</Muted>}
  </Card>;
  const sample = kind === 'math_guess' ? translate("Örnek: 2 × 3 = 6. Cevabı tuş takımından yazıp gönder.")
    : kind === 'line_connect' ? translate("Aynı renkteki iki noktayı parmağınla sürükleyerek birleştir. Diğer çizgilerin üzerinden geçme.")
    : kind === 'survivor_memory' ? translate("Önce renkleri ezberle. Sonra kaptan yeşil fayansı seçer; takım arkadaşları yolu hatırlatır.")
    : kind === 'social_guess' ? translate("Soruda anlatılan kişiyi seçip ona dokun. Oyun başladığında kendi oyunu vereceksin.")
    : kind === 'song_complete' ? translate("Şarkı adındaki eksik kısmı tamamla ve cevabını gönder.")
    : translate("Göstergeyi hedef bölgede tutmak için yön düğmelerini kullan.");
  return <Card><Muted>{sample}</Muted></Card>;
}
const styles = StyleSheet.create({
  open: { minHeight: 44, justifyContent: 'center' },
  gauge: { height: 38, justifyContent: 'center' },
  track: { height: 12, backgroundColor: colors.surfaceElevated, borderRadius: 10 },
  target: { position: 'absolute', left: '58%', width: '24%', height: 12, backgroundColor: colors.mint, borderRadius: 10 },
  needle: { position: 'absolute', top: 0, bottom: 0, width: 4, borderRadius: 4, backgroundColor: colors.text },
  pong: { height: 150, backgroundColor: colors.bg2, borderRadius: 16 },
  paddle: { position: 'absolute', width: 7, height: 42, backgroundColor: colors.teamA, left: 12, borderRadius: 6 },
  otherPaddle: { position: 'absolute', backgroundColor: colors.teamB, borderRadius: 6 },
  you: { position: 'absolute', top: 5, left: 10, fontSize: 11, color: colors.teamA },
  directionIcon: {width:24,height:24,lineHeight:24,textAlign:'center'},
  move: { flex: 1, flexBasis:0, minHeight: 48, backgroundColor: colors.bg2, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
