/*
  KEYBOARD DONE BAR: a thin bar that sits on top of the iPhone keyboard
  with a "Done" button, like Safari and Notes. Needed for boxes where
  return makes a new line (notes), so there's always a way to close the
  keyboard. Give the bar an id, and give each TextInput the same id as
  inputAccessoryViewID. (iPhone only; Android has its own back button.)
*/
import { InputAccessoryView, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function KeyboardDoneBar({ id }: { id: string }) {
  const theme = useTheme();
  if (Platform.OS !== 'ios') return null;
  return (
    <InputAccessoryView nativeID={id}>
      <View
        style={[
          styles.bar,
          { backgroundColor: theme.backgroundElement, borderTopColor: theme.backgroundSelected },
        ]}>
        <Pressable onPress={() => Keyboard.dismiss()} hitSlop={10}>
          <ThemedText style={[styles.done, { color: theme.accent }]}>Done</ThemedText>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: Spacing.four,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  done: { fontWeight: 700, fontFamily: Fonts.rounded },
});
