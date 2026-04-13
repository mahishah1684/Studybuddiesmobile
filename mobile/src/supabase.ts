import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Synced from /Users/mahishah/Desktop/server-copy/Frontend/.env
const SUPABASE_URL = 'https://yqmugkmorgjcmpupzbde.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_JFEAPFUc0h99uQBtKjjJ8g_K1ew1rAN';

export const GOOGLE_REDIRECT_URL = 'studybuddies://login-callback';
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;
