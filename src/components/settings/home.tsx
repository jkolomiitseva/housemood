/*
  SETTINGS > YOUR HOME pages.
  - House name: any roommate can rename the house. The chat gets a line
    like "Meow renamed the house to The Den", so it's never a secret.
  - Delete house (owner only): to make sure it's not an accident, you
    type the house's name before the red button works. Deletes everything
    for everyone (chores, shopping, chat), so it can't be undone.
*/
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { SymbolView } from 'expo-symbols';

import { Field, Section, settingsStyles as s, TopBar } from '@/components/settings/ui';
import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useHousehold } from '@/hooks/use-household';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

type PageProps = { onBack: () => void; onDone: (toast: string) => void };

export function HouseNamePage({ onBack, onDone }: PageProps) {
  const theme = useTheme();
  const { household, refresh } = useHousehold();
  // 1. start with the name it has now
  const [name, setName] = useState(household?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const clean = name.trim();
  const canSave = clean !== '' && clean !== household?.name && !saving;

  // 2. the database renames it AND posts the chat line, in one step
  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError('');
    const { error } = await supabase.rpc('rename_household', { new_name: clean });
    setSaving(false);
    if (error) return setError("Couldn't rename it. Try again?");
    await refresh(); // new name on Profile, Settings and the chat header
    onDone('House renamed');
  }

  return (
    <View style={s.page}>
      <TopBar
        title="House name"
        left={{ label: 'Settings', onPress: onBack }}
        right={{ label: saving ? 'Saving…' : 'Save', onPress: save, disabled: !canSave }}
      />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Section footer="Everyone in the house sees the new name, and the chat shows who changed it.">
          <Field
            placeholder="e.g. The Den"
            value={name}
            onChangeText={setName}
            autoFocus
            autoCapitalize="words"
            maxLength={40}
            returnKeyType="done"
            onSubmitEditing={save}
          />
        </Section>
        {error !== '' && (
          <ThemedText type="small" style={[s.error, { color: theme.danger }]}>
            {error}
          </ThemedText>
        )}
      </ScrollView>
    </View>
  );
}

export function DeleteHousePage({ onBack, onDeleted }: { onBack: () => void; onDeleted: () => void }) {
  const theme = useTheme();
  const { household, refresh } = useHousehold();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // 1. the button only works once you've typed the exact name
  const name = household?.name ?? '';
  const matches = typed.trim().toLowerCase() === name.trim().toLowerCase() && name !== '';

  async function deleteIt() {
    if (!matches || busy) return;
    setBusy(true);
    const { error } = await supabase.rpc('delete_household');
    setBusy(false);
    if (error) return setError("Couldn't delete it. Only the owner can.");
    onDeleted(); // close Settings
    refresh(); // the app sees "no house" and shows the setup screen
  }

  return (
    <View style={s.page}>
      <TopBar title="Delete house" left={{ label: 'Settings', onPress: onBack }} />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        {/* 2. what this really does */}
        <View style={[styles.warning, { backgroundColor: theme.backgroundElement }]}>
          <SymbolView name="exclamationmark.triangle.fill" size={30} tintColor={theme.danger} />
          <ThemedText style={styles.warningTitle}>This deletes {name} for everyone</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            All chores, the shopping list, the chat, photos and vibes are gone for good, and
            everyone is taken out of the house. If you just want to go, use Leave house instead.
          </ThemedText>
        </View>

        {/* 3. type the name to unlock the button */}
        <Section title={`Type "${name}" to confirm`}>
          <Field
            placeholder={name}
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Section>

        <Pressable
          onPress={deleteIt}
          disabled={!matches || busy}
          style={[styles.button, { backgroundColor: theme.danger, opacity: matches ? 1 : 0.35 }]}>
          <ThemedText style={styles.buttonText}>{busy ? 'Deleting…' : 'Delete house forever'}</ThemedText>
        </Pressable>
        {error !== '' && (
          <ThemedText type="small" style={[s.error, { color: theme.danger }]}>
            {error}
          </ThemedText>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  warning: { alignItems: 'center', gap: Spacing.two, padding: Spacing.four, borderRadius: 22 },
  warningTitle: { fontWeight: 800, fontFamily: Fonts.rounded, fontSize: 18, textAlign: 'center' },
  button: { height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontWeight: 800, fontFamily: Fonts.rounded },
});
