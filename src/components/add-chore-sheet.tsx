/*
  "New chore" sheet: slides up from the bottom when you tap + on Tasks.
  You fill in a title (required), an optional note, who does it (or anyone),
  how urgent it is, when it's due and how much effort it takes. Effort becomes
  the chore's points (Quick = 1, Medium = 2, Big = 3) for the fairness score.
  Tapping Add saves it through addChore() from useChores, then closes.
*/
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import type { NewChore, Roommate, Urgency } from '@/hooks/use-chores';
import { useTheme } from '@/hooks/use-theme';
import { daysFromToday } from '@/lib/dates';

type Props = {
  visible: boolean;
  roommates: Roommate[];
  onClose: () => void;
  onAdd: (chore: NewChore) => Promise<unknown>; // returns an error, or null if it worked
};

// the due date choices: label + how many days from today (null = no date)
const dueOptions: { label: string; days: number | null }[] = [
  { label: 'No date', days: null },
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'In 3 days', days: 3 },
  { label: 'Next week', days: 7 },
];

const effortOptions = [
  { label: 'Quick', points: 1 },
  { label: 'Medium', points: 2 },
  { label: 'Big', points: 3 },
];

export function AddChoreSheet({ visible, roommates, onClose, onAdd }: Props) {
  const theme = useTheme();

  // 1. form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignedTo, setAssignedTo] = useState<string | null>(null);
  const [urgency, setUrgency] = useState<Urgency>('normal');
  const [dueDays, setDueDays] = useState<number | null>(null);
  const [points, setPoints] = useState(1);
  const [busy, setBusy] = useState(false);

  // 2. reset everything so the next chore starts fresh
  function reset() {
    setTitle('');
    setDescription('');
    setAssignedTo(null);
    setUrgency('normal');
    setDueDays(null);
    setPoints(1);
  }

  // 3. save
  async function handleAdd() {
    setBusy(true);
    const error = await onAdd({
      title: title.trim(),
      description: description.trim(),
      assigned_to: assignedTo,
      urgency,
      due_date: dueDays === null ? null : daysFromToday(dueDays),
      points,
    });
    setBusy(false);
    if (error) return Alert.alert('Oops', "Couldn't save that chore. Try again?");
    reset();
    onClose();
  }

  const inputStyle = [
    styles.input,
    { backgroundColor: theme.backgroundElement, color: theme.text },
  ];
  const canAdd = title.trim() !== '' && !busy;

  // 4. the sheet
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <ThemedView style={styles.container}>
        {/* top bar: Cancel / New chore / Add */}
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={12}>
            <ThemedText themeColor="textSecondary">Cancel</ThemedText>
          </Pressable>
          <ThemedText type="smallBold">New chore</ThemedText>
          <Pressable onPress={handleAdd} disabled={!canAdd} hitSlop={12}>
            {busy ? (
              <ActivityIndicator color={theme.accent} />
            ) : (
              <ThemedText style={{ color: theme.accent, fontWeight: 700, opacity: canAdd ? 1 : 0.4 }}>
                Add
              </ThemedText>
            )}
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <TextInput
            style={[inputStyle, styles.titleInput]}
            placeholder="What needs doing?"
            placeholderTextColor={theme.textSecondary}
            value={title}
            onChangeText={setTitle}
            maxLength={80}
            autoFocus
          />
          <TextInput
            style={[inputStyle, styles.noteInput]}
            placeholder="Add a note (optional)"
            placeholderTextColor={theme.textSecondary}
            value={description}
            onChangeText={setDescription}
            maxLength={500}
            multiline
          />

          <ThemedText type="smallBold" themeColor="textSecondary">WHO</ThemedText>
          <View style={styles.chips}>
            <Chip label="Anyone" selected={assignedTo === null} onPress={() => setAssignedTo(null)} />
            {roommates.map((r) => (
              <Chip
                key={r.user_id}
                label={r.display_name.split(' ')[0] || 'Roommate'}
                selected={assignedTo === r.user_id}
                onPress={() => setAssignedTo(r.user_id)}
              />
            ))}
          </View>

          <ThemedText type="smallBold" themeColor="textSecondary">URGENCY</ThemedText>
          <View style={styles.chips}>
            <Chip label="Low" selected={urgency === 'low'} onPress={() => setUrgency('low')} />
            <Chip label="Normal" selected={urgency === 'normal'} onPress={() => setUrgency('normal')} />
            <Chip label="Urgent" selected={urgency === 'urgent'} onPress={() => setUrgency('urgent')} />
          </View>

          <ThemedText type="smallBold" themeColor="textSecondary">DUE</ThemedText>
          <View style={styles.chips}>
            {dueOptions.map((o) => (
              <Chip
                key={o.label}
                label={o.label}
                selected={dueDays === o.days}
                onPress={() => setDueDays(o.days)}
              />
            ))}
          </View>

          <ThemedText type="smallBold" themeColor="textSecondary">EFFORT</ThemedText>
          <View style={styles.chips}>
            {effortOptions.map((o) => (
              <Chip
                key={o.label}
                label={o.label}
                selected={points === o.points}
                onPress={() => setPoints(o.points)}
              />
            ))}
          </View>
        </ScrollView>
      </ThemedView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  form: { paddingHorizontal: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six },
  input: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontSize: 16,
  },
  titleInput: { fontSize: 20, fontWeight: 600 },
  noteInput: { minHeight: 80, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});