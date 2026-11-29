/*
  Tasks tab: the household's chores and shopping list.
  A "Chores | Shopping" switch at the top picks which one you see.
  Chores: to-do first (urgent and soonest due on top), then the done ones.
  Tap the circle to mark a chore done (tap again to undo), tap the chore
  itself to see/edit it, long-press to delete, pull down to refresh, and
  tap + to add a new one. Shopping lives in its own component.
  Roommates' changes show up live on both.
*/
import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChoreSheet } from '@/components/chore-sheet';
import { SegmentedControl } from '@/components/segmented-control';
import { ShoppingList } from '@/components/shopping-list';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { type Chore, useChores } from '@/hooks/use-chores';
import { useTheme } from '@/hooks/use-theme';
import { friendlyDue, isOverdue } from '@/lib/dates';
import { suggestAssignee } from '@/lib/fairness';

export default function TasksScreen() {
  const theme = useTheme();
  const { chores, roommates, loading, reload, addChore, updateChore, toggleDone, deleteChore } =
    useChores();
  // the sheet is open when this isn't null: 'new' = adding, a Chore = editing that one
  const [sheet, setSheet] = useState<'new' | Chore | null>(null);
  const editing = sheet !== null && sheet !== 'new' ? sheet : null;
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'chores' | 'shopping'>('chores');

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

  // 3. long-press -> "Delete this chore?"
  function confirmDelete(chore: Chore) {
    Alert.alert(`Delete "${chore.title}"?`, 'This removes it for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteChore(chore.id) },
    ]);
  }

  // 4. one chore row
  function renderChore({ item }: { item: Chore }) {
    const done = !!item.done_at;
    const due = item.due_date ? friendlyDue(item.due_date) : null;
    const details = [nameOf(item.assigned_to), due].filter(Boolean).join(' · ');

    return (
      <Pressable
        onPress={() => setSheet(item)}
        onLongPress={() => confirmDelete(item)}
        style={[
          styles.row,
          { backgroundColor: theme.backgroundElement, opacity: done ? 0.55 : 1 },
        ]}>
        <Pressable onPress={() => toggleDone(item)} hitSlop={10}>
          <SymbolView
            name={done ? 'checkmark.circle.fill' : 'circle'}
            size={28}
            tintColor={done ? theme.success : theme.textSecondary}
          />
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
      </Pressable>
    );
  }

  // 5. the screen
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
            data={chores}
            keyExtractor={(c) => c.id}
            renderItem={renderChore}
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
  list: { gap: Spacing.two, paddingBottom: Spacing.six },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  rowText: { flex: 1 },
  doneTitle: { textDecorationLine: 'line-through' },
  badge: { paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 999 },
  badgeText: { color: '#fff', fontSize: 12, lineHeight: 16 },
  empty: { alignItems: 'center', marginTop: Spacing.six, gap: Spacing.one },
  emptyText: { textAlign: 'center' },
});
