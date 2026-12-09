/*
  HOUSEHOLD: which household you belong to, shared with every screen.
  - useHouseholdLoader(userId) asks Supabase. Only the root layout calls it.
  - HouseholdContext passes the answer down to all screens ("context" =
    a value every screen inside can read, without passing props by hand).
  - useHousehold() is what screens call to read it: { household, loading, refresh }.
    household = { id, name, invite_code, take_turns, role, away_until }, or
    null if you haven't joined one yet. role = MY role there: owner, admin or
    member. away_until = my Away mode (null = home).
    refresh() = ask again (after you create, join or leave a household).
  Security: the database only lets you see households you are a member of,
  so "give me households" automatically means "give me MY household".
*/
import { createContext, useCallback, useContext, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

export type Role = 'owner' | 'admin' | 'member';
export type Household = {
  id: string;
  name: string;
  invite_code: string;
  take_turns: boolean; // "take turns buying" on the shopping list
  role: Role; // my role in this house
  away_until: string | null; // Away mode: I'm away until this day ("2026-12-13")
};

export function useHouseholdLoader(userId: string | undefined) {
  const [household, setHousehold] = useState<Household | null>(null);
  // Which user we last checked. If it's not the current user, we're still loading.
  const [checkedFor, setCheckedFor] = useState<string | undefined>(undefined);

  const refresh = useCallback(async () => {
    if (!userId) return;
    // 1. my house, and 2. my role in it (asked at the same time)
    const [house, me] = await Promise.all([
      supabase
        .from('households')
        .select('id, name, invite_code, take_turns')
        .order('created_at')
        .limit(1)
        .maybeSingle(),
      supabase
        .from('household_members')
        .select('role, away_until')
        .eq('user_id', userId)
        .limit(1)
        .maybeSingle(),
    ]);
    setHousehold(
      house.data
        ? { ...house.data, role: me.data?.role ?? 'member', away_until: me.data?.away_until ?? null }
        : null,
    );
    setCheckedFor(userId);
  }, [userId]);

  // Run once at the start, and again whenever a different person signs in.
  useEffect(() => {
    refresh();
  }, [refresh]);

  const loading = userId !== undefined && checkedFor !== userId;
  return { household, loading, refresh };
}

type HouseholdState = ReturnType<typeof useHouseholdLoader>;

export const HouseholdContext = createContext<HouseholdState | null>(null);

export function useHousehold() {
  const value = useContext(HouseholdContext);
  if (!value) throw new Error('useHousehold must be used inside HouseholdContext');
  return value;
}
