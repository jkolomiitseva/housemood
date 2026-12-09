/*
  Emoji keyboard: a sheet that slides up from the bottom with every emoji,
  drawn by the phone itself (so they're Apple emojis on iPhone).
  - Search box at the top ("pizza", "heart", "cry"...).
  - Category tabs (Recent, Smileys, People, Animals...). Tap one to jump
    there; the tab lights up as you scroll through it.
  - Recently used emojis are remembered on the phone.
  - From the chat it also shows your 6 quick reactions on top. Tap Edit,
    tap a spot, then tap any emoji to put it there (like WhatsApp).
  Emoji list comes from the unicode-emoji-json package. We skip emojis
  that are newer than iPhones can show yet (they'd look like empty boxes).
*/
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import groups from 'unicode-emoji-json/data-by-group.json';

import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const COLUMNS = 8;
const ROW_H = 46;
const HEADER_H = 34;
const NEWEST_VERSION = 16; // newest emoji version iPhones show
const RECENT_KEY = 'housemood.recentEmojis';
const EASE = Easing.out(Easing.cubic);

// 1. the emoji data, cleaned up once: name + emojis per category
type Emoji = { emoji: string; name: string };
const TAB_ICONS: Record<string, string> = {
  smileys_emotion: '😀',
  people_body: '👋',
  animals_nature: '🐶',
  food_drink: '🍔',
  travel_places: '✈️',
  activities: '⚽',
  objects: '💡',
  symbols: '❤️',
  flags: '🏳️',
};
const CATEGORIES = groups.map((g) => ({
  slug: g.slug,
  title: g.name,
  icon: TAB_ICONS[g.slug] ?? g.emojis[0]?.emoji,
  emojis: g.emojis
    .filter((e) => parseFloat(e.emoji_version) <= NEWEST_VERSION)
    .map((e) => ({ emoji: e.emoji, name: e.name })),
}));
const ALL = CATEGORIES.flatMap((c) => c.emojis);

// 2. recently used, saved on the phone (works without it too)
function loadRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
  } catch {
    return [];
  }
}
function saveRecent(emoji: string) {
  try {
    const list = [emoji, ...loadRecent().filter((e) => e !== emoji)].slice(0, COLUMNS * 2);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {}
}

// the list is made of rows: a title row, then rows of 8 emojis
type Row =
  | { type: 'header'; key: string; title: string; slug: string }
  | { type: 'emojis'; key: string; emojis: string[]; slug: string };

function buildRows(sections: { slug: string; title: string; emojis: string[] }[]) {
  const rows: Row[] = [];
  for (const s of sections) {
    if (s.emojis.length === 0) continue;
    rows.push({ type: 'header', key: `h-${s.slug}`, title: s.title, slug: s.slug });
    for (let i = 0; i < s.emojis.length; i += COLUMNS) {
      rows.push({
        type: 'emojis',
        key: `${s.slug}-${i}`,
        emojis: s.emojis.slice(i, i + COLUMNS),
        slug: s.slug,
      });
    }
  }
  return rows;
}

type Props = {
  open: boolean;
  onClose: () => void;
  onPick: (emoji: string) => void;
  quick?: string[]; // my quick reactions (only from the chat)
  onQuickChange?: (list: string[]) => void;
};

export function EmojiKeyboard({ open, ...rest }: Props) {
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={rest.onClose}>
      {open && <Sheet {...rest} />}
    </Modal>
  );
}

