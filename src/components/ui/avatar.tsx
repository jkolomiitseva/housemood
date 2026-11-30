/*
  A round avatar with someone's initials ("Meow Meow" -> "MM"), in the
  app's accent color. Used in the reactions list, house info and Profile.
  The line height grows with the size, so big letters never get cut off.
*/
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ui/themed-text';
import { useTheme } from '@/hooks/use-theme';

export function initials(name: string) {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((w) => w[0]?.toUpperCase())
      .slice(0, 2)
      .join('') || '?'
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.accent },
      ]}>
      <ThemedText type="smallBold" style={[styles.text, { fontSize: size * 0.38, lineHeight: size * 0.5 }]}>
        {initials(name)}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  text: { color: '#fff' },
});
