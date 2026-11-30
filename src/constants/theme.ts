/*
  THEME: all of Housemood's colors, fonts, and spacing in ONE place.
  Every screen pulls its colors from here (through useTheme), so changing
  the design means editing only this file.
  - Themes: ready-made color sets, each with a light and a dark version.
    Cozy is the original Housemood look and the default.
  - Accents: extra colors you can put on top of any theme (buttons, tabs).
  - Colors: kept as the Cozy theme, for older code that still uses it.
*/
import '@/global.css';

import { Platform } from 'react-native';

// every theme has these same 8 colors
export type Palette = {
  text: string; // main text
  background: string; // screen background
  backgroundElement: string; // cards and boxes
  backgroundSelected: string; // a pressed or selected card
  textSecondary: string; // softer text for details
  accent: string; // buttons, selected tab
  success: string; // chore done
  danger: string; // urgent, delete
};

// green and red stay the same in every theme, so "done" and "urgent" always read the same
const LIGHT_STATUS = { success: '#6B9A5B', danger: '#C8553D' };
const DARK_STATUS = { success: '#8DB97C', danger: '#E0735B' };

export const Themes = {
  cozy: {
    name: 'Cozy',
    emoji: '🍂',
    light: {
      text: '#2B1D14', // deep brown
      background: '#FBF6F0', // warm cream
      backgroundElement: '#F2E8DC',
      backgroundSelected: '#E8D8C6',
      textSecondary: '#7A6555',
      accent: '#D9734E', // Housemood clay orange
      ...LIGHT_STATUS,
    },
    dark: {
      text: '#F6EDE4',
      background: '#1C1410', // dark chocolate
      backgroundElement: '#2A1F19',
      backgroundSelected: '#3A2B22',
      textSecondary: '#BCA897',
      accent: '#EE8D62',
      ...DARK_STATUS,
    },
  },
  matcha: {
    name: 'Matcha',
    emoji: '🍵',
    light: {
      text: '#1F2A1C',
      background: '#F5F7F0',
      backgroundElement: '#E8EDDF',
      backgroundSelected: '#D9E2CB',
      textSecondary: '#66735E',
      accent: '#5E8C4A',
      ...LIGHT_STATUS,
    },
    dark: {
      text: '#EAF0E4',
      background: '#121810',
      backgroundElement: '#1C241A',
      backgroundSelected: '#283325',
      textSecondary: '#A3B097',
      accent: '#8DBF73',
      ...DARK_STATUS,
    },
  },
  berry: {
    name: 'Berry',
    emoji: '🫐',
    light: {
      text: '#2A1620',
      background: '#FBF5F7',
      backgroundElement: '#F3E6EB',
      backgroundSelected: '#E9D3DC',
      textSecondary: '#7A5A68',
      accent: '#B4497A',
      ...LIGHT_STATUS,
    },
    dark: {
      text: '#F5E9EF',
      background: '#1A1015',
      backgroundElement: '#26171F',
      backgroundSelected: '#34202B',
      textSecondary: '#BFA0AE',
      accent: '#E07AA8',
      ...DARK_STATUS,
    },
  },
  ocean: {
    name: 'Ocean',
    emoji: '🌊',
    light: {
      text: '#13222D',
      background: '#F3F7FA',
      backgroundElement: '#E3ECF2',
      backgroundSelected: '#CFDEE8',
      textSecondary: '#5A6E7C',
      accent: '#2F7FB5',
      ...LIGHT_STATUS,
    },
    dark: {
      text: '#E6EEF4',
      background: '#0E151B',
      backgroundElement: '#172129',
      backgroundSelected: '#223039',
      textSecondary: '#98AAB8',
      accent: '#5FA8DB',
      ...DARK_STATUS,
    },
  },
  lavender: {
    name: 'Lavender',
    emoji: '🪻',
    light: {
      text: '#1F1A2E',
      background: '#F7F5FB',
      backgroundElement: '#ECE7F5',
      backgroundSelected: '#DDD4EE',
      textSecondary: '#6C6382',
      accent: '#7A5CC4',
      ...LIGHT_STATUS,
    },
    dark: {
      text: '#EEEAF7',
      background: '#14111C',
      backgroundElement: '#1E1929',
      backgroundSelected: '#2A2338',
      textSecondary: '#ADA4C4',
      accent: '#A48BE8',
      ...DARK_STATUS,
    },
  },
  honey: {
    name: 'Honey',
    emoji: '🍯',
    light: {
      text: '#2B2310',
      background: '#FCF8EE',
      backgroundElement: '#F5EDD7',
      backgroundSelected: '#EBDDB8',
      textSecondary: '#786A48',
      accent: '#C98A12',
      ...LIGHT_STATUS,
    },
    dark: {
      text: '#F6EFDD',
      background: '#18140A',
      backgroundElement: '#231D10',
      backgroundSelected: '#302818',
      textSecondary: '#BDAE8A',
      accent: '#E6A93A',
      ...DARK_STATUS,
    },
  },
} satisfies Record<string, { name: string; emoji: string; light: Palette; dark: Palette }>;

export type ThemeId = keyof typeof Themes;

// accent colors: [light mode, dark mode] (a bit brighter in the dark)
export const Accents = {
  clay: { name: 'Clay', colors: ['#D9734E', '#EE8D62'] },
  coral: { name: 'Coral', colors: ['#E05A5A', '#F07C7C'] },
  honey: { name: 'Honey', colors: ['#C98A12', '#E6A93A'] },
  sage: { name: 'Sage', colors: ['#6B9A5B', '#8DB97C'] },
  teal: { name: 'Teal', colors: ['#1F9A8F', '#4CC2B6'] },
  ocean: { name: 'Ocean', colors: ['#2F7FB5', '#5FA8DB'] },
  lavender: { name: 'Lavender', colors: ['#7A5CC4', '#A48BE8'] },
  berry: { name: 'Berry', colors: ['#B4497A', '#E07AA8'] },
} satisfies Record<string, { name: string; colors: [string, string] }>;

export type AccentId = keyof typeof Accents;

// the original look, for code that still imports Colors
export const Colors = { light: Themes.cozy.light, dark: Themes.cozy.dark };

export type ThemeColor = keyof Palette;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
