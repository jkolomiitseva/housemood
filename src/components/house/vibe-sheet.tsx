/*
  Vibe sheet: slides up so you can pick your vibe for the week.
  The 4 shared vibes as big cards (everyone knows what they mean), plus
  "Make my own" for a one-off emoji (picked from a grid, no typing) + a
  short label (inside jokes welcome), an
  optional one-line note like "Exams Thursday", and Save.
  It starts with your current vibe picked, if you have one.
*/
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { ThemedText } from '@/components/ui/themed-text';
import { ThemedView } from '@/components/ui/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Vibe } from '@/hooks/use-vibes';
import { PRESET_VIBES, presetFor, type VibeContent } from '@/lib/vibes';

// emojis for "Make my own": moods, activities, food, places, weather
const EMOJIS = [
  '😊',
  '😴',
  '🤒',
  '😤',
  '🥳',
  '😎',
  '🤓',
  '🥱',
  '🏋️',
  '🏃',
  '📚',
  '💻',
  '🎮',
  '🎨',
  '🎸',
  '🧘',
  '🍕',
  '☕',
  '🍳',
  '🍷',
  '🎉',
  '🛍️',
  '🧹',
  '🌱',
  '🏠',
  '🚗',
  '🏖️',
  '🎬',
  '💤',
  '❤️',
  '🤝',
  '🙏',
  '🔥',
  '⚡',
  '🌧️',
  '☀️',
  '😅',
  '🫠',
  '🤯',
  '🥶',
];

type Props = {
  visible: boolean;
  current: Vibe | null;
  onClose: () => void;
  onSave: (vibe: VibeContent, note: string) => Promise<unknown>; // returns an error, or null
};

