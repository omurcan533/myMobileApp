import { translate, format } from './i18n';
import type { Side } from './types';

/** Shared navy and violet palette with distinct, readable team colors. */
export const colors = {
  // Zemin
  bg: '#090E21',
  bg2: '#10132C',
  surface: '#151831',
  surface2: '#202744',
  surfaceElevated: '#2B3053',
  glass: '#151831',
  glassStrong: '#191C38',
  inset: '#10132C',

  // Çizgiler
  border: '#394467',
  borderLight: '#69739F',

  // Metin
  text: '#F5F5EE',
  textSoft: '#E1E2F2',
  muted: '#BDC3E1',
  subtle: '#969DBD',

  // Takımlar
  teamA: '#A5B4FF',
  teamB: '#C4A0FF',

  // Neon aksanlar
  cyan: '#B8AEFF',
  accent: '#A77BFF',
  violet: '#A77BFF',
  magenta: '#D9A4EC',
  mint: '#A9D9CF',
  green: '#91D4B6',
  yellow: '#FFC83D',
  gold: '#FFB52E',
  orange: '#FF8A3D',
  red: '#FF829F',
  purple: '#A77BFF',
};

/** Gradyan paletleri (LinearGradient için, her biri 2 durak). */
export const gradients = {
  primary: ['#6840D8', '#40258D'] as const,
  success: ['#6840D8', '#40258D'] as const,
  danger: ['#FF7A93', '#E8344F'] as const,
  gold: ['#FFE066', '#FF9F1C'] as const,
  violet: ['#6840D8', '#40258D'] as const,
  magenta: ['#8E51BA', '#58337C'] as const,
  card: ['#202744', '#151831'] as const,
  screen: ['#10132C', '#090E21'] as const,
  teamA: ['#4B579E', '#242C58'] as const,
  teamB: ['#5633CA', '#302071'] as const,
};

export const radius = { xs: 8, sm: 12, md: 18, lg: 24, xl: 32, full: 9999 };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 22, xxl: 32 };

/** Yazı tipleri: başlık/sayılar için Outfit, metin için Sora. */
export const fonts = {
  body: 'Sora_500Medium',
  bodySemi: 'Sora_600SemiBold',
  bodyBold: 'Sora_700Bold',
  display: 'Outfit_700Bold',
  displayHeavy: 'Outfit_800ExtraBold',
  displayBlack: 'Outfit_900Black',
};

export const teamColor = (s: Side | null | undefined) =>
  s === 'A' ? colors.teamA : s === 'B' ? colors.teamB : colors.muted;

export const teamGradient = (s: Side | null | undefined) =>
  s === 'A' ? gradients.teamA : s === 'B' ? gradients.teamB : gradients.card;

export const teamName = (s: Side | null | undefined) => (s ? format('Takım {0}', s) : translate('Takımsız'));

export const tierLabel = { get base() { return translate('Temel Kat'); }, get body() { return translate('Gövde Katı'); }, get roof() { return translate('Çatı Katı'); } };

/** Renk + alfa yardımcıları (hex → rgba). */
export const alpha = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
