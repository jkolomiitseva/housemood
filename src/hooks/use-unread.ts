/*
  Unread count for the red badge on the Chat tab: roommates' messages that
  came in after I last had the chat open. Goes back to 0 as soon as I open
  the chat (the chat saves my "last read" time), and updates live.
*/
import { useCallback, useEffect, useId, useState } from 'react';

import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { supabase } from '@/lib/supabase';

export function useUnread() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const { session } = useSession();
  const myId = session?.user.id;
  const [count, setCount] = useState(0);
  const instance = useId();

  // 1. when did I last read, then count newer messages from others
  const recount = useCallback(async () => {
    if (!householdId || !myId) return;
    const { data: read } = await supabase
      .from('chat_reads')
      .select('last_read_at')
      .eq('household_id', householdId)
      .eq('user_id', myId)
      .maybeSingle();
    let query = supabase
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', householdId)
      .neq('user_id', myId);
    if (read) query = query.gt('created_at', read.last_read_at);
    const { count: n } = await query;
    setCount(n ?? 0);
  }, [householdId, myId]);

  // 2. count now, and again whenever a message comes in or I read the chat
  useEffect(() => {
    recount();
    if (!householdId) return;
    const channel = supabase
      .channel(`unread-${householdId}-${instance}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `household_id=eq.${householdId}`,
        },
        () => recount(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_reads',
          filter: `household_id=eq.${householdId}`,
        },
        () => recount(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, instance, recount]);

  return count;
}
