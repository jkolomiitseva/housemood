/*
  USE HOUSEHOLD: finds the household you belong to.
  - household = { id, name, invite_code }, or null if you haven't joined one yet.
  - loading   = true until we've checked for the person who is signed in now.
  - refresh() = ask again (we call it right after you create or join a household).
  Security: the database only lets you see households you are a member of,
  so "give me households" automatically means "give me MY household".
*/
import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

export type Household = { id: string; name: string; invite_code: string };

export function useHousehold(userId: string | undefined) {
  const [household, setHousehold] = useState<Household | null>(null);
  // Which user we last checked. If it's not the current user, we're still loading.
  const [checkedFor, setCheckedFor] = useState<string | undefined>(undefined);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase
      .from('households')
      .select('id, name, invite_code')
      .order('created_at')
      .limit(1)
      .maybeSingle();
    setHousehold(data);
    setCheckedFor(userId);
  }, [userId]);

  // Run once at the start, and again whenever a different person signs in.
  useEffect(() => {
    refresh();
  }, [refresh]);

  const loading = userId !== undefined && checkedFor !== userId;
  return { household, loading, refresh };
}