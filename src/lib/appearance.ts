/*
  APPEARANCE: your look choices, saved on this phone.
  - mode: follow the phone, or always light, or always dark
  - theme: which ready-made theme (Cozy, Matcha, ...)
  - accent: an extra accent color on top, or null = the theme's own
  Any screen can read them with useAppearance(), and when you change
  something, every screen redraws at once (no restart).
*/
import { useSyncExternalStore } from 'react';
import { Appearance as RNAppearance } from 'react-native';

import { type AccentId, Accents, type ThemeId, Themes } from '@/constants/theme';

export type Mode = 'system' | 'light' | 'dark';
export type AppearanceChoice = { mode: Mode; theme: ThemeId; accent: AccentId | null };

const KEY = 'housemood.appearance';
const DEFAULT: AppearanceChoice = { mode: 'system', theme: 'cozy', accent: null };

// 1. read what's saved (or the defaults if nothing is, or something's off)
function load(): AppearanceChoice {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      return {
        mode: ['system', 'light', 'dark'].includes(saved.mode) ? saved.mode : DEFAULT.mode,
        theme: saved.theme in Themes ? saved.theme : DEFAULT.theme,
        accent: saved.accent in Accents ? saved.accent : null,
      };
    }
  } catch {}
  return DEFAULT;
}

// 2. light/dark: tell the whole app (and the iPhone tab bar) which mode to use
function applyMode(mode: Mode) {
  RNAppearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
}

let current = load();
applyMode(current.mode); // right when the app starts
const listeners = new Set<() => void>();

// 3. change something: save it, apply it, and tell every screen
export function setAppearance(change: Partial<AppearanceChoice>) {
  current = { ...current, ...change };
  if (change.mode) applyMode(change.mode);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {}
  listeners.forEach((l) => l());
}

// 4. read it in a screen (redraws when it changes)
export function useAppearance() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
