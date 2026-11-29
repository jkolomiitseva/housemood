/*
  CHAT TAB: one group chat for the whole house.
  Newest messages at the bottom, like iMessage. My messages are orange
  bubbles on the right; roommates' are on the left with their name above.
  A "Today" / "Yesterday" / "Fri, Nov 27" label marks each new day.
  - Swipe a message to the right to reply to it. Tap the little quote on a
    reply to jump up to the original (it flashes so you can spot it).
  - Sending a message always takes you back down to the newest one.
  - Drag the chat to the left to see the exact time of every message.
  - Double-tap a message to ❤️ it. Tap the little reaction pill to see who
    reacted.
  - Under your newest message: "Sent", "Seen by Meow" or "Seen by everyone".
  - "Meow is typing…" shows above the box while someone types.
  - Scrolled up? A ↓ button takes you back down (with a count of new ones).
  - Links, addresses, phone numbers and dates/times in messages are
    underlined. Tap one: open it, open it in Maps, call, or add it to the
    calendar.
  - Long-press a message for the WhatsApp-style menu: reactions on top (+ for
    the full emoji keyboard, where you can also change your 6), then
    Reply, Copy, Pin, and for your own Edit / Info / Unsend; for someone
    else's More → Report / Block.
  - A pinned message sits in a bar at the top. Tap it to jump to the message.
  - The box at the bottom grows as you type and stays above the keyboard.
    While replying or editing, a little bar above it says so (tap ✕ to stop).
  New, edited and unsent messages all update live.
*/
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import * as Calendar from 'expo-calendar/legacy';
import {
  ActionSheetIOS,
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EmojiKeyboard } from '@/components/emoji-keyboard';
import { type Frame, type MenuAction, MessageMenu } from '@/components/message-menu';
import { SwipeToReply } from '@/components/swipe-to-reply';
import { ThemedText } from '@/components/themed-text';
import { REVEAL_WIDTH, TimeReveal } from '@/components/time-reveal';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useChores } from '@/hooks/use-chores';
import { useHousehold } from '@/hooks/use-household';
import { type Message, type ReportReason, useMessages } from '@/hooks/use-messages';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { useTyping } from '@/hooks/use-typing';
import { loadQuickReactions, saveQuickReactions } from '@/lib/quick-reactions';
import { type Piece, smartPieces } from '@/lib/smart-text';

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

