/*
  Recording a voice message: hold the mic, talk, let go.
  - First time: iPhone asks for the microphone. We don't record on that
    press (the pop-up interrupts it); next hold works.
  - While recording we keep how loud it is every 80 ms, which becomes the
    waveform you see on the bubble (squeezed down to 48 bars, 0-100).
  - Anything under half a second is thrown away (a mis-tap).
  - Pause / resume (when you've locked it hands-free).
*/
import {
  RecordingPresets,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useEffect, useRef, useState } from 'react';

import { stopVoice } from '@/lib/voice-player';

export type Voice = { uri: string; durationMs: number; waveform: number[] };

const BARS = 48;

// dB (-160..0) -> 0..1, so quiet talking still shows
const level = (db: number) => Math.min(1, Math.max(0, (db + 50) / 50));

// lots of samples -> 48 bars, 0-100 (never totally flat)
export function squeeze(samples: number[], bars = BARS) {
  if (!samples.length) return Array(bars).fill(5);
  return Array.from({ length: bars }, (_, i) => {
    const from = Math.floor((i * samples.length) / bars);
    const to = Math.max(from + 1, Math.floor(((i + 1) * samples.length) / bars));
    const chunk = samples.slice(from, to);
    const avg = chunk.reduce((a, b) => a + b, 0) / chunk.length;
    return Math.max(5, Math.round(avg * 100));
  });
}

export function useVoiceRecorder() {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const status = useAudioRecorderState(recorder, 80);
  const samples = useRef<number[]>([]);
  const [live, setLive] = useState<number[]>([]);
  const [paused, setPaused] = useState(false); // the last bit, for the bars while recording

  // 1. collect loudness while recording
  useEffect(() => {
    if (status.isRecording && status.metering !== undefined) {
      samples.current.push(level(status.metering));
      setLive(samples.current.slice(-28));
    }
  }, [status]);

  // 2. start. Gives back 'asked' the first time (iPhone pop-up), 'denied' if off.
  async function start(): Promise<'recording' | 'asked' | 'denied'> {
    const now = await getRecordingPermissionsAsync();
    if (!now.granted) {
      if (!now.canAskAgain) return 'denied';
      await requestRecordingPermissionsAsync();
      return 'asked';
    }
    stopVoice();
    setPaused(false);
    samples.current = [];
    setLive([]);
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    return 'recording';
  }

  // 2b. pause / keep going
  function togglePause() {
    if (paused) recorder.record();
    else recorder.pause();
    setPaused(!paused);
  }

  // 3. stop. send = keep it; otherwise it's thrown away.
  async function stop(send: boolean): Promise<Voice | null> {
    const durationMs = recorder.getStatus().durationMillis;
    setPaused(false);
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false }); // back to the loud speaker
    const uri = recorder.uri;
    if (!send || !uri || durationMs < 500) return null;
    return { uri, durationMs, waveform: squeeze(samples.current) };
  }

  return {
    start,
    stop,
    durationMs: status.durationMillis,
    live,
    paused,
    togglePause,
  };
}
