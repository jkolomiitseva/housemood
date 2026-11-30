/*
  Our own camera (opens right away from the camera button, like WhatsApp).
  - Full screen. ✕ top left, flash top right (tap to switch, hold for a
    little Auto / On / Off menu), the timer while recording.
  - Video / Photo / Video note above the shutter (opens on Photo).
    Photo: tap to take it. Video: tap to start (the button turns into a red
    square), tap again to stop, 60s max. Video note: a round one; pick
    front or back first, tap to start, tap to stop and it's sent.
  - Swipe left/right to change mode (the lit-up one follows your finger). Pinch to zoom (tap "1×" to zoom back
    out). Double-tap to flip. Swipe up for your recent photos, down to hide.
  - Your recent photos/videos in a row above it all (⌄ hides it). Bottom
    left shows your newest photo: tap it for the full library.
  - Right after you take a photo/video you see it big, add a caption, send.
  - Pull down to close it (not while recording).
*/
import {
  CameraView,
  type CameraType,
  type FlashMode,
  useCameraPermissions,
  useMicrophonePermissions,
} from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  type CSSTransitionProperties,
  FadeIn,
  FadeInRight,
  FadeOut,
  FadeOutRight,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PreviewView } from '@/components/chat/media-preview';
import { SwipeToClose } from '@/components/ui/swipe-to-close';
import { type Note, type NoteHandle, VideoNoteCamera } from '@/components/chat/video-note-camera';
import { ThemedText } from '@/components/ui/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  clock,
  type Media,
  openRecent,
  ready,
  type Recent,
  recentMedia,
  shrink,
} from '@/lib/photos';

const MAX_VIDEO_S = 60;
type Mode = 'picture' | 'video' | 'note';
// the shutter's inner shape eases between circle / red circle / stop square
const MORPH: CSSTransitionProperties = {
  transitionProperty: ['width', 'height', 'borderRadius', 'backgroundColor', 'borderWidth'],
  transitionDuration: 180,
};
const MODE_W = 96; // each mode's width in the pill
const MODES: { mode: Mode; label: string }[] = [
  { mode: 'video', label: 'Video' },
  { mode: 'picture', label: 'Photo' }, // in the middle, and where it opens
  { mode: 'note', label: 'Video note' },
];

type Props = {
  open: boolean;
  onClose: () => void;
  onLibrary: () => void; // the full photo library
  startCaption: string;
  onSend: (items: Media[], caption: string) => void;
  onNote: (note: Note) => void; // a round video note (sent straight away)
};

const FLASH_OPTIONS: { value: FlashMode; label: string; icon: SFSymbol }[] = [
  { value: 'auto', label: 'Auto', icon: 'bolt.badge.automatic.fill' },
  { value: 'on', label: 'On', icon: 'bolt.fill' },
  { value: 'off', label: 'Off', icon: 'bolt.slash.fill' },
];

export function CameraScreen({ open, onClose, ...rest }: Props) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      {open && <Camera {...rest} onClose={onClose} />}
    </Modal>
  );
}

