/*
  Wrap a full-screen thing (photo preview, camera, video) in this and you can
  pull it down to close it, like WhatsApp/Instagram. It follows your finger,
  shrinks a little and fades, and lets go back up if you didn't pull far.
  Only a downward pull starts it, so sideways swipes and taps still work.
*/
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

const CLOSE_AT = 140; // pull this far (or flick fast) to close

type Props = { onClose: () => void; enabled?: boolean; children: ReactNode };

export function SwipeToClose({ onClose, enabled = true, children }: Props) {
  const drag = useSharedValue(0);

  // 1. downward pull only (up/sideways do nothing)
  const pan = Gesture.Pan()
    .enabled(enabled)
    .activeOffsetY(14)
    .failOffsetX([-24, 24])
    .onUpdate((e) => {
      drag.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (drag.value > CLOSE_AT || e.velocityY > 1000) {
        drag.value = withTiming(900, { duration: 200 });
        scheduleOnRN(onClose);
      } else {
        drag.value = withTiming(0, { duration: 200 });
      }
    });

  // 2. follow the finger, shrink a bit, fade the black behind
  const content = useAnimatedStyle(() => ({
    transform: [
      { translateY: drag.value },
      { scale: interpolate(drag.value, [0, 400], [1, 0.9], 'clamp') },
    ],
    borderRadius: interpolate(drag.value, [0, 60], [0, 28], 'clamp'),
  }));
  const backdrop = useAnimatedStyle(() => ({
    opacity: interpolate(drag.value, [0, 400], [1, 0], 'clamp'),
  }));

  return (
    // inside a Modal, gestures and the notch/home-bar sizes need their own root
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <Animated.View style={[StyleSheet.absoluteFill, styles.black, backdrop]} />
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.flex, styles.clip, content]}>{children}</Animated.View>
        </GestureDetector>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  black: { backgroundColor: '#000' },
  clip: { overflow: 'hidden' },
});
