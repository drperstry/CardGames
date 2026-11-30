export const colors = {
  // Backgrounds: deep night-teal to emerald, like a lit majlis at night.
  bg0: '#071A16',
  bg1: '#0B2A23',
  bg2: '#0F3B30',
  felt: '#0E4A3A',
  feltLight: '#17694F',
  feltDark: '#062619',
  rimDark: '#2A1A0C',
  rimLight: '#6B4423',
  gold: '#F2C14E',
  goldDeep: '#D99A1E',
  goldSoft: '#F8DFA0',
  ink: '#14110C',
  cardFace: '#FFFCF4',
  cardFace2: '#F3EBD9',
  cardEdge: '#D9CDB4',
  red: '#D21F3C',
  black: '#1B1F24',
  text: '#F7F3E8',
  textDim: '#A9BDB4',
  panel: 'rgba(5, 24, 19, 0.82)',
  panelBorder: 'rgba(242, 193, 78, 0.30)',
  glass: 'rgba(255, 255, 255, 0.06)',
  us: '#4FD69C',
  them: '#FF7A6B',
  turnGlow: '#FFE38A',
  danger: '#EF5A4C',
  backTop: '#8E1B32',
  backBottom: '#4E0B1B',
};

/** Accent gradient per game, used on the home tiles and lobby headers. */
export const GAME_ACCENTS: Record<string, readonly [string, string]> = {
  baloot: ['#F2C14E', '#E0702B'],
  tarneeb: ['#4FD1C5', '#2B6CB0'],
  trix: ['#F687B3', '#9F3AA8'],
  fourhundred: ['#FC8181', '#B83280'],
  basra: ['#F6E05E', '#38A169'],
  spades: ['#90CDF4', '#2C5282'],
  hearts: ['#FEB2B2', '#C53030'],
  hand: ['#9AE6B4', '#2F855A'],
  shayeb: ['#FBB6CE', '#975A16'],
  hokm: ['#F6AD55', '#2C7A7B'],
  estimation: ['#FBD38D', '#C05621'],
  kout: ['#90CDF4', '#4C51BF'],
};

/** Seat colours for avatars (team mates share a hue family). */
export const SEAT_COLORS: readonly (readonly [string, string])[] = [
  ['#4FD69C', '#1E8A64'],
  ['#FF8F70', '#C2410C'],
  ['#5EEAD4', '#0F766E'],
  ['#FDBA74', '#B45309'],
];

export const gradients = {
  screen: [colors.bg2, colors.bg1, colors.bg0] as const,
  gold: [colors.gold, colors.goldDeep] as const,
  felt: ['#1C7A5C', colors.felt, '#0A3A2D'] as const,
  rim: [colors.rimLight, colors.rimDark] as const,
  danger: ['#FF7A6B', '#C53030'] as const,
};

export const radius = { sm: 8, md: 14, lg: 22, xl: 28, pill: 999 };

export const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.35,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 5 },
  elevation: 6,
};

export const glow = (color: string) => ({
  shadowColor: color,
  shadowOpacity: 0.85,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 0 },
  elevation: 10,
});
