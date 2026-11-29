/*
  Shopping list: the "Shopping" side of the Tasks tab.
  Shows what the house needs RIGHT NOW. Under each thing: whose turn it is
  to buy it and who bought it last ("Your turn · Meow bought it 8d ago").
  - Add things in the box at the top, or tap one of the house's usuals
    (the things you buy most) to put it back on the list in one tap.
  - Tap the circle when you've bought something: it moves down to
    "Recently bought" (you · today). Only the buyer can untick it.
  - The same thing can't be on the list twice, so no 5 milks.
  - Long-press to remove something.
  - The keyboard stays open for adding several things in a row; scroll the
    list or hit return on an empty box to close it.
*/
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/hooks/use-session';
import { type ShoppingItem, useShopping } from '@/hooks/use-shopping';
import { useTheme } from '@/hooks/use-theme';
import { timeAgo } from '@/lib/dates';
import { itemKey, usuals, whoseTurn } from '@/lib/shopping-turns';

type Props = {
  nameOf: (userId: string | null) => string;
  memberIds: string[]; // everyone in the household, for "whose turn"
};

export function ShoppingList({ nameOf, memberIds }: Props) {
  const theme = useTheme();
  const { session } = useSession();
  const myId = session?.user.id;
  const { items, purchases, loading, reload, addItem, toggleBought, removeItem } = useShopping();
  const [text, setText] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // 1. split the list: what we need now vs. what was just bought
  const needed = items.filter((i) => !i.bought_at);
  const recentlyBought = items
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
      Alert.alert('Heads up', problem);
    }
  }

  // 4. pull down to refresh
  async function handleRefresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  // 5. long-press -> "Remove milk?"
  function confirmRemove(item: ShoppingItem) {
    Alert.alert(`Remove "${item.name}"?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeItem(item.id) },
    ]);
  }

  // 6. a needed item: circle, name, "Your turn · Meow bought it 8d ago"
  function renderNeeded({ item }: { item: ShoppingItem }) {
    const info = whoseTurn(item.name, purchases, memberIds);
    return (
      <Pressable
        onPress={() => toggleBought(item)}
        onLongPress={() => confirmRemove(item)}
        style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
        <SymbolView name="circle" size={26} tintColor={theme.textSecondary} />
        <View style={styles.rowText}>
          <ThemedText>{item.name}</ThemedText>
          {info && (
            <ThemedText type="small" themeColor="textSecondary">
              <ThemedText
                type="smallBold"
                style={{ color: info.turn === myId ? theme.accent : theme.textSecondary }}>
                {info.turn === myId ? 'Your turn' : `${nameOf(info.turn)}'s turn`}
              </ThemedText>
              {' · '}
              {info.lastBuyer === myId ? 'You' : nameOf(info.lastBuyer)} bought it{' '}
              {timeAgo(info.lastAt)}
            </ThemedText>
          )}
        </View>
      </Pressable>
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
            onPress={() => toggleBought(item)}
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
  list: { gap: Spacing.two, paddingTop: Spacing.one, paddingBottom: Spacing.six },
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
