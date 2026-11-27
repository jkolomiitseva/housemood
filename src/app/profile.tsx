/*
  PROFILE SCREEN (fourth tab), Instagram-style.
  Shows your avatar (first letter of your name for now), your name and email,
  and a Sign out button. Later: real profile photo + a gear that opens Settings.
  - useSession() tells us who is signed in.
  - We read your name from the "profiles" table in Supabase.
*/
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase';

export default function ProfileScreen() {
  const theme = useTheme();
  const { session } = useSession();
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

  const initial = (name || session?.user.email || '?').charAt(0).toUpperCase();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
            <ThemedText style={styles.avatarText}>{initial}</ThemedText>
          </View>
          <ThemedText type="subtitle">{name || 'Your profile'}</ThemedText>
          <ThemedText themeColor="textSecondary">{session?.user.email}</ThemedText>
        </View>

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
  safeArea: { flex: 1, paddingHorizontal: Spacing.four, gap: Spacing.five },
  header: { alignItems: 'center', gap: Spacing.two, marginTop: Spacing.five },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontSize: 40, lineHeight: 48, fontWeight: 700 },
  button: { borderRadius: Spacing.three, paddingVertical: 14, alignItems: 'center' },
});