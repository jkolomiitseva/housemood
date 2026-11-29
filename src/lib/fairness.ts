/*
  Fairness: who should get the next chore?
  Each roommate's "load" this week = points of chores they FINISHED in the
  last 7 days + points of unfinished chores already ASSIGNED to them.
  (Points come from effort: Quick 1, Medium 2, Big 3.)
  The suggestion is whoever has the lightest load. If two people tie for
  lightest, we don't suggest anyone, so it never feels random.
*/
import type { Chore } from '@/hooks/use-chores';

const WEEK = 7 * 24 * 60 * 60 * 1000;

// 1. everyone's load this week, e.g. { julia: 5, meow: 2 }
export function weeklyLoad(chores: Chore[], memberIds: string[]) {
  const weekAgo = new Date(Date.now() - WEEK).toISOString();
  const load: Record<string, number> = {};
  for (const id of memberIds) load[id] = 0;

  for (const c of chores) {
    if (c.done_at && c.done_by && c.done_at > weekAgo && c.done_by in load) {
      load[c.done_by] += c.points; // finished this week
    } else if (!c.done_at && c.assigned_to && c.assigned_to in load) {
      load[c.assigned_to] += c.points; // still on their plate
    }
  }
  return load;
}

// 2. the person with the lightest load (null if it's a tie or you live alone)
export function suggestAssignee(chores: Chore[], memberIds: string[]) {
  if (memberIds.length < 2) return null;
  const load = weeklyLoad(chores, memberIds);
  const sorted = [...memberIds].sort((a, b) => load[a] - load[b]);
  if (load[sorted[0]] === load[sorted[1]]) return null;
  return { userId: sorted[0], points: load[sorted[0]] };
}
