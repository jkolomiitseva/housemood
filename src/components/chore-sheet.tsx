/*
  Chore sheet: the card that slides up to add a new chore OR view/edit one.
  - Tap + on Tasks       -> empty form, "New chore", button says Add.
  - Edit a chore (pencil) -> form filled in, button says Save, and at the
                            bottom its history ("Added by Meow, 2d ago")
                            and a red "Delete chore" pill.
  Fields: title (required), note, who (or anyone), urgency, effort, when.
  Points are hidden here, so nobody picks Big just for points:
    points = size (Quick 1, Medium 2, Big 3) + 1 bonus if it's Urgent.
  We guess the effort from the title as you type (effort-guess.ts) until you
  tap one yourself. The WHO row marks whoever has the lightest load this
  week with ✨ (see fairness.ts).
  The parent screen does the actual saving/deleting.
*/
import { SymbolView, type SFSymbol } from 'expo-symbols';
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

import { ActionSheet, type SheetSpec } from '@/components/action-sheet';
import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Fonts, Spacing } from '@/constants/theme';
import type { Chore, NewChore, Roommate, Urgency } from '@/hooks/use-chores';
import { useTheme } from '@/hooks/use-theme';
import { daysFromToday, friendlyDue, timeAgo } from '@/lib/dates';
import { guessPoints } from '@/lib/effort-guess';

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

// hidden points: the size, plus 1 for urgent chores (someone jumped on it fast)
const URGENT_BONUS = 1;
export const pointsFor = (size: number, urgency: Urgency) =>
  size + (urgency === 'urgent' ? URGENT_BONUS : 0);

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
  // the size (1-3). A saved chore's points include the urgent bonus, so take it off again
  const [points, setPoints] = useState(
    chore ? Math.min(3, Math.max(1, chore.points - (chore.urgency === 'urgent' ? URGENT_BONUS : 0))) : 1,
  );
  // did you pick the size yourself? then we stop guessing (editing = already picked)
  const [pickedSize, setPickedSize] = useState(isEditing);
  const [guessed, setGuessed] = useState(false);

  // typing the title also guesses the size
  function changeTitle(text: string) {
    setTitle(text);
    if (pickedSize) return;
    const guess = guessPoints(text);
    if (guess) setPoints(guess);
    setGuessed(guess !== null);
  }
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<SheetSpec | null>(null);

  // 2. save (add or edit)
  async function handleSave() {
    setBusy(true);
    const error = await onSave({
      title: title.trim(),
      description: description.trim(),
      assigned_to: assignedTo,
      urgency,
      due_date: dueDate,
      points: pointsFor(points, urgency),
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
      setPickedSize(false);
      setGuessed(false);
    }
    onClose();
  }

  // 3. delete (only when editing), with an "are you sure?"
  function handleDelete() {
    if (!chore) return;
    setConfirm({
      title: `Delete "${chore.title}"?`,
      message: 'This removes it for everyone.',
      options: [
        {
          label: 'Delete chore',
          icon: 'trash',
          destructive: true,
          run: () => {
            onDelete(chore.id);
            onClose();
          },
        },
      ],
    });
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
            onChangeText={changeTitle}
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
            EFFORT
          </ThemedText>
          <View style={styles.chips}>
            {effortOptions.map((o) => (
              <Chip
                key={o.label}
                label={o.label}
                selected={points === o.points}
                onPress={() => {
                  setPoints(o.points);
                  setPickedSize(true);
                  setGuessed(false);
                }}
              />
            ))}
          </View>
          {guessed && !pickedSize && (
            <ThemedText type="small" themeColor="textSecondary">
              ✨ Guessed from the title. Tap to change it.
            </ThemedText>
          )}

          <ThemedText type="smallBold" themeColor="textSecondary">
            WHEN?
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

          {/* the chore's story + delete, sitting at the bottom of the sheet */}
          {chore && (
            <View style={styles.bottom}>
              <View style={[styles.history, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText type="smallBold" themeColor="textSecondary" style={styles.rounded}>
                  HISTORY
                </ThemedText>
                {chore.created_at && (
                  <HistoryLine
                    icon="plus.circle.fill"
                    color={theme.accent}
                    text={`Added by ${chore.created_by ? firstName(chore.created_by) : 'a roommate'}`}
                    when={timeAgo(chore.created_at)}
                  />
                )}
                <HistoryLine
                  icon={chore.assigned_to ? 'person.crop.circle.fill' : 'person.2.circle.fill'}
                  color={theme.textSecondary}
                  text={chore.assigned_to ? `For ${firstName(chore.assigned_to)}` : 'For anyone'}
                />
                {chore.done_at && (
                  <HistoryLine
                    icon="checkmark.circle.fill"
                    color={theme.success}
                    text={`Done by ${chore.done_by ? firstName(chore.done_by) : 'a roommate'}`}
                    when={timeAgo(chore.done_at)}
                  />
                )}
              </View>
              <Pressable
                onPress={handleDelete}
                style={({ pressed }) => [
                  styles.deleteButton,
                  { borderColor: theme.danger },
                  pressed && { opacity: 0.7 },
                ]}>
                <SymbolView name="trash" size={16} tintColor={theme.danger} />
                <ThemedText style={[styles.rounded, { color: theme.danger, fontWeight: 700 }]}>
                  Delete chore
                </ThemedText>
              </Pressable>
            </View>
          )}
        </ScrollView>
        <ActionSheet spec={confirm} onClose={() => setConfirm(null)} />
      </ThemedView>
    </Modal>
  );
}

// one line of the history card: icon, what happened, how long ago
function HistoryLine({
  icon,
  color,
  text,
  when,
}: {
  icon: SFSymbol;
  color: string;
  text: string;
  when?: string;
}) {
  return (
    <View style={styles.historyLine}>
      <SymbolView name={icon} size={20} tintColor={color} />
      <ThemedText style={styles.flex}>{text}</ThemedText>
      {when && (
        <ThemedText type="small" themeColor="textSecondary">
          {when}
        </ThemedText>
      )}
    </View>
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
  form: {
    flexGrow: 1, // lets the history + delete sit at the very bottom
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
    paddingBottom: Spacing.five,
  },
  flex: { flex: 1 },
  rounded: { fontFamily: Fonts.rounded },
  bottom: { marginTop: 'auto', paddingTop: Spacing.four, gap: Spacing.three },
  history: { borderRadius: 20, padding: Spacing.three, gap: 12 },
  historyLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontSize: 16,
  },
  titleInput: { fontSize: 20, fontWeight: 600 },
  noteInput: { minHeight: 80, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 25,
    borderWidth: 1.5,
  },
});
