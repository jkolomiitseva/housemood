/*
  Chores for my household.
  Loads the household's chores from Supabase and sorts them (to-do first,
  urgent first, soonest due first). Also gives the screen functions to add,
  complete/un-complete and delete a chore, plus the list of roommates for
  the "who does it?" picker. The database rules make sure you only ever
  see and change chores from your own household.
*/
import { useCallback, useEffect, useState } from 'react';

import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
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
};

export type NewChore = {
  title: string;
  description: string;
  assigned_to: string | null;
  urgency: Urgency;
  due_date: string | null;
  points: number;
};

export type Roommate = { user_id: string; display_name: string };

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

  // 1. load chores + roommates
  const reload = useCallback(async () => {
    if (!householdId) return;
    const [choresRes, roommatesRes] = await Promise.all([
      supabase
        .from('chores')
        .select('id, title, description, assigned_to, urgency, due_date, points, done_at')
        .eq('household_id', householdId),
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
      .channel(`chores-${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chores' }, () => reload())
      .subscribe();
    // stop listening when the screen goes away
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, reload]);

  // 2. add a chore
  async function addChore(chore: NewChore) {
    const { error } = await supabase
      .from('chores')
      .insert({ ...chore, household_id: householdId });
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
    const nowDone = !chore.done_at;
    const changes = nowDone
      ? { done_at: new Date().toISOString(), done_by: session?.user.id }
      : { done_at: null, done_by: null };
    // update the screen right away so it feels instant, then save
    setChores((list) =>
      sortChores(list.map((c) => (c.id === chore.id ? { ...c, done_at: changes.done_at } : c))),
    );
    await supabase.from('chores').update(changes).eq('id', chore.id);
  }

  // 4. delete
  async function deleteChore(id: string) {
    setChores((list) => list.filter((c) => c.id !== id));
    await supabase.from('chores').delete().eq('id', id);
  }

    return { chores, roommates, loading, reload, addChore, updateChore, toggleDone, deleteChore };
}