/*
  HOUSEHOLD SETUP SCREEN: shown after sign-up if you're not in a household yet.
  Two choices:
  - "Create a household" -> type a name (like "Maple St Apartment"). You become
                            the owner and get a 6-letter invite code to share.
  - "Join with a code"   -> type the code a roommate sent you.
  When it works, we call onDone() so the app re-checks and opens the tabs.
*/
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

type Props = { onDone: () => void };

export function HouseholdSetupScreen({ onDone }: Props) {
  const theme = useTheme();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const isCreate = mode === 'create';
  const canSubmit = isCreate ? text.trim().length >= 2 : text.trim().length === 6;

  async function handleSubmit() {
    setBusy(true);
    // .rpc() runs one of the SQL functions we wrote in schema.sql.
    const { data, error } = isCreate
      ? await supabase.rpc('create_household', { household_name: text.trim() })
      : await supabase.rpc('join_household', { code: text.trim() });
    setBusy(false);
    if (error) return Alert.alert('Oops', error.message);
    // join_household gives back nothing (null) when the code is wrong or expired.
    if (!data) {
      return Alert.alert(
        "That code didn't work",
        'It may be mistyped or expired. Ask your roommate to send a fresh one.',
      );
    }
    onDone();
  }

  // When joining, people often paste the whole invite message.
  // This finds the 6-character code inside it, so pasting just works.
  function handleChange(value: string) {
    if (isCreate) return setText(value);
    const match = value.match(/code\s+([A-Z0-9]{6})/i);
    const code = (match ? match[1] : value).toUpperCase().replace(/[^A-Z0-9]/g, '');
    setText(code.slice(0, 6));
  }

  function switchMode() {
    setMode(isCreate ? 'join' : 'create');
    setText('');
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.form}>
          <ThemedText type="subtitle">
            {isCreate ? 'Set up your home' : 'Join your roommates'}
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            {isCreate
              ? 'Give your place a name. You can invite roommates next.'
              : 'Enter the 6-character code a roommate shared with you.'}
          </ThemedText>

          <TextInput
            style={[
              styles.input,
              isCreate ? null : styles.codeInput,
              { backgroundColor: theme.backgroundElement, color: theme.text },
            ]}
            placeholder={isCreate ? 'e.g. Maple St Apartment' : 'ABC123'}
            placeholderTextColor={theme.textSecondary}
            autoCapitalize={isCreate ? 'words' : 'characters'}
            autoCorrect={false}
            maxLength={isCreate ? 40 : undefined}
            value={text}
            onChangeText={handleChange}
          />

          <Pressable
            style={[styles.button, { backgroundColor: theme.accent, opacity: canSubmit ? 1 : 0.4 }]}
            onPress={handleSubmit}
            disabled={busy || !canSubmit}>
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <ThemedText style={styles.buttonText}>
                {isCreate ? 'Create household' : 'Join household'}
              </ThemedText>
            )}
          </Pressable>

          <Pressable onPress={switchMode}>
            <ThemedText themeColor="textSecondary" style={styles.switchText}>
              {isCreate ? 'Have an invite code? Join instead' : 'Starting fresh? Create a household'}
            </ThemedText>
          </Pressable>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, paddingHorizontal: Spacing.four },
  form: { flex: 1, justifyContent: 'center', gap: Spacing.three },
  input: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontSize: 16,
  },
  codeInput: { fontSize: 24, letterSpacing: 8, textAlign: 'center', fontWeight: 700 },
  button: { borderRadius: Spacing.three, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 700 },
  switchText: { textAlign: 'center' },
});