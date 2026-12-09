/*
  Swipe to reply, Instagram style: drag a chat bubble a little to the right
  and a small reply arrow fades and grows in behind it. Let go past the
  point and the phone gives a tiny tap (haptic), the reply starts, and the
  bubble springs back.
*/
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type ReactNode, useRef } from 'react';
import { StyleSheet } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { type SharedValue, interpolate, useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme';

type Props = { children: ReactNode; onReply: () => void };

// 1. the little arrow: invisible at first, fades + grows as you drag
function ReplyIcon({ progress }: { progress: SharedValue<number> }) {
  const theme = useTheme();
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 1], [0, 1], 'clamp'),
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.4, 1], 'clamp') }],
  }));
  return (
    <Animated.View style={[styles.action, style]}>
      <SymbolView name="arrowshape.turn.up.left" size={15} tintColor={theme.textSecondary} />
    </Animated.View>
  );
}

export function SwipeToReply({ children, onReply }: Props) {
  const ref = useRef<SwipeableMethods>(null);

  return (
    <Swipeable
      ref={ref}
      friction={2.5} // heavier drag, so it feels deliberate
      leftThreshold={30}
      overshootLeft={false}
      dragOffsetFromRight={-10000} // dragging left is for the times, not this
      renderLeftActions={(progress) => <ReplyIcon progress={progress} />}
      // 2. let go past the point: tap feedback, start the reply, spring back
      onSwipeableWillOpen={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onReply();
        ref.current?.close();
      }}>
      {children}
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  action: { width: 36, alignItems: 'center', justifyContent: 'center' },
});
