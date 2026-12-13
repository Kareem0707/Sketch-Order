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

// Optional-chained: non-Vite bundles (the uniqueness auditor) have no
// import.meta.env — treat as unconfigured instead of crashing.
const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl as string, supabaseAnonKey as string)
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

// Kareem's WhatsApp number for order notifications (the number clients
// message after submitting a website order). International format
// without '+' and without spaces.
export const ADMIN_WHATSAPP_NUMBER = '201090678070';
