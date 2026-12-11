import { createClient as createSupabaseJsClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabase as sharedSupabase } from '@/lib/backend/client';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  (typeof __SUPABASE_URL__ !== 'undefined' ? __SUPABASE_URL__ : '');
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  (typeof __SUPABASE_KEY__ !== 'undefined' ? __SUPABASE_KEY__ : '');

/**
 * Browser Supabase client helper for SANGAM (Vite + React PWA).
 * Reuses the single shared client instance configured via VITE_SUPABASE_URL
 * and VITE_SUPABASE_PUBLISHABLE_KEY / VITE_SUPABASE_ANON_KEY.
 */
export const createClient = (): SupabaseClient | null => {
  if (sharedSupabase) return sharedSupabase;
  if (!supabaseUrl || !supabaseKey) return null;
  return createSupabaseJsClient(supabaseUrl, supabaseKey);
};
