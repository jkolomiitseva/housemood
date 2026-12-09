/*
  Chore sheet: the card that slides up to add a new chore OR view/edit one.
  - Tap + on Tasks       -> empty form, "New chore", button says Add.
  - A DONE chore (ⓘ) -> read-only: its title, note and history, plus Close.
  - Edit a chore (pencil) -> form filled in, button says Save, and at the
                            bottom its history ("Added by Meow, 2d ago")
                            and a red "Delete chore" pill. The history also
                            shows who did the SAME chore before ("Vacuum"
                            done by Meow last week), with "See full history".
  New chore: under the title, small pills with the house's usual chores
  (titles that START with what you type, most-done first). One tap fills
  the title and last time's effort, and its history stays together.
  Fields: title (required), note, who (or anyone), urgency, effort, when
  (+ Custom opens a calendar), repeat (Daily, Weekly, Monthly, or Custom:
  every N days/weeks/months) and Take turns (next one goes to the next
  roommate). Roommates who are away say "· away" and sit at the end.
  Points are hidden here, so nobody picks Big just for points:
    points = size (Quick 1, Medium 2, Big 3) + 1 bonus if it's Urgent.
  We guess the effort from the title as you type (effort-guess.ts) until you
  tap one yourself. The WHO row marks whoever has the lightest load this
  week with ✨ (see fairness.ts).
  The parent screen does the actual saving/deleting.
*/
import * as Haptics from 'expo-haptics';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';

