/*
  SETTINGS > ACCOUNT pages: Name, Email, Password, Phone number.
  - Name: first + last, both needed (same rule as sign-up).
  - Email and Password ask for your CURRENT password first, so someone who
    picks up your unlocked phone can't take over your account.
  - Email: if Supabase wants the new address confirmed, we show
    "check your inbox" instead of changing it right away.
  - Phone: a preview of how it will look. Texting codes needs a paid SMS
    service, so nothing is sent in the beta.
*/
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  Divider,
  Field,
  looksLikeEmail,
  PasswordField,
  Section,
  settingsStyles as s,
  StrengthMeter,
  TopBar,
} from '@/components/settings/ui';
import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { checkPassword } from '@/lib/password-strength';
import { supabase } from '@/lib/supabase';

type PageProps = { onBack: () => void; onDone: (toast: string) => void };

// is this really you? signing in again with the same password tells us
async function passwordIsRight(email: string | undefined, password: string) {
  if (!email) return false;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return !error;
}

// one red line under the boxes
function ErrorText({ text }: { text: string }) {
  const theme = useTheme();
  if (!text) return null;
  return (
    <ThemedText type="small" style={[s.error, { color: theme.danger }]}>
      {text}
    </ThemedText>
  );
}

// ---------- NAME ----------

// "Julia Kolomiitseva" -> first "Julia", last "Kolomiitseva"
function splitName(full: string) {
  const [first = '', ...rest] = full.trim().split(/\s+/);
  return { first, last: rest.join(' ') };
}

export function NamePage({
  name,
  myId,
  onBack,
  onSaved,
}: { name: string; myId: string | undefined; onBack: () => void; onSaved: (name: string) => void }) {
  // 1. start with the name you have now
  const [first, setFirst] = useState(splitName(name).first);
  const [last, setLast] = useState(splitName(name).last);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // 2. both names needed, and only save a real change
  const full = `${first.trim()} ${last.trim()}`;
  const canSave = first.trim() !== '' && last.trim() !== '' && full !== name.trim() && !saving;

  // 3. save to your row in "profiles" (the database only lets you edit your own)
  async function save() {
    if (!canSave || !myId) return;
    setSaving(true);
    setError('');
    const { error } = await supabase.from('profiles').update({ display_name: full }).eq('id', myId);
    setSaving(false);
    if (error) return setError("Couldn't save. Check your connection and try again.");
    onSaved(full);
  }

  return (
    <View style={s.page}>
      <TopBar
        title="Name"
        left={{ label: 'Settings', onPress: onBack }}
        right={{ label: saving ? 'Saving…' : 'Save', onPress: save, disabled: !canSave }}
      />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Section footer="Your roommates see this name on chores, in the chat and on Today.">
          <Field
            placeholder="First name"
            value={first}
            onChangeText={setFirst}
            autoFocus
            autoCapitalize="words"
            textContentType="givenName"
            maxLength={40}
          />
          <Divider />
          <Field
            placeholder="Last name"
            value={last}
            onChangeText={setLast}
            autoCapitalize="words"
            textContentType="familyName"
            returnKeyType="done"
            onSubmitEditing={save}
            maxLength={40}
          />
        </Section>
        <ErrorText text={error} />
      </ScrollView>
    </View>
  );
}

// ---------- EMAIL ----------

export function EmailPage({ email, onBack, onDone }: PageProps & { email: string | undefined }) {
  const theme = useTheme();
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null); // "check your inbox" screen

  const clean = newEmail.trim().toLowerCase();
  const canSave = looksLikeEmail(clean) && clean !== email && password !== '' && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError('');
    // 1. make sure it's really you
    if (!(await passwordIsRight(email, password))) {
      setSaving(false);
      return setError("That password isn't right.");
    }
    // 2. ask Supabase to change it
    const { data, error } = await supabase.auth.updateUser({ email: clean });
    setSaving(false);
    if (error) return setError(error.message);
    // 3. changed right away, or waiting for you to tap the link in the email?
    if (data.user?.email === clean) onDone('Email changed');
    else setSentTo(clean);
  }

  // waiting for the confirmation link
  if (sentTo) {
    return (
      <View style={s.page}>
        <TopBar title="Email" right={{ label: 'Done', onPress: onBack }} />
        <View style={styles.sent}>
          <ThemedText style={styles.bigEmoji}>📬</ThemedText>
          <ThemedText type="subtitle" style={styles.center}>
            Check your inbox
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.center}>
            We sent a link to <ThemedText type="smallBold">{sentTo}</ThemedText>. Tap it to finish.
            Until then, you still sign in with {email}.
          </ThemedText>
        </View>
      </View>
    );
  }

  return (
    <View style={s.page}>
      <TopBar
        title="Email"
        left={{ label: 'Settings', onPress: onBack }}
        right={{ label: saving ? 'Saving…' : 'Save', onPress: save, disabled: !canSave }}
      />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Section title="CURRENT EMAIL">
          <Field value={email} editable={false} style={{ color: theme.textSecondary }} />
        </Section>
        <Section
          title="NEW EMAIL"
          footer="To keep your account safe, enter your password. We may send a link to the new address to confirm it's yours.">
          <Field
            placeholder="name@example.com"
            value={newEmail}
            onChangeText={setNewEmail}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          <Divider />
          <PasswordField
            placeholder="Current password"
            value={password}
            onChangeText={setPassword}
            textContentType="password"
            returnKeyType="done"
            onSubmitEditing={save}
          />
        </Section>
        <ErrorText text={error} />
      </ScrollView>
    </View>
  );
}

