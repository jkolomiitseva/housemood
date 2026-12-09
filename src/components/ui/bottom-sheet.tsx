/*
  A sheet that slides up from the bottom over a dimmed screen (like the
  iPhone share sheet). Tap the dimmed area to close it.
  The content gets a close() it can call, with something to do after.
*/
import { type ReactNode, useEffect } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const EASE = Easing.out(Easing.cubic);

type Close = (then?: () => void) => void;
type Props = { open: boolean; onClose: () => void; children: (close: Close) => ReactNode };

export function BottomSheet({ open, onClose, children }: Props) {
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      {open && <Sheet onClose={onClose}>{children}</Sheet>}
    </Modal>
  );
}

function Sheet({ onClose, children }: Omit<Props, 'open'>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();

  // 1. slide up when it opens
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(1, { duration: 260, easing: EASE });
  }, [shown]);
  const dim = useAnimatedStyle(() => ({ opacity: shown.value }));
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - shown.value) * screen.height * 0.6 }],
  }));

  // 2. slide down, then close (and do the next thing, if any)
  const close: Close = (then) => {
    shown.value = withTiming(0, { duration: 200, easing: EASE });
    setTimeout(() => {
      onClose();
      then?.();
    }, 200);
  };

  return (
    <View style={styles.flex}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          {
            backgroundColor: theme.background,
            paddingBottom: insets.bottom + Spacing.two,
            maxHeight: screen.height * 0.7,
          },
          slide,
        ]}>
        <View style={[styles.knob, { backgroundColor: theme.textSecondary }]} />
        {children(close)}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  dim: { backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: Spacing.two,
  },
  knob: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    opacity: 0.4,
    marginBottom: Spacing.two,
  },
});
