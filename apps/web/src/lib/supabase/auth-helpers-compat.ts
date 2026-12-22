import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublishableKey, getSupabaseUrl, supabase } from './client';

export function createClientComponentClient<T = any>(options?: any) {
  const url = getSupabaseUrl();
  const key = getSupabasePublishableKey();
  if (
    typeof window !== 'undefined' &&
    url !== 'https://placeholder.supabase.co' &&
    key !== 'placeholder-anon-key'
  ) {
    return createBrowserClient(url, key, options);
  }
  return supabase as any;
}

export function createRouteHandlerClient<T = any>(_context?: any) {
  return supabase as any;
}

export function createServerComponentClient<T = any>(_context?: any) {
  return supabase as any;
}

export { createBrowserClient, createServerClient } from '@supabase/ssr';
