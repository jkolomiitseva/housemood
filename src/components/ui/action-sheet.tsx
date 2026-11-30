/*
  Our own "what do you want to do?" sheet, so the app never shows the plain
  iPhone pop-up. Slides up from the bottom: an optional title and message,
  the choices (with little icons, red for the scary ones), and Cancel.
  Used for: tapping an address/phone/date, Unsend?, Block?, Unpin?, message
  info, "allow the camera in Settings", and so on.
  Toast: a little pill that says something for 2 seconds ("Copied"),
  or 4 seconds with a button ("Deleted Dishes · Undo").
*/
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const RED = '#FF3B30';

export type SheetOption = {
  label: string;
  icon?: SFSymbol;
  destructive?: boolean;
  run?: () => void; // runs once the sheet is gone
};
export type SheetSpec = { title?: string; message?: string; options: SheetOption[] };

export function ActionSheet({ spec, onClose }: { spec: SheetSpec | null; onClose: () => void }) {
  const theme = useTheme();
  return (
    <BottomSheet open={spec !== null} onClose={onClose}>
      {(close) =>
        spec && (
          <View style={styles.wrap}>
            {/* 1. what this is about */}
            {(spec.title || spec.message) && (
              <View style={styles.head}>
                {spec.title && (
                  <ThemedText type="smallBold" style={styles.center} numberOfLines={3}>
                    {spec.title}
                  </ThemedText>
                )}
                {spec.message && (
                  <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
                    {spec.message}
                  </ThemedText>
                )}
              </View>
            )}

            {/* 2. the choices */}
            {spec.options.length > 0 && (
              <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                {spec.options.map((o, i) => (
                  <Pressable
                    key={o.label}
                    onPress={() => close(o.run)}
                    style={({ pressed }) => [
                      styles.row,
                      i > 0 && styles.divider,
                      pressed && styles.pressed,
                    ]}>
                    {o.icon && (
                      <SymbolView
                        name={o.icon}
                        size={19}
                        tintColor={o.destructive ? RED : theme.accent}
                      />
                    )}
                    <ThemedText style={[styles.flex, o.destructive && { color: RED }]}>
                      {o.label}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            )}

            {/* 3. Cancel (or OK when there's nothing to choose) */}
            <Pressable
              onPress={() => close()}
              style={({ pressed }) => [
                styles.card,
                styles.cancel,
                { backgroundColor: theme.backgroundElement },
                pressed && styles.pressed,
              ]}>
              <ThemedText type="smallBold">{spec.options.length ? 'Cancel' : 'OK'}</ThemedText>
            </Pressable>
          </View>
        )
      }
    </BottomSheet>
  );
}

// a little message that floats up for 2 seconds (a new key shows it again).
// With an action ("Undo") it stays 4 seconds and the button can be tapped.
export type ToastSpec = { text: string; key: number; action?: { label: string; onPress: () => void } };

export function Toast({ toast }: { toast: ToastSpec | null }) {
  const theme = useTheme();
  const [shown, setShown] = useState<ToastSpec | null>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast);
    const t = setTimeout(() => setShown(null), toast.action ? 4000 : 2000);
    return () => clearTimeout(t);
  }, [toast]);
  if (!shown) return null;
  return (
    <View pointerEvents="box-none" style={styles.toastWrap}>
      <Animated.View
        key={shown.key}
        entering={FadeInDown.duration(180)}
        exiting={FadeOutDown.duration(180)}
        style={[styles.toast, { backgroundColor: theme.text }]}>
        <ThemedText type="small" style={{ color: theme.background }}>
          {shown.text}
        </ThemedText>
        {shown.action && (
          <Pressable
            hitSlop={12}
            onPress={() => {
              shown.action?.onPress();
              setShown(null);
            }}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              {shown.action.label}
            </ThemedText>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.three, gap: Spacing.two },
  head: { gap: 4, paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  center: { textAlign: 'center' },
  card: { borderRadius: 14, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    height: 52,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128,128,128,0.35)' },
  pressed: { opacity: 0.6 },
  flex: { flex: 1 },
  cancel: { height: 52, alignItems: 'center', justifyContent: 'center' },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 140, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
  },
});
