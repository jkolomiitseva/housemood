/*
  House info: tap the top of the chat to open it (like group info on
  WhatsApp). It slides up as a card you can swipe down to close.
  - The house: name and how many people live there.
  - Quick buttons: Search the chat, Invite a roommate, go to the Pinned message.
  - Members: everyone in the house, who's the owner, when they joined.
  - Photos and Links ever sent in the chat. Tap a photo to see it big,
    tap a link to open it.
  - At the very bottom: Leave house (asks first), like WhatsApp's Exit group.
*/
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';

import { ActionSheet, type SheetSpec } from '@/components/ui/action-sheet';
import { Avatar } from '@/components/ui/avatar';
import { PhotoThumb } from '@/components/chat/chat-photo';
import { PhotoViewer } from '@/components/chat/photo-viewer';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ThemedText } from '@/components/ui/themed-text';
import { Spacing } from '@/constants/theme';
import type { Roommate } from '@/hooks/use-chores';
import { useHousehold } from '@/hooks/use-household';
import type { Message } from '@/hooks/use-messages';
import { useTheme } from '@/hooks/use-theme';
import { timeAgo } from '@/lib/dates';
import { smartPieces } from '@/lib/smart-text';
import { supabase } from '@/lib/supabase';

type Member = { user_id: string; role: 'owner' | 'member'; joined_at: string };
type Link = { key: string; url: string; text: string; user_id: string; created_at: string };

type Props = {
  open: boolean;
  onClose: () => void;
  household: { id: string; name: string } | null;
  roommates: Roommate[];
  myId: string | undefined;
  pinnedId: string | null;
  onSearch: () => void;
  onJumpTo: (messageId: string) => void;
};

const PHOTO_COLUMNS = 3;

export function HouseInfo({ open, onClose, ...rest }: Props) {
  const pending = useRef<(() => void) | null>(null);
  // close the card first, then do the thing (search / jump) once it's gone
  const closeThen = (run?: () => void) => {
    pending.current = run ?? null;
    onClose();
  };
  return (
    <Modal
      visible={open}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => closeThen()}
      onDismiss={() => {
        pending.current?.();
        pending.current = null;
      }}>
      {open && rest.household && (
        <Info {...rest} household={rest.household} closeThen={closeThen} />
      )}
    </Modal>
  );
}