function Sheet({ onClose, onPick, quick, onQuickChange }: Omit<Props, 'open'>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const sheetH = Math.round(screen.height * 0.6);
  const cell = (screen.width - Spacing.three * 2) / COLUMNS;
  const listRef = useRef<FlatList<Row>>(null);
  const [query, setQuery] = useState('');
  const [recent] = useState(loadRecent);
  const [activeSlug, setActiveSlug] = useState(recent.length ? 'recent' : CATEGORIES[0].slug);
  const [editSlot, setEditSlot] = useState<number | null>(null); // which quick spot I'm changing

  // 3. slide up when it opens, slide down to close
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(1, { duration: 260, easing: EASE });
  }, [shown]);
  const backdrop = useAnimatedStyle(() => ({ opacity: shown.value }));
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - shown.value) * sheetH }],
  }));
  function close(then?: () => void) {
    shown.value = withTiming(0, { duration: 200, easing: EASE });
    setTimeout(() => {
      onClose();
      then?.();
    }, 200);
  }

  // 4. what the list shows: search results, or recent + every category
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      const words = q.split(/\s+/);
      const hits = ALL.filter((e) => words.every((w) => e.name.includes(w)));
      return buildRows([{ slug: 'search', title: 'Results', emojis: hits.map((e) => e.emoji) }]);
    }
    return buildRows([
      { slug: 'recent', title: 'Recently used', emojis: recent },
      ...CATEGORIES.map((c) => ({ ...c, emojis: c.emojis.map((e) => e.emoji) })),
    ]);
  }, [query, recent]);

  const tabs = [
    ...(recent.length ? [{ slug: 'recent', icon: '🕘' }] : []),
    ...CATEGORIES.map((c) => ({ slug: c.slug, icon: c.icon })),
  ];

  // 5. tap a tab: jump to its title row
  function jumpTo(slug: string) {
    const index = rows.findIndex((r) => r.type === 'header' && r.slug === slug);
    if (index === -1) return;
    setActiveSlug(slug);
    listRef.current?.scrollToIndex({ index, animated: false });
  }

  // 6. light up the tab of whatever's at the top while scrolling
  const onViewable = useRef(({ viewableItems }: { viewableItems: { item: Row }[] }) => {
    const first = viewableItems[0]?.item;
    if (first) setActiveSlug(first.slug);
  }).current;

  function pick(emoji: string) {
    Haptics.selectionAsync();
    // editing: put it in the chosen spot (swap if it's already in another one),
    // then move on to the next spot
    if (editSlot !== null && quick && onQuickChange) {
      const next = [...quick];
      const already = next.indexOf(emoji);
      if (already !== -1) next[already] = next[editSlot];
      next[editSlot] = emoji;
      onQuickChange(next);
      setEditSlot((editSlot + 1) % next.length);
      return;
    }
    saveRecent(emoji);
    close(() => onPick(emoji));
  }

  // every row has a fixed height, so jumping to a tab is instant
  const offsets = useMemo(() => {
    let y = 0;
    return rows.map((r) => {
      const at = y;
      y += r.type === 'header' ? HEADER_H : ROW_H;
      return at;
    });
  }, [rows]);

  return (
    <View style={styles.flex}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} />
      </Animated.View>

      <Animated.View
        style={[
          styles.sheet,
          { height: sheetH, paddingBottom: insets.bottom, backgroundColor: theme.background },
          slide,
        ]}>
        <View style={[styles.knob, { backgroundColor: theme.textSecondary }]} />

        {/* 6b. my quick reactions: tap one to react, or Edit to change them */}
        {quick && onQuickChange && (
          <View style={styles.quickWrap}>
            <View style={styles.quickTop}>
              <ThemedText type="smallBold" themeColor="textSecondary">
                {editSlot === null ? 'Quick reactions' : 'Tap a spot, then pick an emoji'}
              </ThemedText>
              <Pressable
                hitSlop={8}
                onPress={() => {
                  Haptics.selectionAsync();
                  setEditSlot(editSlot === null ? 0 : null);
                }}>
                <ThemedText type="smallBold" style={{ color: theme.accent }}>
                  {editSlot === null ? 'Edit' : 'Done'}
                </ThemedText>
              </Pressable>
            </View>
            <View style={styles.quickRow}>
              {quick.map((e, i) => (
                <Pressable
                  key={i}
                  onPress={() => (editSlot === null ? pick(e) : setEditSlot(i))}
                  style={[
                    styles.quickSlot,
                    { backgroundColor: theme.backgroundElement },
                    editSlot === i && { borderColor: theme.accent },
                  ]}>
                  <Text style={styles.quickEmoji}>{e}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {/* 7. search */}
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search emoji"
          placeholderTextColor={theme.textSecondary}
          clearButtonMode="while-editing"
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.search, { backgroundColor: theme.backgroundElement, color: theme.text }]}
        />

        {/* 8. category tabs (hidden while searching) */}
        {!query.trim() && (
          <View style={styles.tabs}>
            {tabs.map((t) => (
              <Pressable
                key={t.slug}
                onPress={() => jumpTo(t.slug)}
                hitSlop={4}
                style={[
                  styles.tab,
                  t.slug === activeSlug && { backgroundColor: theme.backgroundElement },
                ]}>
                <Text style={[styles.tabIcon, t.slug !== activeSlug && styles.dimmed]}>
                  {t.icon}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {/* 9. the emojis */}
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(r) => r.key}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={14}
          windowSize={7}
          getItemLayout={(_, index) => ({
            length: rows[index].type === 'header' ? HEADER_H : ROW_H,
            offset: offsets[index],
            index,
          })}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              No emoji found
            </ThemedText>
          }
          renderItem={({ item }) =>
            item.type === 'header' ? (
              <ThemedText type="smallBold" themeColor="textSecondary" style={styles.header}>
                {item.title}
              </ThemedText>
            ) : (
              <View style={styles.row}>
                {item.emojis.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => pick(e)}
                    style={({ pressed }) => [
                      styles.cell,
                      { width: cell },
                      pressed && { backgroundColor: theme.backgroundElement },
                    ]}>
                    <Text style={styles.emoji}>{e}</Text>
                  </Pressable>
                ))}
              </View>
            )
          }
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: Spacing.two,
  },
  quickWrap: { marginHorizontal: Spacing.three, marginTop: Spacing.three, gap: Spacing.two },
  quickTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between' },
  quickSlot: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickEmoji: { fontSize: 26 },
  knob: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, opacity: 0.4 },
  search: {
    marginHorizontal: Spacing.three,
    marginTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 9,
    borderRadius: 10,
    fontSize: 16,
  },
  tabs: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: Spacing.three,
    marginTop: Spacing.two,
  },
  tab: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tabIcon: { fontSize: 18 },
  dimmed: { opacity: 0.45 },
  list: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  header: { height: HEADER_H, paddingTop: 12 },
  row: { flexDirection: 'row', height: ROW_H },
  cell: { height: ROW_H, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 30 },
  empty: { textAlign: 'center', marginTop: Spacing.five },
});
