// Supabase client — Phase 2 (Supabase) preparation.
// Reads the project URL and anon key from Vite env vars:
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
// (set them in Vercel -> Project -> Settings -> Environment Variables,
// and in .env for local development; never commit real keys.)
//
// Until the project is connected, `supabase` is null and
// `isSupabaseConfigured` is false — the app keeps working on
// localStorage exactly as before. Nothing imports this module yet;
// the order flow and admin panel will switch to it in the migration step.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  isSupabaseConfigured,
} from './supabaseConfig';

// Pass B bundle: config constants live in supabaseConfig.ts (no
// client library) so light routes can import them without pulling
// supabase-js; re-exported here for existing callers.
export { ADMIN_WHATSAPP_NUMBER, isSupabaseConfigured } from './supabaseConfig';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL as string, SUPABASE_ANON_KEY as string)
  : null;

/** Returns the configured client, or throws a clear error when Supabase is not connected yet. */
export function getSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    );
  }
  return supabase;
}

