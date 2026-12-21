# What's For Dinner — Mobile MVP (`mobile-mvp`)

Standalone, mobile-first 4-screen React + TypeScript + Vite + Tailwind PWA / Capacitor-ready shell implementing the wire contract from `docs/mobile_mvp/MVP_API_CONTRACT.md`, `docs/mobile_mvp/types.ts`, and `docs/mobile_mvp/AI_STUDIO_HANDOFF.md` (`origin/chore/hygiene-and-mobile-mvp-spec`).

## Quick Start (Offline Prototype Mode — Default)

```bash
cd mobile-mvp
npm install
npm run dev
```

Or preview the production build:

```bash
cd mobile-mvp
npm run build
npm run preview
```

## Switching from `mock` → `live` Supabase Adapter

By default (`VITE_WFD_DATA_MODE=mock` or unset), the app runs completely offline using `src/adapters/mockAdapter.ts` with persistent on-device `localStorage` state (`wfd_mvp_v1:*`).

To switch to live Supabase Edge Functions & PostgREST (after staging RLS and Edge Function verification passes):

1. Copy `.env.example` to `.env.local`:
   ```env
   VITE_WFD_DATA_MODE=live
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-public-publishable-or-anon-key>
   ```
2. Provide an authenticated user JWT callback (`accessToken: () => Promise<string>`) to `resolveDataAdapter()` in `src/App.tsx` backed by Supabase Auth stored in Android secure storage.
3. **Never** place `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, or database credentials in client env files or bundles.

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
