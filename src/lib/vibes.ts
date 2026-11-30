/*
  The 4 vibes everyone shares, so the whole house knows what each one means.
  (You can also make your own one-off vibe in the picker.)
  A saved vibe is just an emoji + a label, so presetFor() finds out whether
  it's one of these 4, to show its longer hint. Each preset has its own
  color (vibeColor), so a vibe is easy to spot at a glance.
*/
export type VibeContent = { emoji: string; label: string };

export const PRESET_VIBES: (VibeContent & { hint: string; color: string })[] = [
  { emoji: '🎧', label: 'Heads down', hint: 'Busy, studying, quiet please', color: '#7A5CC4' },
  { emoji: '🛋️', label: 'Cozy at home', hint: 'Low-key and chill', color: '#D9734E' },
  { emoji: '🙌', label: 'Up for plans', hint: 'Hang out, errands, cook together', color: '#5E9A4A' },
  { emoji: '✈️', label: 'Out & about', hint: 'Barely home this week', color: '#2F7FB5' },
];

// is this vibe one of the 4 presets? (null = a custom one)
export function presetFor(v: VibeContent) {
  return PRESET_VIBES.find((p) => p.emoji === v.emoji && p.label === v.label) ?? null;
}

// the vibe's color (a made-up vibe gets the app's accent color)
export function vibeColor(v: VibeContent, fallback: string) {
  return presetFor(v)?.color ?? fallback;
}
