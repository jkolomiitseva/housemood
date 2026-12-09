/*
  Chores for my household.
  Loads the household's chores from Supabase and sorts them (to-do first,
  urgent first, soonest due first). Also gives the screen functions to add,
  edit, complete/un-complete and delete a chore, plus the list of roommates for
  the "who does it?" picker. A repeating chore puts its next one on the list
  by itself when it's done (the database does that, see partZ5.sql), and
  chores can be nudged (a kind line in the chat).
  It also listens for live changes, so when a roommate adds or completes
  a chore it shows up on your phone right away.
  Finished chores drop off the list after 7 days, and only the person who
  finished a chore can undo it. The database rules make sure you only ever
  see and change chores from your own household.
*/
import { useCallback, useEffect, useId, useState } from 'react';
import { Alert } from 'react-native';

import { useHousehold } from '@/hooks/use-household';
import { daysFromToday } from '@/lib/dates';
import { useSession } from '@/hooks/use-session';
import { type RepeatUnit } from '@/lib/repeat';
import { supabase } from '@/lib/supabase';

export type Urgency = 'low' | 'normal' | 'urgent';

export type Chore = {
  id: string;
  title: string;
  description: string;
  assigned_to: string | null;
  urgency: Urgency;
  due_date: string | null; // "2026-11-30"
  points: number;
  done_at: string | null;
  done_by: string | null;
  created_by?: string; // who added it (for the chore's history)
  created_at?: string;
  repeat_every: number | null; // repeats every N units (empty = once)
  repeat_unit: RepeatUnit;
  take_turns: boolean; // repeating: the next one goes to the next roommate
  nudged_at: string | null;
};

export type NewChore = {
  title: string;
  description: string;
  assigned_to: string | null;
  urgency: Urgency;
  due_date: string | null;
  points: number;
  repeat_every?: number | null;
  repeat_unit?: RepeatUnit;
  take_turns?: boolean;
};

export type Roommate = {
  user_id: string;
  display_name: string;
  away_until: string | null; // "2026-12-13" = away until then (Away mode)
  joined_at: string;
};

// is this roommate away today?
export const isAway = (r: Roommate | undefined) =>
  !!r?.away_until && r.away_until >= daysFromToday(0);

// "Away until Sat" (short) or "Away until Sat, Dec 26" (long)
export function awayText(day: string, long = false) {
  const d = new Date(`${day}T12:00:00`);
  if (day === daysFromToday(0)) return 'Away today';
  if (day === daysFromToday(1)) return 'Away until tomorrow';
  return `Away until ${d.toLocaleDateString(undefined, long ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'short' })}`;
}

// home people first, away people last (keeps everyone's own order otherwise)
export const homeFirst = <T extends Roommate>(list: T[]) =>
  [...list].sort((a, b) => Number(isAway(a)) - Number(isAway(b)));

const DAY = 24 * 60 * 60 * 1000; // one day in milliseconds

// urgent -> normal -> low
const urgencyOrder: Record<Urgency, number> = { urgent: 0, normal: 1, low: 2 };

function sortChores(list: Chore[]) {
  return [...list].sort((a, b) => {
    // 1. not-done before done
    if (!a.done_at !== !b.done_at) return a.done_at ? 1 : -1;
    // 2. more urgent first
    if (a.urgency !== b.urgency) return urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
    // 3. earlier due date first, no due date last
    return (a.due_date ?? '9999') < (b.due_date ?? '9999') ? -1 : 1;
  });
}

export function useChores() {
  const { household } = useHousehold();
  const { session } = useSession();
  const householdId = household?.id;
  const [chores, setChores] = useState<Chore[]>([]);
  const [roommates, setRoommates] = useState<Roommate[]>([]);
  const [loading, setLoading] = useState(true);
  // a unique id for this copy of the hook (Today and Tasks each have one),
  // so their live-update channels don't clash
  const instance = useId();

  // 1. load chores + roommates
  const reload = useCallback(async () => {
    if (!householdId) return;
    const [choresRes, roommatesRes] = await Promise.all([
      supabase
        .from('chores')
        .select(
          'id, title, description, assigned_to, urgency, due_date, points, done_at, done_by, created_by, created_at, repeat_every, repeat_unit, take_turns, nudged_at',
        )
        .eq('household_id', householdId)
        // not done, or done in the last 7 days (older ones just stop showing)
        .or(`done_at.is.null,done_at.gt.${new Date(Date.now() - 7 * DAY).toISOString()}`),
      supabase.rpc('household_roommates'),
    ]);
    setChores(sortChores(choresRes.data ?? []));
    setRoommates(roommatesRes.data ?? []);
    setLoading(false);
  }, [householdId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // 1b. live updates: when anyone adds, completes or deletes a chore,
  //     Supabase pings us and we reload, so roommates' changes appear instantly
  useEffect(() => {
    if (!householdId) return;
    const channel = supabase
      .channel(`chores-${householdId}-${instance}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chores' }, () => reload())
      .subscribe();
    // stop listening when the screen goes away
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, reload, instance]);

  // 2. add a chore
  async function addChore(chore: NewChore) {
    const { error } = await supabase.from('chores').insert({ ...chore, household_id: householdId });
    if (!error) await reload();
    return error;
  }

  // 2b. edit a chore (from the chore sheet)
  async function updateChore(id: string, changes: NewChore) {
    const { error } = await supabase.from('chores').update(changes).eq('id', id);
    if (!error) await reload();
    return error;
  }

  // 3. tap the circle: done <-> not done
  async function toggleDone(chore: Chore) {
    // only the person who finished it can undo it (the database checks this too)
    if (chore.done_at && chore.done_by && chore.done_by !== session?.user.id) {
      return Alert.alert('Already done', 'Only the person who finished this chore can undo it.');
    }
    const nowDone = !chore.done_at;
    const changes = nowDone
      ? {
          done_at: new Date().toISOString(),
          done_by: session?.user.id ?? null,
          // today on this phone's calendar, so a daily chore done at 11 PM is due tomorrow
          done_on: daysFromToday(0),
        }
      : { done_at: null, done_by: null, done_on: null };
    // update the screen right away so it feels instant, then save
    setChores((list) =>
      sortChores(list.map((c) => (c.id === chore.id ? { ...c, ...changes } : c))),
    );
    const { error } = await supabase.from('chores').update(changes).eq('id', chore.id);
    // repeating chore: the database just put the next one on the list
    if (!error && chore.repeat_every) reload();
    if (error) {
      reload(); // didn't save, so put the screen back how it really is
      // undoing it while the same chore is already back on the list: that open
      // one is the one to do, so this mistaken "done" just goes away
      if (error.code === '23505') {
        await supabase.from('chores').delete().eq('id', chore.id);
        reload();
      }
    }
  }

  // 3c. a kind reminder in the chat, once a day per chore (the database checks)
  async function nudge(chore: Chore, line: string) {
    const { error } = await supabase.rpc('nudge_chore', { chore: chore.id, line });
    if (!error) reload();
    return error;
  }

  // 4. delete
  async function deleteChore(id: string) {
    setChores((list) => list.filter((c) => c.id !== id));
    await supabase.from('chores').delete().eq('id', id);
  }

  return {
    chores,
    roommates,
    loading,
    reload,
    addChore,
    updateChore,
    toggleDone,
    nudge,
    deleteChore,
  };
}
