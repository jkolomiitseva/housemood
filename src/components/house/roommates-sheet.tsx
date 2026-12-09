/*
  ROOMMATES SHEET: tap the faces on Profile's home card to see who lives
  with you. Slides up from the bottom (tap outside to close).
  Each person: avatar, name, Owner/Admin badge, their vibe this week
  (in the vibe's color) and when they joined.
  The owner can tap someone to make them an admin (or remove admin).
  The owner can remove anyone, an admin can remove members. Removing asks
  twice, and the chat shows who removed whom (see partY.sql).
*/
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ActionSheet, type SheetOption, type SheetSpec, Toast } from '@/components/ui/action-sheet';
import { Avatar } from '@/components/ui/avatar';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { awayText, isAway, type Roommate } from '@/hooks/use-chores';
import type { Role } from '@/hooks/use-household';
import { useTheme } from '@/hooks/use-theme';
import type { Vibe } from '@/hooks/use-vibes';
import { vibeColor } from '@/lib/vibes';
import { supabase } from '@/lib/supabase';

type Member = { user_id: string; role: Role; joined_at: string };

type Props = {
  open: boolean;
  onClose: () => void;
  houseName: string;
  houseId: string;
  roommates: Roommate[]; // for names
  vibes: Vibe[]; // this week's vibes
  myId: string | undefined;
  myRole: Role;
  onChanged: () => void; // someone was removed: reload names on Profile
};

export function RoommatesSheet({ open, onClose, ...rest }: Props) {
  return <BottomSheet open={open} onClose={onClose}>{() => <List {...rest} />}</BottomSheet>;
}

