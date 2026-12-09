/*
  SETTINGS > YOUR HOME > HOUSE HISTORY: everything that happened to the
  house's chores, newest first: "Meow added Vacuum", "Alex did Dishes".
  Grouped by day (Today, Yesterday, Mon, Dec 7...), with a search box.
  Tucked away in Settings on purpose: it's there if you need to check,
  but nobody should be keeping score every day. Tasks still shows
  "Done this week" the usual way.
*/
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SectionList, StyleSheet, TextInput, View } from 'react-native';

import { settingsStyles as s, TopBar } from '@/components/settings/ui';
import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { daysFromToday, toDateString } from '@/lib/dates';
import { supabase } from '@/lib/supabase';

type Row = {
  id: string;
  title: string;
  created_by: string | null;
  created_at: string;
  done_by: string | null;
  done_at: string | null;
};
type Event = { key: string; kind: 'added' | 'done'; who: string | null; title: string; at: string };

const LIMIT = 500; // the last 500 chores is plenty to look back on

export function HistoryPage({ onBack }: { onBack: () => void }) {
  const theme = useTheme();
  const { household } = useHousehold();
  const myId = useSession().session?.user.id;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');

  // 1. load the chores (done or not) and everyone's names
  useEffect(() => {
    if (!household) return;
    Promise.all([
      supabase
        .from('chores')
        .select('id, title, created_by, created_at, done_by, done_at')
        .eq('household_id', household.id)
        .order('created_at', { ascending: false })
        .limit(LIMIT),
      supabase.rpc('household_roommates'),
    ]).then(([chores, people]) => {
      setRows(chores.data ?? []);
      const map: Record<string, string> = {};
      for (const p of people.data ?? []) map[p.user_id] = p.display_name.split(' ')[0] || 'Roommate';
      setNames(map);
    });
  }, [household]);

  // 2. each chore = an "added" moment + (maybe) a "done" moment, newest first,
  //    filtered by the search box, grouped by day
  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const events: Event[] = [];
    for (const r of rows ?? []) {
      if (q && !r.title.toLowerCase().includes(q)) continue;
      events.push({ key: `${r.id}-a`, kind: 'added', who: r.created_by, title: r.title, at: r.created_at });
      if (r.done_at) events.push({ key: `${r.id}-d`, kind: 'done', who: r.done_by, title: r.title, at: r.done_at });
    }
    events.sort((a, b) => (a.at < b.at ? 1 : -1));
    const byDay = new Map<string, Event[]>();
    for (const e of events) {
      const day = toDateString(new Date(e.at));
      byDay.set(day, [...(byDay.get(day) ?? []), e]);
    }
    return [...byDay.entries()].map(([day, data]) => ({ title: dayLabel(day), data }));
  }, [rows, query]);

  const who = (id: string | null) =>
    !id ? 'Someone' : id === myId ? 'You' : names[id] ?? 'A former roommate';

  return (
    <View style={s.page}>
      <TopBar title="House history" left={{ label: 'Settings', onPress: onBack }} />
      {/* 3. search */}
      <View style={[styles.search, { backgroundColor: theme.backgroundElement }]}>
        <SymbolView name="magnifyingglass" size={15} tintColor={theme.textSecondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search chores"
          placeholderTextColor={theme.textSecondary}
          clearButtonMode="while-editing"
          returnKeyType="search"
          style={[styles.searchInput, { color: theme.text }]}
        />
      </View>

      {rows === null ? (
        <ActivityIndicator style={styles.loading} color={theme.accent} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(e) => e.key}
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          // 4. "Today", "Yesterday", "Mon, Dec 7"
          renderSectionHeader={({ section }) => (
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.day}>
              {section.title}
            </ThemedText>
          )}
          // 5. one moment: icon, "Meow did Dishes", the time
          renderItem={({ item }) => (
            <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
              <SymbolView
                name={item.kind === 'done' ? 'checkmark.circle.fill' : 'plus.circle.fill'}
                size={22}
                tintColor={item.kind === 'done' ? theme.success : theme.accent}
              />
              <ThemedText style={styles.flex} numberOfLines={2}>
                <ThemedText style={styles.bold}>{who(item.who)}</ThemedText>
                {item.kind === 'done' ? ' did ' : ' added '}
                <ThemedText style={styles.bold}>{item.title}</ThemedText>
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {new Date(item.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </ThemedText>
            </View>
          )}
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {query ? `Nothing called "${query.trim()}" yet` : 'Nothing here yet. Add a chore!'}
            </ThemedText>
          }
        />
      )}
    </View>
  );
}

// "2026-12-07" -> "Today" / "Yesterday" / "Mon, Dec 7"
function dayLabel(day: string) {
  if (day === daysFromToday(0)) return 'Today';
  if (day === daysFromToday(-1)) return 'Yesterday';
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: 700 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginHorizontal: Spacing.three,
    paddingHorizontal: Spacing.three,
    height: 42,
    borderRadius: 21,
  },
  searchInput: { flex: 1, fontSize: 16 },
  loading: { marginTop: Spacing.five },
  list: { padding: Spacing.three, gap: 6, paddingBottom: Spacing.six },
  day: { fontFamily: Fonts.rounded, paddingHorizontal: Spacing.two, paddingTop: Spacing.three, paddingBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    borderRadius: 16,
  },
  empty: { textAlign: 'center', marginTop: Spacing.five },
});
