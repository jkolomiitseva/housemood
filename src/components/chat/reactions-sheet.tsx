/*
  Who reacted to a message, WhatsApp style: a sheet slides up with tabs
  ("All 3", "❤️ 2", "😂 1") and a list of people with their emoji.
  Your own row says "Tap to remove".
*/
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import type { Reaction } from '@/hooks/use-messages';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  reactions: Reaction[] | null; // this message's reactions; null = closed
  myId: string | undefined;
  nameOf: (userId: string) => string; // "You" for me
  fullNameOf: (userId: string) => string; // for the initials
  onRemoveMine: () => void;
  onClose: () => void;
};

export function ReactionsSheet({ reactions, onClose, ...rest }: Props) {
  return (
    <BottomSheet open={reactions !== null} onClose={onClose}>
      {(close) => <List reactions={reactions ?? []} close={close} {...rest} />}
    </BottomSheet>
  );
}

function List({
  reactions,
  myId,
  nameOf,
  fullNameOf,
  onRemoveMine,
  close,
}: Omit<Props, 'reactions' | 'onClose'> & {
  reactions: Reaction[];
  close: (then?: () => void) => void;
}) {
  const theme = useTheme();
  const [tab, setTab] = useState<string | null>(null); // null = All

  // 1. tabs: All + one per emoji, most used first
  const counts = new Map<string, number>();
  for (const r of reactions) counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
  const emojis = [...counts.entries()].sort((a, b) => b[1] - a[1]);

  // 2. people (me first)
  const shown = reactions
    .filter((r) => tab === null || r.emoji === tab)
    .sort((a, b) => (a.user_id === myId ? -1 : b.user_id === myId ? 1 : 0));

  return (
    <View>
      <View style={styles.tabs}>
        {[[null, reactions.length] as const, ...emojis].map(([emoji, n]) => (
          <Pressable
            key={emoji ?? 'all'}
            onPress={() => setTab(emoji)}
            style={[styles.tab, tab === emoji && { backgroundColor: theme.backgroundElement }]}>
            <Text style={[styles.tabText, { color: theme.text }]}>
              {emoji ?? 'All'} {n}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {shown.map((r) => {
          const mine = r.user_id === myId;
          return (
            <Pressable
              key={r.user_id}
              disabled={!mine}
              onPress={() => close(onRemoveMine)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              <Avatar name={fullNameOf(r.user_id)} size={38} />
              <View style={styles.flex}>
                <ThemedText type="smallBold">{nameOf(r.user_id)}</ThemedText>
                {mine && (
                  <ThemedText type="small" themeColor="textSecondary">
                    Tap to remove
                  </ThemedText>
                )}
              </View>
              <Text style={styles.emoji}>{r.emoji}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabs: { flexDirection: 'row', gap: Spacing.one, paddingHorizontal: Spacing.three },
  tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  tabText: { fontSize: 15, fontWeight: '600' },
  list: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 8 },
  emoji: { fontSize: 26 },
});
