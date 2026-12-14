import { translate } from './i18n';

export const getGameStyles = () => [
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