// ---------- PASSWORD ----------

export function PasswordPage({ email, onBack, onDone }: PageProps & { email: string | undefined }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const canSave = current !== '' && checkPassword(next).allMet && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setError('');
    // 1. make sure it's really you
    if (!(await passwordIsRight(email, current))) {
      setSaving(false);
      return setError("Your current password isn't right.");
    }
    if (next === current) {
      setSaving(false);
      return setError('Pick a password you haven’t used here before.');
    }
    // 2. set the new one (Supabase checks the same strength rules)
    const { error } = await supabase.auth.updateUser({ password: next });
    setSaving(false);
    if (error) return setError(error.message);
    onDone('Password changed');
  }

  return (
    <View style={s.page}>
      <TopBar
        title="Password"
        left={{ label: 'Settings', onPress: onBack }}
        right={{ label: saving ? 'Saving…' : 'Save', onPress: save, disabled: !canSave }}
      />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Section>
          <PasswordField
            placeholder="Current password"
            value={current}
            onChangeText={setCurrent}
            autoFocus
            textContentType="password"
          />
          <Divider />
          <PasswordField
            placeholder="New password"
            value={next}
            onChangeText={setNext}
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={save}
          />
        </Section>
        <StrengthMeter password={next} />
        <ErrorText text={error} />
      </ScrollView>
    </View>
  );
}

// ---------- PHONE (preview) ----------

// "5551234567" -> "(555) 123-4567"
function formatUS(digits: string) {
  const d = digits.slice(0, 10);
  if (d.length < 4) return d;
  if (d.length < 7) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export function PhonePage({ onBack, onDone }: PageProps) {
  const theme = useTheme();
  const [digits, setDigits] = useState('');
  const [step, setStep] = useState<'number' | 'code'>('number');
  const [code, setCode] = useState('');

  // banner on both steps, so testers know it's a preview
  const banner = (
    <View style={[styles.banner, { backgroundColor: theme.backgroundSelected }]}>
      <ThemedText type="small" themeColor="textSecondary">
        Preview: phone numbers arrive after beta, so no text is sent yet.
      </ThemedText>
    </View>
  );

  // 1. type your number
  if (step === 'number') {
    return (
      <View style={s.page}>
        <TopBar
          title="Phone number"
          left={{ label: 'Settings', onPress: onBack }}
          right={{ label: 'Next', onPress: () => setStep('code'), disabled: digits.length < 10 }}
        />
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          {banner}
          <Section footer="Add a phone number to sign in with a text code instead of a password. Roommates never see it.">
            <View style={styles.phoneRow}>
              <ThemedText style={styles.country}>🇺🇸 +1</ThemedText>
              <View style={styles.vline} />
              <Field
                placeholder="(555) 123-4567"
                value={formatUS(digits)}
                onChangeText={(t) => setDigits(t.replace(/\D/g, '').slice(0, 10))}
                autoFocus
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                style={styles.flex}
              />
            </View>
          </Section>
        </ScrollView>
      </View>
    );
  }

  // 2. type the 6-digit code (one hidden box, 6 shown squares)
  return (
    <View style={s.page}>
      <TopBar title="Enter code" left={{ label: 'Back', onPress: () => setStep('number') }} />
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        {banner}
        <ThemedText themeColor="textSecondary" style={styles.center}>
          We’d text a code to +1 {formatUS(digits)}
        </ThemedText>
        <View>
          <View style={styles.codeRow}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <View
                key={i}
                style={[
                  styles.codeBox,
                  {
                    backgroundColor: theme.backgroundElement,
                    borderColor: i === code.length ? theme.accent : 'transparent',
                  },
                ]}>
                <ThemedText type="subtitle">{code[i] ?? ''}</ThemedText>
              </View>
            ))}
          </View>
          {/* the real box is invisible and covers the squares, so tapping them opens the keyboard */}
          <Field
            value={code}
            onChangeText={(t) => {
              const c = t.replace(/\D/g, '').slice(0, 6);
              setCode(c);
              if (c.length === 6) onDone('Phone numbers are coming after beta');
            }}
            autoFocus
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            caretHidden
            style={styles.hiddenInput}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  sent: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, padding: Spacing.five },
  bigEmoji: { fontSize: 56, lineHeight: 68 },
  banner: { borderRadius: 12, padding: Spacing.three },
  phoneRow: { flexDirection: 'row', alignItems: 'center' },
  country: { paddingLeft: Spacing.three, paddingRight: Spacing.two, fontSize: 17 },
  vline: { width: StyleSheet.hairlineWidth, height: 24, backgroundColor: 'rgba(128,128,128,0.5)' },
  codeRow: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.two },
  codeBox: {
    width: 46,
    height: 56,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hiddenInput: { position: 'absolute', top: 0, left: 0, right: 0, height: '100%', opacity: 0.02 },
});
