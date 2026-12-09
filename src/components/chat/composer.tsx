/*
  The chat box at the bottom (WhatsApp x Telegram).
  [+]  [ Message the house      📷 ]  [🎤]
  - + opens the attach sheet (recent photos, Photos, Camera, and more).
  - 📷 tap: our camera opens right away. HOLD: record a round video note.
  - 🎤 HOLD: record a voice message. Tap just shows how.
  - While recording, the box disappears and a big recording panel takes
    its place (so it's clear it started, and nothing gets tapped by mistake).
  - Holding: let go = send, slide left = cancel, slide up to the 🔒 =
    hands-free. Hands-free: 🗑, ⏸ pause / resume, and a big send button.
  - The screen stays awake while recording.
  - Start typing and 📷 + 🎤 turn into the send arrow (a ✓ while editing).
*/
import { Camera } from 'expo-camera';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';
import { type SFSymbol, SymbolView } from 'expo-symbols';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/ui/themed-text';
import type { NoteHandle } from '@/components/chat/video-note-camera';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useVoiceRecorder, type Voice } from '@/hooks/use-voice-recorder';
import { clock } from '@/lib/photos';

const CANCEL_AT = 120; // slide this far left to cancel
const LOCK_AT = 90; // slide this far up to lock
const MAX_VOICE_MS = 5 * 60 * 1000;
const RED = '#FF3B30';

type Kind = 'voice' | 'note';

type Props = {
  inputRef: RefObject<TextInputInstance | null>;
  text: string;
  onChangeText: (t: string) => void;
  editing: boolean;
  onSend: () => void;
  onAttach: () => void;
  onCamera: () => void;
  onVoice: (v: Voice) => void;
  noteRef: RefObject<NoteHandle | null>;
  noteActive: boolean;
  setNoteActive: (on: boolean) => void;
  onToast: (text: string) => void;
  onNeedAccess: (what: 'microphone' | 'camera') => void;
};

