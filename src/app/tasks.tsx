/*
  Tasks tab: the household's chores and shopping list.
  A "Chores | Shopping" switch at the top picks which one you see.
  Chores: a "Everyone | Mine" pill on top (Mine = just yours). To-do chores
  sit under Overdue / Today / This week / Coming up / Anytime headers (urgent first inside
  each), then "Done this week":
  ONE row per chore ("Dishes · done 3× · last by Meow 2h ago"), newest first,
  latest 3 until "Show all". Tap a done row: Needs doing again (anyone, puts
  a fresh copy on the list, the done one keeps its points in history),
  See history, or Undo (only whoever did it, for a wrong tap).
  Repeating chores say "↻ Daily" and come back by themselves once done.
  Tap the circle (or swipe right) = done. Someone else's chore asks first,
  so nothing gets ticked off by accident. Tap the row itself to open it.
  Swipe left shows Nudge (someone else's chore due today or late) and Delete.
  Every delete shows "Deleted Dishes · Undo" for 4 seconds before it's really gone.
  Long-press for Edit / Nudge / Delete, pull down to refresh, + to add one.
  Shopping is its own component.
  Roommates' changes show up live on both.
*/
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionSheet, type SheetSpec, Toast, type ToastSpec } from '@/components/ui/action-sheet';
import { ChoreSheet } from '@/components/tasks/chore-sheet';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ShoppingList } from '@/components/tasks/shopping-list';
import { SwipeRow } from '@/components/tasks/swipe-row';
import { ThemedText } from '@/components/ui/themed-text';
import { ThemedView } from '@/components/ui/themed-view';
import { Fonts, Spacing } from '@/constants/theme';
import { type Chore, isAway, useChores } from '@/hooks/use-chores';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { daysFromToday, friendlyDue, isOverdue, timeAgo } from '@/lib/dates';
import { nudgeLine } from '@/lib/nudges';
import { nextDue, repeatLabel } from '@/lib/repeat';
import { suggestAssignee } from '@/lib/fairness';

// the list is the to-do chores, then one "Done this week" header, then (if open) the done ones
// all the times one chore (same title) was done this week, newest first
type DoneGroup = { key: string; latest: Chore; count: number };

type ListItem =
  | { kind: 'chore'; chore: Chore }
  | { kind: 'doneGroup'; group: DoneGroup }
  | { kind: 'section'; title: string; count: number; late: boolean }
  | { kind: 'doneHeader'; count: number }
  | { kind: 'showAll'; hidden: number };

const DONE_PREVIEW = 3; // how many done chores show before "Show all"

