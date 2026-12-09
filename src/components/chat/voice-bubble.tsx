/*
  A voice message in the chat: ▶ button, the waveform, how long it is.
  - The waveform was saved when it was recorded, so it shows right away.
  - While it plays, the bars fill in and the time counts down.
  - Tap the waveform to jump to that spot. 1x / 1.5x / 2x pill while playing.
  - Only one plays at a time (see lib/voice-player.ts).
*/
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/ui/themed-text';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { clock, mediaLink } from '@/lib/photos';
import { nextRate, seekVoice, toggleVoice, useVoicePlayback } from '@/lib/voice-player';

const WIDTH = 150; // the waveform

type Props = {
  id: string;
  path: string;
  durationMs: number;
  waveform: number[] | null;
  mine: boolean;
  onLongPress: () => void; // so long-press still opens the menu
};

export function VoiceBubble({ id, path, durationMs, waveform, mine, onLongPress }: Props) {
  const theme = useTheme();
  const playback = useVoicePlayback();
  const [loading, setLoading] = useState(false);
  const isThis = playback.id === id;
  const duration = isThis && playback.duration ? playback.duration : durationMs / 1000;
  const progress = isThis && duration ? playback.position / duration : 0;
  const bars = waveform?.length ? waveform : Array(48).fill(12);

  const strong = mine ? '#fff' : theme.accent;
  const soft = mine ? 'rgba(255,255,255,0.45)' : theme.textSecondary;

  // 1. play / pause (gets a link the first time)
  async function play(at = 0) {
    if (isThis && !at) return toggleVoice(id, '');
    setLoading(true);
    const url = await mediaLink(path);
    setLoading(false);
    if (url) toggleVoice(id, url, at);
  }

  // 2. tap the waveform: jump there
  function jump(x: number) {
    const at = Math.min(1, Math.max(0, x / WIDTH)) * duration;
    if (isThis) seekVoice(at);
    else play(at || 0.01);
  }

  return (
    <View style={styles.row}>
      <Pressable onPress={() => play()} onLongPress={onLongPress} hitSlop={6}>
        <View
          style={[
            styles.play,
            { backgroundColor: mine ? 'rgba(255,255,255,0.22)' : theme.background },
          ]}>
          {loading ? (
            <ActivityIndicator color={strong} />
          ) : (
            <SymbolView
              name={isThis && playback.playing ? 'pause.fill' : 'play.fill'}
              size={18}
              tintColor={strong}
            />
          )}
        </View>
      </Pressable>

      <View style={styles.middle}>
        {/* 3. the waveform, filled in up to where it's playing */}
        <Pressable
          onPress={(e) => jump(e.nativeEvent.locationX)}
          onLongPress={onLongPress}
          style={styles.wave}>
          {bars.map((v, i) => (
            <View
              key={i}
              style={[
                styles.bar,
                {
                  height: 3 + (v / 100) * 22,
                  backgroundColor: i / bars.length < progress ? strong : soft,
                },
              ]}
            />
          ))}
        </Pressable>
        <View style={styles.under}>
          <ThemedText type="small" style={[styles.time, { color: soft }]}>
            {clock(
              (isThis && playback.position > 0 ? duration - playback.position : duration) * 1000,
            )}
          </ThemedText>
          {isThis && (
            <Pressable
              onPress={nextRate}
              hitSlop={8}
              style={[styles.rate, { backgroundColor: soft }]}>
              <ThemedText
                type="small"
                style={[styles.rateText, { color: mine ? theme.accent : '#fff' }]}>
                {playback.rate}x
              </ThemedText>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  middle: { gap: 2 },
  wave: {
    width: WIDTH,
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bar: { width: 2, borderRadius: 1 },
  under: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  time: { fontSize: 11, lineHeight: 14, fontVariant: ['tabular-nums'], fontFamily: Fonts.rounded },
  rate: { paddingHorizontal: 5, borderRadius: 6 },
  rateText: { fontSize: 10, lineHeight: 14, fontWeight: '700', fontFamily: Fonts.rounded },
});
