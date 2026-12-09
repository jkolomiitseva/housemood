/*
  CALENDAR: a small month view to pick a day, in the Housemood look.
  ‹ December 2026 › on top, Mon-Sun grid below. Today has a ring, the picked
  day is filled. Days before `min` are faded and can't be picked.
  Used for "+ Custom" due dates and Away mode.
*/
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { daysFromToday, toDateString } from '@/lib/dates';

type Props = {
  value: string | null; // "2026-12-10"
  onChange: (day: string) => void;
  min?: string; // earliest day you can pick (default: today)
  max?: string; // latest day (optional)
};

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function Calendar({ value, onChange, min = daysFromToday(0), max }: Props) {
  const theme = useTheme();
  const today = daysFromToday(0);
  // 1. which month we're looking at (starts on the picked day, or today)
  const start = new Date(`${value ?? today}T12:00:00`);
  const [month, setMonth] = useState({ y: start.getFullYear(), m: start.getMonth() });

  // 2. the grid: blanks before the 1st (weeks start on Monday), then the days
  const first = new Date(month.y, month.m, 1);
  const blanks = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array<null>(blanks).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => toDateString(new Date(month.y, month.m, i + 1))),
  ];

  const shift = (by: number) => {
    const d = new Date(month.y, month.m + by, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };
  // don't page back past the month of `min`
  const minMonth = new Date(`${min}T12:00:00`);
  const canGoBack = month.y * 12 + month.m > minMonth.getFullYear() * 12 + minMonth.getMonth();
  const title = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <View style={[styles.wrap, { backgroundColor: theme.backgroundElement }]}>
      {/* 3. ‹ December 2026 › */}
      <View style={styles.head}>
        <Pressable
          onPress={() => shift(-1)}
          disabled={!canGoBack}
          hitSlop={10}
          accessibilityLabel="Previous month"
          style={!canGoBack && styles.faded}>
          <SymbolView name="chevron.left" size={16} tintColor={theme.accent} />
        </Pressable>
        <ThemedText type="smallBold" style={styles.rounded}>
          {title}
        </ThemedText>
        <Pressable onPress={() => shift(1)} hitSlop={10} accessibilityLabel="Next month">
          <SymbolView name="chevron.right" size={16} tintColor={theme.accent} />
        </Pressable>
      </View>

      {/* 4. M T W T F S S */}
      <View style={styles.row}>
        {WEEKDAYS.map((d, i) => (
          <ThemedText key={i} type="small" themeColor="textSecondary" style={styles.weekday}>
            {d}
          </ThemedText>
        ))}
      </View>

      {/* 5. the days */}
      <View style={styles.grid}>
        {cells.map((day, i) => {
          if (!day) return <View key={`b${i}`} style={styles.cell} />;
          const off = day < min || (!!max && day > max);
          const picked = day === value;
          return (
            <View key={day} style={styles.cell}>
              <Pressable
                onPress={() => onChange(day)}
                disabled={off}
                accessibilityLabel={new Date(`${day}T12:00:00`).toDateString()}
                style={[
                  styles.day,
                  picked && { backgroundColor: theme.accent },
                  day === today && !picked && { borderWidth: 1.5, borderColor: theme.accent },
                  off && styles.faded,
                ]}>
                <ThemedText
                  type="small"
                  style={[styles.dayText, { color: picked ? '#fff' : theme.text }]}>
                  {Number(day.slice(8))}
                </ThemedText>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 20, padding: Spacing.three, gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rounded: { fontFamily: Fonts.rounded },
  row: { flexDirection: 'row' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 2 },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontWeight: 600, fontFamily: Fonts.rounded },
  faded: { opacity: 0.3 },
});
