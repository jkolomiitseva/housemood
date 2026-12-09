/*
  HOUSEHOLD SETUP SCREEN: shown after sign-up if you're not in a household yet.
  Two choices:
  - "Create a household" -> type a name (like "Maple St Apartment"). You become
                            the owner and can invite roommates from Profile.
  - "Join with a code"   -> type (or paste) the code a roommate sent you.
                            We first show "Join <name>? 2 members" so you can
                            check it's the right home, then you tap Join.
  Codes expire after 7 days, and too many wrong tries get blocked.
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
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/ui/themed-text';
import { ThemedView } from '@/components/ui/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

type Props = { onDone: () => void };
type Preview = { name: string; members: number };

export function HouseholdSetupScreen({ onDone }: Props) {
  const theme = useTheme();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  // After a correct code: the household we found, waiting for you to confirm.
  const [preview, setPreview] = useState<Preview | null>(null);

  const isCreate = mode === 'create';
  const canSubmit = isCreate ? text.trim().length >= 2 : text.trim().length === 6;

  async function handleSubmit() {
    setBusy(true);
    if (isCreate) {
      // .rpc() runs one of the SQL functions we wrote in schema.sql.
      const { error } = await supabase.rpc('create_household', { household_name: text.trim() });
      setBusy(false);
      if (error) return Alert.alert('Oops', error.message);
      onDone();
    } else {
      // Step 1 of joining: look the code up and show which home it is.
      const { data, error } = await supabase.rpc('preview_household', { code: text.trim() });
      setBusy(false);
      if (error) return Alert.alert('Oops', error.message);
      // preview_household gives back nothing (null) when the code is wrong or expired.
      if (!data) {
        return Alert.alert(
          "That code didn't work",
          'It may be mistyped or expired. Ask your roommate to send a fresh one.',
        );
      }
      setPreview(data);
    }
  }

  // Step 2 of joining: you confirmed, so actually join.
  async function confirmJoin() {
    setBusy(true);
    const { data, error } = await supabase.rpc('join_household', { code: text.trim() });
    setBusy(false);
    if (error) return Alert.alert('Oops', error.message);
    if (!data) return Alert.alert("That code didn't work", 'Ask your roommate for a fresh one.');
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
    setPreview(null);
  }

  // The confirm card: "Join Beacon? 2 members"
  if (preview) {
    const people = preview.members === 1 ? '1 member' : `${preview.members} members`;
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.form}>
            <ThemedText themeColor="textSecondary">You're invited to</ThemedText>
            <ThemedText type="subtitle">{preview.name}</ThemedText>
            <ThemedText themeColor="textSecondary">{people}</ThemedText>

            <Pressable
              style={[styles.button, { backgroundColor: theme.accent }]}
              onPress={confirmJoin}
              disabled={busy}>
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <ThemedText style={styles.buttonText}>Join {preview.name}</ThemedText>
              )}
            </Pressable>

            <Pressable onPress={() => setPreview(null)}>
              <ThemedText themeColor="textSecondary" style={styles.switchText}>
                Not the right home? Go back
              </ThemedText>
            </Pressable>
          </View>
        </SafeAreaView>
      </ThemedView>
    );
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
                {isCreate ? 'Create household' : 'Continue'}
              </ThemedText>
            )}
          </Pressable>

          <Pressable onPress={switchMode}>
            <ThemedText themeColor="textSecondary" style={styles.switchText}>
              {isCreate ? 'Have an invite code? Join instead' : 'Starting fresh? Create a household'}
            </ThemedText>
          </Pressable>

          <Pressable onPress={() => supabase.auth.signOut()}>
            <ThemedText themeColor="textSecondary" type="small" style={styles.switchText}>
              Not you? Sign out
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