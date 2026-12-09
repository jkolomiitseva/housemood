/*
  SETTINGS > YOUR HOME > AWAY MODE: "I'm away until Sunday".
  While you're away: you're skipped when chores take turns and when it's
  someone's turn to buy, ✨ suggestions skip you, and your name says "away".
  Starting it can also hand your chores due while you're gone to "Anyone",
  so nothing sits waiting for you. "I'm back" ends it early; it also ends
  by itself after the last day.
*/
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Section, settingsStyles as s, SwitchRow, TopBar } from '@/components/settings/ui';
import { Calendar } from '@/components/ui/calendar';
import { Chip } from '@/components/ui/chip';
import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useHousehold } from '@/hooks/use-household';
import { useTheme } from '@/hooks/use-theme';
import { daysFromToday, friendlyDue } from '@/lib/dates';
import { supabase } from '@/lib/supabase';

type PageProps = { onBack: () => void; onDone: (toast: string) => void };

// "until Sunday" = the coming Sunday (or the next one if it's Sunday today)
function nextSunday() {
  const today = new Date().getDay(); // 0 = Sunday
  return daysFromToday(today === 0 ? 7 : 7 - today);
}

// 1. quick picks, then "Pick a day" opens the calendar
const QUICK = [
  { label: 'Until tomorrow', day: () => daysFromToday(1) },
  { label: 'Until Sunday', day: nextSunday },
  { label: '1 week', day: () => daysFromToday(7) },
];

// the day is the LAST day away; "until Sun, Dec 13" reads better than a date range
const until = (day: string) => {
  const words = friendlyDue(day);
  return words === 'Tomorrow' ? 'tomorrow' : words;
};

export function AwayPage({ onBack, onDone }: PageProps) {
  const theme = useTheme();
  const { household, refresh } = useHousehold();
  const away = household?.away_until && household.away_until >= daysFromToday(0) ? household.away_until : null;
  const [day, setDay] = useState<string | null>(null);
  const [calendar, setCalendar] = useState(false);
  const [release, setRelease] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // 2. start (a day) or stop (null)
  async function save(untilDay: string | null) {
    setBusy(true);
    setError('');
    const { error } = await supabase.rpc('set_away', { until: untilDay, release });
    setBusy(false);
    if (error) return setError("Couldn't change that. Try again?");
    await refresh();
    onDone(untilDay ? `Away until ${until(untilDay)} 🌴` : 'Welcome back! 🏡');
  }

  return (
    <View style={s.page}>
      <TopBar title="Away mode" left={{ label: 'Settings', onPress: onBack }} />
      <ScrollView contentContainerStyle={s.scroll}>
        {/* 3. the big friendly card: where you are right now */}
        <View style={[styles.hero, { backgroundColor: theme.backgroundElement }]}>
          <View style={[styles.heroIcon, { backgroundColor: away ? theme.accent : theme.backgroundSelected }]}>
            <SymbolView name={away ? 'airplane' : 'house.fill'} size={26} tintColor={away ? '#fff' : theme.accent} />
          </View>
          <ThemedText style={styles.heroTitle}>
            {away ? `You're away until ${until(away)}` : "You're home"}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            {away
              ? 'Turns and suggestions skip you until then. Your roommates see you as away.'
              : "Going somewhere? Turn this on and the house won't wait for you."}
          </ThemedText>
        </View>

        {away ? (
          <Pressable
            onPress={() => save(null)}
            disabled={busy}
            style={[styles.button, { backgroundColor: theme.accent, opacity: busy ? 0.5 : 1 }]}>
            <ThemedText style={styles.buttonText}>{busy ? 'One sec…' : "I'm back"}</ThemedText>
          </Pressable>
        ) : (
          <>
            {/* 4. how long */}
            <Section title="How long?">
              <View style={styles.chips}>
                {QUICK.map((q) => (
                  <Chip
                    key={q.label}
                    label={q.label}
                    selected={!calendar && day === q.day()}
                    onPress={() => {
                      setDay(q.day());
                      setCalendar(false);
                    }}
                  />
                ))}
                <Chip
                  label={calendar && day ? until(day) : 'Pick a day'}
                  selected={calendar}
                  onPress={() => setCalendar(true)}
                />
              </View>
            </Section>
            {calendar && (
              <Calendar value={day} onChange={setDay} min={daysFromToday(1)} max={daysFromToday(90)} />
            )}

            {/* 5. hand my chores over */}
            <Section footer="Chores assigned to you that are due before you're back go to Anyone.">
              <SwitchRow
                icon="arrow.triangle.branch"
                label="Hand off my chores"
                value={release}
                onChange={setRelease}
              />
            </Section>

            <Pressable
              onPress={() => day && save(day)}
              disabled={!day || busy}
              style={[styles.button, { backgroundColor: theme.accent, opacity: day && !busy ? 1 : 0.35 }]}>
              <ThemedText style={styles.buttonText}>
                {busy ? 'One sec…' : day ? `Away until ${until(day)}` : 'Pick how long'}
              </ThemedText>
            </Pressable>
          </>
        )}
        {error !== '' && (
          <ThemedText type="small" style={[s.error, { color: theme.danger }]}>
            {error}
          </ThemedText>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  hero: { alignItems: 'center', gap: Spacing.two, padding: Spacing.four, borderRadius: 22 },
  heroIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontWeight: 800, fontFamily: Fonts.rounded, fontSize: 20, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, padding: Spacing.three },
  button: { height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontWeight: 800, fontFamily: Fonts.rounded },
});
