/*
  USE THEME: the colors every screen draws with.
  Light or dark comes from the phone (or your choice in Settings > Theme),
  then we take that version of your theme, and swap in your accent color
  if you picked one.
*/
import { type Palette, Accents, Themes } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAppearance } from '@/lib/appearance';

export function useTheme(): Palette {
  const scheme = useColorScheme();
  const { theme, accent } = useAppearance();
  const dark = scheme === 'dark';

  // 1. this theme, in light or dark
  const colors = Themes[theme][dark ? 'dark' : 'light'];
  // 2. your own accent on top, if you chose one
  if (!accent) return colors;
  return { ...colors, accent: Accents[accent].colors[dark ? 1 : 0] };
}
