/*
  PROFILE SCREEN (fourth tab): you and your home, at a glance.
  1. Top: the gear (opens Settings).
  2. You: big avatar with a camera badge (photos come soon), your name,
     email, and your vibe this week. Tap the vibe to change it.
  3. Your stats: points, chores done and things bought. Tap "This week" /
     "Since joining" to switch (the database counts it, see partV.sql).
     Leave the house and come back = a fresh start.
  4. Your home card: "Lives at <house>" (tap to rename), a ⋯ menu
     (rename, roommates, invite, leave), everyone's
     avatars (tap to see the roommates list), and
     "Invite roommates" (anyone can invite). The code is never shown on
     screen; the button gets a fresh one and opens Share.
  5. "On Housemood since" at the bottom.
  Leaving the house now lives in Settings > Your home.
*/
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionSheet, type SheetSpec, Toast } from '@/components/ui/action-sheet';
import { Avatar } from '@/components/ui/avatar';
import { RoommatesSheet } from '@/components/house/roommates-sheet';
import { SettingsScreen } from '@/components/settings/settings-screen';
import { ThemedText } from '@/components/ui/themed-text';
import { ThemedView } from '@/components/ui/themed-view';
import { VibeSheet } from '@/components/house/vibe-sheet';
import { Fonts, Spacing } from '@/constants/theme';
import { useChores } from '@/hooks/use-chores';
import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { useShopping } from '@/hooks/use-shopping';
import { useTheme } from '@/hooks/use-theme';
import { useVibes } from '@/hooks/use-vibes';
import { vibeColor } from '@/lib/vibes';
import { supabase } from '@/lib/supabase';

type Stats = {
  week_points: number;
  week_chores: number;
  week_bought: number;
  all_points: number;
  all_chores: number;
  all_bought: number;
};

