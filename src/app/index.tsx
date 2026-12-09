/*
  TODAY TAB: the home screen, a quick look at the house right now.
  From top to bottom:
  - a greeting with today's date and your household's name
  - if you're away: a small "You're away until Sat" card with I'm back
  - House vibes: everyone's vibe for the week (and a nudge to set yours)
  - "To do today": the 3 most important chores due today or overdue (with a
    "See all" link if there are more). Tap the circle to finish it right
    here (someone else's asks first); it stays ticked until tomorrow so you can undo
  - the shopping list at a glance (tap it to jump to the full list)
  - "Up next for you": your own upcoming chores
  - "Recently done": who finished what, so good work gets noticed
  Pull down to refresh. Everything also updates live.
*/
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HouseVibes } from '@/components/house/house-vibes';
import { ActionSheet, type SheetSpec } from '@/components/ui/action-sheet';
import { ThemedText } from '@/components/ui/themed-text';
import { ThemedView } from '@/components/ui/themed-view';
import { VibeSheet } from '@/components/house/vibe-sheet';
import { Spacing } from '@/constants/theme';
import { awayText, type Chore, useChores } from '@/hooks/use-chores';
import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { useShopping } from '@/hooks/use-shopping';
import { useTheme } from '@/hooks/use-theme';
import { useVibes } from '@/hooks/use-vibes';
import { supabase } from '@/lib/supabase';
import { daysFromToday, friendlyDue, isOverdue, timeAgo, toDateString } from '@/lib/dates';

