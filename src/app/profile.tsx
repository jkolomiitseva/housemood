/*
  PROFILE SCREEN (fourth tab), Instagram-style.
  Shows your avatar (your initials for now), your name and email,
  your household with its invite code + a Share button, and Sign out.
  Later: real profile photo + a gear that opens Settings.
  - useSession() tells us who is signed in.
  - useHousehold() tells us which household you're in.
  - We read your name from the "profiles" table in Supabase.
*/
import { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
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
  const { household } = useHousehold(session?.user.id);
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

  // Opens the phone's share sheet (Messages, WhatsApp, Instagram...).
  function shareInvite() {
    if (!household) return;
    Share.share({
      message: `Join our home "${household.name}" on Housemood! Use invite code: ${household.invite_code}`,
    });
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
            <ThemedText style={[styles.code, { color: theme.accent }]}>
              {household.invite_code}
            </ThemedText>
            <Pressable
              style={[styles.button, { backgroundColor: theme.accent }]}
              onPress={shareInvite}>
              <ThemedText style={styles.buttonText}>Invite roommates</ThemedText>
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
  code: { fontSize: 28, lineHeight: 36, fontWeight: 700, letterSpacing: 6 },
  button: { borderRadius: Spacing.three, paddingVertical: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 700 },
});