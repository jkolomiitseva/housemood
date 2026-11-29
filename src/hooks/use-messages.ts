/*
  The household group chat.
  Loads the latest 100 messages (newest first, which is what the upside-down
  chat list wants), sends new ones, and lets you unsend your own. It listens
  live: a roommate's message shows up the moment it's sent, without
  reloading everything.
*/
import { useCallback, useEffect, useId, useState } from 'react';

import { useHousehold } from '@/hooks/use-household';
import { supabase } from '@/lib/supabase';

export type Message = { id: string; user_id: string; body: string; created_at: string };

export function useMessages() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const instance = useId(); // unique per copy of the hook, see use-chores

  // add a message to the list once (newest first), skipping ones we already have
  const addToList = (m: Message) =>
    setMessages((list) =>
      list.some((x) => x.id === m.id)
        ? list
        : [m, ...list].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    );

  // 1. load the latest 100
  const reload = useCallback(async () => {
    if (!householdId) return;
    const { data } = await supabase
      .from('messages')
      .select('id, user_id, body, created_at')
      .eq('household_id', householdId)
      .order('created_at', { ascending: false })
      .limit(100);
    setMessages(data ?? []);
    setLoading(false);
  }, [householdId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // 1b. live: new message -> add it; unsent message -> take it out
  useEffect(() => {
    if (!householdId) return;
    const channel = supabase
      .channel(`messages-${householdId}-${instance}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `household_id=eq.${householdId}`,
        },
        (payload) => addToList(payload.new as Message),
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (payload) =>
        setMessages((list) => list.filter((m) => m.id !== (payload.old as { id: string }).id)),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, instance]);

  // 2. send (shows up right away, the live update won't add it twice)
  async function send(body: string) {
    const { data, error } = await supabase
      .from('messages')
      .insert({ body: body.trim(), household_id: householdId })
      .select('id, user_id, body, created_at')
      .single();
    if (data) addToList(data);
    return error;
  }

  // 3. unsend one of mine
  async function unsend(id: string) {
    setMessages((list) => list.filter((m) => m.id !== id));
    await supabase.from('messages').delete().eq('id', id);
  }

  return { messages, loading, reload, send, unsend };
}
