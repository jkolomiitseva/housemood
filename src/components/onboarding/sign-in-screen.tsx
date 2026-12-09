/*
  SIGN-IN SCREEN: shown when nobody is signed in.
  One screen with two modes:
  - "Sign in"  -> email + password for people who already have an account.
  - "Sign up"  -> also asks for first and last name (2+ letters each), and shows a
                  live password strength bar + checklist. Sign up only works when
                  the password meets every rule.
  The password box has a Show/Hide button so you can check what you typed.
  After success, useSession() notices and the app switches to the tabs.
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
import { checkPassword } from '@/lib/password-strength';
import { supabase } from '@/lib/supabase';

export function SignInScreen() {
  const theme = useTheme();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const strength = checkPassword(password);
  const isSignUp = mode === 'signUp';

  // The button is only tappable when everything needed is filled in.
  // Names need at least 2 letters so roommates know who you really are.
  const namesOk = firstName.trim().length >= 2 && lastName.trim().length >= 2;
  const canSubmit = isSignUp
    ? namesOk && email !== '' && strength.allMet
    : email !== '' && password !== '';

  async function handleSubmit() {
    setBusy(true);
    if (isSignUp) {
      const first = firstName.trim();
      const last = lastName.trim();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { first_name: first, last_name: last, display_name: `${first} ${last}` },
        },
      });
      setBusy(false);
      if (error) return Alert.alert('Oops', error.message);
      // No session yet means Supabase sent a confirmation email first.
      if (!data.session) {
        Alert.alert('Check your email', 'Tap the link we sent you, then sign in here.');
        setMode('signIn');
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      setBusy(false);
      if (error) Alert.alert('Oops', error.message);
    }
  }

  const inputStyle = [
    styles.input,
    { backgroundColor: theme.backgroundElement, color: theme.text },
  ];

  // Bar color: red when weak, orange in the middle, green when strong.
  const barColor =
    strength.score <= 1 ? theme.danger : strength.score <= 3 ? theme.accent : theme.success;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.form}>
          <ThemedText type="subtitle">Housemood</ThemedText>
          <ThemedText themeColor="textSecondary">
            {isSignUp ? 'Create your account' : 'Welcome back!'}
          </ThemedText>

          {isSignUp && (
            <View style={styles.row}>
              <TextInput
                style={[inputStyle, styles.half]}
                placeholder="First name"
                placeholderTextColor={theme.textSecondary}
                textContentType="givenName"
                value={firstName}
                onChangeText={setFirstName}
              />
              <TextInput
                style={[inputStyle, styles.half]}
                placeholder="Last name"
                placeholderTextColor={theme.textSecondary}
                textContentType="familyName"
                value={lastName}
                onChangeText={setLastName}
              />
            </View>
          )}
          <TextInput
            style={inputStyle}
            placeholder="Email"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            keyboardType="email-address"
            textContentType="emailAddress"
            value={email}
            onChangeText={setEmail}
          />
          {/* Password box with a Show/Hide button inside it. */}
          <View style={[styles.passwordBox, { backgroundColor: theme.backgroundElement }]}>
            <TextInput
              style={[styles.input, styles.passwordInput, { color: theme.text }]}
              placeholder="Password"
              placeholderTextColor={theme.textSecondary}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              textContentType={isSignUp ? 'newPassword' : 'password'}
              value={password}
              onChangeText={setPassword}
            />
            <Pressable onPress={() => setShowPassword(!showPassword)} style={styles.showButton}>
              <ThemedText type="small" style={{ color: theme.accent, fontWeight: 700 }}>
                {showPassword ? 'Hide' : 'Show'}
              </ThemedText>
            </Pressable>
          </View>

          {isSignUp && (firstName !== '' || lastName !== '') && !namesOk && (
            <ThemedText type="small" themeColor="textSecondary">
              Please use your full first and last name (2+ letters each).
            </ThemedText>
          )}

          {isSignUp && password !== '' && (
            <View style={styles.strength}>
              {/* The bar: 4 segments, one fills in for each rule met. */}
              <View style={styles.bar}>
                {[0, 1, 2, 3].map((i) => (
                  <View
                    key={i}
                    style={[
                      styles.segment,
                      { backgroundColor: i < strength.score ? barColor : theme.backgroundSelected },
                    ]}
                  />
                ))}
              </View>
              <ThemedText type="small" style={{ color: barColor }}>
                {strength.label}
              </ThemedText>
              {strength.rules.map((rule) => (
                <ThemedText
                  key={rule.label}
                  type="small"
                  style={{ color: rule.met ? theme.success : theme.textSecondary }}>
                  {rule.met ? '✓' : '○'} {rule.label}
                </ThemedText>
              ))}
            </View>
          )}

          <Pressable
            style={[
              styles.button,
              { backgroundColor: theme.accent, opacity: canSubmit ? 1 : 0.4 },
            ]}
            onPress={handleSubmit}
            disabled={busy || !canSubmit}>
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <ThemedText style={styles.buttonText}>
                {isSignUp ? 'Sign up' : 'Sign in'}
              </ThemedText>
            )}
          </Pressable>

          <Pressable onPress={() => setMode(isSignUp ? 'signIn' : 'signUp')}>
            <ThemedText themeColor="textSecondary" style={styles.switchText}>
              {isSignUp ? 'Already have an account? Sign in' : 'New here? Create an account'}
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
  row: { flexDirection: 'row', gap: Spacing.two },
  half: { flex: 1 },
  input: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 14,
    fontSize: 16,
  },
  passwordBox: { flexDirection: 'row', alignItems: 'center', borderRadius: Spacing.three },
  passwordInput: { flex: 1 },
  showButton: { paddingHorizontal: Spacing.three, paddingVertical: 14 },
  strength: { gap: Spacing.one },
  bar: { flexDirection: 'row', gap: Spacing.one, marginBottom: Spacing.one },
  segment: { flex: 1, height: 4, borderRadius: 2 },
  button: {
    borderRadius: Spacing.three,
    paddingVertical: 14,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontWeight: 700 },
  switchText: { textAlign: 'center' },
});