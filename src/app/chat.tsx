/*
  CHAT TAB: one group chat for the whole house.
  Newest messages at the bottom, like iMessage. My messages are orange
  bubbles on the right; roommates' are on the left with their name above.
  Long-press one of your own messages to unsend it. New messages pop in
  live, and a "Today" / "Yesterday" / "Fri, Nov 27" label marks each new day. The box at the bottom grows as you type and stays above the keyboard.
*/
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useChores } from '@/hooks/use-chores';
import { useHousehold } from '@/hooks/use-household';
import { type Message, useMessages } from '@/hooks/use-messages';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';

const FIVE_MIN = 5 * 60 * 1000;

// "Today", "Yesterday", "Fri, Nov 27" (plus the year if it's not this year)
function dayLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}

export default function ChatScreen() {
  const theme = useTheme();
  const { session } = useSession();
  const { household } = useHousehold();
  const { roommates } = useChores(); // for names
  const { messages, loading, send, unsend } = useMessages();
  const [text, setText] = useState('');
  const inputRef = useRef<TextInputInstance>(null);
  const myId = session?.user.id;

  const nameOf = (id: string) =>
    roommates.find((r) => r.user_id === id)?.display_name.split(' ')[0] || 'Roommate';

  // 1. send what's typed (clear the box right away so it feels instant)
  async function handleSend() {
    const body = text.trim();
    if (!body) return;
    setText('');
    inputRef.current?.clear(); // iPhone sometimes keeps the text without this
    const error = await send(body);
    if (error) {
      setText(body);
      Alert.alert('Oops', "Couldn't send that. Try again?");
    }
  }

  // 2. long-press my message -> "Unsend?"
  function confirmUnsend(m: Message) {
    Alert.alert('Unsend this message?', 'It will be removed for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unsend', style: 'destructive', onPress: () => unsend(m.id) },
    ]);
  }

  // 3. one bubble. The list is upside down, so index - 1 is the NEWER message
  //    and index + 1 is the OLDER one. We group messages from the same person:
  //    name only on the first of a group, time only on the last.
  function renderMessage({ item, index }: { item: Message; index: number }) {
    const mine = item.user_id === myId;
    const older = messages[index + 1];
    const newer = messages[index - 1];
    const startsGroup =
      !older ||
      older.user_id !== item.user_id ||
      +new Date(item.created_at) - +new Date(older.created_at) > FIVE_MIN;
    const endsGroup =
      !newer ||
      newer.user_id !== item.user_id ||
      +new Date(newer.created_at) - +new Date(item.created_at) > FIVE_MIN;
    const time = new Date(item.created_at).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
    // first message of a new day? show the day above it
    const startsDay =
      !older ||
      new Date(older.created_at).toDateString() !== new Date(item.created_at).toDateString();

    return (
      <View>
        {startsDay && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.day}>
            {dayLabel(item.created_at)}
          </ThemedText>
        )}
        <View
          style={[
            styles.messageWrap,
            mine ? styles.mineWrap : styles.theirsWrap,
            startsGroup && styles.groupGap,
          ]}>
          {!mine && startsGroup && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.sender}>
              {nameOf(item.user_id)}
            </ThemedText>
          )}
          <Pressable
            onLongPress={mine ? () => confirmUnsend(item) : undefined}
            style={[
              styles.bubble,
              { backgroundColor: mine ? theme.accent : theme.backgroundElement },
            ]}>
            <ThemedText style={mine ? styles.mineText : undefined}>{item.body}</ThemedText>
          </Pressable>
          {endsGroup && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.time}>
              {time}
            </ThemedText>
          )}
        </View>
      </View>
    );
  }

  // 4. the screen
  return (
    <ThemedView style={styles.container}>
      {/* top AND bottom: on iPhone the tab bar floats over the screen, and the
          bottom safe area includes it, so the message box sits right above it */}
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <ThemedText type="subtitle">Chat</ThemedText>
          {household && <ThemedText themeColor="textSecondary">{household.name}</ThemedText>}
        </View>

        <KeyboardAvoidingView style={styles.flex} behavior="padding">
          <FlatList
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={renderMessage}
            inverted // newest at the bottom, and it starts scrolled there
            contentContainerStyle={styles.list}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              loading ? undefined : (
                <View style={styles.empty}>
                  <ThemedText type="smallBold">No messages yet</ThemedText>
                  <ThemedText themeColor="textSecondary">Say hi to the house 👋</ThemedText>
                </View>
              )
            }
          />

          {/* the box + send button */}
          <View style={[styles.inputBar, { backgroundColor: theme.backgroundElement }]}>
            <TextInput
              ref={inputRef}
              style={[styles.input, { color: theme.text }]}
              placeholder="Message the house"
              placeholderTextColor={theme.textSecondary}
              value={text}
              onChangeText={setText}
              multiline
              maxLength={1000}
            />
            <Pressable onPress={handleSend} disabled={!text.trim()} hitSlop={8}>
              <SymbolView
                name="arrow.up.circle.fill"
                size={32}
                tintColor={theme.accent}
                style={{ opacity: text.trim() ? 1 : 0.35 }}
              />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
  list: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.three },
  messageWrap: { maxWidth: '80%', marginTop: 2 },
  mineWrap: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  theirsWrap: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  groupGap: { marginTop: Spacing.three },
  sender: { marginLeft: Spacing.two, marginBottom: 2 },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  mineText: { color: '#fff' },
  time: { fontSize: 11, lineHeight: 14, marginTop: 3, marginHorizontal: Spacing.two },
  day: { textAlign: 'center', fontWeight: 600, marginTop: Spacing.four, marginBottom: Spacing.one },
  empty: { alignItems: 'center', gap: Spacing.one, paddingVertical: Spacing.six },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    borderRadius: 22,
    paddingLeft: Spacing.three,
    paddingRight: 6,
    paddingVertical: 6,
  },
  input: { flex: 1, fontSize: 16, maxHeight: 120, paddingTop: 8, paddingBottom: 8 },
});
