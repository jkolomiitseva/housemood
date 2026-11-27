/*
  USE SESSION: tells any screen who is signed in right now.
  - session = the signed-in user's login info, or null if nobody is signed in.
  - loading = true for a split second while we check the phone's saved login.
  - onAuthStateChange listens for sign-in / sign-out and updates instantly.
*/
import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 1. Check if someone is already signed in (saved on the phone).
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    // 2. Keep listening for sign-in and sign-out from now on.
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    // 3. Stop listening when this screen goes away.
    return () => data.subscription.unsubscribe();
  }, []);

  return { session, loading };
}