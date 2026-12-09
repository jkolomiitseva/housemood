/*
  SETTINGS > THEME: how Housemood looks, all on one page.
  1. Mode: Phone (follows the iPhone), Light, or Dark. Each is a tiny phone picture.
  2. Themes: ready-made color sets (Cozy, Matcha, Berry...), shown as mini previews.
  3. Accent color: a row of dots to change just the buttons and tabs.
  Everything changes live as you tap, and stays saved on this phone.
*/
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Section, settingsStyles as s, TopBar } from '@/components/settings/ui';
import { ThemedText } from '@/components/ui/themed-text';
import {
  type AccentId,
  Accents,
  Fonts,
  type Palette,
  Spacing,
  type ThemeId,
  Themes,
} from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { type Mode, setAppearance, useAppearance } from '@/lib/appearance';

const MODES: { id: Mode; label: string }[] = [
  { id: 'system', label: 'Phone' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

export function ThemePage({ onBack }: { onBack: () => void }) {
  const theme = useTheme();
  const choice = useAppearance();
  const dark = useColorScheme() === 'dark';

  return (
    <View style={s.page}>
      <TopBar title="Theme" left={{ label: 'Settings', onPress: onBack }} />
      <ScrollView contentContainerStyle={s.scroll}>
        {/* 1. light / dark / follow the phone */}
        <Section title="Mode">
          <View style={styles.modes}>
            {MODES.map((m) => {
              const picked = choice.mode === m.id;
              return (
                <Pressable key={m.id} onPress={() => setAppearance({ mode: m.id })} style={styles.mode}>
                  <MiniPhone mode={m.id} />
                  <ThemedText type="smallBold" style={styles.rounded}>
                    {m.label}
                  </ThemedText>
                  <Check picked={picked} />
                </Pressable>
              );
            })}
          </View>
        </Section>

        {/* 2. ready-made themes, previewed in the mode you're in now */}
        <Section title="Themes">
          <View style={styles.grid}>
            {(Object.keys(Themes) as ThemeId[]).map((id) => {
              const t = Themes[id];
              const picked = choice.theme === id;
              return (
                <Pressable
                  key={id}
                  // picking a theme also goes back to its own accent
                  onPress={() => setAppearance({ theme: id, accent: null })}
                  style={[styles.themeCard, { borderColor: picked ? theme.accent : 'transparent' }]}>
                  <MiniScreen colors={dark ? t.dark : t.light} />
                  <ThemedText type="smallBold" style={styles.rounded}>
                    {t.emoji} {t.name}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </Section>

        {/* 3. accent dots: the first one = the theme's own color */}
        <Section title="Accent color" footer="Changes buttons, tabs and highlights. Pick a theme to reset it.">
          <View style={styles.dots}>
            <Dot
              color={Themes[choice.theme][dark ? 'dark' : 'light'].accent}
              picked={choice.accent === null}
              label="Auto"
              onPress={() => setAppearance({ accent: null })}
            />
            {(Object.keys(Accents) as AccentId[]).map((id) => (
              <Dot
                key={id}
                color={Accents[id].colors[dark ? 1 : 0]}
                picked={choice.accent === id}
                label={Accents[id].name}
                onPress={() => setAppearance({ accent: id })}
              />
            ))}
          </View>
        </Section>
      </ScrollView>
    </View>
  );
}

// a little filled circle with a tick when picked, an empty ring when not
function Check({ picked }: { picked: boolean }) {
  const theme = useTheme();
  return picked ? (
    <SymbolView name="checkmark.circle.fill" size={22} tintColor={theme.accent} />
  ) : (
    <View style={[styles.ring, { borderColor: theme.textSecondary }]} />
  );
}

// a tiny phone: light, dark, or split in half for "follow the phone"
function MiniPhone({ mode }: { mode: Mode }) {
  const theme = useTheme();
  const light = Themes.cozy.light;
  const dark = Themes.cozy.dark;
  const half = (c: Palette) => (
    <View style={[styles.phoneHalf, { backgroundColor: c.background }]}>
      <View style={[styles.phoneBar, { backgroundColor: c.backgroundElement }]} />
      <View style={[styles.phoneBar, styles.short, { backgroundColor: c.backgroundElement }]} />
      <View style={[styles.phoneButton, { backgroundColor: theme.accent }]} />
    </View>
  );
  return (
    <View style={[styles.phone, { borderColor: theme.backgroundSelected }]}>
      {mode === 'light' && half(light)}
      {mode === 'dark' && half(dark)}
      {mode === 'system' && (
        <>
          {half(light)}
          {half(dark)}
        </>
      )}
    </View>
  );
}

// a tiny screen in a theme's colors: a card, a chat bubble and a button
function MiniScreen({ colors }: { colors: Palette }) {
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={[styles.screenCard, { backgroundColor: colors.backgroundElement }]}>
        <View style={[styles.line, { backgroundColor: colors.text, width: '60%' }]} />
        <View style={[styles.line, { backgroundColor: colors.textSecondary, width: '40%' }]} />
      </View>
      <View style={[styles.bubble, { backgroundColor: colors.accent }]} />
      <View style={[styles.pill, { backgroundColor: colors.accent }]} />
    </View>
  );
}

// one accent dot
function Dot({
  color,
  picked,
  label,
  onPress,
}: {
  color: string;
  picked: boolean;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} style={styles.dotWrap}>
      <View style={[styles.dotRing, { borderColor: picked ? color : 'transparent' }]}>
        <View style={[styles.dot, { backgroundColor: color }]}>
          {label === 'Auto' && <SymbolView name="sparkles" size={14} tintColor="#fff" />}
        </View>
      </View>
      <ThemedText
        type="small"
        style={[styles.dotLabel, { color: picked ? theme.text : theme.textSecondary }]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rounded: { fontFamily: Fonts.rounded },
  modes: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: Spacing.three },
  mode: { alignItems: 'center', gap: Spacing.two },
  phone: {
    width: 64,
    height: 108,
    borderRadius: 14,
    borderWidth: 2,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  phoneHalf: { flex: 1, padding: 6, gap: 5 },
  phoneBar: { height: 8, borderRadius: 4 },
  short: { width: '60%' },
  phoneButton: { marginTop: 'auto', height: 10, borderRadius: 5 },
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: Spacing.two, gap: Spacing.two },
  themeCard: {
    width: '31%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 6,
    padding: 6,
    paddingBottom: Spacing.two,
    borderRadius: 18,
    borderWidth: 2,
  },
  screen: { width: '100%', height: 92, borderRadius: 12, padding: 7, gap: 6 },
  screenCard: { borderRadius: 7, padding: 6, gap: 4 },
  line: { height: 4, borderRadius: 2, opacity: 0.8 },
  bubble: { alignSelf: 'flex-end', width: '50%', height: 12, borderRadius: 6 },
  pill: { marginTop: 'auto', height: 12, borderRadius: 6 },
  dots: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.two,
    rowGap: Spacing.three,
  },
  dotWrap: { width: '20%', alignItems: 'center', gap: 4 },
  dotRing: { padding: 3, borderRadius: 24, borderWidth: 2 },
  dot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dotLabel: { fontSize: 11, lineHeight: 14 },
});
