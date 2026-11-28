/*
  Shopping list: the "Shopping" side of the Tasks tab.
  A box at the top to add items fast (type, hit return, type the next one),
  then the list: tap the circle when you've bought something, long-press to
  remove it. Bought items sink to the bottom, crossed out, with who bought
  them, and a "Clear bought" button sweeps them all away.
*/
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { type ShoppingItem, useShopping } from '@/hooks/use-shopping';
import { useTheme } from '@/hooks/use-theme';

type Props = { nameOf: (userId: string | null) => string };

export function ShoppingList({ nameOf }: Props) {
  const theme = useTheme();
  const { items, loading, reload, addItem, toggleBought, removeItem, clearBought } = useShopping();
  const [text, setText] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const boughtCount = items.filter((i) => i.bought_at).length;

  // 1. add what's typed, then clear the box (the keyboard stays open for the next one)
  async function handleAdd() {
    const name = text.trim();
    if (!name) return;
    setText('');
    const error = await addItem(name);
    if (error) {
      setText(name); // give it back so they don't have to retype
      Alert.alert('Oops', "Couldn't add that. Try again?");
    }
  }

  // 2. pull down to refresh
  async function handleRefresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  // 3. long-press -> "Remove milk?"
  function confirmRemove(item: ShoppingItem) {
    Alert.alert(`Remove "${item.name}"?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => removeItem(item.id),
      },
    ]);
  }

  // 4. one item row
  function renderItem({ item }: { item: ShoppingItem }) {
    const bought = !!item.bought_at;
    return (
      <Pressable
        onPress={() => toggleBought(item)}
        onLongPress={() => confirmRemove(item)}
        style={[
          styles.row,
          {
            backgroundColor: theme.backgroundElement,
            opacity: bought ? 0.55 : 1,
          },
        ]}>
        <SymbolView
          name={bought ? 'checkmark.circle.fill' : 'circle'}
          size={26}
          tintColor={bought ? theme.success : theme.textSecondary}
        />
        <View style={styles.rowText}>
          <ThemedText style={bought ? styles.boughtName : undefined}>{item.name}</ThemedText>
          {bought && item.bought_by && (            <ThemedText type="small" themeColor="textSecondary">
              Bought by {nameOf(item.bought_by)}
            </ThemedText>
          )}
        </View>
      </Pressable>
    );
  }

  // 5. add box + list
  return (
    <View style={styles.container}>
      <View style={[styles.addRow, { backgroundColor: theme.backgroundElement }]}>
        <TextInput
          style={[styles.input, { color: theme.text }]}
          placeholder="Add an item (milk, paper towels...)"
          placeholderTextColor={theme.textSecondary}
          value={text}
          onChangeText={setText}
          onSubmitEditing={handleAdd}
          submitBehavior="submit"
          returnKeyType="done"
          maxLength={80}
        />
        <Pressable onPress={handleAdd} disabled={!text.trim()} hitSlop={10}>
          <SymbolView
            name="plus.circle.fill"
            size={28}
            tintColor={theme.accent}
            style={{ opacity: text.trim() ? 1 : 0.4 }}
          />
        </Pressable>
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshing={refreshing}
        onRefresh={handleRefresh}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={styles.empty}>
              <ThemedText type="smallBold">The list is empty</ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                Add what the house needs. Everyone sees it live.
              </ThemedText>
            </View>
          )
        }
        ListFooterComponent={
          boughtCount > 0 ? (
            <Pressable onPress={clearBought} style={styles.clear}>
              <ThemedText type="small" themeColor="textSecondary">
                Clear bought ({boughtCount})
              </ThemedText>
            </Pressable>
          ) : undefined
        }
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
    marginBottom: Spacing.three,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 14 },
  list: { gap: Spacing.two, paddingBottom: Spacing.six },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
  rowText: { flex: 1 },
  boughtName: { textDecorationLine: 'line-through' },
  empty: { alignItems: 'center', marginTop: Spacing.six, gap: Spacing.one },
  emptyText: { textAlign: 'center' },
  clear: { alignItems: 'center', paddingVertical: Spacing.three },
});
