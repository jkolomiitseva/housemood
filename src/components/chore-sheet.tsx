/*
  Chore sheet: the card that slides up to add a new chore OR view/edit one.
  - Tap + on Tasks       -> empty form, "New chore", button says Add.
  - Tap a chore in Tasks -> form filled in with that chore, button says Save,
                            plus a "Delete chore" button at the bottom.
  Fields: title (required), note, who (or anyone), urgency, due date, effort.
  Effort becomes the chore's points (Quick = 1, Medium = 2, Big = 3). The WHO
  row marks whoever has the lightest load this week with ✨ (see fairness.ts).
  The parent screen does the actual saving/deleting.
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
import type { Chore, NewChore, Roommate, Urgency } from '@/hooks/use-chores';
import { useTheme } from '@/hooks/use-theme';
import { daysFromToday, friendlyDue } from '@/lib/dates';

type Props = {
  visible: boolean;
  chore: Chore | null; // null = adding a new chore
  roommates: Roommate[];
  onClose: () => void;
  onSave: (chore: NewChore) => Promise<unknown>; // returns an error, or null if it worked
  onDelete: (id: string) => void;
  suggestion: { userId: string; points: number } | null; // lightest load this week
};

// due date choices: label + days from today (null = no date)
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

export function ChoreSheet({
  visible,
  chore,
  roommates,
  onClose,
  onSave,
  onDelete,
  suggestion,
}: Props) {
  const theme = useTheme();
  const isEditing = chore !== null;

  // 1. form state, starting from the chore we're editing (or blank for a new one).
  //    The parent gives this sheet a new "key" per chore, so it starts fresh each time.
  const [title, setTitle] = useState(chore?.title ?? '');
  const [description, setDescription] = useState(chore?.description ?? '');
  const [assignedTo, setAssignedTo] = useState<string | null>(chore?.assigned_to ?? null);
  const [urgency, setUrgency] = useState<Urgency>(chore?.urgency ?? 'normal');
  const [dueDate, setDueDate] = useState<string | null>(chore?.due_date ?? null);
  const [points, setPoints] = useState(chore?.points ?? 1);
  const [busy, setBusy] = useState(false);

  // 2. save (add or edit)
  async function handleSave() {
    setBusy(true);
    const error = await onSave({
      title: title.trim(),
      description: description.trim(),
      assigned_to: assignedTo,
      urgency,
      due_date: dueDate,
      points,
    });
    setBusy(false);
    if (error) return Alert.alert('Oops', "Couldn't save that chore. Try again?");
    // a new chore was added: clear the form so the next one starts blank
    if (!isEditing) {
      setTitle('');
      setDescription('');
      setAssignedTo(null);
      setUrgency('normal');
      setDueDate(null);
      setPoints(1);
    }
    onClose();
  }

  // 3. delete (only when editing), with an "are you sure?"
  function handleDelete() {
    if (!chore) return;
    Alert.alert(`Delete "${chore.title}"?`, 'This removes it for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          onDelete(chore.id);
          onClose();
        },
      },
    ]);
  }

  // 4. if the chore has a date that isn't one of our chips (like "Fri, Dec 5"),
  //    show it as its own chip so you can keep it
  const customDue =
    dueDate !== null &&
    !dueOptions.some((o) => o.days !== null && daysFromToday(o.days) === dueDate);

  const inputStyle = [
    styles.input,
    { backgroundColor: theme.backgroundElement, color: theme.text },
  ];
  const canSave = title.trim() !== '' && !busy;
  const firstName = (id: string) =>
    roommates.find((r) => r.user_id === id)?.display_name.split(' ')[0] || 'Roommate';

  // 5. the sheet
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <ThemedView style={styles.container}>
        {/* top bar: Cancel / title / Add or Save */}
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={12}>
            <ThemedText themeColor="textSecondary">Cancel</ThemedText>
          </Pressable>
          <ThemedText type="smallBold">{isEditing ? 'Chore' : 'New chore'}</ThemedText>
          <Pressable onPress={handleSave} disabled={!canSave} hitSlop={12}>
            {busy ? (
              <ActivityIndicator color={theme.accent} />
            ) : (
              <ThemedText
                style={{ color: theme.accent, fontWeight: 700, opacity: canSave ? 1 : 0.4 }}>
                {isEditing ? 'Save' : 'Add'}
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
            autoFocus={!isEditing}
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

          <ThemedText type="smallBold" themeColor="textSecondary">
            WHO
          </ThemedText>
          <View style={styles.chips}>
            <Chip
              label="Anyone"
              selected={assignedTo === null}
              onPress={() => setAssignedTo(null)}
            />
            {roommates.map((r) => (
              <Chip
                key={r.user_id}
                label={
                  (r.user_id === suggestion?.userId ? '✨ ' : '') +
                  (r.display_name.split(' ')[0] || 'Roommate')
                }
                selected={assignedTo === r.user_id}
                onPress={() => setAssignedTo(r.user_id)}
              />
            ))}
          </View>
          {/* fairness hint: tap it to assign them */}
          {suggestion && assignedTo !== suggestion.userId && (
            <Pressable onPress={() => setAssignedTo(suggestion.userId)}>
              <ThemedText type="small" themeColor="textSecondary">
                ✨ {firstName(suggestion.userId)} has the lightest load this week (
                {suggestion.points} {suggestion.points === 1 ? 'pt' : 'pts'}).{' '}
                <ThemedText type="small" style={{ color: theme.accent, fontWeight: 700 }}>
                  Assign to {firstName(suggestion.userId)}
                </ThemedText>
              </ThemedText>
            </Pressable>
          )}

          <ThemedText type="smallBold" themeColor="textSecondary">
            URGENCY
          </ThemedText>
          <View style={styles.chips}>
            <Chip label="Low" selected={urgency === 'low'} onPress={() => setUrgency('low')} />
            <Chip
              label="Normal"
              selected={urgency === 'normal'}
              onPress={() => setUrgency('normal')}
            />
            <Chip
              label="Urgent"
              selected={urgency === 'urgent'}
              onPress={() => setUrgency('urgent')}
            />
          </View>

          <ThemedText type="smallBold" themeColor="textSecondary">
            DUE
          </ThemedText>
          <View style={styles.chips}>
            {dueOptions.map((o) => {
              const value = o.days === null ? null : daysFromToday(o.days);
              return (
                <Chip
                  key={o.label}
                  label={o.label}
                  selected={dueDate === value}
                  onPress={() => setDueDate(value)}
                />
              );
            })}
            {customDue && dueDate && (
              <Chip label={friendlyDue(dueDate)} selected onPress={() => {}} />
            )}
          </View>

          <ThemedText type="smallBold" themeColor="textSecondary">
            EFFORT
          </ThemedText>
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

          {isEditing && (
            <Pressable onPress={handleDelete} style={styles.deleteButton}>
              <ThemedText style={{ color: theme.danger, fontWeight: 700 }}>Delete chore</ThemedText>
            </Pressable>
          )}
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
  deleteButton: { alignItems: 'center', paddingVertical: Spacing.three, marginTop: Spacing.three },
});
