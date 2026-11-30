/*
  Full-screen photo, like in WhatsApp/Instagram.
  - Pinch to zoom, double-tap to zoom in/out, drag around when zoomed.
  - Swipe down to close (the background fades as you drag), or tap ✕.
  - Shows who sent it and when at the top, and ⬇ to save it to Photos.
*/
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { SaveButton } from '@/components/chat/save-button';
import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import { photoLink } from '@/lib/photos';

type Props = {
  path: string | null; // null = closed
  title: string; // "Meow"
  subtitle: string; // "Today 9:41 PM"
  onClose: () => void;
  onSave?: () => Promise<boolean>; // shows ⬇ (save to Photos)
};

export function PhotoViewer({ path, title, subtitle, onClose, onSave }: Props) {
  return (
    <Modal visible={path !== null} transparent animationType="fade" onRequestClose={onClose}>
      {/* gestures inside a Modal need their own root on iPhone */}
      <GestureHandlerRootView style={styles.flex}>
        {path && (
          <Viewer path={path} title={title} subtitle={subtitle} onClose={onClose} onSave={onSave} />
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

function Viewer({ path, title, subtitle, onClose, onSave }: Props & { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    photoLink(path).then(setUrl);
  }, [path]);

  // 1. zoom + move (saved* = where the last gesture left it)
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);
  const dragDown = useSharedValue(0); // swipe-to-close distance

  const reset = () => {
    'worklet';
    scale.value = withTiming(1);
    savedScale.value = 1;
    x.value = withTiming(0);
    y.value = withTiming(0);
    savedX.value = 0;
    savedY.value = 0;
  };

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.min(Math.max(savedScale.value * e.scale, 1), 4);
    })
    .onEnd(() => {
      if (scale.value <= 1.05) reset();
      else savedScale.value = scale.value;
    });

  // 2. drag: moves the photo when zoomed, otherwise swipe down to close
  const pan = Gesture.Pan()
    .onUpdate((e) => {
      if (savedScale.value > 1) {
        x.value = savedX.value + e.translationX;
        y.value = savedY.value + e.translationY;
      } else {
        dragDown.value = Math.max(0, e.translationY);
      }
    })
    .onEnd((e) => {
      if (savedScale.value > 1) {
        savedX.value = x.value;
        savedY.value = y.value;
      } else if (dragDown.value > 120 || e.velocityY > 900) {
        scheduleOnRN(onClose);
      } else {
        dragDown.value = withTiming(0);
      }
    });

  // 3. double-tap: zoom to 2.5x, or back out
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (savedScale.value > 1) reset();
      else {
        scale.value = withTiming(2.5);
        savedScale.value = 2.5;
      }
    });

  const gestures = Gesture.Simultaneous(pinch, pan, doubleTap);

  const photoStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value + dragDown.value },
      { scale: scale.value * interpolate(dragDown.value, [0, 300], [1, 0.85], 'clamp') },
    ],
  }));
  const background = useAnimatedStyle(() => ({
    opacity: interpolate(dragDown.value, [0, 300], [1, 0.3], 'clamp'),
  }));
  const chrome = useAnimatedStyle(() => ({
    opacity: interpolate(dragDown.value, [0, 80], [1, 0], 'clamp'),
  }));

  return (
    <View style={styles.flex}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.black, background]} />
      <GestureDetector gesture={gestures}>
        <Animated.View style={[styles.flex, photoStyle]}>
          {url && (
            <Image
              source={{ uri: url, cacheKey: path }}
              style={styles.flex}
              contentFit="contain"
              cachePolicy="memory-disk"
            />
          )}
        </Animated.View>
      </GestureDetector>

      {/* 4. top bar: ✕, who + when */}
      <Animated.View style={[styles.top, chrome]} pointerEvents="box-none">
        <SafeAreaView edges={['top']} style={styles.topRow}>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
            <SymbolView name="xmark" size={18} tintColor="#fff" />
          </Pressable>
          <View style={styles.flex}>
            <ThemedText type="smallBold" style={styles.white}>
              {title}
            </ThemedText>
            <ThemedText type="small" style={styles.dimWhite}>
              {subtitle}
            </ThemedText>
          </View>
          {onSave && <SaveButton onSave={onSave} />}
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  black: { backgroundColor: '#000' },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  white: { color: '#fff' },
  dimWhite: { color: 'rgba(255,255,255,0.7)' },
});