function Camera({ onClose, onLibrary, startCaption, onSend, onNote }: Omit<Props, 'open'>) {
  const theme = useTheme();
  const camera = useRef<CameraView>(null);
  const insets = useSafeAreaInsets();
  const note = useRef<NoteHandle>(null);
  const [zoom, setZoom] = useState(0); // 0 = not zoomed, 1 = all the way
  const zoomStart = useRef(0);
  const [showRecents, setShowRecents] = useState(true);
  const [cam, askCam] = useCameraPermissions();
  const [mic, askMic] = useMicrophonePermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [flashMenu, setFlashMenu] = useState(false);
  const [mode, setMode] = useState<Mode>('picture');
  const [recordingSince, setRecordingSince] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [taken, setTaken] = useState<Media | null>(null); // shown in the preview
  const [recents, setRecents] = useState<Recent[]>([]);

  // 1. ask for the camera the first time; load the recent strip
  useEffect(() => {
    if (cam && !cam.granted && cam.canAskAgain) askCam();
  }, [cam, askCam]);
  useEffect(() => {
    recentMedia(20).then((r) => r !== 'denied' && setRecents(r));
  }, []);

  // 2. the timer while recording
  useEffect(() => {
    if (!recordingSince) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [recordingSince]);

  const recording = recordingSince !== null;

  // 2b. the lit-up mode slides under your finger and springs into place.
  //     When the camera itself switches (mode or flip) it goes black for a
  //     blink and fades back in, so you never see it jump.
  const modeIndex = MODES.findIndex((m) => m.mode === mode);
  const lit = useSharedValue(modeIndex);
  const dragX = useSharedValue(0);
  const cover = useSharedValue(0);
  useEffect(() => {
    lit.value = withSpring(modeIndex, { damping: 18, stiffness: 220 });
  }, [modeIndex, lit]);
  useEffect(() => {
    cover.value = withSequence(
      withTiming(1, { duration: 0 }),
      withDelay(180, withTiming(0, { duration: 260 })),
    );
  }, [mode, facing, cover]);
  const litStyle = useAnimatedStyle(() => {
    const x = Math.min(MODES.length - 1, Math.max(0, lit.value - dragX.value / 160));
    return { transform: [{ translateX: x * MODE_W }] };
  });
  const coverStyle = useAnimatedStyle(() => ({ opacity: cover.value }));
  const labelsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(dragX.value), [0, 80], [1, 0.75], 'clamp'),
  }));

  // 3. video needs the microphone too
  async function switchMode(next: Mode) {
    if (recordingSince || next === mode) return;
    if (next !== 'picture' && !mic?.granted) {
      const res = await askMic();
      if (!res.granted) return;
    }
    Haptics.selectionAsync();
    setZoom(0);
    setMode(next);
  }

  function flip() {
    if (recordingSince) return; // the camera can't switch mid-recording
    Haptics.selectionAsync();
    setZoom(0);
    setFacing((f) => (f === 'back' ? 'front' : 'back'));
  }

  // 3b. swipe left/right = next/previous mode, swipe up = recent row,
  //     swipe down = hide the recent row (then the next one closes the camera),
  //     pinch to zoom, double-tap to flip
  function stepMode(by: number) {
    const i = MODES.findIndex((m) => m.mode === mode);
    const next = MODES[i + by];
    if (next) switchMode(next.mode);
  }
  const gestures = Gesture.Simultaneous(
    Gesture.Pan()
      .enabled(!recording)
      .activeOffsetX([-20, 20])
      .failOffsetY([-20, 20])
      .onUpdate((e) => {
        dragX.value = e.translationX;
      })
      .onEnd((e) => {
        const by =
          e.translationX < -50 || e.velocityX < -600
            ? 1
            : e.translationX > 50 || e.velocityX > 600
              ? -1
              : 0;
        dragX.value = withSpring(0, { damping: 18, stiffness: 220 });
        if (by) scheduleOnRN(stepMode, by);
      }),
    Gesture.Pan()
      .enabled(!recording && mode !== 'note')
      .activeOffsetY(showRecents ? 20 : -20)
      .failOffsetX([-20, 20])
      .runOnJS(true)
      .onEnd((e) => {
        if (!showRecents && e.translationY < -40) setShowRecents(true);
        if (showRecents && e.translationY > 40) setShowRecents(false);
      }),
    Gesture.Pinch()
      .runOnJS(true)
      .onStart(() => {
        zoomStart.current = zoom;
      })
      .onUpdate((e) => setZoom(Math.min(1, Math.max(0, zoomStart.current + (e.scale - 1) * 0.25)))),
    Gesture.Tap()
      .numberOfTaps(2)
      .runOnJS(true)
      .onEnd(() => flip()),
  );

  // 4. the shutter: a photo, or start/stop a video
  async function shutter() {
    if (mode === 'note') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      if (recordingSince) note.current?.finish(true);
      else {
        note.current?.start();
        setRecordingSince(Date.now());
        setNow(Date.now());
      }
      return;
    }
    if (!camera.current) return;
    if (mode === 'picture') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const pic = await camera.current.takePictureAsync({ quality: 0.9 });
      if (pic) setTaken({ kind: 'photo', ...(await shrink(pic)) });
      return;
    }
    if (recordingSince) {
      camera.current.stopRecording(); // recordAsync below finishes
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const started = Date.now();
    setRecordingSince(started);
    setNow(started);
    const video = await camera.current.recordAsync({ maxDuration: MAX_VIDEO_S, codec: 'avc1' });
    setRecordingSince(null);
    const durationMs = Date.now() - started;
    if (video && durationMs > 700)
      setTaken({ kind: 'video', uri: video.uri, width: 0, height: 0, durationMs });
  }

  async function pickRecent(r: Recent) {
    const media = await openRecent(r);
    if (media) setTaken(await ready(media));
  }

  // 5. took something: show it big, with a caption box
  if (taken) {
    return (
      <PreviewView
        items={[taken]}
        startCaption={startCaption}
        onCancel={() => setTaken(null)}
        onSend={onSend}
      />
    );
  }

  // 6. no camera access
  if (cam && !cam.granted) {
    return (
      <View style={[styles.screen, styles.center]}>
        <SymbolView name="camera.fill" size={44} tintColor="#fff" />
        <ThemedText type="smallBold" style={styles.white}>
          Housemood needs your camera for this
        </ThemedText>
        <Pressable
          onPress={() => (cam.canAskAgain ? askCam() : Linking.openSettings())}
          style={styles.allowButton}>
          <ThemedText type="smallBold">
            {cam.canAskAgain ? 'Allow camera' : 'Open Settings'}
          </ThemedText>
        </Pressable>
        <Pressable onPress={onClose} hitSlop={10}>
          <ThemedText type="small" style={styles.white}>
            Not now
          </ThemedText>
        </Pressable>
      </View>
    );
  }

  const elapsed = !recording
    ? 0
    : mode === 'note'
      ? (note.current?.recordedMs() ?? 0)
      : now - recordingSince;
  return (
    <SwipeToClose onClose={onClose} enabled={!recording && (!showRecents || mode === 'note')}>
      <GestureDetector gesture={gestures}>
        <View style={styles.screen}>
          {mode === 'note' ? (
            // a round note: the circle in the middle
            <VideoNoteCamera
              ref={note}
              autoStart={false}
              dim={false}
              facing={facing}
              onDone={(n) => {
                setRecordingSince(null);
                if (n) onNote(n);
              }}
            />
          ) : (
            <CameraView
              ref={camera}
              style={StyleSheet.absoluteFill}
              facing={facing}
              mode={mode}
              zoom={zoom}
              flash={mode === 'picture' ? flash : 'off'}
              enableTorch={mode === 'video' && flash === 'on'}
              mirror={facing === 'front'}
              videoQuality="720p"
              videoBitrate={4_000_000}
            />
          )}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.cover, coverStyle]}
          />
          {/* the buttons on top; empty spots let touches through to the camera */}
          <View
            pointerEvents="box-none"
            style={[
              styles.flex,
              {
                paddingTop: Math.max(insets.top, 50) + 6,
                paddingBottom: Math.max(insets.bottom, 20),
              },
            ]}>
            {/* 7. top: ✕, the timer, flash */}
            <View style={styles.top}>
              <Pressable onPress={onClose} hitSlop={12} style={styles.round}>
                <SymbolView name="xmark" size={18} tintColor="#fff" />
              </Pressable>
              {recording ? (
                <View style={styles.timer}>
                  <View style={styles.redDot} />
                  <ThemedText type="smallBold" style={styles.clock}>
                    {clock(elapsed)}
                  </ThemedText>
                </View>
              ) : (
                <View />
              )}
              <Pressable
                onPress={() => setFlash((f) => (f === 'off' ? 'on' : f === 'on' ? 'auto' : 'off'))}
                onLongPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setFlashMenu(true);
                }}
                delayLongPress={300}
                hitSlop={12}
                style={styles.round}>
                <SymbolView
                  name={
                    flash === 'off'
                      ? 'bolt.slash.fill'
                      : flash === 'on'
                        ? 'bolt.fill'
                        : 'bolt.badge.automatic.fill'
                  }
                  size={18}
                  tintColor={flash === 'off' ? '#fff' : '#FFD60A'}
                />
              </Pressable>
            </View>

            <View style={styles.flex} pointerEvents="none" />

            {/* 8. zoomed in? "1×" zooms back out. ⌃ shows/hides the recent row. */}
            <View style={styles.middleRow} pointerEvents="box-none">
              {zoom > 0.01 && mode !== 'note' && (
                <Pressable onPress={() => setZoom(0)} style={styles.zoomChip}>
                  <ThemedText type="smallBold" style={styles.mode}>
                    1×
                  </ThemedText>
                </Pressable>
              )}
              {!recording && mode !== 'note' && recents.length > 0 && (
                <Pressable
                  onPress={() => setShowRecents((v) => !v)}
                  hitSlop={12}
                  style={styles.handle}>
                  <SymbolView
                    name={showRecents ? 'chevron.down' : 'chevron.up'}
                    size={14}
                    tintColor="#fff"
                  />
                </Pressable>
              )}
            </View>
            {showRecents && !recording && mode !== 'note' && (
              <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.strip}>
                  {recents.map((r) => (
                    <Pressable key={r.id} onPress={() => pickRecent(r)}>
                      <Image source={{ uri: r.uri }} style={styles.thumb} contentFit="cover" />
                      {r.video && (
                        <SymbolView
                          name="video.fill"
                          size={10}
                          tintColor="#fff"
                          style={styles.thumbIcon}
                        />
                      )}
                    </Pressable>
                  ))}
                </ScrollView>
              </Animated.View>
            )}

            {/* 9a. Video / Photo / Video note: a soft pill, the chosen one lit up.
              It sits above the shutter, away from the iPhone's home bar. */}
            <View style={styles.modes}>
              <View style={styles.modePill}>
                <Animated.View style={[styles.lit, { backgroundColor: theme.accent }, litStyle]} />
                {MODES.map((m) => (
                  <Pressable
                    key={m.mode}
                    onPress={() => switchMode(m.mode)}
                    hitSlop={6}
                    style={[styles.modeButton, recording && mode !== m.mode && styles.faded]}>
                    <Animated.View style={labelsStyle}>
                      <ThemedText type="smallBold" style={styles.mode}>
                        {m.label}
                      </ThemedText>
                    </Animated.View>
                  </Pressable>
                ))}
              </View>
            </View>
            {/* 9. library (your newest photo), shutter, flip */}
            <View style={styles.controls}>
              <Pressable
                onPress={onLibrary}
                hitSlop={10}
                style={[styles.round, styles.big, styles.libraryButton]}
                disabled={recording}>
                {recents[0] ? (
                  <Image source={{ uri: recents[0].uri }} style={styles.fill} contentFit="cover" />
                ) : (
                  <SymbolView name="photo.on.rectangle" size={22} tintColor="#fff" />
                )}
              </Pressable>
              <Pressable
                onPress={shutter}
                style={({ pressed }) => [styles.shutterRing, pressed && styles.shutterPressed]}>
                <Animated.View
                  style={[
                    MORPH,
                    mode === 'picture' ? styles.shutterPhoto : styles.shutterVideo,
                    mode === 'note' && !recording && styles.shutterNote,
                    recording && styles.shutterStop,
                  ]}
                />
              </Pressable>
              <Pressable
                onPress={flip}
                hitSlop={10}
                disabled={recording}
                style={[styles.round, styles.big, recording && styles.faded]}>
                <SymbolView name="arrow.triangle.2.circlepath" size={22} tintColor="#fff" />
              </Pressable>
            </View>

            {/* 10. held the flash button: Auto / On / Off slide out to its left,
                   like the iPhone camera (tap anywhere else to close it) */}
            {flashMenu && (
              <>
                <Pressable style={StyleSheet.absoluteFill} onPress={() => setFlashMenu(false)} />
                <Animated.View
                  entering={FadeInRight.duration(180)}
                  exiting={FadeOutRight.duration(120)}
                  style={[styles.flashMenu, { top: Math.max(insets.top, 50) + 6 }]}>
                  {FLASH_OPTIONS.map((o) => (
                    <Pressable
                      key={o.value}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setFlash(o.value);
                        setFlashMenu(false);
                      }}
                      style={({ pressed }) => [
                        styles.flashRow,
                        flash === o.value && styles.flashOn,
                        pressed && styles.flashPressed,
                      ]}>
                      <SymbolView
                        name={o.icon}
                        size={14}
                        tintColor={o.value === 'off' ? '#fff' : '#FFD60A'}
                        style={styles.flashIcon}
                      />
                      <ThemedText
                        type="smallBold"
                        style={[styles.flashLabel, flash === o.value && styles.flashLabelOn]}>
                        {o.label}
                      </ThemedText>
                    </Pressable>
                  ))}
                </Animated.View>
              </>
            )}
          </View>
        </View>
      </GestureDetector>
    </SwipeToClose>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  white: { color: '#fff' },
  allowButton: {
    backgroundColor: '#fff',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: 20,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
  },
  // a pill on the same line as the flash button, just to its left
  flashMenu: {
    position: 'absolute',
    right: Spacing.three + 38 + 8,
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 3,
    borderRadius: 19,
    backgroundColor: 'rgba(30,30,30,0.9)',
  },
  flashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 16,
  },
  flashOn: { backgroundColor: 'rgba(255,214,10,0.18)' },
  flashPressed: { backgroundColor: 'rgba(255,255,255,0.12)' },
  flashIcon: { width: 16, height: 16 },
  flashLabel: { color: '#fff', fontFamily: Fonts.rounded },
  flashLabelOn: { color: '#FFD60A' },
  round: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  big: { width: 46, height: 46, borderRadius: 23 },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  redDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF3B30' },
  strip: { gap: 6, paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  thumb: { width: 84, height: 84, borderRadius: 12 },
  fill: { width: '100%', height: '100%' },
  libraryButton: { overflow: 'hidden', borderWidth: 2, borderColor: '#fff', borderRadius: 12 },
  faded: { opacity: 0.35 },
  middleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    minHeight: 40,
    paddingBottom: Spacing.two,
  },
  zoomChip: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  handle: {
    width: 44,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  shutterNote: { borderWidth: 6, borderColor: '#fff' },
  thumbIcon: { position: 'absolute', left: 4, bottom: 4, width: 12, height: 12 },
  controls: {
    marginBottom: Spacing.four,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.five,
  },
  shutterRing: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 5,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPhoto: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff' },
  shutterVideo: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#FF3B30' },
  shutterStop: { width: 30, height: 30, borderRadius: 7 },
  modes: { flexDirection: 'row', justifyContent: 'center', paddingBottom: Spacing.three },
  modePill: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  modeButton: { width: MODE_W, alignItems: 'center', paddingVertical: 6, borderRadius: 17 },
  lit: { position: 'absolute', left: 3, top: 3, bottom: 3, width: MODE_W, borderRadius: 17 },
  cover: { backgroundColor: '#000' },
  shutterPressed: { transform: [{ scale: 0.92 }] },

  mode: { color: '#fff', fontFamily: Fonts.rounded },
  clock: { color: '#fff', fontFamily: Fonts.rounded, fontVariant: ['tabular-nums'] },
});
