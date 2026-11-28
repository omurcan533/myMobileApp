import { translate, format } from './i18n';
import type { Side } from './types';

/** Shared opaque navy surfaces, mint actions and distinct team colors. */
export const colors = {
  // Zemin
  bg: '#0C1522',
  bg2: '#101B2A',
  surface: '#152233',
  surface2: '#1B2B3D',
  surfaceElevated: '#233449',
  glass: '#152233',
  glassStrong: '#152233',
  inset: '#101B2A',

  // Çizgiler
  border: '#2B3B4D',
  borderLight: '#4A5C6E',

  // Metin
  text: '#F5F5EE',
  textSoft: '#DFE5EC',
  muted: '#AEBAC8',
  subtle: '#8A9AAC',

  // Takımlar
  teamA: '#FFCD8A',
  teamB: '#BAB4FC',

  // Neon aksanlar
  cyan: '#91EFC2',
  accent: '#91EFC2',
  violet: '#8B5CF6',
  magenta: '#FF4FD8',
  mint: '#91EFC2',
  green: '#75D7A8',
  yellow: '#FFC83D',
  gold: '#FFB52E',
  orange: '#FF8A3D',
  red: '#FF4D6D',
  purple: '#8B5CF6',
};

/** Gradyan paletleri (LinearGradient için, her biri 2 durak). */
export const gradients = {
  primary: ['#91EFC2', '#91EFC2'] as const,
  success: ['#91EFC2', '#91EFC2'] as const,
  danger: ['#FF7A93', '#E8344F'] as const,
  gold: ['#FFE066', '#FF9F1C'] as const,
  violet: ['#B28CFF', '#6D3DF0'] as const,
  magenta: ['#FF7AE6', '#B53DF0'] as const,
  card: ['rgba(30, 52, 92, 0.9)', 'rgba(10, 20, 40, 0.92)'] as const,
  screen: ['#0C1522', '#101B2A'] as const,
  teamA: ['#FFCD8A', '#FFCD8A'] as const,
  teamB: ['#BAB4FC', '#BAB4FC'] as const,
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
