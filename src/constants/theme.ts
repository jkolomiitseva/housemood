/*
  THEME: all of Housemood's colors, fonts, and spacing in ONE place.
  Every screen pulls its colors from here, so changing the design later
  means editing only this file.
  Colors.light = light mode, Colors.dark = dark mode.
*/
import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#2B1D14', // deep brown, main text
    background: '#FBF6F0', // warm cream, screen background
    backgroundElement: '#F2E8DC', // cards and boxes
    backgroundSelected: '#E8D8C6', // a pressed or selected card
    textSecondary: '#7A6555', // softer text for details
    accent: '#D9734E', // Housemood clay orange: buttons, selected tab
    success: '#6B9A5B', // sage green: chore done
    danger: '#C8553D', // red: urgent
  },
  dark: {
    text: '#F6EDE4',
    background: '#1C1410', // dark chocolate
    backgroundElement: '#2A1F19',
    backgroundSelected: '#3A2B22',
    textSecondary: '#BCA897',
    accent: '#EE8D62',
    success: '#8DB97C',
    danger: '#E0735B',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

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