function List({
  houseName,
  houseId,
  roommates,
  vibes,
  myId,
  myRole,
  onChanged,
}: Omit<Props, 'open' | 'onClose'>) {
  const theme = useTheme();
  const screen = useWindowDimensions();
  const [members, setMembers] = useState<Member[]>([]);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null);
  const say = (text: string) => setToast({ text, key: Date.now() });

  // 1. who lives here, their role and when they joined (owner first, then by join date)
  const load = useCallback(async () => {
    const { data } = await supabase
      .from('household_members')
      .select('user_id, role, joined_at')
      .eq('household_id', houseId)
      .order('joined_at');
    const order = { owner: 0, admin: 1, member: 2 };
    setMembers((data ?? []).sort((a, b) => order[a.role as Role] - order[b.role as Role]));
  }, [houseId]);
  useEffect(() => {
    load();
  }, [load]);

  const nameOf = (id: string) => roommates.find((r) => r.user_id === id)?.display_name || 'Roommate';
  const first = (id: string) => nameOf(id).split(' ')[0];

  // 2. what can I do to this person? owner: role + remove. admin: remove members.
  function canRemove(m: Member) {
    return m.user_id !== myId && (myRole === 'owner' || (myRole === 'admin' && m.role === 'member'));
  }
  function canChangeRole(m: Member) {
    return myRole === 'owner' && m.user_id !== myId && m.role !== 'owner';
  }

  // 3. tap someone -> our own sheet with the choices
  function openPerson(m: Member) {
    const options: SheetOption[] = [];
    if (canChangeRole(m)) {
      options.push(
        m.role === 'admin'
          ? { label: 'Remove admin', icon: 'star.slash', run: () => setRole(m, 'member') }
          : { label: 'Make admin', icon: 'star', run: () => setRole(m, 'admin') },
      );
    }
    if (canRemove(m)) {
      options.push({
        label: `Remove ${first(m.user_id)}`,
        icon: 'person.badge.minus',
        destructive: true,
        run: () => setTimeout(() => confirmRemove(m), 300), // second sheet after the first is gone
      });
    }
    setSheet({
      title: nameOf(m.user_id),
      message: m.role === 'admin' ? 'Admins can remove members and reset the invite code.' : undefined,
      options,
    });
  }

  async function setRole(m: Member, role: 'admin' | 'member') {
    const { error } = await supabase.rpc('set_member_role', { target: m.user_id, new_role: role });
    if (error) return say("Couldn't change that. Try again?");
    say(role === 'admin' ? `${first(m.user_id)} is now an admin` : `${first(m.user_id)} is no longer an admin`);
    load();
  }

  // 4. removing asks once more, it's a big deal
  function confirmRemove(m: Member) {
    setSheet({
      title: `Remove ${first(m.user_id)} from ${houseName}?`,
      message: 'Their open chores go back to "anyone". Everyone sees in the chat that you removed them.',
      options: [
        {
          label: 'Remove',
          icon: 'person.badge.minus',
          destructive: true,
          run: async () => {
            const { error } = await supabase.rpc('remove_member', { target: m.user_id });
            if (error) return say("Couldn't remove them. Try again?");
            say(`${first(m.user_id)} was removed`);
            load();
            onChanged();
          },
        },
      ],
    });
  }

  return (
    <View style={styles.wrap}>
      {/* 2. the house */}
      <ThemedText style={styles.title}>{houseName}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {members.length} {members.length === 1 ? 'person' : 'people'} live here
      </ThemedText>

      {/* 3. everyone */}
      <ScrollView style={{ maxHeight: screen.height * 0.55 }} contentContainerStyle={styles.list}>
        {members.map((m) => {
          const vibe = vibes.find((v) => v.user_id === m.user_id);
          const tint = vibe ? vibeColor(vibe, theme.accent) : theme.accent;
          const joined = new Date(m.joined_at).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          });
          const person = roommates.find((r) => r.user_id === m.user_id);
          const away = isAway(person);
          return (
            <Pressable
              key={m.user_id}
              disabled={!canRemove(m) && !canChangeRole(m)}
              onPress={() => openPerson(m)}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: theme.backgroundElement },
                pressed && { opacity: 0.7 },
              ]}>
              <Avatar name={nameOf(m.user_id)} size={46} />
              <View style={styles.flex}>
                <View style={styles.nameRow}>
                  <ThemedText type="smallBold" numberOfLines={1} style={styles.name}>
                    {nameOf(m.user_id)}
                    {m.user_id === myId ? ' (you)' : ''}
                  </ThemedText>
                  {m.role !== 'member' && (
                    <View style={[styles.badge, { borderColor: theme.accent }]}>
                      <ThemedText style={[styles.badgeText, { color: theme.accent }]}>
                        {m.role === 'owner' ? 'Owner' : 'Admin'}
                      </ThemedText>
                    </View>
                  )}
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  {away ? `✈️ ${awayText(person!.away_until!, true)} · ` : ''}Joined {joined}
                </ThemedText>
              </View>
              {/* their vibe, in its color */}
              {vibe && (
                <View style={styles.vibe}>
                  <View style={[styles.vibeTint, { backgroundColor: tint }]} />
                  <ThemedText type="small" style={[styles.vibeText, { color: tint }]} numberOfLines={1}>
                    {vibe.emoji} {vibe.label}
                  </ThemedText>
                </View>
              )}
              {(canRemove(m) || canChangeRole(m)) && (
                <SymbolView name="ellipsis" size={16} tintColor={theme.textSecondary} />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
      <ActionSheet spec={sheet} onClose={() => setSheet(null)} />
      <Toast toast={toast} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.three, gap: 4 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: 800, fontFamily: Fonts.rounded, textAlign: 'center' },
  center: { textAlign: 'center' },
  list: { gap: Spacing.two, paddingTop: Spacing.three, paddingBottom: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: 12, borderRadius: 20 },
  flex: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontFamily: Fonts.rounded },
  badge: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 6 },
  badgeText: { fontSize: 11, lineHeight: 16, fontWeight: 700 },
  vibe: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden', maxWidth: 130 },
  vibeTint: { ...StyleSheet.absoluteFill, opacity: 0.14 },
  vibeText: { fontWeight: 600, fontSize: 12 },
});
