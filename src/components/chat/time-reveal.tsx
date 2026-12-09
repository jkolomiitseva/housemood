/*
  Time reveal: drag the chat to the left and every message slides over a
  little, showing the exact time it was sent on the right (like iMessage
  and Instagram). Let go and it all slides back. The chat screen owns the
  drag; each message just follows the shared "reveal" amount.
*/
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { ThemedText } from '@/components/ui/themed-text';

export const REVEAL_WIDTH = 64; // how far messages slide over

type Props = { reveal: SharedValue<number>; time: string; children: ReactNode };

export function TimeReveal({ reveal, time, children }: Props) {
  // 1. the message slides left by the reveal amount
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: -reveal.value }] }));
  // 2. the time fades in as it's uncovered
  const fade = useAnimatedStyle(() => ({ opacity: reveal.value / REVEAL_WIDTH }));

  return (
    <View>
      <Animated.View style={[styles.time, fade]}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.timeText}>
          {time}
        </ThemedText>
      </Animated.View>
      <Animated.View style={slide}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  time: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: REVEAL_WIDTH,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  timeText: { fontSize: 11, lineHeight: 14 },
});
