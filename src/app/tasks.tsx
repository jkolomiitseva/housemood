/*
  Tasks tab: the household's chores and shopping list.
  A "Chores | Shopping" switch at the top picks which one you see.
  Chores: to-do first (urgent and soonest due on top), then "Done this week",
  newest first. Only the latest 3 show until you tap "Show all", so a busy
  week never turns into a long scroll. Tap the header to fold it away.
  Tap a chore anywhere to mark it done (tap again to undo; only the person
  who finished it can), the pencil to edit it, long-press for Edit/Delete,
  pull down to refresh, and + to add a new one. Shopping is its own component.
  Roommates' changes show up live on both.
*/
import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionSheet, type SheetSpec, Toast } from '@/components/action-sheet';
import { ChoreSheet } from '@/components/chore-sheet';
import { SegmentedControl } from '@/components/segmented-control';
import { ShoppingList } from '@/components/shopping-list';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Fonts, Spacing } from '@/constants/theme';
import { type Chore, useChores } from '@/hooks/use-chores';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { friendlyDue, isOverdue } from '@/lib/dates';
import { suggestAssignee } from '@/lib/fairness';

// the list is the to-do chores, then one "Done this week" header, then (if open) the done ones
type ListItem =
  | { kind: 'chore'; chore: Chore }
  | { kind: 'doneHeader'; count: number }
  | { kind: 'showAll'; hidden: number };

const DONE_PREVIEW = 3; // how many done chores show before "Show all"

export default function TasksScreen() {
  const theme = useTheme();
  const { chores, roommates, loading, reload, addChore, updateChore, toggleDone, deleteChore } =
    useChores();
  // the sheet is open when this isn't null: 'new' = adding, a Chore = editing that one
  const [sheet, setSheet] = useState<'new' | Chore | null>(null);
  const editing = sheet !== null && sheet !== 'new' ? sheet : null;
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'chores' | 'shopping'>('chores');
  const [showDone, setShowDone] = useState(true);
  const [allDone, setAllDone] = useState(false);
  const { session } = useSession();
  const myId = session?.user.id;
  const [menu, setMenu] = useState<SheetSpec | null>(null);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);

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

  // 3. long-press -> our own sheet: Edit or Delete
  function openMenu(chore: Chore) {
    setMenu({
      title: chore.title,
      options: [
        { label: 'Edit', icon: 'pencil', run: () => setSheet(chore) },
        {
          label: 'Delete for everyone',
          icon: 'trash',
          destructive: true,
          run: () => deleteChore(chore.id),
        },
      ],
    });
  }

  // 4. tap a chore = done (a little pill says it worked; points stay hidden)
  function tapChore(chore: Chore) {
    if (chore.done_at && chore.done_by !== myId) {
      return setToast({ text: `Only ${nameOf(chore.done_by)} can undo this`, key: Date.now() });
    }
    if (!chore.done_at) {
      setToast({ text: `✓ ${chore.title} done. Nice!`, key: Date.now() });
    }
    toggleDone(chore); // undo only works for whoever finished it (the database checks too)
  }

  // 5. to-do first, then the folded "Done this week" part
  const todo = chores.filter((c) => !c.done_at);
  // newest finished first
  const done = chores
    .filter((c) => c.done_at)
    .sort((a, b) => (a.done_at! < b.done_at! ? 1 : -1));
  const doneShown = allDone ? done : done.slice(0, DONE_PREVIEW);
  const items: ListItem[] = [
    ...todo.map((c) => ({ kind: 'chore' as const, chore: c })),
    ...(done.length > 0 ? [{ kind: 'doneHeader' as const, count: done.length }] : []),
    ...(showDone ? doneShown.map((c) => ({ kind: 'chore' as const, chore: c })) : []),
    ...(showDone && done.length > doneShown.length
      ? [{ kind: 'showAll' as const, hidden: done.length - doneShown.length }]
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
    return renderChore(item.chore);
  }

  // 6. one chore row
  function renderChore(item: Chore) {
    const done = !!item.done_at;
    const due = item.due_date ? friendlyDue(item.due_date) : null;
    const details = done
      ? `Done by ${nameOf(item.done_by)}`
      : [nameOf(item.assigned_to), due].filter(Boolean).join(' · ');

    return (
      <Pressable
        onPress={() => tapChore(item)}
        onLongPress={() => openMenu(item)}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: theme.backgroundElement, opacity: done ? 0.6 : pressed ? 0.75 : 1 },
        ]}>
        <SymbolView
          name={done ? 'checkmark.circle.fill' : 'circle'}
          size={28}
          tintColor={done ? theme.success : theme.textSecondary}
        />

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

        {/* pencil: edit without marking it done */}
        {!done && (
          <Pressable
            onPress={() => setSheet(item)}
            hitSlop={10}
            accessibilityLabel={`Edit ${item.title}`}
            style={[styles.edit, { backgroundColor: theme.backgroundSelected }]}>
            <SymbolView name="pencil" size={14} tintColor={theme.textSecondary} />
          </Pressable>
        )}
      </Pressable>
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

        {tab === 'shopping' ? (
          <ShoppingList nameOf={nameOf} memberIds={roommates.map((r) => r.user_id)} />
        ) : (
          <FlatList
            data={items}
            keyExtractor={(i) => (i.kind === 'chore' ? i.chore.id : i.kind)}
            renderItem={renderItem}
            contentContainerStyle={styles.list}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            ListEmptyComponent={
              loading ? undefined : (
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
        onDelete={deleteChore}
        suggestion={suggestAssignee(
          chores,
          roommates.map((r) => r.user_id),
        )}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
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