export default function TasksScreen() {
  const theme = useTheme();
  const {
    chores,
    roommates,
    loading,
    reload,
    addChore,
    updateChore,
    toggleDone,
    nudge,
    deleteChore,
  } = useChores();
  // the sheet is open when this isn't null: 'new' = adding, a Chore = editing that one
  const [sheet, setSheet] = useState<'new' | Chore | null>(null);
  const editing = sheet !== null && sheet !== 'new' ? sheet : null;
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'chores' | 'shopping'>('chores');
  const [showDone, setShowDone] = useState(true);
  const [allDone, setAllDone] = useState(false);
  const [mineOnly, setMineOnly] = useState(false); // the Everyone | Mine pill
  const { session } = useSession();
  const myId = session?.user.id;
  const [menu, setMenu] = useState<SheetSpec | null>(null);
  const [toast, setToast] = useState<ToastSpec | null>(null);
  const [ticked, setTicked] = useState<string[]>([]); // circles mid-"pop", before the row leaves
  // deleting waits 4 seconds (row hidden) so Undo can bring it back
  const trash = useUndoDelete(deleteChore);
  function removeChore(chore: Chore) {
    trash.remove(chore.id);
    setToast({
      text: `Deleted ${chore.title}`,
      key: Date.now(),
      action: { label: 'Undo', onPress: () => trash.undo(chore.id) },
    });
  }

  // 0. the Today tab can send us here opened on a side (?view=shopping)
  const { view, at } = useLocalSearchParams<{ view?: string; at?: string }>();
  useEffect(() => {
    if (view === 'chores' || view === 'shopping') setTab(view);
  }, [view, at]);

  // 1. user_id -> first name, so a row can say "Alex"
  function nameOf(userId: string | null) {
    if (!userId) return 'Anyone';
    const person = roommates.find((r) => r.user_id === userId);
    return person?.display_name.split(' ')[0] || 'Roommate';
  }

  // 2. pull down to refresh
  async function handleRefresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  // 3. long-press -> our own sheet: Edit, Nudge, Delete
  function openMenu(chore: Chore) {
    setMenu({
      title: chore.title,
      options: [
        { label: 'Edit', icon: 'pencil', run: () => setSheet(chore) },
        ...(canNudge(chore)
          ? [{ label: `Nudge ${nameOf(chore.assigned_to)}`, icon: 'hand.wave' as const, run: () => sendNudge(chore) }]
          : []),
        {
          label: 'Delete for everyone',
          icon: 'trash',
          destructive: true,
          run: () => removeChore(chore),
        },
      ],
    });
  }

  // 3b. nudge: someone else's chore that's due today or late, once a day
  const canNudge = (c: Chore) =>
    !c.done_at &&
    !!c.assigned_to &&
    c.assigned_to !== myId &&
    !!c.due_date &&
    c.due_date <= daysFromToday(0) &&
    (!c.nudged_at || Date.now() - new Date(c.nudged_at).getTime() > 24 * 60 * 60 * 1000);

  async function sendNudge(chore: Chore) {
    const name = nameOf(chore.assigned_to);
    const error = await nudge(chore, nudgeLine(name, chore.title));
    setToast({
      text: error ? "Couldn't nudge right now. Try again later?" : `Nudged ${name} in the chat 👋`,
      key: Date.now(),
    });
  }

  // 4. someone else's chore? ask first (counts as done by you)
  function confirmDone(chore: Chore) {
    if (!chore.assigned_to || chore.assigned_to === myId) return tapChore(chore);
    const name = nameOf(chore.assigned_to);
    Haptics.selectionAsync();
    setMenu({
      title: `This is ${name}'s chore`,
      message: `Mark ${chore.title} done anyway? It'll count as done by you.`,
      options: [{ label: 'Yes, I did it', icon: 'checkmark.circle', run: () => tapChore(chore) }],
    });
  }

  // 4b. mark it done: the circle fills green with a little pop, then the row goes (a little pill says it worked; points stay hidden)
  function tapChore(chore: Chore) {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); // a happy little buzz
    // repeating: say when it comes back (same rule as the database, partZ5.sql)
    let next = '';
    if (chore.repeat_every && !chore.done_at) {
      const when = friendlyDue(
        nextDue({ every: chore.repeat_every, unit: chore.repeat_unit }, chore.due_date),
      );
      next = when === 'Tomorrow' ? ' Back tomorrow.' : ` Back ${when}.`;
    }
    setTicked((t) => [...t, chore.id]);
    setTimeout(() => {
      setTicked((t) => t.filter((id) => id !== chore.id));
      toggleDone(chore);
      setToast({
        text: `✓ ${chore.title} done. Nice!${next}`,
        key: Date.now(),
        // a wrong tap? Undo puts it straight back (and takes back a repeat's next copy)
        action: {
          label: 'Undo',
          onPress: () => toggleDone({ ...chore, done_at: new Date().toISOString(), done_by: myId ?? null }),
        },
      });
    }, 350);
  }

  // 4c. tap a done chore: again / history / undo (undo only for whoever did it)
  function openDone(group: DoneGroup) {
    const c = group.latest;
    const alreadyOpen = todo.some((t) => t.title.trim().toLowerCase() === group.key);
    setMenu({
      title: c.title,
      message: `Last done by ${c.done_by === myId ? 'you' : nameOf(c.done_by)} · ${timeAgo(c.done_at!)}`,
      options: [
        ...(alreadyOpen
          ? []
          : [
              {
                label: 'Needs doing again',
                icon: 'arrow.counterclockwise' as const,
                run: async () => {
                  const error = await addChore({
                    title: c.title,
                    description: c.description,
                    assigned_to: null, // anyone, unless someone picks it
                    urgency: c.urgency,
                    due_date: null,
                    points: c.points,
                    repeat_every: c.repeat_every,
                    repeat_unit: c.repeat_unit,
                    take_turns: c.take_turns,
                  });
                  setToast({
                    text: error ? "Couldn't add it. Try again?" : `${c.title} is back on the list`,
                    key: Date.now(),
                  });
                },
              },
            ]),
        { label: 'See history', icon: 'clock' as const, run: () => setSheet(c) },
        ...(c.done_by === myId
          ? [
              {
                label: "Undo, I didn't do it",
                icon: 'arrow.uturn.backward' as const,
                destructive: true,
                run: () => toggleDone(c),
              },
            ]
          : []),
      ],
    });
  }

  // 5. to-do first, then the folded "Done this week" part
  const visible = chores.filter((c) => !trash.hidden.includes(c.id));
  const todo = visible.filter((c) => !c.done_at);
  // Mine: chores for me, and the ones I finished
  const todoShown = mineOnly ? todo.filter((c) => c.assigned_to === myId) : todo;
  // newest finished first
  const done = visible
    .filter((c) => c.done_at && (!mineOnly || c.done_by === myId))
    .sort((a, b) => (a.done_at! < b.done_at! ? 1 : -1));
  // one row per chore title, so "Dishes" done 4 times is one tidy row
  const groups: DoneGroup[] = [];
  for (const c of done) {
    const key = c.title.trim().toLowerCase();
    const g = groups.find((x) => x.key === key);
    if (g) g.count += 1;
    else groups.push({ key, latest: c, count: 1 }); // first one seen = newest
  }
  const groupsShown = allDone ? groups : groups.slice(0, DONE_PREVIEW);
  // to-do chores by when: Overdue, Today, This week, Coming up, Anytime (no date)
  const today = daysFromToday(0);
  const weekEnd = daysFromToday(7);
  const buckets = [
    { title: 'Overdue', late: true, test: (d: string | null) => !!d && d < today },
    { title: 'Today', late: false, test: (d: string | null) => d === today },
    { title: 'This week', late: false, test: (d: string | null) => !!d && d > today && d <= weekEnd },
    { title: 'Coming up', late: false, test: (d: string | null) => !!d && d > weekEnd },
    { title: 'Anytime', late: false, test: (d: string | null) => !d },
  ];
  const items: ListItem[] = [
    ...buckets.flatMap((b) => {
      const list = todoShown.filter((c) => b.test(c.due_date));
      if (list.length === 0) return [];
      return [
        { kind: 'section' as const, title: b.title, count: list.length, late: b.late },
        ...list.map((c) => ({ kind: 'chore' as const, chore: c })),
      ];
    }),
    ...(done.length > 0 ? [{ kind: 'doneHeader' as const, count: done.length }] : []),
    ...(showDone ? groupsShown.map((g) => ({ kind: 'doneGroup' as const, group: g })) : []),
    ...(showDone && groups.length > groupsShown.length
      ? [{ kind: 'showAll' as const, hidden: groups.length - groupsShown.length }]
      : []),
  ];

  function renderItem({ item }: { item: ListItem }) {
    if (item.kind === 'showAll') {
      return (
        <Pressable onPress={() => setAllDone(true)} style={styles.showAll} hitSlop={6}>
          <ThemedText type="smallBold" style={[styles.rounded, { color: theme.accent }]}>
            Show all ({item.hidden} more)
          </ThemedText>
        </Pressable>
      );
    }
    if (item.kind === 'section') {
      return (
        <View style={styles.section}>
          <ThemedText
            type="smallBold"
            style={[styles.rounded, { color: item.late ? theme.danger : theme.textSecondary }]}>
            {item.title.toUpperCase()}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.rounded}>
            {item.count}
          </ThemedText>
        </View>
      );
    }
    if (item.kind === 'doneHeader') {
      return (
        <Pressable onPress={() => setShowDone(!showDone)} style={styles.doneHeader} hitSlop={6}>
          <ThemedText type="smallBold" themeColor="textSecondary" style={styles.rounded}>
            Done this week · {item.count}
          </ThemedText>
          <SymbolView
            name={showDone ? 'chevron.up' : 'chevron.down'}
            size={12}
            tintColor={theme.textSecondary}
          />
        </Pressable>
      );
    }
    if (item.kind === 'doneGroup') return renderDone(item.group);
    return renderChore(item.chore);
  }

  // 5b. one done row: "Dishes · done 3× · last by Meow 2h ago"
  function renderDone(g: DoneGroup) {
    const c = g.latest;
    const who = c.done_by === myId ? 'you' : nameOf(c.done_by);
    const details =
      g.count > 1
        ? `Done ${g.count}× · last by ${who} ${timeAgo(c.done_at!)}`
        : `Done by ${who} · ${timeAgo(c.done_at!)}`;
    return (
      <Pressable
        onPress={() => openDone(g)}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.5 : 0.65 },
        ]}>
        <SymbolView name="checkmark.circle.fill" size={28} tintColor={theme.success} />
        <View style={styles.rowText}>
          <ThemedText style={styles.doneTitle}>{c.title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {details}
          </ThemedText>
        </View>
        <Pressable
          onPress={() => setSheet(c)}
          hitSlop={10}
          accessibilityLabel={`History of ${c.title}`}
          style={[styles.edit, { backgroundColor: theme.backgroundSelected }]}>
          <SymbolView name="info" size={14} tintColor={theme.textSecondary} />
        </Pressable>
      </Pressable>
    );
  }

  // 6. one chore row
  function renderChore(item: Chore) {
    const done = !!item.done_at;
    const due = item.due_date ? friendlyDue(item.due_date) : null;
    const details = done
      ? `Done by ${nameOf(item.done_by)}`
      : [
          nameOf(item.assigned_to) + (isAway(roommates.find((r) => r.user_id === item.assigned_to)) ? ' (away)' : ''),
          due,
          item.repeat_every &&
            `↻ ${repeatLabel({ every: item.repeat_every, unit: item.repeat_unit })}` +
              (item.take_turns ? ', turns' : ''),
        ]
          .filter(Boolean)
          .join(' · ');

    // swipe right = done; swipe left shows [Nudge] [Delete] (like Mail)
    return (
      <SwipeRow
        onDone={() => confirmDone(item)}
        buttons={[
          ...(canNudge(item)
            ? [{ label: 'Nudge', icon: 'hand.wave' as const, color: theme.textSecondary, onPress: () => sendNudge(item) }]
            : []),
          { label: 'Delete', icon: 'trash' as const, color: theme.danger, onPress: () => removeChore(item) },
        ]}>
      <Pressable
        onPress={() => setSheet(item)}
        onLongPress={() => openMenu(item)}
        style={({ pressed }) => [
          styles.row,
          // pressed = a slightly darker card (not see-through, so nothing behind peeks out)
          { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
        ]}>
        {/* the circle is the only tap that ticks it off */}
        <Pressable
          onPress={() => confirmDone(item)}
          hitSlop={12}
          accessibilityRole="checkbox"
          accessibilityLabel={`Mark ${item.title} done`}>
          {({ pressed }) => {
            const on = ticked.includes(item.id);
            return (
              <View style={on && styles.pop}>
                <SymbolView
                  name={on ? 'checkmark.circle.fill' : pressed ? 'checkmark.circle' : 'circle'}
                  size={28}
                  tintColor={on || pressed ? theme.success : theme.textSecondary}
                />
              </View>
            );
          }}
        </Pressable>

        <View style={styles.rowText}>
          <ThemedText style={done ? styles.doneTitle : undefined}>{item.title}</ThemedText>
          <ThemedText
            type="small"
            style={{
              color:
                item.due_date !== null && isOverdue(item.due_date) && !done
                  ? theme.danger
                  : theme.textSecondary,
            }}>
            {details}
          </ThemedText>
        </View>

        {item.urgency === 'urgent' && !done && (
          <View style={[styles.badge, { backgroundColor: theme.danger }]}>
            <ThemedText type="smallBold" style={styles.badgeText}>
              Urgent
            </ThemedText>
          </View>
        )}

        <SymbolView name="chevron.right" size={13} tintColor={theme.textSecondary} />
      </Pressable>
      </SwipeRow>
    );
  }

  // 7. the screen
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <ThemedText type="subtitle">Tasks</ThemedText>
          {tab === 'chores' && (
            <Pressable
              onPress={() => setSheet('new')}
              style={[styles.addButton, { backgroundColor: theme.accent }]}
              hitSlop={8}>
              <SymbolView name="plus" size={20} weight="bold" tintColor="#fff" />
            </Pressable>
          )}
        </View>

        <SegmentedControl
          options={[
            { value: 'chores', label: 'Chores' },
            { value: 'shopping', label: 'Shopping' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {/* Everyone | Mine: a small pill, only on the chores side */}
        {tab === 'chores' && (
          <View style={[styles.filter, { backgroundColor: theme.backgroundElement }]}>
            {(['Everyone', 'Mine'] as const).map((label) => {
              const on = (label === 'Mine') === mineOnly;
              return (
                <Pressable
                  key={label}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setMineOnly(label === 'Mine');
                  }}
                  style={[styles.filterPill, on && { backgroundColor: theme.accent }]}>
                  <ThemedText
                    type="smallBold"
                    style={[styles.rounded, { color: on ? '#fff' : theme.textSecondary }]}>
                    {label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        )}

        {tab === 'shopping' ? (
          <ShoppingList
            nameOf={nameOf}
            memberIds={roommates.filter((r) => !isAway(r)).map((r) => r.user_id)}
          />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(i) =>
              i.kind === 'chore'
                ? i.chore.id
                : i.kind === 'doneGroup'
                  ? `done-${i.group.key}`
                  : i.kind === 'section'
                    ? `section-${i.title}`
                    : i.kind
            }
            renderItem={renderItem}
            contentContainerStyle={styles.list}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            ListEmptyComponent={
              loading ? undefined : mineOnly ? (
                <View style={styles.empty}>
                  <ThemedText type="smallBold">Nothing on your plate 🎉</ThemedText>
                  <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                    No chores are set for you right now.
                  </ThemedText>
                </View>
              ) : (
                <View style={styles.empty}>
                  <ThemedText type="smallBold">No chores yet</ThemedText>
                  <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                    Tap + to add the first one. Dishes, trash, bathroom...
                  </ThemedText>
                </View>
              )
            }
          />
        )}
      </SafeAreaView>

      <ActionSheet spec={menu} onClose={() => setMenu(null)} />
      <Toast toast={toast} />

      <ChoreSheet
        key={editing?.id ?? 'new'}
        visible={sheet !== null}
        chore={editing}
        roommates={roommates}
        onClose={() => setSheet(null)}
        onSave={(changes) => (editing ? updateChore(editing.id, changes) : addChore(changes))}
        onDelete={(id) => {
          const chore = chores.find((c) => c.id === id);
          if (chore) removeChore(chore);
        }}
        // nobody away gets suggested
        suggestion={suggestAssignee(
          chores,
          roommates.filter((r) => !isAway(r)).map((r) => r.user_id),
        )}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  section: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.one,
    paddingTop: Spacing.two,
  },
  filter: { flexDirection: 'row', alignSelf: 'flex-start', borderRadius: 999, padding: 3, marginBottom: Spacing.three },
  filterPill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  pop: { transform: [{ scale: 1.15 }] },
  container: { flex: 1 },
  safeArea: { flex: 1, paddingHorizontal: Spacing.four },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.three,
    minHeight: 40, // same height with or without the + button
  },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // extra room at the bottom so the floating tab bar never covers the last row
  list: { gap: Spacing.two, paddingBottom: 140 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  rowText: { flex: 1 },
  edit: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  doneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.one,
    marginTop: Spacing.two,
  },
  rounded: { fontFamily: Fonts.rounded },
  showAll: { alignItems: 'center', paddingVertical: Spacing.two },
  doneTitle: { textDecorationLine: 'line-through' },
  badge: { paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 999 },
  badgeText: { color: '#fff', fontSize: 12, lineHeight: 16 },
  empty: { alignItems: 'center', marginTop: Spacing.six, gap: Spacing.one },
  emptyText: { textAlign: 'center' },
});