export default function ProfileScreen() {
  const theme = useTheme();
  const { session } = useSession();
  const { household, refresh } = useHousehold();
  const { chores, roommates, reload: reloadChores } = useChores();
  const { purchases } = useShopping();
  const { vibes, myVibe, setMyVibe } = useVibes();
  const myId = session?.user.id;

  const [name, setName] = useState('');
  const [settingsOpen, setSettingsOpen] = useState<false | 'main' | 'house'>(false);
  const [vibeOpen, setVibeOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [menu, setMenu] = useState<SheetSpec | null>(null);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const say = (text: string) => setToast({ text, key: Date.now() });

  // 1. my name, from my row in "profiles"
  useEffect(() => {
    if (!myId) return;
    supabase
      .from('profiles')
      .select('display_name')
      .eq('id', myId)
      .single()
      .then(({ data }) => setName(data?.display_name ?? ''));
  }, [myId]);

  // 2. my stats from the database, counted again whenever chores or shopping change
  const [stats, setStats] = useState<Stats | null>(null);
  const [range, setRange] = useState<'week' | 'all'>('week');
  useEffect(() => {
    supabase.rpc('my_house_stats').then(({ data }) => setStats(data));
  }, [chores, purchases]);
  const pick = (week: keyof Stats, all: keyof Stats) => stats?.[range === 'week' ? week : all] ?? 0;
  const points = pick('week_points', 'all_points');
  const choresDone = pick('week_chores', 'all_chores');
  const bought = pick('week_bought', 'all_bought');

  // 3. invite: ask the database for a working code, then open Share
  async function shareInvite() {
    if (!household) return;
    const { data: code, error } = await supabase.rpc('share_invite_code', { hid: household.id });
    if (error) return say("Couldn't get an invite code. Try again?");
    Share.share({
      message: `Join our home "${household.name}" on Housemood! Use invite code ${code} (works for 7 days).`,
    });
  }

  // 3b. the ⋯ on the home card: everything about the house in one place
  function openHouseMenu() {
    if (!household) return;
    setMenu({
      title: household.name,
      options: [
        { label: 'Rename house', icon: 'pencil', run: () => setSettingsOpen('house') },
        { label: 'See roommates', icon: 'person.2', run: () => setPeopleOpen(true) },
        { label: 'Invite roommates', icon: 'person.badge.plus', run: shareInvite },
        {
          label: 'Leave house',
          icon: 'door.left.hand.open',
          destructive: true,
          run: () => setTimeout(confirmLeave, 300), // second sheet after the first is gone
        },
      ],
    });
  }

  // leaving asks once more
  function confirmLeave() {
    if (!household) return;
    setMenu({
      title: `Leave ${household.name}?`,
      message: "You'll need a new invite to come back. Your open chores go back to \"anyone\".",
      options: [
        {
          label: 'Leave house',
          icon: 'door.left.hand.open',
          destructive: true,
          run: async () => {
            const { error } = await supabase.rpc('leave_household');
            if (error) return say("Couldn't leave. Try again?");
            refresh(); // the app shows the setup screen
          },
        },
      ],
    });
  }

  // "November 2026"
  const memberSince = session?.user.created_at
    ? new Date(session.user.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : '';
  const others = roommates.filter((r) => r.user_id !== myId);
  const vibeTint = myVibe ? vibeColor(myVibe, theme.accent) : theme.accent;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.flex} edges={['top']}>
        {/* 1. gear */}
        <View style={styles.topRow}>
          <Pressable
            onPress={() => setSettingsOpen('main')}
            hitSlop={12}
            accessibilityLabel="Settings"
            style={[styles.gear, { backgroundColor: theme.backgroundElement }]}>
            <SymbolView name="gearshape.fill" size={18} tintColor={theme.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* 2. you */}
          <View style={styles.me}>
            <Pressable onPress={() => say('Profile photos are coming soon')}>
              <View style={[styles.avatarRing, { borderColor: theme.accent }]}>
                <Avatar name={name} size={104} />
              </View>
              <View
                style={[
                  styles.cameraBadge,
                  { backgroundColor: theme.accent, borderColor: theme.background },
                ]}>
                <SymbolView name="camera.fill" size={14} tintColor="#fff" />
              </View>
            </Pressable>
            <ThemedText style={styles.name}>{name || 'Your profile'}</ThemedText>
            <ThemedText themeColor="textSecondary">{session?.user.email}</ThemedText>

            {/* vibe chip in the vibe's own color: tap to set or change it */}
            <Pressable
              onPress={() => setVibeOpen(true)}
              style={({ pressed }) => [styles.vibe, { borderColor: vibeTint }, pressed && styles.pressed]}>
              <View style={[styles.vibeTint, { backgroundColor: vibeTint }]} />
              <ThemedText type="small" style={[styles.vibeSmall, { color: vibeTint }]}>
                THIS WEEK
              </ThemedText>
              <ThemedText style={[styles.vibeText, { color: vibeTint }]}>
                {myVibe ? `${myVibe.emoji}  ${myVibe.label}` : '✨  Set your vibe'}
              </ThemedText>
              <SymbolView name="chevron.right" size={11} tintColor={vibeTint} />
            </Pressable>
            {myVibe?.note ? (
              <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
                “{myVibe.note}”
              </ThemedText>
            ) : null}
          </View>

          {/* 3. my stats, with a small This week / Since joining switch */}
          <View style={[styles.statsCard, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.switch, { backgroundColor: theme.backgroundSelected }]}>
              {(['week', 'all'] as const).map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setRange(r)}
                  style={[styles.switchPart, range === r && { backgroundColor: theme.background }]}>
                  <ThemedText
                    type="small"
                    style={[styles.switchText, { color: range === r ? theme.text : theme.textSecondary }]}>
                    {r === 'week' ? 'This week' : `Since joining`}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
            <View style={styles.stats}>
              <Stat value={points} label="points" />
              <View style={[styles.statLine, { backgroundColor: theme.backgroundSelected }]} />
              <Stat value={choresDone} label={choresDone === 1 ? 'chore done' : 'chores done'} />
              <View style={[styles.statLine, { backgroundColor: theme.backgroundSelected }]} />
              <Stat value={bought} label={bought === 1 ? 'thing bought' : 'things bought'} />
            </View>
          </View>

          {/* 4. your home */}
          {household && (
            <View style={[styles.home, { backgroundColor: theme.accent }]}>
              <SymbolView
                name="house.fill"
                size={150}
                tintColor="rgba(255,255,255,0.12)"
                style={styles.watermark}
              />
              <View style={styles.homeTop}>
                <ThemedText style={styles.homeSmall}>LIVES AT</ThemedText>
                <Pressable
                  onPress={openHouseMenu}
                  hitSlop={10}
                  accessibilityLabel="House options"
                  style={styles.more}>
                  <SymbolView name="ellipsis" size={16} tintColor="#fff" />
                </Pressable>
              </View>
              {/* tap the name (or the pencil) to rename the house */}
              <Pressable
                onPress={() => setSettingsOpen('house')}
                hitSlop={6}
                accessibilityLabel="Rename the house"
                style={styles.homeNameRow}>
                <ThemedText style={styles.homeName} numberOfLines={1}>
                  {household.name}
                </ThemedText>
                <SymbolView name="pencil" size={15} tintColor="rgba(255,255,255,0.85)" />
              </Pressable>

              {/* everyone's faces, overlapping a little */}
              <Pressable
                onPress={() => setPeopleOpen(true)}
                accessibilityLabel="See your roommates"
                style={({ pressed }) => [styles.faces, pressed && styles.pressed]}>
                {roommates.slice(0, 5).map((r, i) => (
                  <View key={r.user_id} style={[styles.face, { marginLeft: i === 0 ? 0 : -10 }]}>
                    <Avatar name={r.display_name} size={30} />
                  </View>
                ))}
                <ThemedText style={styles.facesText}>
                  {others.length === 0
                    ? 'Just you so far'
                    : `You + ${others.length} roommate${others.length === 1 ? '' : 's'}`}
                </ThemedText>
                <SymbolView name="chevron.right" size={12} tintColor="rgba(255,255,255,0.85)" />
              </Pressable>

              <Pressable
                onPress={shareInvite}
                style={({ pressed }) => [styles.invite, pressed && styles.pressed]}>
                <SymbolView name="person.badge.plus" size={17} tintColor={theme.accent} />
                <ThemedText style={[styles.inviteText, { color: theme.accent }]}>
                  Invite roommates
                </ThemedText>
              </Pressable>
            </View>
          )}

          {/* 5. member since */}
          {memberSince !== '' && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.footer}>
              On Housemood since {memberSince}
            </ThemedText>
          )}
        </ScrollView>
      </SafeAreaView>

      <SettingsScreen
        open={settingsOpen !== false}
        startPage={settingsOpen === 'house' ? 'house' : undefined}
        onClose={() => setSettingsOpen(false)}
        name={name}
        email={session?.user.email}
        myId={myId}
        onNameChanged={setName}
      />
      <VibeSheet
        key={myVibe?.updated_at ?? 'none'}
        visible={vibeOpen}
        current={myVibe}
        onClose={() => setVibeOpen(false)}
        onSave={setMyVibe}
      />
      {household && (
        <RoommatesSheet
          open={peopleOpen}
          onClose={() => setPeopleOpen(false)}
          houseName={household.name}
          houseId={household.id}
          roommates={roommates}
          vibes={vibes}
          myId={myId}
          myRole={household.role}
          onChanged={reloadChores}
        />
      )}
      <ActionSheet spec={menu} onClose={() => setMenu(null)} />
      <Toast toast={toast} />
    </ThemedView>
  );
}

