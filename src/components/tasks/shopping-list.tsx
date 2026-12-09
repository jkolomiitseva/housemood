/*
  Shopping list: the "Shopping" side of the Tasks tab.
  Shows what the house needs RIGHT NOW. Under each thing: whose turn it is
  to buy it and who bought it last ("Your turn · Meow bought it 8d ago").
  - Add things in the box at the top, or tap one of the house's usuals
    (the things you buy most) to put it back on the list in one tap.
  - Tap the circle when you've bought something: it moves down to
    "Recently bought" (you · today).
  - Tap something in "Recently bought": "Need it again" (anyone) puts it
    back on the list and keeps the history; "Undo, I didn't buy it" is only
    for the buyer, for a wrong tap.
  - Each thing shows up once: no 5 milks on the list, and no 3 milks in
    "Recently bought" (the database makes sure, see partX.sql).
  - Swipe right = bought. Swipe left shows Note ("2x", "oat", shown next
    to the name) and Remove (with Undo for 4 seconds). Long-press has the
    same. No plain iPhone pop-ups, our own sheets.
  - The keyboard stays open for adding several things in a row; scroll the
    list or hit return on an empty box to close it.
*/
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { ActionSheet, type SheetSpec, Toast, type ToastSpec } from '@/components/ui/action-sheet';
import { Chip } from '@/components/ui/chip';
import { NoteSheet } from '@/components/tasks/note-sheet';
import { SwipeRow } from '@/components/tasks/swipe-row';
import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { type ShoppingItem, useShopping } from '@/hooks/use-shopping';
import { useTheme } from '@/hooks/use-theme';
import { useUndoDelete } from '@/hooks/use-undo-delete';
import { timeAgo } from '@/lib/dates';
import { itemKey, usuals, whoseTurn } from '@/lib/shopping-turns';

type Props = {
  nameOf: (userId: string | null) => string;
  memberIds: string[]; // everyone home right now, for "whose turn" (away people skip a turn)
};

