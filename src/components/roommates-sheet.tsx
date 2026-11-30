/*
  ROOMMATES SHEET: tap the faces on Profile's home card to see who lives
  with you. Slides up from the bottom (tap outside to close).
  Each person: avatar, name, Owner/Admin badge, their vibe this week
  (in the vibe's color) and when they joined.
  (Making admins and removing people comes in Your home part 2.)
*/
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BottomSheet } from '@/components/bottom-sheet';
import { ThemedText } from '@/components/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import type { Roommate } from '@/hooks/use-chores';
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
};

export function RoommatesSheet({ open, onClose, ...rest }: Props) {
  return <BottomSheet open={open} onClose={onClose}>{() => <List {...rest} />}</BottomSheet>;
}

function List({ houseName, houseId, roommates, vibes, myId }: Omit<Props, 'open' | 'onClose'>) {
  const theme = useTheme();
  const screen = useWindowDimensions();
  const [members, setMembers] = useState<Member[]>([]);

  // 1. who lives here, their role and when they joined (owner first, then by join date)
  useEffect(() => {
    supabase
      .from('household_members')
      .select('user_id, role, joined_at')
      .eq('household_id', houseId)
      .order('joined_at')
      .then(({ data }) => {
        const order = { owner: 0, admin: 1, member: 2 };
        setMembers((data ?? []).sort((a, b) => order[a.role as Role] - order[b.role as Role]));
      });
  }, [houseId]);

  const nameOf = (id: string) => roommates.find((r) => r.user_id === id)?.display_name || 'Roommate';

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
          return (
            <View key={m.user_id} style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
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
                  Joined {joined}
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
            </View>
          );
        })}
      </ScrollView>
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
  vibeTint: { ...StyleSheet.absoluteFillObject, opacity: 0.14 },
  vibeText: { fontWeight: 600, fontSize: 12 },
});