export function VibeSheet({ visible, current, onClose, onSave }: Props) {
  const theme = useTheme();
  const currentIsCustom = current !== null && presetFor(current) === null;

  // 1. what's picked: one of the presets (by its label), 'custom', or nothing yet
  const [picked, setPicked] = useState<string | null>(
    current ? (currentIsCustom ? 'custom' : current.label) : null,
  );
  const [customEmoji, setCustomEmoji] = useState(currentIsCustom ? current.emoji : '');
  const [customLabel, setCustomLabel] = useState(currentIsCustom ? current.label : '');
  const [note, setNote] = useState(current?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  // 2. turn the pick into an emoji + label (custom needs both filled in)
  const preset = PRESET_VIBES.find((p) => p.label === picked);
  const chosen: VibeContent | null = preset
    ? { emoji: preset.emoji, label: preset.label }
    : picked === 'custom' && customEmoji.trim() && customLabel.trim()
      ? { emoji: customEmoji.trim(), label: customLabel.trim() }
      : null;

  // 3. save, then close
  async function handleSave() {
    if (!chosen) return;
    setBusy(true);
    const error = await onSave(chosen, note);
    setBusy(false);
    if (error) return Alert.alert('Oops', "Couldn't save your vibe. Try again?");
    onClose();
  }

  const cardStyle = (selected: boolean) => [
    styles.card,
    {
      backgroundColor: theme.backgroundElement,
      borderColor: selected ? theme.accent : 'transparent',
    },
  ];
  const inputColors = { backgroundColor: theme.background, color: theme.text };

  // 4. the sheet
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}>
      <ThemedView style={styles.container}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose} hitSlop={12}>
            <ThemedText themeColor="textSecondary">Cancel</ThemedText>
          </Pressable>
          <Pressable onPress={handleSave} disabled={!chosen || busy} hitSlop={12}>
            {busy ? (
              <ActivityIndicator color={theme.accent} />
            ) : (
              <ThemedText
                style={{ color: theme.accent, fontWeight: 700, opacity: chosen ? 1 : 0.4 }}>
                Save
              </ThemedText>
            )}
          </Pressable>
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets>
          <View style={styles.heading}>
            <ThemedText type="subtitle">Your vibe this week</ThemedText>
            <ThemedText themeColor="textSecondary">
              So your roommates know when to say hi and when to give you space.
            </ThemedText>
          </View>

          {/* the 4 shared vibes, two per row */}
          <View style={styles.grid}>
            {PRESET_VIBES.map((v) => (
              <Pressable
                key={v.label}
                onPress={() => setPicked(v.label)}
                style={cardStyle(picked === v.label)}>
                <ThemedText style={styles.emoji}>{v.emoji}</ThemedText>
                <ThemedText type="smallBold">{v.label}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {v.hint}
                </ThemedText>
              </Pressable>
            ))}

            {/* make my own: full width, with its own emoji + label boxes */}
            <Pressable
              onPress={() => {
                setPicked('custom');
                if (!customEmoji) setShowEmojis(true);
              }}
              style={[cardStyle(picked === 'custom'), styles.customCard]}>
              <View style={styles.customHeader}>
                <ThemedText style={styles.emoji}>✏️</ThemedText>
                <View>
                  <ThemedText type="smallBold">Make my own</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Any emoji, your own words. Just for this week.
                  </ThemedText>
                </View>
              </View>
              {picked === 'custom' && (
                <>
                  <View style={styles.customInputs}>
                    {/* tap to open the emoji grid */}
                    <Pressable
                      onPress={() => setShowEmojis(!showEmojis)}
                      style={[
                        styles.input,
                        styles.emojiButton,
                        { backgroundColor: theme.background },
                      ]}>
                      <ThemedText style={[styles.emojiPicked, { opacity: customEmoji ? 1 : 0.3 }]}>
                        {customEmoji || '🙂'}
                      </ThemedText>
                    </Pressable>
                    <TextInput
                      style={[styles.input, styles.labelInput, inputColors]}
                      placeholder="Gym era, Sick, Party mode..."
                      placeholderTextColor={theme.textSecondary}
                      value={customLabel}
                      onChangeText={setCustomLabel}
                      onFocus={() => {
                        setShowEmojis(false);
                        // keep the box above the keyboard
                        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250);
                      }}
                      maxLength={24}
                    />
                  </View>
                  {showEmojis && (
                    <View style={[styles.emojiGrid, { backgroundColor: theme.background }]}>
                      {EMOJIS.map((e) => (
                        <Pressable
                          key={e}
                          onPress={() => {
                            setCustomEmoji(e);
                            setShowEmojis(false);
                          }}
                          style={[
                            styles.emojiCell,
                            e === customEmoji && { backgroundColor: theme.backgroundSelected },
                          ]}>
                          <ThemedText style={styles.emojiCellText}>{e}</ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  )}
                </>
              )}
            </Pressable>
          </View>

          <TextInput
            style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
            placeholder="Add a note (optional), like “Exams Thursday 📚”"
            placeholderTextColor={theme.textSecondary}
            value={note}
            onChangeText={setNote}
            onFocus={() =>
              setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250)
            }
            maxLength={80}
          />
          <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
            Your vibe lasts a week. You can change it anytime.
          </ThemedText>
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
  content: { paddingHorizontal: Spacing.four, gap: Spacing.four, paddingBottom: Spacing.six },
  heading: { gap: Spacing.one },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  card: {
    width: '47%', // two per row with a gap between
    flexGrow: 1,
    borderRadius: Spacing.four,
    borderWidth: 2,
    padding: Spacing.three,
    gap: Spacing.one,
    minHeight: 130,
  },
  customCard: { width: '100%', minHeight: 0 },
  customHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  customInputs: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  emoji: { fontSize: 36, lineHeight: 44 },
  input: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontSize: 16,
  },
  emojiButton: { width: 64, alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  emojiPicked: { fontSize: 28, lineHeight: 36 },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: Spacing.three,
    padding: Spacing.two,
    marginTop: Spacing.two,
  },
  emojiCell: {
    width: '12.5%', // 8 per row
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.two,
  },
  emojiCellText: { fontSize: 24, lineHeight: 32 },
  labelInput: { flex: 1 },
  footnote: { textAlign: 'center' },
});