export function ShoppingList({ nameOf, memberIds }: Props) {
  const theme = useTheme();
  const { session } = useSession();
  const myId = session?.user.id;
  const { household } = useHousehold();
  const { items, purchases, loading, reload, addItem, toggleBought, setNote, removeItem } =
    useShopping();
  const [noteFor, setNoteFor] = useState<ShoppingItem | null>(null); // the note card is open
  const [text, setText] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [toast, setToast] = useState<ToastSpec | null>(null);
  const say = (text: string) => setToast({ text, key: Date.now() });
  // removing waits 4 seconds (row hidden) so Undo can bring it back
  const trash = useUndoDelete(removeItem);
  function remove(item: ShoppingItem) {
    trash.remove(item.id);
    setToast({
      text: `Removed ${item.name}`,
      key: Date.now(),
      action: { label: 'Undo', onPress: () => trash.undo(item.id) },
    });
  }

  // 1. split the list: what we need now vs. what was just bought
  const visible = items.filter((i) => !trash.hidden.includes(i.id));
  const needed = visible.filter((i) => !i.bought_at);
  const recentlyBought = visible
    .filter((i) => i.bought_at)
    .sort((a, b) => (a.bought_at! < b.bought_at! ? 1 : -1));

  // 2. usuals to tap: the most-bought things that aren't on the list now,
  //    narrowed down to what you're typing
  const suggestions = usuals(
    purchases,
    needed.map((i) => i.name),
    50,
  )
    .filter((name) => itemKey(name).includes(itemKey(text)))
    .slice(0, 8);

  const who = (id: string) => (id === myId ? 'you' : nameOf(id));

  // 3. add something (typed or tapped), then clear the box
  //    (return on an empty box closes the keyboard; otherwise it stays
  //    open so you can add the next thing right away)
  async function add(name: string) {
    if (!name.trim()) return Keyboard.dismiss();
    setText('');
    const problem = await addItem(name);
    if (problem) {
      setText(name); // give it back so they don't have to retype
      say(problem);
    }
  }

  // 4. pull down to refresh
  async function handleRefresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  // 5. long-press -> Add note / Remove
  function confirmRemove(item: ShoppingItem) {
    setSheet({
      title: item.name,
      options: [
        ...(item.bought_at
          ? []
          : [{ label: item.note ? 'Edit note' : 'Add note', icon: 'note.text' as const, run: () => setNoteFor(item) }]),
        { label: 'Remove', icon: 'trash', destructive: true, run: () => remove(item) },
      ],
    });
  }

  // 5b. tap something in "Recently bought"
  function openBought(item: ShoppingItem) {
    const mine = item.bought_by === myId;
    setSheet({
      title: item.name,
      message: `Bought by ${item.bought_by ? who(item.bought_by) : 'a roommate'} · ${timeAgo(item.bought_at!)}`,
      options: [
        { label: 'Need it again', icon: 'arrow.uturn.up', run: () => add(item.name) },
        ...(mine
          ? [
              {
                label: "Undo, I didn't buy it",
                icon: 'arrow.uturn.backward' as const,
                destructive: true,
                run: () => toggleBought(item),
              },
            ]
          : []),
      ],
    });
  }

  // 6. a needed item: circle, name, "Your turn · Meow bought it 8d ago"
  //    (if the house switched "Take turns buying" off, only "Meow bought it 8d ago")
  function renderNeeded({ item }: { item: ShoppingItem }) {
    const info = whoseTurn(item.name, purchases, memberIds);
    const turns = household?.take_turns !== false;
    // swipe right = bought, swipe left shows [Note] [Remove]
    return (
      <SwipeRow
        onDone={() => toggleBought(item)}
        doneLabel="Bought"
        buttons={[
          { label: 'Note', icon: 'note.text', color: theme.accent, onPress: () => setNoteFor(item) },
          { label: 'Remove', icon: 'trash', color: theme.danger, onPress: () => remove(item) },
        ]}>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          toggleBought(item);
        }}
        onLongPress={() => confirmRemove(item)}
        style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
        <SymbolView name="circle" size={26} tintColor={theme.textSecondary} />
        <View style={styles.rowText}>
          <ThemedText>
            {item.name}
            {item.note !== '' && (
              <ThemedText themeColor="textSecondary"> · {item.note}</ThemedText>
            )}
          </ThemedText>
          {info && (
            <ThemedText type="small" themeColor="textSecondary">
              {turns && (
                <>
                  <ThemedText
                    type="smallBold"
                    style={{ color: info.turn === myId ? theme.accent : theme.textSecondary }}>
                    {info.turn === myId ? 'Your turn' : `${nameOf(info.turn)}'s turn`}
                  </ThemedText>
                  {' · '}
                </>
              )}
              {info.lastBuyer === myId ? 'You' : nameOf(info.lastBuyer)} bought it{' '}
              {timeAgo(info.lastAt)}
            </ThemedText>
          )}
        </View>
      </Pressable>
      </SwipeRow>
    );
  }

  // 7. the "Recently bought" section under the list
  const recentSection =
    recentlyBought.length > 0 ? (
      <View style={styles.recent}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          RECENTLY BOUGHT
        </ThemedText>
        {recentlyBought.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => openBought(item)}
            onLongPress={() => confirmRemove(item)}
            style={styles.recentRow}>
            <SymbolView name="checkmark.circle.fill" size={22} tintColor={theme.success} />
            <ThemedText style={styles.rowText}>{item.name}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {item.bought_by ? who(item.bought_by) : ''} · {timeAgo(item.bought_at!)}
            </ThemedText>
          </Pressable>
        ))}
      </View>
    ) : undefined;

  // 8. add box + usuals + list
  return (
    <View style={styles.container}>
      <View style={[styles.addRow, { backgroundColor: theme.backgroundElement }]}>
        <TextInput
          style={[styles.input, { color: theme.text }]}
          placeholder="What do we need?"
          placeholderTextColor={theme.textSecondary}
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => add(text)}
          submitBehavior="submit"
          returnKeyType="done"
          maxLength={80}
        />
        <Pressable onPress={() => add(text)} disabled={!text.trim()} hitSlop={10}>
          <SymbolView
            name="plus.circle.fill"
            size={28}
            tintColor={theme.accent}
            style={{ opacity: text.trim() ? 1 : 0.4 }}
          />
        </Pressable>
      </View>

      {suggestions.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.usuals}
          style={styles.usualsScroll}>
          {suggestions.map((name) => (
            <Chip key={name} label={`+ ${name}`} selected={false} onPress={() => add(name)} />
          ))}
        </ScrollView>
      )}

      <FlatList
        data={needed}
        keyExtractor={(i) => i.id}
        renderItem={renderNeeded}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag" // scroll the list to close the keyboard
        automaticallyAdjustKeyboardInsets // and the list can scroll above it
        refreshing={refreshing}
        onRefresh={handleRefresh}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={styles.empty}>
              <ThemedText type="smallBold">Nothing needed right now 🎉</ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                When something runs out, add it here. Everyone sees it live.
              </ThemedText>
            </View>
          )
        }
        ListFooterComponent={recentSection}
      />
      <ActionSheet spec={sheet} onClose={() => setSheet(null)} />
      <NoteSheet
        item={noteFor}
        onSave={(note) => noteFor && setNote(noteFor, note)}
        onClose={() => setNoteFor(null)}
      />
      <Toast toast={toast} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    marginBottom: Spacing.two,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 14 },
  usualsScroll: { flexGrow: 0, marginBottom: Spacing.two },
  usuals: { gap: Spacing.two },
  // extra room at the bottom so the floating tab bar never covers the last row
  list: { gap: Spacing.two, paddingTop: Spacing.one, paddingBottom: 140 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  rowText: { flex: 1 },
  recent: { marginTop: Spacing.four, gap: Spacing.two, opacity: 0.8 },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  empty: { alignItems: 'center', marginTop: Spacing.five, gap: Spacing.one },
  emptyText: { textAlign: 'center' },
});
