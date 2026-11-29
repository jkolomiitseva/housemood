/*
  The 4 vibes everyone shares, so the whole house knows what each one means.
  (You can also make your own one-off vibe in the picker.)
  A saved vibe is just an emoji + a label, so presetFor() finds out whether
  it's one of these 4, to show its longer hint.
*/
export type VibeContent = { emoji: string; label: string };

export const PRESET_VIBES: (VibeContent & { hint: string })[] = [
  { emoji: '🎧', label: 'Heads down', hint: 'Busy, studying, quiet please' },
  { emoji: '🛋️', label: 'Cozy at home', hint: 'Low-key and chill' },
  { emoji: '🙌', label: 'Up for plans', hint: 'Hang out, errands, cook together' },
  { emoji: '✈️', label: 'Out & about', hint: 'Barely home this week' },
];

// is this vibe one of the 4 presets? (null = a custom one)
export function presetFor(v: VibeContent) {
  return PRESET_VIBES.find((p) => p.emoji === v.emoji && p.label === v.label) ?? null;
}
