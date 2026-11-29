/*
  Everyone's vibe in my household.
  Loads each roommate's vibe (only ones set in the last 7 days count, older
  ones have "expired"), lets me set or change my own, and listens for live
  changes so a roommate's new vibe shows up on Today right away.
*/
import { useCallback, useEffect, useId, useState } from 'react';

import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { supabase } from '@/lib/supabase';
import type { VibeContent } from '@/lib/vibes';

export type Vibe = VibeContent & { user_id: string; note: string; updated_at: string };

const WEEK = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds

export function useVibes() {
  const { household } = useHousehold();
  const { session } = useSession();
  const householdId = household?.id;
  const [vibes, setVibes] = useState<Vibe[]>([]);
  const instance = useId(); // unique per copy of the hook, see use-chores

  // 1. load this week's vibes
  const reload = useCallback(async () => {
    if (!householdId) return;
    const { data } = await supabase
      .from('vibes')
      .select('user_id, emoji, label, note, updated_at')
      .eq('household_id', householdId)
      .gt('updated_at', new Date(Date.now() - WEEK).toISOString());
    setVibes(data ?? []);
  }, [householdId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // 1b. live updates
  useEffect(() => {
    if (!householdId) return;
    const channel = supabase
      .channel(`vibes-${householdId}-${instance}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vibes' }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, reload, instance]);

  // 2. set my vibe ("upsert" = add my row, or replace it if I already have one)
  async function setMyVibe(card: VibeContent, note: string) {
    const { error } = await supabase.from('vibes').upsert({
      household_id: householdId,
      user_id: session?.user.id,
      emoji: card.emoji,
      label: card.label,
      note: note.trim(),
      updated_at: new Date().toISOString(),
    });
    if (!error) await reload();
    return error;
  }

  const myVibe = vibes.find((v) => v.user_id === session?.user.id) ?? null;

  return { vibes, myVibe, reload, setMyVibe };
}
