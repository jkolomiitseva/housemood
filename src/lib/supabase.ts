/*
  SUPABASE CLIENT: the app's one connection to our online database.
  Every screen imports `supabase` from this file to read or save data.
  - The URL and key come from the .env.local file.
  - localStorage (from expo-sqlite) remembers who is signed in,
    so users stay logged in after closing the app.
*/
import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

