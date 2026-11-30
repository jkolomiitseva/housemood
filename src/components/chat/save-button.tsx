/*
  The ⬇ in the corner of a full-screen photo or video: saves it to your
  Photos. Spins while saving, then turns into a ✓ for a moment.
*/
import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

export function SaveButton({ onSave }: { onSave: () => Promise<boolean> }) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');

  async function save() {
    if (state !== 'idle') return;
    setState('saving');
    const ok = await onSave();
    if (ok) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setState(ok ? 'saved' : 'idle');
    if (ok) setTimeout(() => setState('idle'), 1800);
  }

  return (
    <Pressable onPress={save} hitSlop={12} style={styles.round}>
      {state === 'saving' ? (
        <ActivityIndicator color="#fff" />
      ) : (
        <SymbolView
          name={state === 'saved' ? 'checkmark' : 'square.and.arrow.down'}
          size={17}
          tintColor="#fff"
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  round: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
});
