# What's For Dinner: Hearthline — Mobile MVP (`mobile-mvp`)

Standalone, mobile-first React + TypeScript + Vite + Tailwind PWA / Capacitor-ready shell for **What's For Dinner: Hearthline** (Living Counter Pantry with **Braise**, Tonight's 3 Picks, **Dinner Duel**, **Mystery Basket**, Focus Cook Mode, Shopping List, and **Flavor Passport**) implementing the wire contract from `docs/mobile_mvp/MVP_API_CONTRACT.md`, `docs/mobile_mvp/types.ts`, and `docs/mobile_mvp/AI_STUDIO_HANDOFF.md`.

> **Allergen safety:** Ingredient matching does **not** guarantee cross-contact
> safety. The app filters recipes by allergen flags and ingredient names and
> fails closed when allergen metadata is missing, unrecognized, or blank — but
> it cannot see shared fryers, packaging warnings, or "may contain" labels.
> Check labels and shared equipment before cooking.

## Quick Start (Offline Prototype Mode — Default)

```bash
cd mobile-mvp
npm install
npm run dev
```

Or preview the production build (includes offline Service Worker `dist/sw.js` + `manifest.webmanifest`):

```bash
cd mobile-mvp
npm run build
npm run preview
```

## Installable PWA & Offline Support

- **Manifest**: `public/manifest.webmanifest` (`display: standalone`, `orientation: portrait`, Warm Linen `#FAF7F2` background, Ember `#D94F30` theme, SVG + 192px/512px/maskable PNG icons).
- **Offline Caching**: `vite.config.ts` emits a versioned `dist/sw.js` precaching the app shell and all hashed JS/CSS assets on first load. In default `mock` mode, the entire Hearthline app (Pantry, Tonight, Dinner Duel, Mystery Basket, Focus Cook Mode, Shop, Flavor Passport, and Delete All My Data) works with zero network after first load.

## Android Play Store `.aab` Packaging (3-Command Capacitor Flow)

Prerequisites (on the release machine only — intentionally not installed in `mobile-mvp/node_modules`): Android Studio / Android SDK + JDK 17 + your local Play App Signing upload keystore.

```bash
# 1. Build the production web bundle and add the Capacitor Android shell (one-time add)
npm run build && npm install --no-save @capacitor/core @capacitor/cli @capacitor/android && npx cap add android

# 2. Sync the built dist/ bundle and capacitor.config.ts into android/
npx cap sync android

# 3. Build the release Android App Bundle (.aab) for Google Play Console Closed Testing
cd android && ./gradlew bundleRelease
```

Output bundle: `mobile-mvp/android/app/build/outputs/bundle/release/app-release.aab` (sign with your local upload keystore via `android/app/build.gradle` or Android Studio **Build → Generate Signed App Bundle**).

## Switching from `mock` → `live` Supabase Adapter

By default (`VITE_WFD_DATA_MODE=mock` or unset), the app runs completely offline using `src/adapters/mockAdapter.ts` with persistent on-device `localStorage` state (`wfd_mvp_v1:*`).

To switch to live Supabase Edge Functions & PostgREST (after the two-user staging RLS and Edge Function verification passes):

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
npm run test:e2e
npm run test:hearth
npm run test:diorama
npm run test:expansion
node tests/audit-dist.mjs
```
