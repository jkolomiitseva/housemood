/*
  Repeating chores: "every 3 days", "every 2 weeks", "monthly".
  - repeatLabel(): the words for a row ("Daily", "Every 3 days").
  - nextDue(): when the next one is due, same rule as the database
    (partZ5.sql): done early counts from the due day, done late from today.
*/
import { daysFromToday, toDateString } from '@/lib/dates';

export type RepeatUnit = 'day' | 'week' | 'month';
export type Repeat = { every: number; unit: RepeatUnit };

// 1. the quick picks in the chore sheet (Custom... opens the stepper)
export const repeatPresets: { label: string; repeat: Repeat | null }[] = [
  { label: 'Never', repeat: null },
  { label: 'Daily', repeat: { every: 1, unit: 'day' } },
  { label: 'Weekly', repeat: { every: 1, unit: 'week' } },
  { label: 'Every 2 weeks', repeat: { every: 2, unit: 'week' } },
  { label: 'Monthly', repeat: { every: 1, unit: 'month' } },
];

export const sameRepeat = (a: Repeat | null, b: Repeat | null) =>
  a === b || (!!a && !!b && a.every === b.every && a.unit === b.unit);

// 2. "Daily", "Weekly", "Every 3 days", "Every 2 months"
export function repeatLabel(r: Repeat) {
  const preset = repeatPresets.find((p) => sameRepeat(p.repeat, r));
  if (preset) return preset.label;
  return `Every ${r.every} ${r.unit}${r.every === 1 ? '' : 's'}`;
}

// 3. the next due day ("2026-12-10")
export function nextDue(r: Repeat, dueDate: string | null) {
  const today = daysFromToday(0);
  const from = dueDate && dueDate > today ? dueDate : today;
  const d = new Date(`${from}T12:00:00`);
  if (r.unit === 'day') d.setDate(d.getDate() + r.every);
  if (r.unit === 'week') d.setDate(d.getDate() + 7 * r.every);
  if (r.unit === 'month') d.setMonth(d.getMonth() + r.every);
  return toDateString(d);
}