// tap an underlined bit: what you can do with it
function openPiece(p: Piece, body: string) {
  const sheet = (title: string, options: { label: string; run: () => void }[]) =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...options.map((o) => o.label), 'Cancel'],
        cancelButtonIndex: options.length,
      },
      (i) => options[i]?.run(),
    );
  const copy = { label: 'Copy', run: () => Clipboard.setStringAsync(p.text) };
  if (p.type === 'link') Linking.openURL(p.url);
  if (p.type === 'address') {
    const q = encodeURIComponent(p.text);
    sheet(p.text, [
      { label: 'Open in Maps', run: () => Linking.openURL(`http://maps.apple.com/?q=${q}`) },
      {
        label: 'Open in Google Maps',
        run: () => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`),
      },
      copy,
    ]);
  }
  if (p.type === 'phone') {
    sheet(p.text, [
      { label: 'Call', run: () => Linking.openURL(`tel:${p.digits}`) },
      { label: 'Send a text', run: () => Linking.openURL(`sms:${p.digits}`) },
      copy,
    ]);
  }
  if (p.type === 'date') {
    const when = p.start.toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(p.hasTime ? { hour: 'numeric', minute: '2-digit' } : {}),
    });
    sheet(when, [
      {
        label: 'Add to Calendar',
        run: async () => {
          const end = new Date(+p.start + 60 * 60 * 1000);
          try {
            await Calendar.createEventInCalendarAsync({
              title: body.length > 60 ? `${body.slice(0, 57)}…` : body,
              startDate: p.start,
              endDate: end,
              allDay: !p.hasTime,
            });
          } catch {
            Alert.alert('Oops', "Couldn't open your calendar.");
          }
        },
      },
      copy,
    ]);
  }
}

// message text with the smart bits underlined and tappable
function smartBody(body: string) {
  return smartPieces(body).map((p, i) =>
    p.type === 'text' ? (
      p.text
    ) : (
      <Text key={i} style={styles.link} onPress={() => openPiece(p, body)}>
        {p.text}
      </Text>
    ),
  );
}

export default function ChatScreen() {
  const theme = useTheme();
  const { session } = useSession();
  const { household } = useHousehold();
  const { roommates } = useChores(); // for names
  const {
    messages,
    allMessages,
    reactions,
    reads,
    loading,
    send,
    edit,
    unsend,
    report,
    block,
    react,
    markRead,
    pin,
    pinMessage,
    unpin,
  } = useMessages();
  const [menu, setMenu] = useState<{ m: Message; key: number; frame: Frame } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerFor, setPickerFor] = useState<Message | null>(null); // full emoji keyboard
  const bubbleRefs = useRef<Record<string, ComponentRef<typeof View> | null>>({});
  const [text, setText] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const listRef = useRef<FlatList<Message>>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const lastTap = useRef<{ id: string; at: number } | null>(null);
  const isFocused = useIsFocused();
  const [quick, setQuick] = useState(loadQuickReactions); // my 6 quick reactions
  const { typingIds, imTyping, iStopped } = useTyping();
  const [away, setAway] = useState(false); // scrolled up from the newest messages
  const [newWhileAway, setNewWhileAway] = useState(0);
  const prevNewest = useRef<string | undefined>(undefined);

  // 0. while the chat is open, mark everything as seen (also when new ones arrive)
  const newestId = messages[0]?.id;
  useEffect(() => {
    if (isFocused && newestId) markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, newestId]);

  // 0-. leaving the chat tab puts the keyboard away
  useEffect(() => {
    if (!isFocused) Keyboard.dismiss();
  }, [isFocused]);

  // 0a. count roommates' new messages that come in while I'm scrolled up
  useEffect(() => {
    if (prevNewest.current && newestId !== prevNewest.current && away) {
      if (messages[0]?.user_id !== myId) setNewWhileAway((n) => n + 1);
    }
    prevNewest.current = newestId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestId]);

  // 0b. drag left to reveal times: a shared number every message follows
  const reveal = useSharedValue(0);
  const revealTimes = Gesture.Pan()
    .activeOffsetX(-12) // only a leftward drag starts it
    .failOffsetY([-12, 12]) // up/down still scrolls the chat
    .onUpdate((e) => {
      reveal.value = Math.min(Math.max(-e.translationX, 0), REVEAL_WIDTH);
    })
    .onEnd(() => {
      reveal.value = withSpring(0);
    });
  const myId = session?.user.id;

  const nameOf = (id: string) =>
    id === myId
      ? 'You'
      : roommates.find((r) => r.user_id === id)?.display_name.split(' ')[0] || 'Roommate';

  // 1. send (or save an edit). Clear the box right away so it feels instant.
  async function handleSend() {
    const body = text.trim();
    if (!body) return;
    const wasEditing = editing;
    const wasReplyingTo = replyingTo;
    setText('');
    inputRef.current?.clear(); // iPhone sometimes keeps the text without this
    iStopped();
    setEditing(null);
    setReplyingTo(null);
    // back to the newest message (the list is upside down, so that's offset 0)
    if (!wasEditing) listRef.current?.scrollToOffset({ offset: 0, animated: true });
    const error = wasEditing
      ? await edit(wasEditing.id, body)
      : await send(body, wasReplyingTo?.id ?? null);
    if (error) {
      setText(body);
      setEditing(wasEditing);
      setReplyingTo(wasReplyingTo);
      Alert.alert('Oops', "Couldn't send that. Try again?");
    }
  }

  // 2. start replying / editing (and pop the keyboard up)
  function startReply(m: Message) {
    setEditing(null);
    setReplyingTo(m);
    inputRef.current?.focus();
  }
  function startEdit(m: Message) {
    setReplyingTo(null);
    setEditing(m);
    setText(m.body);
    inputRef.current?.focus();
  }
  function cancelBar() {
    if (editing) setText('');
    setEditing(null);
    setReplyingTo(null);
  }

  // 2b. tap a reply's quote: scroll to the original and flash it for a moment
  function jumpTo(id: string) {
    const index = messages.findIndex((m) => m.id === id);
    if (index === -1) return Alert.alert('Not found', 'That message is too old or was unsent.');
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    setHighlightId(id);
    setTimeout(() => setHighlightId(null), 1200);
  }

  // 2c. reactions: my current one, double-tap for ❤️, or pick from a list
  const myReaction = (m: Message) =>
    reactions.find((r) => r.message_id === m.id && r.user_id === myId)?.emoji ?? null;

  function handleTap(m: Message) {
    const now = Date.now();
    if (lastTap.current?.id === m.id && now - lastTap.current.at < 300) {
      lastTap.current = null;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      react(m.id, myReaction(m) === '❤️' ? null : '❤️');
    } else {
      lastTap.current = { id: m.id, at: now };
    }
  }

  // who reacted with what, e.g. "You ❤️ · Meow 😂"
  function showReactors(m: Message) {
    const list = reactions.filter((r) => r.message_id === m.id);
    Alert.alert('Reactions', list.map((r) => `${nameOf(r.user_id)} ${r.emoji}`).join('\n'));
  }

  // 3. report (the reason is picked in the menu), then say thanks
  async function sendReport(m: Message, reason: ReportReason) {
    const error = await report(m, reason);
    Alert.alert(
      error ? 'Oops' : 'Thanks for telling us',
      error
        ? "Couldn't send the report. Try again?"
        : "We'll take a look. You can also block them.",
    );
  }

  // 4. block: confirm first, it hides all their messages for you
  function confirmBlock(m: Message) {
    const name = nameOf(m.user_id);
    Alert.alert(`Block ${name}?`, `You won't see ${name}'s messages anymore. They won't be told.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => block(m.user_id) },
    ]);
  }

  // 4b. who has seen a message: everyone else whose "last read" is after it
  function seenText(m: Message) {
    const others = roommates.filter((r) => r.user_id !== myId);
    const seenBy = others.filter((r) =>
      reads.some((x) => x.user_id === r.user_id && x.last_read_at >= m.created_at),
    );
    if (seenBy.length === 0) return 'Sent';
    if (others.length > 1 && seenBy.length === others.length) return 'Seen by everyone';
    return `Seen by ${seenBy.map((r) => nameOf(r.user_id)).join(', ')}`;
  }

  // 5. long-press menu: find where the bubble is on screen, open the menu
  //    there (with a little buzz), and build its actions
  function openMenu(m: Message) {
    bubbleRefs.current[m.id]?.measureInWindow((x, y, width, height) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setMenu({ m, key: Date.now(), frame: { x, y, width, height } });
      setMenuOpen(true);
    });
  }

  function menuActions(m: Message): MenuAction[] {
    const mine = m.user_id === myId;
    const pinned = pin?.message_id === m.id;
    const pinFor = (label: string, days: number): MenuAction => ({
      label,
      icon: 'clock',
      run: () => pinMessage(m.id, days),
    });
    const common: MenuAction[] = [
      { label: 'Reply', icon: 'arrowshape.turn.up.left', run: () => startReply(m) },
      { label: 'Copy', icon: 'doc.on.doc', run: () => Clipboard.setStringAsync(m.body) },
      pinned
        ? { label: 'Unpin', icon: 'pin.slash', run: () => unpin() }
        : {
            label: 'Pin',
            icon: 'pin',
            submenu: {
              title: 'Keep it pinned for',
              actions: [pinFor('24 hours', 1), pinFor('7 days', 7), pinFor('30 days', 30)],
            },
          },
    ];
    if (mine) {
      return [
        ...common,
        { label: 'Edit', icon: 'pencil', run: () => startEdit(m) },
        {
          label: 'Info',
          icon: 'info.circle',
          run: () =>
            Alert.alert(
              'Message info',
              `Sent ${new Date(m.created_at).toLocaleString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}\n${seenText(m)}`,
            ),
        },
        {
          label: 'Unsend',
          icon: 'trash',
          destructive: true,
          run: () =>
            Alert.alert('Unsend this message?', 'It will be removed for everyone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Unsend', style: 'destructive', onPress: () => unsend(m.id) },
            ]),
        },
      ];
    }
    const reason = (label: string, value: ReportReason): MenuAction => ({
      label,
      icon: 'chevron.right',
      run: () => sendReport(m, value),
    });
    return [
      ...common,
      {
        label: 'More',
        icon: 'ellipsis.circle',
        submenu: {
          title: 'More',
          actions: [
            {
              label: 'Report',
              icon: 'exclamationmark.bubble',
              destructive: true,
              submenu: {
                title: 'Why are you reporting this?',
                actions: [
                  reason('Spam', 'spam'),
                  reason('Harassment or bullying', 'harassment'),
                  reason('Something else', 'other'),
                ],
              },
            },
            {
              label: `Block ${nameOf(m.user_id)}`,
              icon: 'hand.raised',
              destructive: true,
              run: () => confirmBlock(m),
            },
          ],
        },
      },
    ];
  }

  // 6. one message. The list is upside down, so index - 1 is the NEWER message
  //    and index + 1 is the OLDER one. Messages from the same person are
  //    grouped: name only on the first of a group, time only on the last.
  function renderMessage({ item, index }: { item: Message; index: number }) {
    const mine = item.user_id === myId;
    const older = messages[index + 1];
    const newer = messages[index - 1];
    const gap = (a: Message, b: Message) => +new Date(a.created_at) - +new Date(b.created_at);
    const startsGroup = !older || older.user_id !== item.user_id || gap(item, older) > FIVE_MIN;
    const endsGroup = !newer || newer.user_id !== item.user_id || gap(newer, item) > FIVE_MIN;
    const startsDay =
      !older ||
      new Date(older.created_at).toDateString() !== new Date(item.created_at).toDateString();
    const time = new Date(item.created_at).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
    const repliedTo = item.reply_to ? allMessages.find((m) => m.id === item.reply_to) : null;
    const footer = [endsGroup ? time : null, item.edited_at ? 'edited' : null]
      .filter(Boolean)
      .join(' · ');

    // reactions on this message, grouped: "❤️😂 3"
    const itsReacts = reactions.filter((r) => r.message_id === item.id);
    const emojis = [...new Set(itsReacts.map((r) => r.emoji))].slice(0, 3).join('');

    // under my newest message only: Sent / Seen by Meow / Seen by everyone
    const seen = mine && index === 0 ? seenText(item) : null;

    return (
      <View>
        {startsDay && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.day}>
            {dayLabel(item.created_at)}
          </ThemedText>
        )}
        <TimeReveal reveal={reveal} time={time}>
          <SwipeToReply onReply={() => startReply(item)}>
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
                ref={(r) => {
                  bubbleRefs.current[item.id] = r;
                }}
                onPress={() => handleTap(item)}
                onLongPress={() => openMenu(item)}
                style={[
                  styles.bubble,
                  { backgroundColor: mine ? theme.accent : theme.backgroundElement },
                  item.id === highlightId && styles.highlight,
                ]}>
                {/* the message this one replies to, as a little quote on top */}
                {item.reply_to && (
                  <Pressable
                    onPress={() => jumpTo(item.reply_to!)}
                    style={[
                      styles.quote,
                      {
                        borderColor: mine ? '#fff' : theme.accent,
                        backgroundColor: mine ? 'rgba(255,255,255,0.18)' : theme.background,
                      },
                    ]}>
                    <ThemedText type="smallBold" style={mine ? styles.mineText : undefined}>
                      {repliedTo ? nameOf(repliedTo.user_id) : 'Message'}
                    </ThemedText>
                    <ThemedText
                      type="small"
                      numberOfLines={2}
                      style={mine ? styles.mineText : undefined}>
                      {repliedTo ? repliedTo.body : 'This message was unsent'}
                    </ThemedText>
                  </Pressable>
                )}
                <ThemedText style={mine ? styles.mineText : undefined}>
                  {smartBody(item.body)}
                </ThemedText>
              </Pressable>
              {emojis !== '' && (
                <Pressable
                  onPress={() => showReactors(item)}
                  style={[
                    styles.reactions,
                    { backgroundColor: theme.backgroundElement, borderColor: theme.background },
                  ]}>
                  <ThemedText type="small">
                    {emojis}
                    {itsReacts.length > 1 ? ` ${itsReacts.length}` : ''}
                  </ThemedText>
                </Pressable>
              )}
              {footer !== '' && (
                <ThemedText type="small" themeColor="textSecondary" style={styles.time}>
                  {footer}
                </ThemedText>
              )}
              {seen && (
                <ThemedText type="small" themeColor="textSecondary" style={styles.time}>
                  {seen}
                </ThemedText>
              )}
            </View>
          </SwipeToReply>
        </TimeReveal>
      </View>
    );
  }

  // 7. the screen (the pin bar hides itself once the pin runs out)
  const pinShown = pin && new Date(pin.expires_at) > new Date();
  return (
    <ThemedView style={styles.container}>
      {/* top AND bottom: on iPhone the tab bar floats over the screen, and the
          bottom safe area includes it, so the message box sits right above it */}
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <ThemedText type="subtitle">Chat</ThemedText>
          {household && <ThemedText themeColor="textSecondary">{household.name}</ThemedText>}
        </View>

        {/* pinned message bar: tap to jump to it, ✕ to unpin */}
        {pinShown && (
          <Pressable
            onPress={() => jumpTo(pin.message_id)}
            style={[styles.pinBar, { backgroundColor: theme.backgroundElement }]}>
            <SymbolView name="pin.fill" size={16} tintColor={theme.accent} />
            <View style={styles.flex}>
              <ThemedText type="smallBold" style={{ color: theme.accent }}>
                {nameOf(pin.user_id)}
              </ThemedText>
              <ThemedText type="small" numberOfLines={1}>
                {allMessages.find((m) => m.id === pin.message_id)?.body ?? pin.body}
              </ThemedText>
            </View>
            <Pressable
              hitSlop={10}
              onPress={() =>
                Alert.alert('Unpin this message?', "It'll be unpinned for everyone.", [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Unpin', onPress: () => unpin() },
                ])
              }>
              <SymbolView name="xmark" size={14} tintColor={theme.textSecondary} />
            </Pressable>
          </Pressable>
        )}

        <KeyboardAvoidingView style={styles.flex} behavior="padding">
          <View style={styles.flex}>
            <GestureDetector gesture={revealTimes}>
              <FlatList
                data={messages}
                keyExtractor={(m) => m.id}
                renderItem={renderMessage}
                ref={listRef}
                // if the message isn't drawn yet, scroll near it, then try again
                onScrollToIndexFailed={({ index, averageItemLength }) => {
                  listRef.current?.scrollToOffset({ offset: index * averageItemLength });
                  setTimeout(
                    () => listRef.current?.scrollToIndex({ index, viewPosition: 0.5 }),
                    300,
                  );
                }}
                inverted // newest at the bottom, and it starts scrolled there
                contentContainerStyle={styles.list}
                keyboardDismissMode="interactive"
                keyboardShouldPersistTaps="handled"
                // the list is upside down, so scrolling up = offset growing
                scrollEventThrottle={100}
                onScroll={(e) => {
                  const isAway = e.nativeEvent.contentOffset.y > 300;
                  if (isAway !== away) {
                    setAway(isAway);
                    if (!isAway) setNewWhileAway(0);
                  }
                }}
                ListEmptyComponent={
                  loading ? undefined : (
                    <View style={styles.empty}>
                      <ThemedText type="smallBold">No messages yet</ThemedText>
                      <ThemedText themeColor="textSecondary">Say hi to the house 👋</ThemedText>
                    </View>
                  )
                }
              />
            </GestureDetector>

            {/* ↓ back to the newest messages */}
            {away && (
              <Animated.View
                entering={FadeIn.duration(150)}
                exiting={FadeOut.duration(150)}
                style={styles.jump}>
                <Pressable
                  onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
                  style={[styles.jumpButton, { backgroundColor: theme.backgroundElement }]}>
                  <SymbolView name="chevron.down" size={16} tintColor={theme.text} />
                </Pressable>
                {newWhileAway > 0 && (
                  <View style={[styles.jumpBadge, { backgroundColor: theme.accent }]}>
                    <Text style={styles.jumpBadgeText}>{newWhileAway}</Text>
                  </View>
                )}
              </Animated.View>
            )}
          </View>

          {/* "Meow is typing…" */}
          {typingIds.length > 0 && (
            <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.typing}>
                {typingIds.length === 1
                  ? `${nameOf(typingIds[0])} is typing…`
                  : typingIds.length === 2
                    ? `${nameOf(typingIds[0])} and ${nameOf(typingIds[1])} are typing…`
                    : 'Several people are typing…'}
              </ThemedText>
            </Animated.View>
          )}

          {/* "Replying to Meow" / "Editing message" bar */}
          {(replyingTo || editing) && (
            <View style={[styles.contextBar, { borderColor: theme.accent }]}>
              <View style={styles.flex}>
                <ThemedText type="smallBold" style={{ color: theme.accent }}>
                  {editing ? 'Editing message' : `Replying to ${nameOf(replyingTo!.user_id)}`}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {(editing ?? replyingTo)!.body}
                </ThemedText>
              </View>
              <Pressable onPress={cancelBar} hitSlop={10}>
                <SymbolView name="xmark.circle.fill" size={22} tintColor={theme.textSecondary} />
              </Pressable>
            </View>
          )}

          {/* the box + send button */}
          <View style={[styles.inputBar, { backgroundColor: theme.backgroundElement }]}>
            <TextInput
              ref={inputRef}
              style={[styles.input, { color: theme.text }]}
              placeholder="Message the house"
              placeholderTextColor={theme.textSecondary}
              value={text}
              onChangeText={(t) => {
                setText(t);
                if (t.trim()) imTyping();
                else iStopped();
              }}
              multiline
              maxLength={1000}
            />
            <Pressable onPress={handleSend} disabled={!text.trim()} hitSlop={8}>
              <SymbolView
                name={editing ? 'checkmark.circle.fill' : 'arrow.up.circle.fill'}
                size={32}
                tintColor={theme.accent}
                style={{ opacity: text.trim() ? 1 : 0.35 }}
              />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* the long-press menu */}
      {menu && (
        <MessageMenu
          open={menuOpen}
          openKey={menu.key}
          frame={menu.frame}
          onClose={() => setMenuOpen(false)}
          onMoreEmojis={() => setPickerFor(menu.m)}
          mine={menu.m.user_id === myId}
          reactions={quick}
          myReaction={myReaction(menu.m)}
          onReact={(emoji) => react(menu.m.id, emoji)}
          actions={menuActions(menu.m)}
          bubble={
            <View
              style={[
                styles.bubble,
                {
                  backgroundColor: menu.m.user_id === myId ? theme.accent : theme.backgroundElement,
                },
              ]}>
              <ThemedText style={menu.m.user_id === myId ? styles.mineText : undefined}>
                {menu.m.body}
              </ThemedText>
            </View>
          }
        />
      )}

      {/* the + in the menu: every emoji, with search and recently used */}
      <EmojiKeyboard
        open={pickerFor !== null}
        onClose={() => setPickerFor(null)}
        onPick={(emoji) => pickerFor && react(pickerFor.id, emoji)}
        quick={quick}
        onQuickChange={(list) => {
          setQuick(list);
          saveQuickReactions(list);
        }}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
  list: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.three },
  day: { textAlign: 'center', fontWeight: 600, marginTop: Spacing.four, marginBottom: Spacing.one },
  messageWrap: { maxWidth: '80%', marginTop: 2 },
  mineWrap: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  theirsWrap: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  groupGap: { marginTop: Spacing.three },
  sender: { marginLeft: Spacing.two, marginBottom: 2 },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, gap: 6 },
  highlight: { transform: [{ scale: 1.04 }], opacity: 0.75 },
  quote: { borderLeftWidth: 3, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  mineText: { color: '#fff' },
  reactions: {
    marginTop: -8,
    marginHorizontal: Spacing.two,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 12,
    borderWidth: 2,
  },
  time: { fontSize: 11, lineHeight: 14, marginTop: 3, marginHorizontal: Spacing.two },
  empty: { alignItems: 'center', gap: Spacing.one, paddingVertical: Spacing.six },
  pinBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 14,
  },
  contextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    paddingLeft: Spacing.three,
    borderLeftWidth: 3,
  },
  link: { textDecorationLine: 'underline' },
  typing: { marginHorizontal: Spacing.four, marginBottom: Spacing.one },
  jump: { position: 'absolute', right: Spacing.three, bottom: Spacing.three },
  jumpButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  jumpBadge: {
    position: 'absolute',
    top: -6,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jumpBadgeText: { color: '#fff', fontSize: 12, fontWeight: '700' },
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