// one number in the "this week" card
function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <ThemedText style={styles.statValue}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={styles.statLabel}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  topRow: { alignItems: 'flex-end', paddingHorizontal: Spacing.four, paddingTop: Spacing.two },
  gear: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.three },
  me: { alignItems: 'center', gap: 6 },
  avatarRing: { padding: 4, borderRadius: 60, borderWidth: 2.5 },
  cameraBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: 800,
    fontFamily: Fonts.rounded,
    marginTop: Spacing.two,
    textAlign: 'center',
  },
  vibe: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: Spacing.two,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 22,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  vibeTint: { ...StyleSheet.absoluteFill, opacity: 0.14 },
  vibeSmall: { fontSize: 10, lineHeight: 14, fontWeight: 800, letterSpacing: 0.8 },
  vibeText: { fontWeight: 700, fontFamily: Fonts.rounded },
  note: { fontStyle: 'italic', textAlign: 'center', paddingHorizontal: Spacing.four },
  statsCard: { borderRadius: 22, padding: Spacing.two, paddingBottom: Spacing.three, gap: Spacing.three, marginTop: Spacing.two },
  switch: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  switchPart: { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10 },
  switchText: { fontWeight: 700, fontFamily: Fonts.rounded },
  stats: { flexDirection: 'row', alignItems: 'center' },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 24, lineHeight: 30, fontWeight: 800, fontFamily: Fonts.rounded },
  statLabel: { fontSize: 12, lineHeight: 16 },
  statLine: { width: 1, height: 32 },
  footer: { textAlign: 'center' },
  home: {
    borderRadius: 28,
    padding: Spacing.four,
    gap: 4,
    overflow: 'hidden',
    marginTop: Spacing.two,
  },
  watermark: { position: 'absolute', right: -24, top: -16, width: 150, height: 150 },
  homeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  more: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  homeSmall: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: 700, letterSpacing: 1 },
  homeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', maxWidth: '100%' },
  homeName: {
    flexShrink: 1,
    color: '#fff',
    fontSize: 28,
    lineHeight: 34,
    fontWeight: 800,
    fontFamily: Fonts.rounded,
  },
  faces: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.two },
  face: { borderRadius: 17, borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)' },
  facesText: { color: '#fff', marginLeft: Spacing.two, marginRight: 4, fontWeight: 600 },
  invite: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: Spacing.three,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#fff',
  },
  inviteText: { fontWeight: 700, fontFamily: Fonts.rounded },
  pressed: { opacity: 0.7 },
});