// "Good morning" before noon, "Good afternoon" until 5 PM, then "Good evening"
function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function TodayScreen() {
  const theme = useTheme();
  const { session } = useSession();
  const { household, refresh: refreshHouse } = useHousehold();
  const { chores, roommates, reload, toggleDone } = useChores();
  const shopping = useShopping();
  const { vibes, myVibe, reload: reloadVibes, setMyVibe } = useVibes();
  const [vibeSheetOpen, setVibeSheetOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [menu, setMenu] = useState<SheetSpec | null>(null);
  const myId = session?.user.id;
  const today = daysFromToday(0);

  // 1. user_id -> first name ("You" for me)
  function nameOf(userId: string | null) {
    if (!userId) return 'Anyone';
    if (userId === myId) return 'You';
    const person = roommates.find((r) => r.user_id === userId);
    return person?.display_name.split(' ')[0] || 'Roommate';
  }
  const myFirstName = roommates.find((r) => r.user_id === myId)?.display_name.split(' ')[0] ?? '';

  // 2. sort the chores into the sections
  const open = chores.filter((c) => !c.done_at);
  // due today or overdue. Ones finished today stay here too (ticked), so a
  // mis-tap can be undone right here by tapping the circle again.
  const doneToday = (c: Chore) => !!c.done_at && toDateString(new Date(c.done_at)) === today;
  const dueToday = chores.filter(
    (c) => c.due_date !== null && c.due_date <= today && (!c.done_at || doneToday(c)),
  );
  const allDoneToday = dueToday.length > 0 && dueToday.every((c) => c.done_at);
  const overdueCount = dueToday.filter((c) => !c.done_at && c.due_date! < today).length;
  // only the 3 most important show here: unfinished first, then overdue, then urgent
  const rank = (c: Chore) =>
    (c.done_at ? 4 : 0) + (c.due_date! < today ? 0 : 2) + (c.urgency === 'urgent' ? 0 : 1);
  const topDue = [...dueToday].sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  const upNext = open
    .filter((c) => c.assigned_to === myId && (c.due_date === null || c.due_date > today))
    .slice(0, 3);
  const recentlyDone = chores
    .filter((c) => c.done_at)
    .sort((a, b) => (a.done_at! < b.done_at! ? 1 : -1))
    .slice(0, 3);
  const toBuy = shopping.items.filter((i) => !i.bought_at);

  // 2b. tap a circle. Someone else's chore asks first (it counts as done by you)
  function tapCircle(chore: Chore) {
    if (chore.done_at || !chore.assigned_to || chore.assigned_to === myId) {
      if (!chore.done_at) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return toggleDone(chore);
    }
    Haptics.selectionAsync();
    setMenu({
      title: `This is ${nameOf(chore.assigned_to)}'s chore`,
      message: `Mark ${chore.title} done anyway? It'll count as done by you.`,
      options: [
        {
          label: 'Yes, I did it',
          icon: 'checkmark.circle',
          run: () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            toggleDone(chore);
          },
        },
      ],
    });
  }

  // 2c. away? one tap to come back home
  const away = !!household?.away_until && household.away_until >= today;
  async function imBack() {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await supabase.rpc('set_away', { until: null, release: false });
    await Promise.all([refreshHouse(), reload()]);
  }

  // 3. pull down to refresh everything
  async function handleRefresh() {
    setRefreshing(true);
    await Promise.all([reload(), shopping.reload(), reloadVibes()]);
    setRefreshing(false);
  }

  // 4. jump to the Tasks tab, on the chores or shopping side
  //    ("at" makes every tap count as new, even if the side didn't change)
  function openTasks(view: 'chores' | 'shopping') {
    router.navigate({ pathname: '/tasks', params: { view, at: String(Date.now()) } });
  }

  // 5. one chore row with a tappable circle
  function renderChore(chore: Chore) {
    const done = !!chore.done_at;
    const due = chore.due_date ? friendlyDue(chore.due_date) : null;
    const details = done
      ? `Done by ${nameOf(chore.done_by)}`
      : [nameOf(chore.assigned_to), due].filter(Boolean).join(' · ');
    return (
      <Pressable
        key={chore.id}
        onPress={() => openTasks('chores')}
        style={[styles.row, { opacity: done ? 0.55 : 1 }]}>
        <Pressable onPress={() => tapCircle(chore)} hitSlop={10}>
          <SymbolView
            name={done ? 'checkmark.circle.fill' : 'circle'}
            size={26}
            tintColor={done ? theme.success : theme.textSecondary}
          />
        </Pressable>
        <View style={styles.rowText}>
          <ThemedText style={done ? styles.doneTitle : undefined}>{chore.title}</ThemedText>
          <ThemedText
            type="small"
            style={{
              color:
                chore.due_date !== null && isOverdue(chore.due_date) && !done
                  ? theme.danger
                  : theme.textSecondary,
            }}>
            {details}
          </ThemedText>
        </View>
        {chore.urgency === 'urgent' && !done && (
          <View style={[styles.badge, { backgroundColor: theme.danger }]}>
            <ThemedText type="smallBold" style={styles.badgeText}>
              Urgent
            </ThemedText>
          </View>
        )}
      </Pressable>
    );
  }

  const card = [styles.card, { backgroundColor: theme.backgroundElement }];

  // 6. the screen
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}>
          {/* greeting */}
          <View style={styles.header}>
            <ThemedText type="small" themeColor="textSecondary">
              {new Date()
                .toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
                .toUpperCase()}
            </ThemedText>
            <ThemedText type="subtitle">
              {greeting()}
              {myFirstName ? `, ${myFirstName}` : ''}
            </ThemedText>
            {household && <ThemedText themeColor="textSecondary">{household.name}</ThemedText>}
          </View>

          {/* you're away: say so up top, with a quick way back */}
          {away && (
            <View style={[styles.awayCard, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.awayEmoji}>✈️</ThemedText>
              <View style={styles.rowText}>
                <ThemedText type="smallBold">
                  {awayText(household!.away_until!, true).replace('Away', "You're away")}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Turns and suggestions skip you till then.
                </ThemedText>
              </View>
              <Pressable
                onPress={imBack}
                style={({ pressed }) => [
                  styles.backPill,
                  { backgroundColor: theme.accent, opacity: pressed ? 0.7 : 1 },
                ]}>
                <ThemedText type="smallBold" style={{ color: '#fff' }}>
                  I'm back
                </ThemedText>
              </Pressable>
            </View>
          )}

          {/* house vibes */}
          <HouseVibes
            roommates={roommates}
            vibes={vibes}
            myId={myId}
            onEditMine={() => setVibeSheetOpen(true)}
          />

          {/* due today */}
          <View style={card}>
            <View style={styles.cardHeader}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                TO DO TODAY
              </ThemedText>
              {overdueCount > 0 && (
                <View style={[styles.badge, { backgroundColor: theme.danger }]}>
                  <ThemedText type="smallBold" style={styles.badgeText}>
                    {overdueCount} overdue
                  </ThemedText>
                </View>
              )}
            </View>
            {dueToday.length === 0 ? (
              <ThemedText themeColor="textSecondary">Nothing due today. Enjoy it! ☀️</ThemedText>
            ) : (
              topDue.map(renderChore)
            )}
            {dueToday.length > topDue.length && (
              <Pressable onPress={() => openTasks('chores')} style={styles.seeAll}>
                <ThemedText type="small" style={{ color: theme.accent, fontWeight: 700 }}>
                  See all {dueToday.length}
                </ThemedText>
                <SymbolView name="chevron.right" size={12} tintColor={theme.accent} />
              </Pressable>
            )}
            {allDoneToday && (
              <ThemedText type="small" style={{ color: theme.success }}>
                All done for today. Nice work! 🎉
              </ThemedText>
            )}
          </View>

          {/* shopping at a glance */}
          <Pressable onPress={() => openTasks('shopping')} style={[card, styles.shopping]}>
            <SymbolView name="cart.fill" size={26} tintColor={theme.accent} />
            <View style={styles.rowText}>
              <ThemedText type="smallBold">
                {toBuy.length === 0
                  ? 'Shopping list is empty'
                  : `${toBuy.length} ${toBuy.length === 1 ? 'thing' : 'things'} to buy`}
              </ThemedText>
              {toBuy.length > 0 && (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {toBuy.map((i) => i.name).join(', ')}
                </ThemedText>
              )}
            </View>
            <SymbolView name="chevron.right" size={14} tintColor={theme.textSecondary} />
          </Pressable>

          {/* up next for you */}
          {upNext.length > 0 && (
            <View style={card}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                UP NEXT FOR YOU
              </ThemedText>
              {upNext.map(renderChore)}
            </View>
          )}

          {/* recently done */}
          {recentlyDone.length > 0 && (
            <View style={card}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                RECENTLY DONE
              </ThemedText>
              {recentlyDone.map((c) => (
                <View key={c.id} style={styles.row}>
                  <SymbolView name="checkmark.circle.fill" size={26} tintColor={theme.success} />
                  <View style={styles.rowText}>
                    <ThemedText>
                      <ThemedText type="smallBold">{nameOf(c.done_by)}</ThemedText> finished{' '}
                      {c.title}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {timeAgo(c.done_at!)}
                    </ThemedText>
                  </View>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
      <ActionSheet spec={menu} onClose={() => setMenu(null)} />

      <VibeSheet
        key={myVibe?.updated_at ?? 'none'}
        visible={vibeSheetOpen}
        current={myVibe}
        onClose={() => setVibeSheetOpen(false)}
        onSave={setMyVibe}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  awayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: 22,
    padding: Spacing.three,
  },
  awayEmoji: { fontSize: 26, lineHeight: 32 },
  backPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  container: { flex: 1 },
  safeArea: { flex: 1 },
  content: { paddingHorizontal: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six },
  header: { gap: Spacing.one, marginTop: Spacing.two, marginBottom: Spacing.two },
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  rowText: { flex: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  doneTitle: { textDecorationLine: 'line-through' },
  shopping: { flexDirection: 'row', alignItems: 'center' },
  badge: { paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 999 },
  badgeText: { color: '#fff', fontSize: 12, lineHeight: 16 },
});
