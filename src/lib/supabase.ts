import { createClient } from '@supabase/supabase-js';

// Resolve from Cloudflare Pages Environment Variables / Secrets or Vite env
const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  (typeof process !== 'undefined' && process.env?.SUPABASE_URL) ||
  'https://upgwyrxkptcztetzfzlz.supabase.co';

const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  (typeof process !== 'undefined' && process.env?.SUPABASE_ANON_KEY) ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVwZ3d5cnhrcHRjenRldHpmemx6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA1MTI3MDQsImV4cCI6MjEwNjA4ODcwNH0.vMVMVeGDHPddJ6ae44bU1BeX7FTWXPgYTHzY2X3YAzQ';

if (!supabaseAnonKey || supabaseAnonKey === 'placeholder-anon-key') {
  console.warn(
    'Supabase anon key is missing. Set VITE_SUPABASE_ANON_KEY (or SUPABASE_ANON_KEY) in your Cloudflare Pages variables/secrets.'
  );
}

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey || 'placeholder-anon-key'
);

// Route Edge Function invocations through the same-origin proxy in browser
// to prevent CORS preflight OPTIONS errors on Supabase Edge Functions
if (typeof window !== 'undefined' && window.location?.origin) {
  try {
    (supabase.functions as any).url = `${window.location.origin}/functions/v1`;
  } catch (e) {
    console.warn('Could not set custom functions.url', e);
  }
}



