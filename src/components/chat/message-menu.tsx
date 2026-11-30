/*
  Message menu, WhatsApp style. Long-press a message: the chat dims, the
  message stays right where it was (lifted above the dim), the reactions
  bar appears just above it and the actions list (with little icons) just
  below it. If there's no room below, everything slides up to fit.
  - The + at the end of the reactions opens the full emoji keyboard.
  - Some actions open a second list in the same spot, like "Pin for…" or
    "More" (Report, Block), with a back arrow at the top.
  - Tap anywhere outside to close. The chosen action runs once the menu has
    gone away, so pop-up alerts and the keyboard work normally.
  Quick fade + tiny grow, no bounce.
*/
import * as Haptics from 'expo-haptics';
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/ui/themed-text';
import { useTheme } from '@/hooks/use-theme';

const RED = '#FF3B30';
const BAR_H = 52; // reactions bar height
const ROW_H = 46; // one action row
const GAP = 8;
const MENU_W = 250;
const EASE = Easing.out(Easing.cubic);

export type MenuAction = {
  label: string;
  icon: SFSymbol;
  destructive?: boolean;
  run?: () => void; // runs after the menu closes
  submenu?: { title: string; actions: MenuAction[] }; // or opens another list
};

export type Frame = { x: number; y: number; width: number; height: number };

type Props = {
  open: boolean;
  openKey: number; // new number each time it opens, so it starts on the main list
  frame: Frame; // where the message is on screen
  mine: boolean;
  bubble: ReactNode; // the message itself, drawn by the chat screen
  reactions: string[];
  myReaction: string | null;
  onReact: (emoji: string | null) => void;
  onMoreEmojis: () => void; // the + button
  actions: MenuAction[];
  onClose: () => void;
};

export function MessageMenu({ open, openKey, onClose, ...rest }: Props) {
  const pending = useRef<(() => void) | null>(null);
  const fade = useSharedValue(0);

  // 1. fade in when it opens
  useEffect(() => {
    if (open) fade.value = withTiming(1, { duration: 180, easing: EASE });
  }, [open, openKey, fade]);

  // 2. close: fade out, then hide, then run the chosen action
  function closeThen(run?: () => void) {
    pending.current = run ?? null;
    fade.value = withTiming(0, { duration: 140, easing: EASE });
    setTimeout(() => {
      onClose();
      const next = pending.current;
      pending.current = null;
      if (next) setTimeout(next, 50);
    }, 140);
  }

  const dimStyle = useAnimatedStyle(() => ({ opacity: fade.value }));

  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={() => closeThen()}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => closeThen()} />
      </Animated.View>
      <MenuContent key={openKey} {...rest} fade={fade} closeThen={closeThen} />
    </Modal>
  );
}

type ContentProps = Omit<Props, 'open' | 'openKey' | 'onClose'> & {
  fade: SharedValue<number>;
  closeThen: (run?: () => void) => void;
};

function MenuContent({
  frame,
  mine,
  bubble,
  reactions,
  myReaction,
  onReact,
  onMoreEmojis,
  actions,
  fade,
  closeThen,
}: ContentProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const [stack, setStack] = useState<{ title: string; actions: MenuAction[] }[]>([]);
  const sub = stack[stack.length - 1];
  const list = sub ? sub.actions : actions;

  // 3. where everything goes: reactions above the message, menu below.
  //    Long messages get cut off so the whole thing always fits.
  const top = insets.top + GAP;
  const bottom = screen.height - insets.bottom - GAP;
  const menuH = (list.length + (sub ? 1 : 0)) * ROW_H;
  const bubbleH = Math.min(frame.height, bottom - top - BAR_H - menuH - GAP * 2);
  const totalH = BAR_H + GAP + bubbleH + GAP + menuH;
  let y = frame.y - BAR_H - GAP; // top of the reactions bar
  if (y + totalH > bottom) y = bottom - totalH; // no room below: slide up
  if (y < top) y = top; // no room above: slide down
  const side = mine
    ? {
        right: Math.max(GAP, screen.width - frame.x - frame.width),
        alignItems: 'flex-end' as const,
      }
    : { left: Math.max(GAP, frame.x), alignItems: 'flex-start' as const };

  // 4. a tiny grow as it appears (no bounce)
  const grow = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ scale: 0.97 + fade.value * 0.03 }],
  }));

  // 5. tap a row: open its list, or close and do it
  function choose(a: MenuAction) {
    Haptics.selectionAsync();
    if (a.submenu) setStack((s) => [...s, a.submenu!]);
    else closeThen(a.run);
  }

  return (
    <Animated.View style={[styles.stack, side, { top: y }, grow]}>
      {/* 6. reactions bar: tap yours again to take it off, + for every emoji */}
      <View style={[styles.reactionBar, { backgroundColor: theme.backgroundElement }]}>
        {reactions.map((emoji) => (
          <Pressable
            key={emoji}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              closeThen(() => onReact(emoji === myReaction ? null : emoji));
            }}
            style={({ pressed }) => [
              styles.emojiButton,
              emoji === myReaction && { backgroundColor: theme.background },
              pressed && styles.pressed,
            ]}>
            <Text style={styles.emoji}>{emoji}</Text>
          </Pressable>
        ))}
        <Pressable
          onPress={() => closeThen(onMoreEmojis)}
          style={({ pressed }) => [
            styles.emojiButton,
            { backgroundColor: theme.background },
            pressed && styles.pressed,
          ]}>
          <SymbolView name="plus" size={18} tintColor={theme.textSecondary} />
        </Pressable>
      </View>

      {/* 7. the message, right where it was */}
      <View style={{ width: frame.width, maxHeight: bubbleH, overflow: 'hidden' }}>{bubble}</View>

      {/* 8. the actions (or the list an action opened) */}
      <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
        {sub && (
          <Pressable
            onPress={() => setStack((s) => s.slice(0, -1))}
            style={({ pressed }) => [styles.row, pressed && styles.pressedRow]}>
            <SymbolView name="chevron.left" size={14} tintColor={theme.textSecondary} />
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.flex}>
              {sub.title}
            </ThemedText>
          </Pressable>
        )}
        {list.map((a, i) => (
          <Pressable
            key={a.label}
            onPress={() => choose(a)}
            style={({ pressed }) => [
              styles.row,
              (i > 0 || sub) && styles.divider,
              pressed && styles.pressedRow,
            ]}>
            <ThemedText style={[styles.flex, a.destructive && { color: RED }]}>
              {a.label}
            </ThemedText>
            <SymbolView name={a.icon} size={18} tintColor={a.destructive ? RED : theme.text} />
          </Pressable>
        ))}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.4)' },
  stack: { position: 'absolute', gap: GAP },
  reactionBar: {
    height: BAR_H,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BAR_H / 2,
    paddingHorizontal: 6,
    gap: 2,
  },
  emojiButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 1.2 }] },
  emoji: { fontSize: 26 },
  card: { width: MENU_W, borderRadius: 14, overflow: 'hidden' },
  row: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128,128,128,0.35)' },
  pressedRow: { backgroundColor: 'rgba(128,128,128,0.15)' },
  flex: { flex: 1 },
});
