import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

function getSupabaseServerConfig() {
  return {
    url:
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      'https://placeholder.supabase.co',
    key:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      'placeholder-anon-key',
  };
}

/**
 * Next.js 15/16 async Server Component / Route Handler Supabase client.
 */
export async function createAsyncClient() {
  const cookieStore = await cookies();
  const { url, key } = getSupabaseServerConfig();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component; middleware handles session refresh.
        }
      },
    },
  });
}

/**
 * Backward-compatible synchronous helper for existing service callers.
 */
export function createClient() {
  const cookieStore: any = cookies();
  const { url, key } = getSupabaseServerConfig();

  return createServerClient(url, key, {
    cookies: {
      get(name: string) {
        return cookieStore?.get?.(name)?.value;
      },
      set(name: string, value: string, options: CookieOptions) {
        try {
          cookieStore?.set?.({ name, value, ...options });
        } catch {
          // Called from a Server Component; middleware handles session refresh.
        }
      },
      remove(name: string, options: CookieOptions) {
        try {
          cookieStore?.set?.({ name, value: '', ...options });
        } catch {
          // Called from a Server Component; middleware handles session refresh.
        }
      },
    },
  });
}