function Info({
  household,
  roommates,
  myId,
  pinnedId,
  onSearch,
  onJumpTo,
  closeThen,
}: Omit<Props, 'open' | 'onClose'> & {
  household: { id: string; name: string };
  closeThen: (run?: () => void) => void;
}) {
  const theme = useTheme();
  const screen = useWindowDimensions();
  const [members, setMembers] = useState<Member[]>([]);
  const [photos, setPhotos] = useState<Message[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [tab, setTab] = useState<'photos' | 'links'>('photos');
  const [viewing, setViewing] = useState<Message | null>(null);
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const { refresh } = useHousehold();

  // leave: ask first, then close this card and let the app show the setup screen
  function confirmLeave() {
    setSheet({
      title: `Leave ${household.name}?`,
      message: "You'll need a new invite to come back. Your open chores go back to \"anyone\".",
      options: [
        {
          label: 'Leave house',
          icon: 'door.left.hand.open',
          destructive: true,
          run: async () => {
            const { error } = await supabase.rpc('leave_household');
            if (error) return;
            closeThen(() => refresh());
          },
        },
      ],
    });
  }

  const nameOf = (id: string) =>
    roommates.find((r) => r.user_id === id)?.display_name ?? 'Roommate';
  const firstName = (id: string) => (id === myId ? 'You' : nameOf(id).split(' ')[0]);

  // 1. load members, photos and links
  useEffect(() => {
    (async () => {
      const [m, p, l] = await Promise.all([
        supabase
          .from('household_members')
          .select('user_id, role, joined_at')
          .eq('household_id', household.id)
          .order('joined_at'),
        supabase
          .from('messages')
          .select(
            'id, user_id, body, created_at, reply_to, edited_at, image_path, image_width, image_height, media_path, media_kind, duration_ms, waveform, event',
          )
          .eq('household_id', household.id)
          .not('image_path', 'is', null)
          .is('media_kind', null) // just photos (not video previews)
          .order('created_at', { ascending: false })
          .limit(60),
        supabase
          .from('messages')
          .select('id, user_id, body, created_at')
          .eq('household_id', household.id)
          .or('body.ilike.*http*,body.ilike.*www.*')
          .order('created_at', { ascending: false })
          .limit(100),
      ]);
      setMembers((m.data ?? []) as Member[]);
      setPhotos(p.data ?? []);
      setLinks(
        (l.data ?? []).flatMap((msg) =>
          smartPieces(msg.body).flatMap((piece, i) =>
            piece.type === 'link'
              ? [{ key: `${msg.id}-${i}`, url: piece.url, text: piece.text, ...msg }]
              : [],
          ),
        ),
      );
    })();
  }, [household.id]);

  // 2. invite: a fresh code, then the share sheet (same as on Profile)
  async function invite() {
    const { data: code, error } = await supabase.rpc('share_invite_code', { hid: household.id });
    if (error) return Alert.alert('Oops', error.message);
    Share.share({
      message: `Join our home "${household.name}" on Housemood! Use invite code ${code} (works for 7 days).`,
    });
  }

  const cell = (screen.width - Spacing.three * 2 - 4) / PHOTO_COLUMNS;
  const actions: { label: string; icon: SFSymbol; run: () => void; off?: boolean }[] = [
    { label: 'Search', icon: 'magnifyingglass', run: () => closeThen(onSearch) },
    { label: 'Invite', icon: 'person.badge.plus', run: invite },
    {
      label: 'Pinned',
      icon: 'pin',
      off: !pinnedId,
      run: () => pinnedId && closeThen(() => onJumpTo(pinnedId)),
    },
  ];

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      {/* 3. Done */}
      <View style={styles.topBar}>
        <Pressable onPress={() => closeThen()} hitSlop={10}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Done
          </ThemedText>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {/* 4. the house */}
        <View style={styles.hero}>
          <View style={[styles.houseIcon, { backgroundColor: theme.backgroundElement }]}>
            <SymbolView name="house.fill" size={36} tintColor={theme.accent} />
          </View>
          <ThemedText type="subtitle">{household.name}</ThemedText>
          <ThemedText themeColor="textSecondary">
            {roommates.length} {roommates.length === 1 ? 'member' : 'members'}
          </ThemedText>
        </View>

        {/* 5. quick buttons */}
        <View style={styles.actions}>
          {actions.map((a) => (
            <Pressable
              key={a.label}
              onPress={a.run}
              disabled={a.off}
              style={({ pressed }) => [
                styles.action,
                { backgroundColor: theme.backgroundElement },
                (pressed || a.off) && { opacity: a.off ? 0.4 : 0.7 },
              ]}>
              <SymbolView name={a.icon} size={20} tintColor={theme.accent} />
              <ThemedText type="small">{a.label}</ThemedText>
            </Pressable>
          ))}
        </View>

        {/* 6. members */}
        <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionTitle}>
          MEMBERS
        </ThemedText>
        <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
          {members.map((m, i) => (
            <View key={m.user_id} style={[styles.memberRow, i > 0 && styles.divider]}>
              <Avatar name={nameOf(m.user_id)} size={40} />
              <View style={styles.flex}>
                <ThemedText type="smallBold">
                  {nameOf(m.user_id)}
                  {m.user_id === myId ? ' (you)' : ''}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Joined{' '}
                  {new Date(m.joined_at).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </ThemedText>
              </View>
              {m.role === 'owner' && (
                <View style={[styles.tag, { backgroundColor: theme.background }]}>
                  <ThemedText type="small" themeColor="textSecondary">
                    Owner
                  </ThemedText>
                </View>
              )}
            </View>
          ))}
        </View>

        {/* 7. photos + links */}
        <View style={styles.mediaTabs}>
          <SegmentedControl
            options={[
              { value: 'photos', label: `Photos${photos.length ? ` ${photos.length}` : ''}` },
              { value: 'links', label: `Links${links.length ? ` ${links.length}` : ''}` },
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>

        {tab === 'photos' ? (
          photos.length ? (
            <View style={styles.grid}>
              {photos.map((p) => (
                <Pressable key={p.id} onPress={() => setViewing(p)}>
                  <PhotoThumb path={p.image_path!} size={cell} />
                </Pressable>
              ))}
            </View>
          ) : (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              Photos sent in the chat show up here
            </ThemedText>
          )
        ) : links.length ? (
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            {links.map((l, i) => (
              <Pressable
                key={l.key}
                onPress={() => Linking.openURL(l.url)}
                style={({ pressed }) => [
                  styles.linkRow,
                  i > 0 && styles.divider,
                  pressed && { opacity: 0.6 },
                ]}>
                <SymbolView name="link" size={16} tintColor={theme.accent} />
                <View style={styles.flex}>
                  <ThemedText type="small" numberOfLines={1} style={{ color: theme.accent }}>
                    {l.text}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {firstName(l.user_id)} · {timeAgo(l.created_at)}
                  </ThemedText>
                </View>
              </Pressable>
            ))}
          </View>
        ) : (
          <ThemedText themeColor="textSecondary" style={styles.empty}>
            Links sent in the chat show up here
          </ThemedText>
        )}

        {/* leave, at the very bottom */}
        <Pressable
          onPress={confirmLeave}
          style={({ pressed }) => [
            styles.leave,
            { backgroundColor: theme.backgroundElement },
            pressed && { opacity: 0.7 },
          ]}>
          <SymbolView name="door.left.hand.open" size={18} tintColor={theme.danger} />
          <ThemedText style={{ color: theme.danger, fontWeight: 700 }}>Leave house</ThemedText>
        </Pressable>
      </ScrollView>
      <ActionSheet spec={sheet} onClose={() => setSheet(null)} />

      {/* 8. a photo, full screen */}
      <PhotoViewer
        path={viewing?.image_path ?? null}
        title={viewing ? firstName(viewing.user_id) : ''}
        subtitle={viewing ? timeAgo(viewing.created_at) : ''}
        onClose={() => setViewing(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  leave: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: 14,
    marginTop: Spacing.five,
  },
  topBar: { alignItems: 'flex-end', paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  content: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.six },
  hero: { alignItems: 'center', gap: 2, marginBottom: Spacing.four },
  houseIcon: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.two,
  },
  actions: { flexDirection: 'row', gap: Spacing.two, marginBottom: Spacing.four },
  action: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: 14 },
  sectionTitle: { marginLeft: Spacing.two, marginBottom: Spacing.two },
  card: { borderRadius: 14, overflow: 'hidden', marginBottom: Spacing.four },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(128,128,128,0.35)' },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  mediaTabs: { marginBottom: Spacing.three },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, borderRadius: 14, overflow: 'hidden' },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
  },
  empty: { textAlign: 'center', marginVertical: Spacing.four },
});
