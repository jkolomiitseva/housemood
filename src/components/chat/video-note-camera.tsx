/*
  Recording a video note (a little round video). A big circle shows the
  camera, with a ring around it that fills up over 60 seconds (the max).
  - In the chat: hold 📷 and it starts right away (front camera). The chat
    box (composer.tsx) decides when to stop: let go = send, slide left =
    cancel, slide up = hands-free, with ⏸ / 🗑 / send.
  - In our camera's "Note" mode it waits for the shutter (start()), and you
    can pick front or back first.
  - Pause/resume works on iPhones with iOS 18 or newer (the camera can't
    do it on older ones, so the ⏸ button only shows when it can).
  - Under a second gets thrown away. Hitting 60s sends it by itself.
  - Recorded small (640x480) so it uploads fast.
  - In the chat the messages behind go dark and can't be tapped while you
    record (voice messages still let you scroll, notes don't).
*/
import { CameraView, type CameraType } from 'expo-camera';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { ThemedText } from '@/components/ui/themed-text';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const NOTE_MAX_S = 60;
const RING = 5;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export type Note = { uri: string; durationMs: number };
export type NoteHandle = {
  start: () => void; // only needed when autoStart is off
  finish: (send: boolean) => void;
  togglePause: () => Promise<'paused' | 'recording' | 'unsupported'>;
  recordedMs: () => number; // how long so far (pauses don't count)
  canPause: () => boolean;
};

type Props = {
  ref?: Ref<NoteHandle>;
  onDone: (note: Note | null) => void; // always called once per recording
  autoStart?: boolean; // start as soon as the camera is ready (the chat's hold)
  facing?: CameraType;
  dim?: boolean; // dark see-through background that blocks the chat behind it
};

export function VideoNoteCamera({
  ref,
  onDone,
  autoStart = true,
  facing = 'front',
  dim = true,
}: Props) {
  const theme = useTheme();
  const screen = useWindowDimensions();
  const size = Math.min(screen.width * 0.8, 320);
  const camera = useRef<CameraView>(null);
  const ready = useRef(false);
  const startedAt = useRef<number | null>(null);
  const pausedAt = useRef<number | null>(null);
  const pausedTotal = useRef(0);
  const decided = useRef<boolean | null>(null); // send? (set when you let go)
  const finished = useRef(false);
  const [paused, setPaused] = useState(false);
  const progress = useSharedValue(0);

  const recordedMs = () => {
    if (!startedAt.current) return 0;
    const end = pausedAt.current ?? Date.now();
    return end - startedAt.current - pausedTotal.current;
  };

  const done = (note: Note | null) => {
    if (finished.current) return;
    finished.current = true;
    onDone(note);
  };

  // the ring: fills from where it is to full, over the time that's left
  const runRing = () => {
    const left = NOTE_MAX_S * 1000 - recordedMs();
    progress.value = withTiming(1, { duration: Math.max(0, left), easing: Easing.linear });
  };

  // 1. record (when the camera is ready, unless you already let go)
  async function record() {
    if (decided.current !== null || startedAt.current || !camera.current) return;
    startedAt.current = Date.now();
    runRing();
    let video: { uri: string } | undefined;
    try {
      video = await camera.current.recordAsync({ maxDuration: NOTE_MAX_S, codec: 'avc1' });
    } catch {
      video = undefined; // the camera gave up (e.g. stopped right away)
    }
    const durationMs = recordedMs();
    const send = decided.current ?? true; // ran out of time = send it
    done(send && video && durationMs >= 1000 ? { uri: video.uri, durationMs } : null);
  }
  function onReady() {
    ready.current = true;
    if (autoStart) record();
  }

  // 2. what the chat box / camera screen can do
  useImperativeHandle(ref, () => ({
    start() {
      if (ready.current) record();
    },
    finish(send: boolean) {
      decided.current = send;
      if (!startedAt.current) return done(null); // camera never got going
      camera.current?.stopRecording();
      // if the camera never answers (stopped too soon after starting), close anyway
      setTimeout(() => done(null), 4000);
    },
    async togglePause() {
      if (!camera.current?.getSupportedFeatures().toggleRecordingAsyncAvailable)
        return 'unsupported';
      await camera.current.toggleRecordingAsync();
      if (pausedAt.current) {
        pausedTotal.current += Date.now() - pausedAt.current;
        pausedAt.current = null;
        setPaused(false);
        runRing();
        return 'recording';
      }
      pausedAt.current = Date.now();
      cancelAnimation(progress);
      setPaused(true);
      return 'paused';
    },
    recordedMs,
    canPause: () => !!camera.current?.getSupportedFeatures().toggleRecordingAsyncAvailable,
  }));

  const r = size / 2 + RING;
  const length = 2 * Math.PI * r;
  const ring = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.value) }));
  const box = size + RING * 4;

  return (
    // in the chat, the dark layer also stops taps on the messages behind it
    <Animated.View
      pointerEvents={dim ? 'auto' : 'none'}
      onStartShouldSetResponder={() => dim}
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(160)}
      style={[StyleSheet.absoluteFill, styles.center, dim && styles.dim]}>
      <View style={{ width: box, height: box }}>
        {/* 3. the circle with the camera */}
        <View
          style={[
            styles.circle,
            { width: size, height: size, borderRadius: size / 2, top: RING * 2, left: RING * 2 },
          ]}>
          <CameraView
            key={facing}
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing={facing}
            mode="video"
            mirror={facing === 'front'}
            videoQuality="4:3"
            videoBitrate={1_500_000}
            onCameraReady={onReady}
          />
          {paused && (
            <View style={[StyleSheet.absoluteFill, styles.center, styles.pausedCover]}>
              <ThemedText type="smallBold" style={styles.pausedText}>
                Paused
              </ThemedText>
            </View>
          )}
        </View>
        {/* 4. the ring that fills up */}
        <Svg width={box} height={box} style={StyleSheet.absoluteFill}>
          <AnimatedCircle
            cx={box / 2}
            cy={box / 2}
            r={r}
            stroke={theme.accent}
            strokeWidth={RING}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${length} ${length}`}
            animatedProps={ring}
            transform={`rotate(-90 ${box / 2} ${box / 2})`}
          />
        </Svg>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  dim: { backgroundColor: 'rgba(0,0,0,0.6)' },
  circle: { position: 'absolute', overflow: 'hidden', backgroundColor: '#000' },
  pausedCover: { backgroundColor: 'rgba(0,0,0,0.45)' },
  pausedText: { color: '#fff', fontSize: 18, fontFamily: Fonts.rounded },
});
