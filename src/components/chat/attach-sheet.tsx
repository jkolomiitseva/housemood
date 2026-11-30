/*
  The + next to the chat box (WhatsApp x Telegram). Slides up with:
  - your newest photos and videos in a row (camera first). Tap one to send it.
  - big round buttons: Photos, Camera, and the ones coming later (File,
    Location, GIF, Poll, Event, Chore). Those show a "Soon" tag for now.
*/
import { Image } from 'expo-image';
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { clock, type Recent, recentMedia } from '@/lib/photos';

const TILE = 92;

type Props = {
  open: boolean;
  onClose: () => void;
  onCamera: () => void;
  onLibrary: () => void;
  onRecent: (r: Recent) => void;
  onSoon: (what: string) => void;
};

type Button = { label: string; icon: SFSymbol; color: string; run?: () => void };

export function AttachSheet({ open, onClose, ...rest }: Props) {
  return (
    <BottomSheet open={open} onClose={onClose}>
      {(close) => <Content {...rest} close={close} />}
    </BottomSheet>
  );
}

function Content({
  onCamera,
  onLibrary,
  onRecent,
  onSoon,
  close,
}: Omit<Props, 'open' | 'onClose'> & { close: (then?: () => void) => void }) {
  const theme = useTheme();
  const [recents, setRecents] = useState<Recent[] | 'denied' | null>(null);

  // 1. load the newest photos/videos (asks for access the first time)
  useEffect(() => {
    recentMedia().then(setRecents);
  }, []);

  const buttons: Button[] = [
    { label: 'Photos', icon: 'photo.on.rectangle', color: '#3B82F6', run: onLibrary },
    { label: 'Camera', icon: 'camera.fill', color: '#6B7280', run: onCamera },
    { label: 'File', icon: 'doc.fill', color: '#8B5CF6' },
    { label: 'Location', icon: 'location.fill', color: '#10B981' },
    { label: 'GIF', icon: 'sparkles', color: '#EC4899' },
    { label: 'Poll', icon: 'chart.bar.fill', color: '#F59E0B' },
    { label: 'Event', icon: 'calendar', color: '#EF4444' },
    { label: 'Chore', icon: 'checklist', color: theme.accent },
  ];

  return (
    <View style={styles.wrap}>
      {/* 2. recent row: camera first, then the newest photos and videos */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.recents}>
        <Pressable
          onPress={() => close(onCamera)}
          style={[styles.tile, styles.cameraTile, { backgroundColor: theme.backgroundElement }]}>
          <SymbolView name="camera.fill" size={28} tintColor={theme.text} />
        </Pressable>
        {recents === 'denied' ? (
          <Pressable
            onPress={() => Linking.openSettings()}
            style={[styles.allow, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="smallBold">See your recent photos here</ThemedText>
            <ThemedText type="small" style={{ color: theme.accent }}>
              Allow access in Settings
            </ThemedText>
          </Pressable>
        ) : (
          (recents ?? []).map((r) => (
            <Pressable key={r.id} onPress={() => close(() => onRecent(r))}>
              <Image
                source={{ uri: r.uri }}
                style={[styles.tile, { backgroundColor: theme.backgroundElement }]}
                contentFit="cover"
                transition={120}
              />
              {r.video && (
                <View style={styles.duration}>
                  <SymbolView name="video.fill" size={10} tintColor="#fff" />
                  <ThemedText type="small" style={styles.durationText}>
                    {clock(r.durationMs)}
                  </ThemedText>
                </View>
              )}
            </Pressable>
          ))
        )}
      </ScrollView>

      {/* 3. the round buttons (4 per row) */}
      <View style={styles.grid}>
        {buttons.map((b) => (
          <Pressable
            key={b.label}
            onPress={() => close(b.run ?? (() => onSoon(b.label)))}
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}>
            <View style={[styles.circle, { backgroundColor: b.color }, !b.run && styles.later]}>
              <SymbolView name={b.icon} size={24} tintColor="#fff" />
            </View>
            <ThemedText type="small" style={styles.label}>
              {b.label}
            </ThemedText>
            {!b.run && (
              <View style={[styles.soon, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText type="small" themeColor="textSecondary" style={styles.soonText}>
                  Soon
                </ThemedText>
              </View>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: Spacing.two },
  recents: { gap: 6, paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  tile: { width: TILE, height: TILE, borderRadius: 12 },
  cameraTile: { alignItems: 'center', justifyContent: 'center' },
  allow: {
    height: TILE,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    gap: 2,
  },
  duration: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 5,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  durationText: { color: '#fff', fontSize: 11, lineHeight: 16, fontFamily: Fonts.rounded },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: Spacing.two },
  button: { width: '25%', alignItems: 'center', gap: 6, paddingVertical: Spacing.two },
  circle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  later: { opacity: 0.55 },
  soon: { position: 'absolute', top: 2, right: 10, paddingHorizontal: 5, borderRadius: 6 },
  soonText: { fontSize: 10, lineHeight: 14, fontFamily: Fonts.rounded },
  label: { fontFamily: Fonts.rounded },
});
