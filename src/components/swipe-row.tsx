/*
  SWIPE ROW: swipe a list row like in iPhone Mail and Reminders.
  - Swipe RIGHT -> green "Done" (or "Bought") behind it. Let go past the
    line and it happens, with a tiny tap (haptic).
  - Swipe LEFT  -> red "Delete" behind it, same idea.
  Either side can be left out (no onDone = no right swipe).
  Used by to-do chores and the shopping list.
*/
import * as Haptics from 'expo-haptics';
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { type ReactNode, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { type SharedValue, interpolate, useAnimatedStyle } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  children: ReactNode;
  onDone?: () => void;
  doneLabel?: string;
  onDelete?: () => void;
};

const ACTION_WIDTH = 92;

// 1. what shows behind the row: a colored panel, icon + word, growing in as you drag
function Action({
  progress,
  color,
  icon,
  label,
  side,
}: {
  progress: SharedValue<number>;
  color: string;
  icon: SFSymbol;
  label: string;
  side: 'left' | 'right';
}) {
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.4, 1], [0, 1, 1], 'clamp'),
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.6, 1], 'clamp') }],
  }));
  return (
    <View
      style={[
        styles.action,
        { backgroundColor: color },
        side === 'left' ? styles.leftAction : styles.rightAction,
      ]}>
      <Animated.View style={[styles.actionInner, style]}>
        <SymbolView name={icon} size={20} tintColor="#fff" />
        <ThemedText type="small" style={styles.actionText}>
          {label}
        </ThemedText>
      </Animated.View>
    </View>
  );
}

export function SwipeRow({ children, onDone, doneLabel = 'Done', onDelete }: Props) {
  const theme = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  // 2. how far the row moved (+ = to the right), so we know which side opened
  const moved = useRef<SharedValue<number> | null>(null);

  return (
    <Swipeable
      ref={ref}
      friction={1.6}
      leftThreshold={ACTION_WIDTH * 0.8}
      rightThreshold={ACTION_WIDTH * 0.8}
      overshootLeft={false}
      overshootRight={false}
      containerStyle={styles.container}
      renderLeftActions={
        onDone
          ? (progress, translation) => {
              moved.current = translation;
              return (
                <Action progress={progress} color={theme.success} icon="checkmark" label={doneLabel} side="left" />
              );
            }
          : undefined
      }
      renderRightActions={
        onDelete
          ? (progress, translation) => {
              moved.current = translation;
              return (
                <Action progress={progress} color={theme.danger} icon="trash" label="Delete" side="right" />
              );
            }
          : undefined
      }
      // 3. let go past the line: do it, tap, and slide back
      onSwipeableOpen={() => {
        const toTheRight = (moved.current?.value ?? 0) > 0;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        ref.current?.close();
        if (toTheRight) onDone?.();
        else onDelete?.();
      }}>
      {children}
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  container: { borderRadius: 16, overflow: 'hidden' },
  action: { width: ACTION_WIDTH, justifyContent: 'center' },
  leftAction: { alignItems: 'flex-start', paddingLeft: 22 },
  rightAction: { alignItems: 'flex-end', paddingRight: 22 },
  actionInner: { alignItems: 'center', gap: 2 },
  actionText: { color: '#fff', fontWeight: 700, fontFamily: Fonts.rounded, fontSize: 12 },
});
