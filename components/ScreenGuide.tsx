import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, type ReactNode } from 'react';
import { useLanguage } from '../lib/i18n';
import { Btn, Muted, Sheet, Title } from './ui';

const key = 'screenGuide:v1';
const guides = {
  home: ['Oyuna başla', 'Oda kurabilir, davet koduyla katılabilir veya açık odaları inceleyebilirsin.', 'Start playing', 'Create a room, join with an invite code, or browse public rooms.'],
  lobby: ['Oyun odası', 'Oda kodunu arkadaşlarınla paylaş. Kurucu oyunları seçip takımları oluşturur.', 'Game lobby', 'Share the room code. The host selects games and forms teams.'],
  team_reveal: ['Takımlar ve kaptanlar', 'Sıran geldiğinde zarlarını at. Kaptanlar belirlenince takımını ve görevini göreceksin.', 'Teams and captains', 'Roll when it is your turn. Once captains are chosen, check your team and role.'],
  question: ['Bulmacalar ve oylamalar', 'Kuralları hazırlık ekranında oku. Bulmacalarda ilk doğru cevap takımına puan ve parça kazandırır.', 'Puzzles and polls', 'Read the rules before starting. In puzzles, the first correct answer wins points and a part for your team.'],
  minigame: ['Mini oyunlar', 'Hazırlıkta kontrolleri ve kuralları incele. Geri sayım bitince oyna.', 'Minigames', 'Check the controls and rules in preparation. Play when the countdown ends.'],
  building: ['Yaratığını inşa et', 'Mimar kazanılan parçaları yerleştirir. Takımın hazır olunca onay ver.', 'Build your creature', 'The architect places the parts you have earned. Confirm when your team is ready.'],
  voting: ['Oyunu ver', 'Yaratıkları incele ve favorine oy ver.', 'Cast your vote', 'Look at the creatures and vote for your favorite.'],
  results: ['Maç sonuçları', 'Puanları ve maç özetini gör. Yeni bir maç için rövanşa katılabilirsin.', 'Match results', 'Check scores and the match recap. Join the rematch to play again.'],
} as const;

export function resetScreenGuide() {
  return AsyncStorage.removeItem(key);
}

export function ScreenGuide({ screen, children, revision = 0, eligible = true, deferChildren = false }: {
  screen: keyof typeof guides; children: ReactNode; revision?: number; eligible?: boolean; deferChildren?: boolean;
}) {
  const en = useLanguage() === 'en';
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [seen, setSeen] = useState<string[]>([]);
  const [trTitle, trText, enTitle, enText] = guides[screen];
  useEffect(() => {
    let active = true;
    if (!eligible) return;
    void AsyncStorage.getItem(key).then(value => {
      const entries: string[] = value ? JSON.parse(value) : [];
      if (active) {
        setSeen(entries);
        setVisible(!entries.includes('*') && !entries.includes(screen));
        setLoaded(true);
      }
    }).catch(error => {
      console.warn(error);
      if (active) setLoaded(true);
    });
    return () => { active = false; };
  }, [eligible, revision, screen]);

  function dismiss(skipAll = false) {
    setVisible(false);
    void AsyncStorage.setItem(key, JSON.stringify(skipAll ? ['*'] : [...seen, screen])).catch(console.warn);
  }

  return <>
    {(!deferChildren || (loaded && !visible)) && children}
    <Sheet centered visible={visible && eligible} onClose={() => dismiss()}>
      <Title size={23}>{en ? enTitle : trTitle}</Title>
      <Muted>{en ? enText : trText}</Muted>
      <Btn title={en ? 'Got it' : 'Anladım'} onPress={() => dismiss()} />
      <Btn title={en ? 'Skip tutorial' : 'Rehberi atla'} tone="ghost" onPress={() => dismiss(true)} />
    </Sheet>
  </>;
}
