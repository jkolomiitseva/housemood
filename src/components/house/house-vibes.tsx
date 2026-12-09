/*
  House vibes: the card at the top of Today.
  A row of everyone in the house (you first): their initials in a circle,
  with their vibe emoji as a little badge and its label under their name.
  Anyone in Away mode moves to the end, grayed out, with ✈️ and "Away until
  Sat". Tap a roommate to see their vibe and note underneath. Tap yourself to change your vibe. If you haven't set
  one this week, the card asks you to first.
*/
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import { awayText, isAway, type Roommate } from '@/hooks/use-chores';
import { useTheme } from '@/hooks/use-theme';
import type { Vibe } from '@/hooks/use-vibes';
import { timeAgo } from '@/lib/dates';
import { presetFor } from '@/lib/vibes';

type Props = {
  roommates: Roommate[];
  vibes: Vibe[];
  myId: string | undefined;
  onEditMine: () => void;
};

// "Julia Kolomiitseva" -> "JK"
function initialsOf(name: string) {
  return (
    name
      .split(' ')
      .filter((w) => w !== '')
      .map((w) => w[0].toUpperCase())
      .slice(0, 2)
      .join('') || '?'
  );
}

export function HouseVibes({ roommates, vibes, myId, onEditMine }: Props) {
  const theme = useTheme();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // 1. me first, then everyone home, then whoever's away (grayed out at the end)
  const people = [...roommates].sort(
    (a, b) =>
      Number(isAway(a)) - Number(isAway(b)) ||
      (a.user_id === myId ? -1 : b.user_id === myId ? 1 : 0),
  );
  const vibeOf = (userId: string) => vibes.find((v) => v.user_id === userId) ?? null;
  const myVibe = myId ? vibeOf(myId) : null;
  const selected = people.find((p) => p.user_id === selectedId) ?? null;
  const selectedVibe = selected ? vibeOf(selected.user_id) : null;

  // 2. one person: initials circle + vibe badge + first name
  function renderPerson(person: Roommate) {
    const isMe = person.user_id === myId;
    const vibe = vibeOf(person.user_id);
    const isSelected = person.user_id === selectedId;
    const away = isAway(person);
    return (
      <Pressable
        key={person.user_id}
        onPress={() => (isMe ? onEditMine() : setSelectedId(isSelected ? null : person.user_id))}
        style={[styles.person, away && styles.away]}>
        <View
          style={[
            styles.avatar,
            {
              backgroundColor: vibe && !away ? theme.accent : theme.backgroundSelected,
              borderColor: isSelected ? theme.text : 'transparent',
            },
          ]}>
          <ThemedText style={styles.initials}>{initialsOf(person.display_name)}</ThemedText>
          <View style={[styles.badge, { backgroundColor: theme.background }]}>
            <ThemedText style={styles.badgeEmoji}>{away ? '✈️' : vibe ? vibe.emoji : '💤'}</ThemedText>
          </View>
        </View>
        <ThemedText type="small" numberOfLines={1} style={styles.name}>
          {isMe ? 'You' : person.display_name.split(' ')[0] || 'Roommate'}
        </ThemedText>
        {/* the label too, so nobody has to guess what an emoji means */}
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.label}>
          {away ? awayText(person.away_until!) : vibe ? vibe.label : 'No vibe yet'}
        </ThemedText>
      </Pressable>
    );
  }

  // 3. the card
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
      <View style={styles.header}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          HOUSE VIBES
        </ThemedText>
        {myVibe && (
          <Pressable onPress={onEditMine} hitSlop={10}>
            <ThemedText type="small" style={{ color: theme.accent, fontWeight: 700 }}>
              Change mine
            </ThemedText>
          </Pressable>
        )}
      </View>

      {/* haven't picked this week? ask first */}
      {!myVibe && (
        <Pressable onPress={onEditMine} style={[styles.prompt, { backgroundColor: theme.accent }]}>
          <ThemedText style={styles.promptTitle}>What's your vibe this week?</ThemedText>
          <ThemedText type="small" style={styles.promptText}>
            Takes 5 seconds. Lets everyone know when to say hi.
          </ThemedText>
        </Pressable>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}>
        {people.map(renderPerson)}
      </ScrollView>

      {/* the roommate you tapped */}
      {selected && (
        <View style={[styles.detail, { backgroundColor: theme.background }]}>
          {isAway(selected) ? (
            <>
              <ThemedText type="smallBold">
                ✈️ {selected.display_name.split(' ')[0]} is {awayText(selected.away_until!, true).replace('Away ', 'away ')}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Turns and suggestions skip them until they're back.
              </ThemedText>
            </>
          ) : selectedVibe ? (
            <>
              <ThemedText type="smallBold">
                {selected.display_name.split(' ')[0]} is {selectedVibe.emoji} {selectedVibe.label}
              </ThemedText>
              {selectedVibe.note !== '' && <ThemedText>“{selectedVibe.note}”</ThemedText>}
              <ThemedText type="small" themeColor="textSecondary">
                {presetFor(selectedVibe)?.hint ?? 'Their own vibe'} · updated{' '}
                {timeAgo(selectedVibe.updated_at)}
              </ThemedText>
            </>
          ) : (
            <ThemedText themeColor="textSecondary">
              {selected.display_name.split(' ')[0]} hasn't set a vibe this week.
            </ThemedText>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.three },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  prompt: { borderRadius: Spacing.three, padding: Spacing.three, gap: 2 },
  promptTitle: { color: '#fff', fontWeight: 700 },
  promptText: { color: '#fff', opacity: 0.9 },
  row: { gap: Spacing.three },
  person: { alignItems: 'center', width: 80, gap: 2 },
  away: { opacity: 0.45 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: '#fff', fontWeight: 700, fontSize: 18 },
  badge: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeEmoji: { fontSize: 15, lineHeight: 20 },
  name: { maxWidth: 80, marginTop: Spacing.one },
  label: { maxWidth: 80, fontSize: 12, lineHeight: 16 },
  detail: { borderRadius: Spacing.three, padding: Spacing.three, gap: Spacing.one },
});