export function Composer(props: Props) {
  const { inputRef, text, onChangeText, editing, onSend, onAttach, noteActive } = props;
  const theme = useTheme();
  const voice = useVoiceRecorder();
  const [rec, setRec] = useState<{ kind: Kind; locked: boolean } | null>(null);
  const phase = useRef<'idle' | 'starting' | 'recording'>('idle');
  const letGoEarly = useRef(false);
  const locked = useRef(false); // slid up to the lock
  // which one is recording, kept in a ref so the finger's "let go" always
  // sees it right away (state only updates on the next draw)
  const kindRef = useRef<Kind>('voice');
  const startedAt = useRef(0);
  const [notePaused, setNotePaused] = useState(false);
  const [canPauseNote, setCanPauseNote] = useState(false);
  const [now, setNow] = useState(Date.now());
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const pulse = useSharedValue(1);
  const empty = !text.trim();

  // 1. start recording (permissions first; the iPhone pop-up stops this press)
  async function begin(kind: Kind) {
    if (phase.current !== 'idle') return;
    phase.current = 'starting';
    kindRef.current = kind;
    Keyboard.dismiss();
    letGoEarly.current = false;
    locked.current = false;
    dragX.value = 0;
    dragY.value = 0;
    let ok = false;
    if (kind === 'voice') {
      const res = await voice.start();
      if (res === 'asked') props.onToast('All set. Now hold 🎤 to record');
      if (res === 'denied') props.onNeedAccess('microphone');
      ok = res === 'recording';
    } else {
      ok = await notePermissions();
      if (ok) props.setNoteActive(true);
    }
    if (!ok) {
      phase.current = 'idle';
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    phase.current = 'recording';
    startedAt.current = Date.now();
    setNow(Date.now());
    setRec({ kind, locked: false });
    setNotePaused(false);
    activateKeepAwakeAsync('recording');
    if (letGoEarly.current) finish(kind, false); // let go before it even started
  }

  async function notePermissions() {
    const [cam, mic] = await Promise.all([
      Camera.getCameraPermissionsAsync(),
      Camera.getMicrophonePermissionsAsync(),
    ]);
    if (cam.granted && mic.granted) return true;
    if ((!cam.granted && !cam.canAskAgain) || (!mic.granted && !mic.canAskAgain)) {
      props.onNeedAccess('camera');
      return false;
    }
    if (!cam.granted) await Camera.requestCameraPermissionsAsync();
    if (!mic.granted) await Camera.requestMicrophonePermissionsAsync();
    props.onToast('All set. Now hold 📷 for a video note');
    return false;
  }

  // 2. stop: send it or throw it away
  async function finish(kind: Kind, send: boolean) {
    if (phase.current !== 'recording') return;
    phase.current = 'idle';
    setRec(null);
    deactivateKeepAwake('recording');
    dragX.value = withTiming(0);
    dragY.value = withTiming(0);
    if (!send) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    if (kind === 'voice') {
      const v = await voice.stop(send);
      if (v) props.onVoice(v);
      else if (send) props.onToast('Hold to record, let go to send');
    } else {
      if (props.noteRef.current) props.noteRef.current.finish(send);
      else props.setNoteActive(false); // the camera hadn't even shown up yet
    }
  }

  // 3. while holding: follow the finger
  function move(x: number, y: number) {
    if (phase.current !== 'recording' || locked.current) return;
    const kind = kindRef.current;
    dragX.value = Math.min(0, x);
    dragY.value = Math.min(0, y);
    if (x < -CANCEL_AT) finish(kind, false);
    else if (y < -LOCK_AT) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      locked.current = true;
      dragX.value = withTiming(0);
      dragY.value = withTiming(0);
      setRec({ kind, locked: true });
      if (kind === 'note') setCanPauseNote(!!props.noteRef.current?.canPause());
    }
  }
  function letGo() {
    if (phase.current === 'starting') letGoEarly.current = true;
    else if (phase.current === 'recording' && !locked.current) finish(kindRef.current, true);
  }

  // the gestures are made once; they call the newest versions of these
  const tap = (k: Kind) => {
    if (k === 'voice') props.onToast('Hold to record, let go to send');
    else props.onCamera();
  };
  const latest = useRef({ begin, move, letGo, tap });
  useEffect(() => {
    latest.current = { begin, move, letGo, tap };
  });
  const gestures = useMemo(() => {
    const make = (kind: Kind) =>
      Gesture.Exclusive(
        Gesture.Pan()
          .activateAfterLongPress(170)
          .runOnJS(true)
          .onStart(() => latest.current.begin(kind))
          .onUpdate((e) => latest.current.move(e.translationX, e.translationY))
          .onFinalize(() => latest.current.letGo()),
        Gesture.Tap()
          .runOnJS(true)
          .onEnd(() => latest.current.tap(kind)),
      );
    return { voice: make('voice'), note: make('note') };
  }, []);

  // 4. the timer + the pulsing red dot; voice stops itself at 5 minutes
  useEffect(() => {
    if (!rec) return;
    pulse.value = withRepeat(withTiming(0.3, { duration: 600 }), -1, true);
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, [rec, pulse]);
  // (pauses don't count)
  const elapsed = !rec
    ? 0
    : rec.kind === 'voice'
      ? voice.durationMs
      : (props.noteRef.current?.recordedMs() ?? now - startedAt.current);
  async function togglePause() {
    Haptics.selectionAsync();
    if (rec?.kind === 'voice') return voice.togglePause();
    const result = await props.noteRef.current?.togglePause();
    if (result === 'paused') setNotePaused(true);
    if (result === 'recording') setNotePaused(false);
  }
  const paused = rec?.kind === 'voice' ? voice.paused : notePaused;
  useEffect(() => {
    if (rec?.kind === 'voice' && elapsed > MAX_VOICE_MS) finish('voice', true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsed]);

  // 5. the video note hit 60s on its own (the camera already sent it)
  useEffect(() => {
    if (!noteActive && rec?.kind === 'note' && phase.current === 'recording') {
      phase.current = 'idle';
      setRec(null);
      deactivateKeepAwake('recording');
    }
  }, [noteActive, rec]);

  const dot = useAnimatedStyle(() => ({ opacity: pulse.value }));
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: dragX.value }],
    opacity: interpolate(dragX.value, [-CANCEL_AT, 0], [0.2, 1]),
  }));
  const follow = useAnimatedStyle(() => ({
    transform: [{ translateX: dragX.value }, { translateY: dragY.value }],
  }));
  const lockPill = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value * 0.6 }],
    opacity: interpolate(dragY.value, [-LOCK_AT, 0], [1, 0.85]),
  }));

  // the round button you're holding: big, following your finger, a 🔒 above it
  const held = (kind: Kind, icon: SFSymbol) =>
    rec?.kind === kind && !rec.locked ? (
      <View
        pointerEvents="none"
        style={[styles.heldSpot, kind === 'note' ? styles.atCamera : styles.atMic]}>
        <Animated.View
          style={[styles.lockPill, { backgroundColor: theme.backgroundElement }, lockPill]}>
          <SymbolView name="lock.fill" size={16} tintColor={theme.textSecondary} />
          <SymbolView name="chevron.up" size={13} tintColor={theme.textSecondary} />
        </Animated.View>
        <Animated.View style={[styles.bigCircle, { backgroundColor: theme.accent }, follow]}>
          <SymbolView name={icon} size={28} tintColor="#fff" />
        </Animated.View>
      </View>
    ) : null;

  // the live waveform while recording a voice message
  const bars = (
    <View style={styles.liveBars}>
      {voice.live.map((v, i) => (
        <View
          key={i}
          style={[styles.liveBar, { height: 4 + v * 18, backgroundColor: theme.accent }]}
        />
      ))}
    </View>
  );

  return (
    <View style={styles.wrap}>
      {/* 6. the normal box. While you hold to record it stays exactly as it is
             underneath (it has to keep feeling your finger, or the hold gets cut
             off) and the recording panel covers it. Gone once it's hands-free. */}
      {!rec?.locked && (
        <View style={[styles.bar, { backgroundColor: theme.backgroundElement }]}>
          {!editing && (
            <Pressable onPress={onAttach} hitSlop={8} style={styles.iconButton}>
              <SymbolView name="plus" size={24} tintColor={theme.textSecondary} />
            </Pressable>
          )}
          <TextInput
            ref={inputRef}
            style={[styles.input, { color: theme.text }]}
            placeholder="Message the house"
            placeholderTextColor={theme.textSecondary}
            value={text}
            onChangeText={onChangeText}
            multiline
            maxLength={1000}
          />
          {empty && !editing ? (
            <>
              <GestureDetector gesture={gestures.note}>
                <View style={styles.iconButton}>
                  <SymbolView name="camera" size={23} tintColor={theme.textSecondary} />
                </View>
              </GestureDetector>
              <GestureDetector gesture={gestures.voice}>
                <View style={styles.iconButton}>
                  <SymbolView name="mic" size={23} tintColor={theme.textSecondary} />
                </View>
              </GestureDetector>
            </>
          ) : (
            <Pressable onPress={onSend} disabled={empty} hitSlop={8}>
              <SymbolView
                name={editing ? 'checkmark.circle.fill' : 'arrow.up.circle.fill'}
                size={32}
                tintColor={theme.accent}
                style={{ opacity: empty ? 0.35 : 1 }}
              />
            </Pressable>
          )}
        </View>
      )}

      {/* 7. holding: a big panel with the timer + "slide to cancel" */}
      {rec && !rec.locked && (
        <Animated.View
          entering={FadeIn.duration(120)}
          pointerEvents="none"
          style={[styles.holdPanel, { backgroundColor: theme.backgroundElement }]}>
          <Animated.View style={[styles.redDot, dot]} />
          <ThemedText style={styles.bigClock}>{clock(elapsed)}</ThemedText>
          <Animated.View style={[styles.slideHint, slide]}>
            <SymbolView name="chevron.left" size={13} tintColor={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary" style={styles.rounded}>
              Slide to cancel
            </ThemedText>
          </Animated.View>
        </Animated.View>
      )}
      {held('note', 'video.fill')}
      {held('voice', 'mic.fill')}

      {/* 8. hands-free: timer + waveform on top, 🗑  ⏸  send below */}
      {rec?.locked && (
        <Animated.View
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(120)}
          style={[styles.lockedPanel, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.lockedTop}>
            <Animated.View style={[styles.redDot, paused ? styles.pausedDot : dot]} />
            <ThemedText style={styles.bigClock}>{clock(elapsed)}</ThemedText>
            {rec.kind === 'voice' ? (
              bars
            ) : (
              <ThemedText
                type="small"
                themeColor="textSecondary"
                style={[styles.flex, styles.rounded]}>
                {paused ? 'Paused' : 'Recording a video note'}
              </ThemedText>
            )}
          </View>
          <View style={styles.lockedButtons}>
            <Pressable
              onPress={() => finish(rec.kind, false)}
              hitSlop={10}
              style={[styles.sideButton, { backgroundColor: theme.background }]}>
              <SymbolView name="trash" size={19} tintColor={RED} />
            </Pressable>
            {(rec.kind === 'voice' || canPauseNote) && (
              <Pressable
                onPress={togglePause}
                hitSlop={10}
                style={[styles.sideButton, { backgroundColor: theme.background }]}>
                <SymbolView
                  name={
                    paused ? (rec.kind === 'voice' ? 'mic.fill' : 'record.circle') : 'pause.fill'
                  }
                  size={19}
                  tintColor={paused ? RED : theme.text}
                />
              </Pressable>
            )}
            <Pressable
              onPress={() => finish(rec.kind, true)}
              hitSlop={10}
              style={[styles.sendButton, { backgroundColor: theme.accent }]}>
              <SymbolView name="arrow.up" size={20} weight="bold" tintColor="#fff" />
            </Pressable>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { marginHorizontal: Spacing.three, marginBottom: Spacing.two },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    borderRadius: 22,
    paddingLeft: 6,
    paddingRight: 6,
    paddingVertical: 4,
    minHeight: 44,
  },
  iconButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    fontSize: 16,
    maxHeight: 120,
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 4,
  },
  // holding: covers the box (still there underneath), a bit taller than it
  holdPanel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 50,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: Spacing.four,
    paddingRight: 84, // room for the big button under your finger
  },
  redDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: RED },
  pausedDot: { opacity: 0.35 },
  bigClock: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    fontFamily: Fonts.rounded,
    minWidth: 46,
  },
  slideHint: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  rounded: { fontFamily: Fonts.rounded },
  // where the held button is (the 📷 or the 🎤 at the right end of the box)
  heldSpot: { position: 'absolute', bottom: 22, width: 0, height: 0 },
  atMic: { right: 24 },
  atCamera: { right: 64 },
  bigCircle: {
    position: 'absolute',
    left: -36,
    top: -36,
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  lockPill: {
    position: 'absolute',
    left: -18,
    top: -128,
    width: 36,
    paddingVertical: 10,
    borderRadius: 18,
    alignItems: 'center',
    gap: 6,
  },
  // hands-free
  lockedPanel: { borderRadius: 22, padding: Spacing.two + 2, gap: Spacing.two + 2 },
  lockedTop: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 24 },
  liveBars: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
    overflow: 'hidden',
  },
  liveBar: { width: 3, borderRadius: 2 },
  lockedButtons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sideButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
