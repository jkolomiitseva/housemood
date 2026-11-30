/*
  Search the chat: type a word, see every message that has it (the whole
  history, newest first), with who sent it and when. The word is in bold.
  Tap a result to jump to it in the chat.
*/
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import type { Message } from '@/hooks/use-messages';
import { useTheme } from '@/hooks/use-theme';
import { timeAgo } from '@/lib/dates';

type Props = {
  open: boolean;
  onClose: () => void;
  search: (text: string) => Promise<Message[]>;
  nameOf: (userId: string) => string;
  onPick: (m: Message) => void;
};

export function ChatSearch({ open, ...rest }: Props) {
  return (
    <Modal visible={open} animationType="fade" onRequestClose={rest.onClose}>
      {open && <Search {...rest} />}
    </Modal>
  );
}

// the found word in bold
function highlight(body: string, word: string) {
  const at = body.toLowerCase().indexOf(word.toLowerCase());
  // long messages: start a bit before the word so it's visible
  const from = at > 40 ? at - 30 : 0;
  const text = (from ? '…' : '') + body.slice(from);
  const i = at - from + (from ? 1 : 0);
  if (at === -1) return body;
  return (
    <>
      {text.slice(0, i)}
      <ThemedText type="smallBold">{text.slice(i, i + word.length)}</ThemedText>
      {text.slice(i + word.length)}
    </>
  );
}

function Search({ onClose, search, nameOf, onPick }: Omit<Props, 'open'>) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [results, setResults] = useState<Message[]>([]);
  const [searched, setSearched] = useState('');
  const searchRef = useRef(search);
  useEffect(() => {
    searchRef.current = search;
  });

  // 1. search a moment after they stop typing (not on every letter)
  useEffect(() => {
    const word = text.trim();
    const timer = setTimeout(async () => {
      setResults(word.length < 2 ? [] : await searchRef.current(word));
      setSearched(word);
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
        {/* 2. search box + Cancel */}
        <View style={styles.top}>
          <View style={[styles.box, { backgroundColor: theme.backgroundElement }]}>
            <SymbolView name="magnifyingglass" size={16} tintColor={theme.textSecondary} />
            <TextInput
              autoFocus
              value={text}
              onChangeText={setText}
              placeholder="Search messages"
              placeholderTextColor={theme.textSecondary}
              clearButtonMode="while-editing"
              returnKeyType="search"
              autoCorrect={false}
              style={[styles.input, { color: theme.text }]}
            />
          </View>
          <Pressable onPress={onClose} hitSlop={8}>
            <ThemedText style={{ color: theme.accent }}>Cancel</ThemedText>
          </Pressable>
        </View>

        {/* 3. results */}
        <FlatList
          data={results}
          keyExtractor={(m) => m.id}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            searched.length >= 2 ? (
              <ThemedText themeColor="textSecondary" style={styles.empty}>
                No messages with “{searched}”
              </ThemedText>
            ) : undefined
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onPick(item)}
              style={({ pressed }) => [
                styles.row,
                { borderColor: theme.backgroundElement },
                pressed && { backgroundColor: theme.backgroundElement },
              ]}>
              <View style={styles.rowTop}>
                <ThemedText type="smallBold">{nameOf(item.user_id)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {timeAgo(item.created_at)}
                </ThemedText>
              </View>
              <ThemedText type="small" numberOfLines={2}>
                {item.image_path ? '📷 ' : ''}
                {highlight(item.body, searched)}
              </ThemedText>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  box: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: 10,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 9 },
  list: { paddingBottom: Spacing.four },
  row: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    gap: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between' },
  empty: { textAlign: 'center', marginTop: Spacing.five },
});
