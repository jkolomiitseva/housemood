/*
  SETTINGS > YOUR HOME pages.
  - House name: any roommate can rename the house. The chat gets a line
    like "Meow renamed the house to The Den", so it's never a secret.
  (Members, roles and removing people come in part 2.)
*/
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Field, Section, settingsStyles as s, TopBar } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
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