import { Calendar } from '@/components/ui/calendar';
import { Chip } from '@/components/ui/chip';
import { ThemedText } from '@/components/ui/themed-text';
import { ThemedView } from '@/components/ui/themed-view';
import { Fonts, Spacing } from '@/constants/theme';
import { type Chore, homeFirst, isAway, type NewChore, type Roommate, type Urgency } from '@/hooks/use-chores';
import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { daysFromToday, friendlyDue, timeAgo } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { guessPoints } from '@/lib/effort-guess';
import { type Repeat, repeatLabel, repeatPresets, type RepeatUnit, sameRepeat } from '@/lib/repeat';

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
  const myId = useSession().session?.user.id;
  const { household } = useHousehold();
  const isAdmin = household?.role === 'owner' || household?.role === 'admin';

  // 1. form state, starting from the chore we're editing (or blank for a new one).
  //    The parent gives this sheet a new "key" per chore, so it starts fresh each time.
  const [title, setTitle] = useState(chore?.title ?? '');
  const [description, setDescription] = useState(chore?.description ?? '');
  const [assignedTo, setAssignedTo] = useState<string | null>(chore?.assigned_to ?? null);
  const [urgency, setUrgency] = useState<Urgency>(chore?.urgency ?? 'normal');
  const [dueDate, setDueDate] = useState<string | null>(chore?.due_date ?? null);
  const [repeat, setRepeat] = useState<Repeat | null>(
    chore?.repeat_every ? { every: chore.repeat_every, unit: chore.repeat_unit } : null,
  );
  const [takeTurns, setTakeTurns] = useState(chore?.take_turns ?? false);
  // the stepper ("Every 3 days") shows for anything that isn't a quick pick
  const [customRepeat, setCustomRepeat] = useState(
    !!repeat && !repeatPresets.some((p) => sameRepeat(p.repeat, repeat)),
  );
  const [pickDay, setPickDay] = useState(false); // the "+ Custom" calendar is open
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
    setDupError('');
    if (pickedSize) return;
    const guess = guessPoints(text);
    if (guess) setPoints(guess);
    setGuessed(guess !== null);
  }
  const [busy, setBusy] = useState(false);
  const [dupError, setDupError] = useState(''); // "already on the list", under the title
  const [armDelete, setArmDelete] = useState(false); // delete needs two taps
  // a finished chore just shows its story (nobody edits what's already done)
  const readOnly = !!chore?.done_at;

  // every time this chore (same title) was done in the house, newest first
  const [past, setPast] = useState<{ id: string; done_by: string | null; done_at: string }[]>([]);
  const [showAllPast, setShowAllPast] = useState(false);
  useEffect(() => {
    if (!chore) return;
    // same title, any capitals ("vacuum" = "Vacuum"); \ % _ are escaped so they match as letters
    const title = chore.title.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
    supabase
      .from('chores')
      .select('id, done_by, done_at')
      .ilike('title', title)
      .not('done_at', 'is', null)
      .order('done_at', { ascending: false })
      .limit(50)
      .then(({ data }) => setPast(data ?? []));
  }, [chore]);
  // the house's usual chores (most often added), for one-tap pills on a NEW chore.
  // Each remembers how big it was last time, so picking it fills that in too.
  type Usual = { title: string; n: number; size: number; urgency: Urgency; open: boolean };
  const [usuals, setUsuals] = useState<Usual[]>([]);
  useEffect(() => {
    if (chore) return;
    supabase
      .from('chores')
      .select('title, points, urgency, done_at')
      .order('created_at', { ascending: false }) // newest first = "last time" wins
      .limit(300)
      .then(({ data }) => {
        const byKey = new Map<string, Usual>();
        for (const c of data ?? []) {
          const key = c.title.trim().toLowerCase();
          const seen = byKey.get(key);
          if (seen) {
            seen.n += 1;
            if (!c.done_at) seen.open = true;
          } else
            byKey.set(key, {
              title: c.title.trim(),
              n: 1,
              size: Math.min(3, Math.max(1, c.points - (c.urgency === 'urgent' ? URGENT_BONUS : 0))),
              urgency: c.urgency,
              open: !c.done_at, // already on the to-do list right now
            });
        }
        setUsuals([...byKey.values()].sort((x, y) => y.n - x.n));
      });
  }, [chore]);

  // pills: titles that START with what you typed ("v" -> Vacuum, Vacuum kitchen,
  // not "Kitchen vacuum"), most-done first, hidden once it matches exactly
  const typed = title.trim().toLowerCase();
  const usualPills = usuals
    .filter((u) => !u.open) // skip ones already on the list, no doubles
    .filter((u) => u.title.toLowerCase().startsWith(typed) && u.title.toLowerCase() !== typed)
    .slice(0, 6);

  // tap a pill: the title AND last time's effort
  function pickUsual(u: Usual) {
    setTitle(u.title);
    setPoints(u.size);
    setPickedSize(true);
    setGuessed(false);
  }

  // earlier times = all of them except this exact chore
  const earlier = past.filter((p) => p.id !== chore?.id);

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
      repeat_every: repeat?.every ?? null,
      repeat_unit: repeat?.unit ?? 'day',
      take_turns: !!repeat && takeTurns,
    });
    setBusy(false);
    // 23505 = the database's no-doubles rule (partZ3.sql)
    if (error && (error as { code?: string }).code === '23505') {
      return setDupError(
        `"${title.trim()}" is already on the list. Finish that one first, or give this one its own name, like "${title.trim()} bedroom".`,
      );
    }
    if (error) return Alert.alert('Oops', "Couldn't save that chore. Try again?");
    // a new chore was added: clear the form so the next one starts blank
    if (!isEditing) {
      setTitle('');
      setDescription('');
      setAssignedTo(null);
      setUrgency('normal');
      setDueDate(null);
      setRepeat(null);
      setTakeTurns(false);
      setCustomRepeat(false);
      setPickDay(false);
      setPoints(1);
      setPickedSize(false);
      setGuessed(false);
    }
    onClose();
  }

  // 3. delete (only when editing): first tap arms it, second tap deletes.
  //    (No pop-up on top of this card: iPhone gets confused by two at once.)
  function handleDelete() {
    if (!chore) return;
    if (!armDelete) {
      setArmDelete(true);
      setTimeout(() => setArmDelete(false), 3000); // changed your mind? it resets
      return;
    }
    onDelete(chore.id);
    onClose();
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
          <Pressable onPress={onClose} hitSlop={12} disabled={readOnly} style={readOnly && styles.hidden}>
            <ThemedText themeColor="textSecondary">Cancel</ThemedText>
          </Pressable>
          <ThemedText type="smallBold">
            {readOnly ? 'Done chore' : isEditing ? 'Chore' : 'New chore'}
          </ThemedText>
          {readOnly ? (
            <Pressable onPress={onClose} hitSlop={12}>
              <ThemedText style={{ color: theme.accent, fontWeight: 700 }}>Close</ThemedText>
            </Pressable>
          ) : (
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
          )}
        </View>

        {/* drag the form down to close the keyboard, or tap Done on the bar above it */}
        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive">
          {/* a done chore: just what it was */}
          {readOnly && chore && (
            <View style={styles.summary}>
              <ThemedText style={styles.summaryTitle}>{chore.title}</ThemedText>
              {chore.description !== '' && (
                <ThemedText themeColor="textSecondary">{chore.description}</ThemedText>
              )}
            </View>
          )}

          {!readOnly && (
            <>
          <TextInput
            style={[inputStyle, styles.titleInput]}
            placeholder="What needs doing?"
            placeholderTextColor={theme.textSecondary}
            value={title}
            onChangeText={changeTitle}
            maxLength={80}
            autoFocus={!isEditing}
          />
          {dupError !== '' && (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {dupError}
            </ThemedText>
          )}
          {/* usual chores: small pills that wrap, tap to fill in */}
          {!isEditing && usualPills.length > 0 && (
            <View style={styles.pills}>
              {usualPills.map((u) => (
                <Pressable
                  key={u.title}
                  onPress={() => pickUsual(u)}
                  style={({ pressed }) => [
                    styles.pill,
                    { backgroundColor: theme.backgroundElement },
                    pressed && { opacity: 0.6 },
                  ]}>
                  <SymbolView name="arrow.counterclockwise" size={11} tintColor={theme.accent} />
                  <ThemedText type="small" numberOfLines={1} style={styles.pillText}>
                    {u.title}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          )}
          <TextInput
            style={[inputStyle, styles.noteInput]}
            placeholder="Add a note (optional)"
            placeholderTextColor={theme.textSecondary}
            value={description}
            onChangeText={setDescription}
            maxLength={500}
            multiline
            // return closes the keyboard (the note still wraps onto more lines)
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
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
            {homeFirst(roommates).map((r) => (
              <Chip
                key={r.user_id}
                label={
                  (r.user_id === suggestion?.userId ? '✨ ' : '') +
                  (r.display_name.split(' ')[0] || 'Roommate') +
                  (isAway(r) ? ' · away' : '')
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
                  selected={dueDate === value && !pickDay}
                  onPress={() => {
                    setDueDate(value);
                    setPickDay(false);
                  }}
                />
              );
            })}
            {/* + Custom opens a calendar; once picked it shows the day ("Fri, Dec 12") */}
            <Chip
              label={customDue && dueDate ? friendlyDue(dueDate) : '+ Custom'}
              selected={pickDay || customDue}
              onPress={() => setPickDay(!pickDay)}
            />
          </View>
          {pickDay && (
            <View style={styles.calendarCard}>
              <Calendar
                value={dueDate}
                // an old date stays pickable when editing an overdue chore
                min={dueDate && dueDate < daysFromToday(0) ? dueDate : undefined}
                onChange={(day) => {
                  Haptics.selectionAsync();
                  setDueDate(day); // stays open, so you can change your mind
                }}
              />
              {/* picked day + Done to fold the calendar away */}
              <View style={styles.calendarFooter}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.rounded}>
                  {dueDate ? friendlyDue(dueDate) : 'Pick a day'}
                </ThemedText>
                <Pressable
                  onPress={() => setPickDay(false)}
                  style={({ pressed }) => [
                    styles.calendarDone,
                    { backgroundColor: theme.accent, opacity: pressed ? 0.7 : 1 },
                  ]}>
                  <ThemedText type="smallBold" style={[styles.rounded, { color: '#fff' }]}>
                    Done
                  </ThemedText>
                </Pressable>
              </View>
            </View>
          )}

          <ThemedText type="smallBold" themeColor="textSecondary">
            REPEAT
          </ThemedText>
          <View style={styles.chips}>
            {repeatPresets.map((o) => (
              <Chip
                key={o.label}
                label={o.label}
                selected={!customRepeat && sameRepeat(repeat, o.repeat)}
                onPress={() => {
                  setRepeat(o.repeat);
                  setCustomRepeat(false);
                  // repeating needs a start: no date yet = today
                  if (o.repeat && dueDate === null) setDueDate(daysFromToday(0));
                }}
              />
            ))}
            <Chip
              label="Custom…"
              selected={customRepeat}
              onPress={() => {
                setCustomRepeat(true);
                setRepeat(repeat ?? { every: 3, unit: 'day' });
                if (dueDate === null) setDueDate(daysFromToday(0));
              }}
            />
          </View>

          {/* custom: Every [–] 3 [+]  Days / Weeks / Months */}
          {customRepeat && repeat && (
            <View style={[styles.stepperCard, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.rounded}>Every</ThemedText>
              <Pressable
                onPress={() => setRepeat({ ...repeat, every: Math.max(1, repeat.every - 1) })}
                hitSlop={8}
                accessibilityLabel="Fewer"
                style={[styles.stepButton, { backgroundColor: theme.backgroundSelected }]}>
                <SymbolView name="minus" size={13} weight="bold" tintColor={theme.text} />
              </Pressable>
              <ThemedText style={styles.stepNumber}>{repeat.every}</ThemedText>
              <Pressable
                onPress={() => setRepeat({ ...repeat, every: Math.min(99, repeat.every + 1) })}
                hitSlop={8}
                accessibilityLabel="More"
                style={[styles.stepButton, { backgroundColor: theme.backgroundSelected }]}>
                <SymbolView name="plus" size={13} weight="bold" tintColor={theme.text} />
              </Pressable>
              <View style={styles.units}>
                {(['day', 'week', 'month'] as RepeatUnit[]).map((u) => (
                  <Chip
                    key={u}
                    label={`${u[0].toUpperCase()}${u.slice(1)}${repeat.every === 1 ? '' : 's'}`}
                    selected={repeat.unit === u}
                    onPress={() => setRepeat({ ...repeat, unit: u })}
                  />
                ))}
              </View>
            </View>
          )}

          {repeat !== null && (
            <>
              {/* take turns: the next one goes to the next roommate (skips anyone away) */}
              {roommates.length > 1 && (
                <View style={[styles.turnsRow, { backgroundColor: theme.backgroundElement }]}>
                  <SymbolView name="arrow.triangle.2.circlepath" size={17} tintColor={theme.accent} />
                  <View style={styles.flex}>
                    <ThemedText>Take turns</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      Each time it's done, the next roommate is up
                    </ThemedText>
                  </View>
                  <Switch
                    value={takeTurns}
                    onValueChange={setTakeTurns}
                    trackColor={{ true: theme.accent }}
                  />
                </View>
              )}
              <ThemedText type="small" themeColor="textSecondary">
                {repeatLabel(repeat)}. When it's done, the next one goes on the list by itself.
              </ThemedText>
            </>
          )}

            </>
          )}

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
                {chore.repeat_every && (
                  <HistoryLine
                    icon="repeat"
                    color={theme.textSecondary}
                    text={`Repeats ${repeatLabel({ every: chore.repeat_every, unit: chore.repeat_unit }).toLowerCase()}${chore.take_turns ? ', taking turns' : ''}`}
                  />
                )}
                {chore.done_at && (
                  <HistoryLine
                    icon="checkmark.circle.fill"
                    color={theme.success}
                    text={`Done by ${chore.done_by ? firstName(chore.done_by) : 'a roommate'}`}
                    when={timeAgo(chore.done_at)}
                  />
                )}

                {/* the same chore, done before: last time, or all of them */}
                {earlier.length > 0 && (
                  <>
                    <View style={styles.historyDivider} />
                    <ThemedText type="small" themeColor="textSecondary">
                      Done {earlier.length} time{earlier.length === 1 ? '' : 's'} before
                    </ThemedText>
                    {(showAllPast ? earlier : earlier.slice(0, 1)).map((p) => (
                      <HistoryLine
                        key={p.id}
                        icon="clock.arrow.circlepath"
                        color={theme.textSecondary}
                        text={p.done_by ? firstName(p.done_by) : 'A former roommate'}
                        when={timeAgo(p.done_at)}
                      />
                    ))}
                    {earlier.length > 1 && (
                      <Pressable onPress={() => setShowAllPast(!showAllPast)} hitSlop={8}>
                        <ThemedText type="smallBold" style={[styles.rounded, { color: theme.accent }]}>
                          {showAllPast ? 'Show less' : `See full history (${earlier.length})`}
                        </ThemedText>
                      </Pressable>
                    )}
                  </>
                )}
              </View>
              {/* a finished chore holds points, so only whoever did it, or the owner/an
                  admin (to clean up point farming), can delete it */}
              {(!readOnly || chore.done_by === myId || isAdmin) && (
                <Pressable
                  onPress={handleDelete}
                  style={({ pressed }) => [
                    styles.deleteButton,
                    { borderColor: theme.danger },
                    armDelete && { backgroundColor: theme.danger },
                    pressed && { opacity: 0.7 },
                  ]}>
                  <SymbolView name="trash" size={16} tintColor={armDelete ? '#fff' : theme.danger} />
                  <ThemedText
                    style={[styles.rounded, { color: armDelete ? '#fff' : theme.danger, fontWeight: 700 }]}>
                    {armDelete ? 'Tap again to delete' : 'Delete chore'}
                  </ThemedText>
                </Pressable>
              )}
            </View>
          )}
        </ScrollView>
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
  historyDivider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(128,128,128,0.35)' },
  input: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontSize: 16,
  },
  titleInput: { fontSize: 20, fontWeight: 600 },
  noteInput: { minHeight: 80, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  hidden: { opacity: 0 },
  summary: { gap: Spacing.two, paddingTop: Spacing.two },
  summaryTitle: { fontSize: 24, lineHeight: 30, fontWeight: 800, fontFamily: Fonts.rounded },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -Spacing.one },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  pillText: { fontWeight: 600, fontFamily: Fonts.rounded, flexShrink: 1 },
  calendarCard: { gap: Spacing.two },
  calendarFooter: { paddingHorizontal: Spacing.one, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calendarDone: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999 },
  stepperCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: 20,
    padding: Spacing.three,
  },
  stepButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { minWidth: 28, textAlign: 'center', fontSize: 20, fontWeight: 800, fontFamily: Fonts.rounded },
  units: { flexDirection: 'row', gap: 6, flexBasis: '100%', marginTop: 4 },
  turnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: 20,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
  },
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
