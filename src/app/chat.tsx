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
    reacted (and take yours off).
  - Under your newest message: "Sent", "Seen by Meow" or "Seen by everyone".
  - "Meow is typing…" shows above the box while someone types.
  - Scrolled up? A ↓ button takes you back down (with a count of new ones).
  - The box (composer.tsx), WhatsApp x Telegram: + for recent photos,
    Photos, Camera and more. 📷 tap = our camera, hold = round video note.
    🎤 hold = voice message (slide left to cancel, up to lock).
  - Tap a photo to see it full screen, a video to play it full screen, a
    video note to play it right there. Voice messages have their own ▶.
  - Pick up to 30 photos/videos at once. Pull any full-screen thing down to
    close it. Save photos/videos to your Photos (⬇, or long-press → Save).
  - A half-typed message stays in the box if you leave.
  - No plain iPhone pop-ups: questions and choices use our own sheet, and
    little things ("Copied") show as a toast.
  - 🔍 at the top searches the whole chat; tap a result to jump to it.
  - Links, addresses, phone numbers and dates/times in messages are
    underlined. Tap one: open it, open it in Maps, call, or add it to the
    calendar.
  - Long-press a message for the WhatsApp-style menu: reactions on top (+ for
    the full emoji keyboard, where you can also change your 6), then
    Reply, Copy, Pin, and for your own Edit / Info / Unsend; for someone
    else's More → Report / Block.
  - Tap the top (house name) for House info: members, photos, links.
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
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  type TextInputInstance,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionSheet, type SheetSpec, Toast } from '@/components/ui/action-sheet';
import { AttachSheet } from '@/components/chat/attach-sheet';
import { CameraScreen } from '@/components/chat/camera-screen';
import { ChatPhoto, photoSize } from '@/components/chat/chat-photo';
import { Composer } from '@/components/chat/composer';
import { ChatSearch } from '@/components/chat/chat-search';
import { HouseInfo } from '@/components/chat/house-info';
import { EmojiKeyboard } from '@/components/chat/emoji-keyboard';
import { type Frame, type MenuAction, MessageMenu } from '@/components/chat/message-menu';
import { MediaPreview } from '@/components/chat/media-preview';
import { PhotoViewer } from '@/components/chat/photo-viewer';
import { ReactionsSheet } from '@/components/chat/reactions-sheet';
import { SwipeToReply } from '@/components/chat/swipe-to-reply';
import { ThemedText } from '@/components/ui/themed-text';
import { REVEAL_WIDTH, TimeReveal } from '@/components/chat/time-reveal';
import { ThemedView } from '@/components/ui/themed-view';
import { NOTE_SIZE, VideoBubble, VideoNoteBubble, VideoViewer } from '@/components/chat/video-bubble';
import { type NoteHandle, VideoNoteCamera } from '@/components/chat/video-note-camera';
import { VoiceBubble } from '@/components/chat/voice-bubble';
import { Spacing } from '@/constants/theme';
import { useChores } from '@/hooks/use-chores';
import { useHousehold } from '@/hooks/use-household';
import {
  type Message,
  type Outgoing,
  previewText,
  type ReportReason,
  useMessages,
} from '@/hooks/use-messages';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { useTyping } from '@/hooks/use-typing';
import { loadQuickReactions, saveQuickReactions } from '@/lib/quick-reactions';
import { loadDraft, saveDraft } from '@/lib/draft';
import {
  type Media,
  openRecent,
  pickFromLibrary,
  ready,
  type Recent,
  saveToPhotos,
} from '@/lib/photos';
import { type Piece, smartPieces } from '@/lib/smart-text';
import { stopVoice } from '@/lib/voice-player';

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
  const { household, refresh: refreshHouse } = useHousehold();
  const { roommates } = useChores(); // for names
  const {
    messages,
    allMessages,
    reactions,
    reads,
    loading,
    send,
    sendMedia,
    search,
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
  const [preview, setPreview] = useState<Media[] | null>(null); // photos/videos about to be sent
  const [sending, setSending] = useState<{ key: number; out: Outgoing }[]>([]); // uploading now
  const [viewing, setViewing] = useState<Message | null>(null); // full-screen photo
  const [watching, setWatching] = useState<Message | null>(null); // full-screen video
  const [playingNote, setPlayingNote] = useState<string | null>(null); // video note playing
  const [attachOpen, setAttachOpen] = useState(false); // the + sheet
  const [cameraOpen, setCameraOpen] = useState(false);
  const [noteActive, setNoteActive] = useState(false); // recording a video note
  const noteRef = useRef<NoteHandle>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null); // our own pop-up
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false); // house info page
  const [reactorsOf, setReactorsOf] = useState<Message | null>(null); // who reacted sheet
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bubbleRefs = useRef<Record<string, ComponentRef<typeof View> | null>>({});
  const [text, setText] = useState(loadDraft); // a half-typed message stays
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

  // 0+. keep the half-typed message (not while editing an old one)
  useEffect(() => {
    if (!editing) saveDraft(text);
  }, [text, editing]);

  // 0. while the chat is open, mark everything as seen (also when new ones arrive)
  const newestId = messages[0]?.id;
  useEffect(() => {
    if (isFocused && newestId) markRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, newestId]);

  // 0+. someone renamed the house: load the new name everywhere (header, Profile)
  useEffect(() => {
    if (messages[0]?.event) refreshHouse(); // renamed, or someone was removed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestId]);

  // 0-. leaving the chat tab puts the keyboard away and stops anything playing
  useEffect(() => {
    if (!isFocused) {
      Keyboard.dismiss();
      stopVoice();
      setPlayingNote(null);
    }
  }, [isFocused]);

  const say = (text: string) => setToast({ text, key: Date.now() });
  // open something after a sheet has finished closing (iPhone can't do both at once)
  const later = (run: () => void) => setTimeout(run, 350);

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
      say("Couldn't send that. Try again?");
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
    if (index === -1) return say('That message is too old or was unsent');
    listRef.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
    setHighlightId(id);
    setTimeout(() => setHighlightId(null), 1200);
  }

  // 2c. reactions: my current one, double-tap for ❤️, or pick from a list
  const myReaction = (m: Message) =>
    reactions.find((r) => r.message_id === m.id && r.user_id === myId)?.emoji ?? null;

  //     (on a photo, one tap opens it; we wait a moment in case it's a double-tap)
  function handleTap(m: Message) {
    const now = Date.now();
    if (lastTap.current?.id === m.id && now - lastTap.current.at < 300) {
      lastTap.current = null;
      if (openTimer.current) clearTimeout(openTimer.current);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      react(m.id, myReaction(m) === '❤️' ? null : '❤️');
    } else {
      lastTap.current = { id: m.id, at: now };
      const open =
        m.media_kind === 'video'
          ? () => setWatching(m)
          : m.media_kind === 'video_note'
            ? () => setPlayingNote((id) => (id === m.id ? null : m.id))
            : m.image_path && !m.media_kind
              ? () => setViewing(m)
              : null;
      if (open) openTimer.current = setTimeout(open, 300);
    }
  }

  // 2d. photos + videos: from the library or a recent one -> preview -> send
  //     (up to 30 at once from the library)
  async function openLibrary() {
    const picked = await pickFromLibrary();
    if (picked.length) setPreview(await Promise.all(picked.map(ready)));
  }
  async function openRecentOne(r: Recent) {
    const media = await openRecent(r);
    if (media) setPreview([await ready(media)]);
  }

  //     send anything that isn't just text. It shows right away with a spinner.
  async function sendOut(out: Outgoing, caption: string) {
    const replyTo = replyingTo?.id ?? null;
    const key = Date.now();
    if (caption) {
      setText('');
      inputRef.current?.clear();
    }
    setReplyingTo(null);
    setSending((list) => [{ key, out }, ...list]);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    const error = await sendMedia(out, caption, replyTo);
    setSending((list) => list.filter((p) => p.key !== key));
    if (error === 'too big') say('That video is too big (50 MB max)');
    else if (error) say("Couldn't send that. Try again?");
  }

  //     several at once: one after the other, the caption goes on the first
  async function sendItems(items: Media[], caption: string) {
    setPreview(null);
    for (const [i, m] of items.entries()) await sendOut(m, i === 0 ? caption : '');
  }

  // 2d+. save a photo/video from the chat to my Photos
  async function save(m: Message) {
    const path = m.media_kind ? m.media_path : m.image_path;
    if (!path) return 'failed';
    const result = await saveToPhotos(path);
    if (result === 'denied') needAccess('photos');
    return result;
  }

  // 2d-. the mic or camera is turned off for Housemood
  function needAccess(what: 'microphone' | 'camera' | 'photos') {
    setSheet({
      title: `Housemood needs your ${what}`,
      message: `Turn on ${
        what === 'camera'
          ? 'the camera and microphone'
          : what === 'photos'
            ? 'adding to Photos'
            : 'the microphone'
      } for Housemood in Settings.`,
      options: [{ label: 'Open Settings', icon: 'gearshape', run: () => Linking.openSettings() }],
    });
  }

  // 2d+. tap an underlined bit: what you can do with it
  function openPiece(p: Piece, body: string) {
    const copy = {
      label: 'Copy',
      icon: 'doc.on.doc' as const,
      run: () => Clipboard.setStringAsync(p.text).then(() => say('Copied')),
    };
    if (p.type === 'link') Linking.openURL(p.url);
    if (p.type === 'address') {
      const q = encodeURIComponent(p.text);
      setSheet({
        title: p.text,
        options: [
          {
            label: 'Open in Maps',
            icon: 'map',
            run: () => Linking.openURL(`http://maps.apple.com/?q=${q}`),
          },
          {
            label: 'Open in Google Maps',
            icon: 'globe',
            run: () => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`),
          },
          copy,
        ],
      });
    }
    if (p.type === 'phone') {
      setSheet({
        title: p.text,
        options: [
          { label: 'Call', icon: 'phone', run: () => Linking.openURL(`tel:${p.digits}`) },
          { label: 'Send a text', icon: 'message', run: () => Linking.openURL(`sms:${p.digits}`) },
          copy,
        ],
      });
    }
    if (p.type === 'date') {
      const when = p.start.toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        ...(p.hasTime ? { hour: 'numeric', minute: '2-digit' } : {}),
      });
      setSheet({
        title: when,
        options: [
          {
            label: 'Add to Calendar',
            icon: 'calendar.badge.plus',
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
                say("Couldn't open your calendar");
              }
            },
          },
          copy,
        ],
      });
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

  // 2e. search: tap a result to jump to it (if it's one of the loaded ones)
  function openResult(m: Message) {
    setSearchOpen(false);
    if (messages.some((x) => x.id === m.id)) later(() => jumpTo(m.id));
    else
      later(() =>
        setSheet({
          title: `${nameOf(m.user_id)}, ${new Date(m.created_at).toLocaleDateString()}`,
          message: m.body,
          options: [],
        }),
      );
  }

  // short text for a message, for quotes and bars ("📷 Photo" if no text)
  const preview1 = previewText;

  // tap the reaction pill: a sheet with who reacted (you can take yours off there)
  function showReactors(m: Message) {
    setReactorsOf(m);
  }

  // 3. report (the reason is picked in the menu), then say thanks
  async function sendReport(m: Message, reason: ReportReason) {
    const error = await report(m, reason);
    if (error) return say("Couldn't send the report. Try again?");
    setSheet({
      title: 'Thanks for telling us',
      message: "We'll take a look. You can also block them.",
      options: [
        {
          label: `Block ${nameOf(m.user_id)}`,
          icon: 'hand.raised',
          destructive: true,
          run: () => later(() => confirmBlock(m)),
        },
      ],
    });
  }

  // 4. block: confirm first, it hides all their messages for you
  function confirmBlock(m: Message) {
    const name = nameOf(m.user_id);
    setSheet({
      title: `Block ${name}?`,
      message: `You won't see ${name}'s messages anymore. They won't be told.`,
      options: [
        { label: 'Block', icon: 'hand.raised', destructive: true, run: () => block(m.user_id) },
      ],
    });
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
      ...(m.body
        ? [
            {
              label: 'Copy',
              icon: 'doc.on.doc',
              run: () => Clipboard.setStringAsync(m.body).then(() => say('Copied')),
            } as MenuAction,
          ]
        : []),
      ...((m.image_path || m.media_kind === 'video' || m.media_kind === 'video_note') &&
      m.media_kind !== 'voice'
        ? [
            {
              label: 'Save to Photos',
              icon: 'square.and.arrow.down',
              run: async () => {
                const result = await save(m);
                if (result === 'saved') say('Saved to Photos');
                if (result === 'failed') say("Couldn't save it");
              },
            } as MenuAction,
          ]
        : []),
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
        ...(m.body
          ? [{ label: 'Edit', icon: 'pencil', run: () => startEdit(m) } as MenuAction]
          : []),
        {
          label: 'Info',
          icon: 'info.circle',
          run: () =>
            setSheet({
              title: 'Message info',
              message: `Sent ${new Date(m.created_at).toLocaleString(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}\n${seenText(m)}`,
              options: [],
            }),
        },
        {
          label: 'Unsend',
          icon: 'trash',
          destructive: true,
          run: () =>
            setSheet({
              title: 'Unsend this message?',
              message: 'It will be removed for everyone.',
              options: [
                { label: 'Unsend', icon: 'trash', destructive: true, run: () => unsend(m.id) },
              ],
            }),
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

  // 5b. what's inside a bubble: the photo / video / voice / video note, then text
  function bubbleStyle(m: Message) {
    const mine = m.user_id === myId;
    if (m.media_kind === 'video_note') return styles.noteBubble; // just the circle
    return [
      styles.bubble,
      { backgroundColor: mine ? theme.accent : theme.backgroundElement },
      m.image_path && styles.photoBubble,
    ];
  }
  function content(m: Message) {
    const mine = m.user_id === myId;
    let media = null;
    if (m.media_kind === 'video_note' && m.media_path) {
      media = (
        <VideoNoteBubble
          thumbPath={m.image_path}
          path={m.media_path}
          durationMs={m.duration_ms}
          playing={playingNote === m.id}
          onEnd={() => setPlayingNote(null)}
        />
      );
    } else if (m.media_kind === 'voice' && m.media_path) {
      media = (
        <VoiceBubble
          id={m.id}
          path={m.media_path}
          durationMs={m.duration_ms ?? 0}
          waveform={m.waveform}
          mine={mine}
          onLongPress={() => openMenu(m)}
        />
      );
    } else if (m.media_kind === 'video') {
      media = (
        <VideoBubble
          thumbPath={m.image_path}
          width={m.image_width}
          height={m.image_height}
          durationMs={m.duration_ms}
        />
      );
    } else if (m.image_path) {
      media = <ChatPhoto path={m.image_path} width={m.image_width} height={m.image_height} />;
    }
    return (
      <>
        {media}
        {m.body !== '' && (
          <ThemedText style={[mine ? styles.mineText : undefined, m.image_path && styles.caption]}>
            {smartBody(m.body)}
          </ThemedText>
        )}
      </>
    );
  }

  // 5c. something still sending: it shows right away, with a spinner
  function pendingBubble(p: { key: number; out: Outgoing }) {
    const o = p.out;
    if (o.kind === 'note') {
      return (
        <View
          key={p.key}
          style={[styles.pendingNote, { backgroundColor: theme.backgroundElement }]}>
          <ActivityIndicator color={theme.accent} />
        </View>
      );
    }
    if (o.kind === 'voice') {
      return (
        <View
          key={p.key}
          style={[styles.bubble, styles.pendingVoice, { backgroundColor: theme.accent }]}>
          <ActivityIndicator color="#fff" />
          <ThemedText type="small" style={styles.mineText}>
            Sending voice message…
          </ThemedText>
        </View>
      );
    }
    return (
      <View
        key={p.key}
        style={[styles.bubble, styles.photoBubble, { backgroundColor: theme.accent }]}>
        {o.kind === 'photo' ? (
          <ChatPhoto localUri={o.uri} width={o.width} height={o.height} sending />
        ) : (
          <View style={[photoSize(o.width, o.height), styles.pendingVideo]}>
            <ActivityIndicator color="#fff" />
          </View>
        )}
      </View>
    );
  }

  // 6. one message. The list is upside down, so index - 1 is the NEWER message
  //    and index + 1 is the OLDER one. Messages from the same person are
  //    grouped: name only on the first of a group, time only on the last.
  function renderMessage({ item, index }: { item: Message; index: number }) {
    // a line from the app itself ("Meow renamed the house to The Den"), centered, no bubble
    if (item.event) {
      return (
        <View style={styles.eventWrap}>
          <View style={[styles.eventPill, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.eventText}>
              {item.user_id === myId ? 'You' : nameOf(item.user_id)}
              {item.event === 'renamed' ? ' renamed the house to ' : ' removed '}
              <ThemedText type="smallBold">{item.body}</ThemedText>
            </ThemedText>
          </View>
        </View>
      );
    }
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
                style={[bubbleStyle(item), item.id === highlightId && styles.highlight]}>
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
                      {repliedTo ? preview1(repliedTo) : 'This message was unsent'}
                    </ThemedText>
                  </Pressable>
                )}
                {content(item)}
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
          {/* tap for house info */}
          <Pressable
            onPress={() => setInfoOpen(true)}
            style={({ pressed }) => [styles.flex, pressed && { opacity: 0.6 }]}>
            <ThemedText type="subtitle">Chat</ThemedText>
            {household && (
              <View style={styles.houseRow}>
                <ThemedText themeColor="textSecondary">
                  {household.name} · {roommates.length} members
                </ThemedText>
                <SymbolView name="chevron.right" size={12} tintColor={theme.textSecondary} />
              </View>
            )}
          </Pressable>
          <Pressable
            onPress={() => setSearchOpen(true)}
            hitSlop={10}
            style={[styles.headerButton, { backgroundColor: theme.backgroundElement }]}>
            <SymbolView name="magnifyingglass" size={17} tintColor={theme.text} />
          </Pressable>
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
                {(() => {
                  const found = allMessages.find((m) => m.id === pin.message_id);
                  return found ? previewText(found) : pin.body;
                })()}
              </ThemedText>
            </View>
            <Pressable
              hitSlop={10}
              onPress={() =>
                setSheet({
                  title: 'Unpin this message?',
                  message: "It'll be unpinned for everyone.",
                  options: [{ label: 'Unpin', icon: 'pin.slash', run: () => unpin() }],
                })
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
                // things still sending sit at the very bottom
                ListHeaderComponent={
                  sending.length ? (
                    <View style={styles.sendingWrap}>{sending.map(pendingBubble)}</View>
                  ) : undefined
                }
                ListEmptyComponent={
                  sending.length || loading ? undefined : (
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

            {/* recording a video note: the chat dims, the round camera shows */}
            {noteActive && (
              <VideoNoteCamera
                ref={noteRef}
                onDone={(note) => {
                  setNoteActive(false);
                  if (note) sendOut({ kind: 'note', ...note }, '');
                }}
              />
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
                  {preview1((editing ?? replyingTo)!)}
                </ThemedText>
              </View>
              <Pressable onPress={cancelBar} hitSlop={10}>
                <SymbolView name="xmark.circle.fill" size={22} tintColor={theme.textSecondary} />
              </Pressable>
            </View>
          )}

          {/* the box: + / text / 📷 / 🎤 (or send) */}
          <Composer
            inputRef={inputRef}
            text={text}
            onChangeText={(t) => {
              setText(t);
              if (t.trim()) imTyping();
              else iStopped();
            }}
            editing={editing !== null}
            onSend={handleSend}
            onAttach={() => {
              Keyboard.dismiss();
              setAttachOpen(true);
            }}
            onCamera={() => {
              Keyboard.dismiss();
              setCameraOpen(true);
            }}
            onVoice={(v) => sendOut({ kind: 'voice', ...v }, '')}
            noteRef={noteRef}
            noteActive={noteActive}
            setNoteActive={setNoteActive}
            onToast={say}
            onNeedAccess={needAccess}
          />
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
          bubble={<View style={bubbleStyle(menu.m)}>{content(menu.m)}</View>}
        />
      )}

      {/* photos: preview before sending, full screen when tapped */}
      <MediaPreview
        items={preview}
        startCaption={text}
        onCancel={() => setPreview(null)}
        onSend={sendItems}
      />
      <VideoViewer
        path={watching?.media_path ?? null}
        title={watching ? nameOf(watching.user_id) : ''}
        subtitle={watching ? dayLabel(watching.created_at) : ''}
        onClose={() => setWatching(null)}
        onSave={async () => !!watching && (await save(watching)) === 'saved'}
      />

      {/* + sheet and our camera */}
      <AttachSheet
        open={attachOpen}
        onClose={() => setAttachOpen(false)}
        onCamera={() => later(() => setCameraOpen(true))}
        onLibrary={() => later(openLibrary)}
        onRecent={(r) => later(() => openRecentOne(r))}
        onSoon={(what) => say(`${what} is coming soon`)}
      />
      <CameraScreen
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onLibrary={() => {
          setCameraOpen(false);
          later(openLibrary);
        }}
        startCaption={text}
        onSend={(items, caption) => {
          setCameraOpen(false);
          sendItems(items, caption);
        }}
        onNote={(note) => {
          setCameraOpen(false);
          sendOut({ kind: 'note', ...note }, '');
        }}
      />

      {/* our own pop-up + little messages */}
      <ActionSheet spec={sheet} onClose={() => setSheet(null)} />
      <Toast toast={toast} />
      <PhotoViewer
        path={viewing?.image_path ?? null}
        title={viewing ? nameOf(viewing.user_id) : ''}
        subtitle={
          viewing
            ? `${dayLabel(viewing.created_at)} ${new Date(viewing.created_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
            : ''
        }
        onClose={() => setViewing(null)}
        onSave={async () => !!viewing && (await save(viewing)) === 'saved'}
      />

      {/* who reacted */}
      <ReactionsSheet
        reactions={reactorsOf ? reactions.filter((r) => r.message_id === reactorsOf.id) : null}
        myId={myId}
        nameOf={nameOf}
        fullNameOf={(id) => roommates.find((r) => r.user_id === id)?.display_name ?? 'Roommate'}
        onRemoveMine={() => reactorsOf && react(reactorsOf.id, null)}
        onClose={() => setReactorsOf(null)}
      />

      {/* house info */}
      <HouseInfo
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        household={household}
        roommates={roommates}
        myId={myId}
        pinnedId={pinShown ? pin.message_id : null}
        onSearch={() => setSearchOpen(true)}
        onJumpTo={jumpTo}
      />

      {/* 🔍 search */}
      <ChatSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        search={search}
        nameOf={nameOf}
        onPick={openResult}
      />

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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.two,
  },
  houseRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoBubble: { paddingHorizontal: 3, paddingVertical: 3, gap: 4 },
  noteBubble: { gap: 6 },
  pendingNote: {
    width: NOTE_SIZE,
    height: NOTE_SIZE,
    borderRadius: NOTE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingVoice: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pendingVideo: {
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: { paddingHorizontal: 10, paddingBottom: 5 },
  sendingWrap: { alignItems: 'flex-end', gap: Spacing.two, marginTop: Spacing.two },
  list: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.three },
  day: { textAlign: 'center', fontWeight: 600, marginTop: Spacing.four, marginBottom: Spacing.one },
  eventWrap: { alignItems: 'center', marginVertical: Spacing.two, paddingHorizontal: Spacing.four },
  eventPill: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  eventText: { textAlign: 'center' },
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
});
