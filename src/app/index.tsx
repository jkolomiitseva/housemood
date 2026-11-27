/*
  TODAY SCREEN (first tab).
  Every file in src/app is a screen, and "index" is the default one.
  Later it will show today's chores, urgent tasks, and the weekly check-in.
  - ThemedView = a box, ThemedText = text (both switch for light or dark mode).
  - SafeAreaView keeps content away from the notch.
  - styles at the bottom work like CSS. flex: 1 = fill the whole screen.
*/

import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';

export default function TodayScreen() {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle">Today</ThemedText>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
  },
});