/*
  PROFILE SCREEN (fourth tab), Instagram-style.
  Shows your avatar (your initials for now), your name and email,
  your household with an "Invite roommates" button, a "Leave household"
  link (asks "are you sure?" first), and Sign out.
  The invite code is NOT shown on screen (so nobody can read it over your
  shoulder). Tapping the button gets a fresh, working code and opens Share.
  Later: real profile photo + a gear that opens Settings.
  - useSession() tells us who is signed in.
  - useHousehold() tells us which household you're in (shared from the layout).
  - We read your name from the "profiles" table in Supabase.
*/
import { useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const theme = useTheme();
  const { session } = useSession();
  const { household, refresh } = useHousehold();
  const [name, setName] = useState('');

  useEffect(() => {
    if (!session) return;
    // SQL equivalent: select display_name from profiles where id = <my id>
    supabase
      .from('profiles')
      .select('display_name')
      .eq('id', session.user.id)
      .single()
      .then(({ data }) => setName(data?.display_name ?? ''));
  }, [session]);

  // "Julia Kolomiitseva" -> "JK": first letter of each word, max 2.
  const initials =
    name
      .split(' ')
      .filter((word) => word !== '')
      .map((word) => word[0].toUpperCase())
      .slice(0, 2)
      .join('') || '?';

  // Ask the database for a working invite code (it makes a fresh one if the
  // old one expired), then open the phone's share sheet (Messages, WhatsApp...).
  async function shareInvite() {
    if (!household) return;
    const { data: code, error } = await supabase.rpc('share_invite_code', {
      hid: household.id,
    });
    if (error) return Alert.alert('Oops', error.message);
    Share.share({
      message: `Join our home "${household.name}" on Housemood! Use invite code ${code} (works for 7 days).`,
    });
  }

  // Ask "are you sure?" first, because leaving is a big step.
  function confirmLeave() {
    if (!household) return;
    Alert.alert(
      `Leave ${household.name}?`,
      "You'll need a new invite code to come back.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase.rpc('leave_household');
            if (error) return Alert.alert('Oops', error.message);
            refresh(); // the layout sees "no household" and shows the setup screen
          },
        },
      ],
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
            <ThemedText style={styles.avatarText}>{initials}</ThemedText>
          </View>
          <ThemedText type="subtitle">{name || 'Your profile'}</ThemedText>
          <ThemedText themeColor="textSecondary">{session?.user.email}</ThemedText>
        </View>

        {household && (
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText themeColor="textSecondary" type="small">
              YOUR HOUSEHOLD
            </ThemedText>
            <ThemedText type="smallBold">{household.name}</ThemedText>
            <Pressable
              style={[styles.button, { backgroundColor: theme.accent }]}
              onPress={shareInvite}>
              <ThemedText style={styles.buttonText}>Invite roommates</ThemedText>
            </Pressable>
            <Pressable onPress={confirmLeave} style={styles.leave}>
              <ThemedText type="small" style={{ color: theme.danger }}>
                Leave household
              </ThemedText>
            </Pressable>
          </View>
        )}

        <Pressable
          style={[styles.button, { backgroundColor: theme.backgroundElement }]}
          onPress={() => supabase.auth.signOut()}>
          <ThemedText style={{ color: theme.danger, fontWeight: 700 }}>Sign out</ThemedText>
        </Pressable>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, paddingHorizontal: Spacing.four, gap: Spacing.four },
  header: { alignItems: 'center', gap: Spacing.two, marginTop: Spacing.five },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontSize: 36, lineHeight: 44, fontWeight: 700 },
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.two },
  button: { borderRadius: Spacing.three, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 700 },
  leave: { alignItems: 'center', paddingVertical: Spacing.one },
});