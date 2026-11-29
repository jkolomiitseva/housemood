/*
  "Meow is typing…": tells roommates when I'm typing in the chat, and tells
  me when they are. Nothing is saved, it's just a quick live signal on a
  private channel only people in the house can use (see partR.sql).
  - While I type, send "typing" at most every 2 seconds.
  - When I send (or clear the box), send "stopped".
  - Someone counts as typing until 4 seconds after their last signal,
    so it goes away by itself if their phone loses signal.
*/
import { type RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';

import { useHousehold } from '@/hooks/use-household';
import { useSession } from '@/hooks/use-session';
import { supabase } from '@/lib/supabase';

const SEND_EVERY = 2000;
const LASTS = 4000;

export function useTyping() {
  const { household } = useHousehold();
  const householdId = household?.id;
  const { session } = useSession();
  const myId = session?.user.id;
  const [typing, setTyping] = useState<Record<string, number>>({}); // user id -> until when
  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastSent = useRef(0);

  // 1. join the house's typing channel and listen
  useEffect(() => {
    if (!householdId) return;
    const channel = supabase
      .channel(`typing:${householdId}`, { config: { private: true, broadcast: { self: false } } })
      .on('broadcast', { event: 'typing' }, ({ payload }) =>
        setTyping((t) => ({ ...t, [payload.user_id]: Date.now() + LASTS })),
      )
      .on('broadcast', { event: 'stopped' }, ({ payload }) =>
        setTyping(({ [payload.user_id]: _, ...rest }) => rest),
      )
      .subscribe();
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [householdId]);

  // 2. every second, forget anyone whose signal ran out
  const someone = Object.keys(typing).length > 0;
  useEffect(() => {
    if (!someone) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTyping((t) => Object.fromEntries(Object.entries(t).filter(([, until]) => until > now)));
    }, 1000);
    return () => clearInterval(timer);
  }, [someone]);

  // 3. tell the others I'm typing / I stopped
  function imTyping() {
    const now = Date.now();
    if (!myId || now - lastSent.current < SEND_EVERY) return;
    lastSent.current = now;
    channelRef.current?.send({ type: 'broadcast', event: 'typing', payload: { user_id: myId } });
  }
  function iStopped() {
    if (!myId || lastSent.current === 0) return;
    lastSent.current = 0;
    channelRef.current?.send({ type: 'broadcast', event: 'stopped', payload: { user_id: myId } });
  }

  return { typingIds: Object.keys(typing).filter((id) => id !== myId), imTyping, iStopped };
}
