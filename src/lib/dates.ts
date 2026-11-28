/*
  Small date helpers for chores.
  Chore due dates are stored as plain "YYYY-MM-DD" strings (no time), so
  these turn a date into that format and turn it back into friendly words
  like "Today", "Tomorrow", "Overdue" or "Fri, Dec 5".
*/

// 1. Date -> "2026-11-28" (in the phone's own time zone)
export function toDateString(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// 2. today + N days, as "YYYY-MM-DD"
export function daysFromToday(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

// 3. "2026-11-29" -> "Tomorrow", "Overdue", "Fri, Dec 5"...
export function friendlyDue(due: string) {
  const today = daysFromToday(0);
  if (due < today) return 'Overdue';
  if (due === today) return 'Today';
  if (due === daysFromToday(1)) return 'Tomorrow';
  const [y, m, d] = due.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}