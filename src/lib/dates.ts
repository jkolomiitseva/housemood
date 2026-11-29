/*
  Small date helpers for chores and the Today tab.
  Chore due dates are stored as plain "YYYY-MM-DD" strings (no time), so
  these turn a date into that format and turn it back into friendly words
  like "Today", "Tomorrow", "2 days overdue" or "Fri, Dec 5", and say how
  long ago something happened ("2h ago", "yesterday", "Nov 26").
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

// 3. is this due date already in the past?
export function isOverdue(due: string) {
  return due < daysFromToday(0);
}

// 3b. "2026-11-29" -> "Tomorrow", "2 days overdue", "Fri, Dec 5"...
export function friendlyDue(due: string) {
  const today = daysFromToday(0);
  if (due < today) {
    const [y, m, d] = due.split('-').map(Number);
    const late = Math.round(
      (new Date().setHours(0, 0, 0, 0) - new Date(y, m - 1, d).getTime()) / 86400000,
    );
    return late === 1 ? '1 day overdue' : `${late} days overdue`;
  }
  if (due === today) return 'Today';
  if (due === daysFromToday(1)) return 'Tomorrow';
  const [y, m, d] = due.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

// 4. a moment in time -> "just now", "5m ago", "2h ago", "yesterday", "Nov 26"
//    (older than yesterday shows the real date, easier to check)
export function timeAgo(iso: string) {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  if (hours < 48) return 'yesterday';
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
