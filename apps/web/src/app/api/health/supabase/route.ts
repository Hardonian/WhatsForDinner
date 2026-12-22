import { NextResponse } from 'next/server';
import { createAsyncClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const hasKey = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  if (!url || !hasKey || url.includes('placeholder.supabase.co')) {
    return NextResponse.json(
      { ok: false, configured: false, error: 'Supabase URL or publishable key is not configured.' },
      { status: 503 }
    );
  }

  try {
    const start = Date.now();
    const supabase = await createAsyncClient();
    const { error: authError } = await supabase.auth.getSession();

    const jwksRes = await fetch(`${url.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`, {
      cache: 'no-store',
    });

    return NextResponse.json(
      {
        ok: !authError && jwksRes.ok,
        configured: true,
        projectUrl: url,
        authReachable: jwksRes.ok,
        latencyMs: Date.now() - start,
      },
      { status: !authError && jwksRes.ok ? 200 : 503 }
    );
  } catch (error) {
    return NextResponse.json(
      { ok: false, configured: true, error: (error as Error).message },
      { status: 503 }
    );
  }
}
