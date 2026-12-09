/*
  NOTE SHEET: a small card that slides up with the keyboard to add a short
  note to a shopping item ("2x", "oat", "the big one"). Return or Save keeps
  it, an empty note clears it. Tap outside to cancel.
*/
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  item: { name: string; note: string } | null; // null = closed
  onSave: (note: string) => void;
  onClose: () => void;
};

export function NoteSheet({ item, onSave, onClose }: Props) {
  return (
    <Modal visible={item !== null} transparent animationType="fade" onRequestClose={onClose}>
      {item && <Card item={item} onSave={onSave} onClose={onClose} />}
    </Modal>
  );
}

function Card({ item, onSave, onClose }: Props & { item: { name: string; note: string } }) {
  const theme = useTheme();
  const [note, setNote] = useState(item.note);
  const save = () => {
    onSave(note.trim());
    onClose();
  };

  return (
    // 1. dimmed background (tap = cancel), card pinned above the keyboard
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <Pressable style={styles.dim} onPress={onClose} accessibilityLabel="Cancel" />
      <View style={[styles.card, { backgroundColor: theme.background }]}>
        <ThemedText type="smallBold" style={styles.title} numberOfLines={1}>
          Note for {item.name}
        </ThemedText>
        {/* 2. the note box: short on purpose, it shows under the item */}
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder='Like "2x" or "oat milk"'
          placeholderTextColor={theme.textSecondary}
          maxLength={40}
          autoFocus
          returnKeyType="done"
          onSubmitEditing={save}
          style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
        />
        {/* 3. Cancel / Save */}
        <View style={styles.buttons}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.button}>
            <ThemedText themeColor="textSecondary">Cancel</ThemedText>
          </Pressable>
          <Pressable onPress={save} hitSlop={10} style={[styles.button, { backgroundColor: theme.accent }]}>
            <ThemedText style={styles.saveText}>Save</ThemedText>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)' },
  card: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: Spacing.four,
    paddingBottom: Spacing.three,
    gap: Spacing.three,
  },
  title: { fontFamily: Fonts.rounded, fontSize: 17 },
  input: { borderRadius: 16, paddingHorizontal: Spacing.three, height: 50, fontSize: 17 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two },
  button: { paddingHorizontal: 18, height: 40, borderRadius: 20, justifyContent: 'center' },
  saveText: { color: '#fff', fontWeight: 700, fontFamily: Fonts.rounded },
});
