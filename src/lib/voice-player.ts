/*
  One voice-message player for the whole chat (like WhatsApp: start another
  voice message and the first one stops). Every voice bubble reads the same
  little state: which message is playing, where it is, how fast.
  - Plays even when the phone is on silent.
  - Speed: 1x, 1.5x, 2x (tap the speed pill).
  - Tap or drag on the waveform to jump around.
*/
import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { useSyncExternalStore } from 'react';

type State = {
  id: string | null; // the message that's loaded
  playing: boolean;
  position: number; // seconds
  duration: number; // seconds
  rate: number;
};

let state: State = { id: null, playing: false, position: 0, duration: 0, rate: 1 };
const listeners = new Set<() => void>();
let player: AudioPlayer | null = null;

function update(change: Partial<State>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

// 1. bubbles subscribe to this
export function useVoicePlayback() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

// 2. the player, made once, reporting where it is 10 times a second
function getPlayer() {
  if (player) return player;
  player = createAudioPlayer(null, { updateInterval: 100 });
  player.addListener('playbackStatusUpdate', (s) => {
    if (s.didJustFinish) {
      player?.pause();
      player?.seekTo(0);
      update({ playing: false, position: 0 });
      return;
    }
    update({
      playing: s.playing,
      position: s.currentTime,
      duration: s.duration || state.duration,
    });
  });
  return player;
}

// 3. play/pause a voice message (a different one replaces the current one)
export async function toggleVoice(id: string, url: string, startAt = 0) {
  const p = getPlayer();
  if (state.id === id) {
    if (state.playing) p.pause();
    else p.play();
    return;
  }
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
  p.replace({ uri: url });
  p.setPlaybackRate(state.rate);
  update({ id, playing: true, position: startAt, duration: 0 });
  if (startAt) await p.seekTo(startAt);
  p.play();
}

// 4. jump to a spot (seconds) in the one that's loaded
export async function seekVoice(seconds: number) {
  update({ position: seconds });
  await player?.seekTo(seconds);
}

// 5. 1x -> 1.5x -> 2x -> 1x
export function nextRate() {
  const rate = state.rate === 1 ? 1.5 : state.rate === 1.5 ? 2 : 1;
  player?.setPlaybackRate(rate);
  update({ rate });
}

// 6. stop everything (before recording, or when leaving the chat)
export function stopVoice() {
  player?.pause();
  update({ id: null, playing: false, position: 0 });
}
