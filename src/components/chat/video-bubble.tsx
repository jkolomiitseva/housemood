/*
  Videos in the chat.
  - VideoBubble: the video's first frame with a ▶ and how long it is.
    Tap it and VideoViewer plays it full screen (with the usual controls,
    ⬇ to save it, pull down to close).
  - VideoNoteBubble: a round video note (Telegram style). Shows its first
    frame in a circle; tap to play it right there, with sound, and a ring
    that fills as it plays. Tap again to pause, tap again to keep going.
*/
import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { ChatPhoto, usePhotoLink } from '@/components/chat/chat-photo';
import { SaveButton } from '@/components/chat/save-button';
import { SwipeToClose } from '@/components/ui/swipe-to-close';
import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { clock, mediaLink } from '@/lib/photos';

export const NOTE_SIZE = 200;
const RING = 4;

// 1. a video: first frame + ▶ + length
export function VideoBubble(props: {
  thumbPath: string | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
}) {
  return (
    <View>
      <ChatPhoto path={props.thumbPath} width={props.width} height={props.height} />
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        <View style={styles.playCircle}>
          <SymbolView name="play.fill" size={22} tintColor="#fff" />
        </View>
      </View>
      {!!props.durationMs && (
        <View style={styles.badge}>
          <SymbolView name="video.fill" size={10} tintColor="#fff" />
          <ThemedText type="small" style={styles.badgeText}>
            {clock(props.durationMs)}
          </ThemedText>
        </View>
      )}
    </View>
  );
}

// 2. full screen player
type ViewerProps = {
  path: string | null;
  title: string;
  subtitle: string;
  onClose: () => void;
  onSave?: () => Promise<boolean>;
};

export function VideoViewer({ path, ...rest }: ViewerProps) {
  return (
    <Modal visible={path !== null} transparent animationType="fade" onRequestClose={rest.onClose}>
      {path && <Viewer path={path} {...rest} />}
    </Modal>
  );
}

function Viewer({ path, title, subtitle, onClose, onSave }: ViewerProps & { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    mediaLink(path).then(setUrl);
  }, [path]);
  return (
    <SwipeToClose onClose={onClose}>
      <View style={styles.black}>
        <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
          <View style={styles.top}>
            <Pressable onPress={onClose} hitSlop={12} style={styles.close}>
              <SymbolView name="xmark" size={18} tintColor="#fff" />
            </Pressable>
            <View style={styles.flex}>
              <ThemedText type="smallBold" style={styles.white}>
                {title}
              </ThemedText>
              <ThemedText type="small" style={styles.dimWhite}>
                {subtitle}
              </ThemedText>
            </View>
            {onSave && <SaveButton onSave={onSave} />}
          </View>
          {url ? <Player url={url} /> : <ActivityIndicator color="#fff" style={styles.flex} />}
        </SafeAreaView>
      </View>
    </SwipeToClose>
  );
}

function Player({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => p.play());
  return <VideoView player={player} style={styles.flex} contentFit="contain" nativeControls />;
}

// 3. a round video note
export function VideoNoteBubble({
  thumbPath,
  path,
  durationMs,
  playing,
  onEnd,
}: {
  thumbPath: string | null;
  path: string;
  durationMs: number | null;
  playing: boolean; // the chat decides (tap = play/pause)
  onEnd: () => void;
}) {
  const theme = useTheme();
  const thumb = usePhotoLink(thumbPath);
  const [url, setUrl] = useState<string | null>(null);
  const [started, setStarted] = useState(false);

  // get a link once you first tap it
  useEffect(() => {
    if (playing && !url) mediaLink(path).then(setUrl);
    if (playing) setStarted(true);
  }, [playing, url, path]);

  return (
    <View style={styles.note}>
      <View style={[styles.noteCircle, { backgroundColor: theme.backgroundElement }]}>
        {thumb && (
          <Image
            source={{ uri: thumb, cacheKey: thumbPath ?? undefined }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        )}
        {started && url && (
          <NotePlayer url={url} playing={playing} onEnd={onEnd} color={theme.accent} />
        )}
        {!playing && (
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <View style={styles.playCircle}>
              <SymbolView name="play.fill" size={22} tintColor="#fff" />
            </View>
          </View>
        )}
      </View>
      {!!durationMs && (
        <View style={[styles.badge, styles.noteBadge]}>
          <ThemedText type="small" style={styles.badgeText}>
            {clock(durationMs)}
          </ThemedText>
        </View>
      )}
    </View>
  );
}

function NotePlayer({
  url,
  playing,
  onEnd,
  color,
}: {
  url: string;
  playing: boolean;
  onEnd: () => void;
  color: string;
}) {
  const player = useVideoPlayer(url, (p) => {
    p.timeUpdateEventInterval = 0.1;
    p.play();
  });
  const time = useEvent(player, 'timeUpdate');

  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [playing, player]);

  useEffect(() => {
    const sub = player.addListener('playToEnd', () => {
      player.currentTime = 0;
      onEnd();
    });
    return () => sub.remove();
  }, [player, onEnd]);

  const r = NOTE_SIZE / 2 - RING / 2;
  const length = 2 * Math.PI * r;
  const progress = time && player.duration ? time.currentTime / player.duration : 0;
  // (pointerEvents none: the video would swallow taps, so tap = pause wouldn't work)
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
      />
      <Svg width={NOTE_SIZE} height={NOTE_SIZE} style={StyleSheet.absoluteFill}>
        <Circle
          cx={NOTE_SIZE / 2}
          cy={NOTE_SIZE / 2}
          r={r}
          stroke={color}
          strokeWidth={RING}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${length} ${length}`}
          strokeDashoffset={length * (1 - progress)}
          transform={`rotate(-90 ${NOTE_SIZE / 2} ${NOTE_SIZE / 2})`}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  black: { flex: 1, backgroundColor: '#000' },
  white: { color: '#fff' },
  dimWhite: { color: 'rgba(255,255,255,0.6)' },
  center: { alignItems: 'center', justifyContent: 'center' },
  playCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  badge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  badgeText: { color: '#fff', fontSize: 11, lineHeight: 17, fontFamily: Fonts.rounded },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  note: { width: NOTE_SIZE, height: NOTE_SIZE },
  noteCircle: {
    width: NOTE_SIZE,
    height: NOTE_SIZE,
    borderRadius: NOTE_SIZE / 2,
    overflow: 'hidden',
  },
  noteBadge: { left: NOTE_SIZE / 2 - 22, bottom: -4 },
});
