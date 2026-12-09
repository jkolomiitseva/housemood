/*
  SWIPE ROW: swipe a list row like in iPhone Mail and Reminders.
  - Swipe RIGHT -> green "Done" (or "Bought") behind it. Let go past the
    line and it happens, with a tiny tap (haptic).
  - Swipe LEFT  -> the row stops open and shows buttons, like Mail:
    e.g. [Tomorrow] [Delete] for a chore, [Note] [Remove] for shopping.
    Nothing happens until you tap one, so a quick swipe can't delete things.
    Tapping anywhere else (or swiping back) closes it.
  Used by to-do chores and the shopping list.
*/
import * as Haptics from 'expo-haptics';
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { type ReactNode, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { type SharedValue, interpolate, useAnimatedStyle } from 'react-native-reanimated';

import { ThemedText } from '@/components/ui/themed-text';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type SwipeButton = { label: string; icon: SFSymbol; color: string; onPress: () => void };

type Props = {
  children: ReactNode;
  onDone?: () => void;
  doneLabel?: string;
  buttons?: SwipeButton[]; // shown when you swipe left, right to left: the last one is on the edge
};

const DONE_WIDTH = 92;
const BUTTON_WIDTH = 78;

// 1. the green "Done" panel on the left, growing in as you drag
function DonePanel({ progress, color, label }: { progress: SharedValue<number>; color: string; label: string }) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.4, 1], [0, 1, 1], 'clamp'),
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.6, 1], 'clamp') }],
  }));
  return (
    <View style={[styles.done, { backgroundColor: color }]}>
      <Animated.View style={[styles.inner, style]}>
        <SymbolView name="checkmark" size={20} tintColor="#fff" />
        <ThemedText type="small" style={styles.label}>
          {label}
        </ThemedText>
      </Animated.View>
    </View>
  );
}

export function SwipeRow({ children, onDone, doneLabel = 'Done', buttons }: Props) {
  const theme = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  // 2. how far the row moved (+ = to the right), so we know which side opened
  const moved = useRef<SharedValue<number> | null>(null);

  return (
    <Swipeable
      ref={ref}
      friction={1.6}
      leftThreshold={DONE_WIDTH * 0.8}
      rightThreshold={BUTTON_WIDTH * 0.6}
      overshootLeft={false}
      overshootRight={false}
      containerStyle={styles.container}
      renderLeftActions={
        onDone
          ? (progress, translation) => {
              moved.current = translation;
              return <DonePanel progress={progress} color={theme.success} label={doneLabel} />;
            }
          : undefined
      }
      renderRightActions={
        buttons?.length
          ? (_progress, translation) => {
              moved.current = translation;
              return (
                <View style={styles.buttons}>
                  {buttons.map((b) => (
                    <Pressable
                      key={b.label}
                      accessibilityLabel={b.label}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        ref.current?.close();
                        b.onPress();
                      }}
                      style={({ pressed }) => [
                        styles.button,
                        { backgroundColor: b.color },
                        pressed && styles.pressed,
                      ]}>
                      <SymbolView name={b.icon} size={19} tintColor="#fff" />
                      <ThemedText type="small" style={styles.label}>
                        {b.label}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              );
            }
          : undefined
      }
      // 3. swiped right past the line: done, tap, slide back.
      //    Swiped left: stay open so you can pick a button.
      onSwipeableOpen={() => {
        if ((moved.current?.value ?? 0) <= 0) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        ref.current?.close();
        onDone?.();
      }}>
      {children}
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  container: { borderRadius: 16, overflow: 'hidden' },
  done: { width: DONE_WIDTH, justifyContent: 'center', alignItems: 'flex-start', paddingLeft: 22 },
  inner: { alignItems: 'center', gap: 2 },
  buttons: { flexDirection: 'row' },
  button: { width: BUTTON_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { color: '#fff', fontWeight: 700, fontFamily: Fonts.rounded, fontSize: 12 },
  pressed: { opacity: 0.75 },
});
