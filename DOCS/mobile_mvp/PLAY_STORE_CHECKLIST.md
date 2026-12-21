# Google Play Store Pre-Submission Checklist — `What's For Dinner: Hearthline`

> **Status**: Prepared for **Google Play Closed Testing (Internal / Closed Track)** in `mock`
> (offline-first) mode. Do **not** submit to Production or flip `VITE_WFD_DATA_MODE=live` until the
> gating items in Section 7 are completed.

---

## 1. Store Listing Copy (100% Original IP)

- **App Name (≤ 30 chars)**: `What's For Dinner: Hearthline` *(29 chars)*
- **Short Description (≤ 80 chars)**:
  `Cook with Braise: scan your fridge, duel for dinner, and earn Passport stamps.` *(78 chars)*
- **Category**: Food & Drink
- **Package ID (`capacitor.config.ts`)**: `com.hardonian.whatsfordinner`

### Full Description Draft

> Stop staring at an open fridge at 6 PM. **What's For Dinner: Hearthline** brings warmth, speed,
> and play to weeknight cooking—guided by **Braise**, your cheerful copper-pot kitchen companion.
> Turn the ingredients already on your shelf into 3 tailored meals, settle what to eat in 60
> seconds, and cook hands-free with zero ad clutter.
>
> **Inside Hearthline:**
>
> - **Living Counter Pantry & Braise**: Add ingredients manually in seconds, or optionally snap a
>   fridge photo or grocery receipt and review every detected chip before saving. **Braise** reacts
>   to your shelf and highlights expiring produce with a warm saffron rescue glow so nothing goes to
>   waste.
> - **Tonight's 3 Picks**: Get 3 ranked dinner ideas tailored to what's on hand, your preferred cook
>   time (≤ 15 min, ≤ 30 min, or any time), diet, and strict fail-closed allergen exclusions. Swap
>   or pass any pick to refine your local tastes.
> - **Dinner Duel**: Can't agree on dinner? Pass the phone for a fast 5-card swipe round—the first
>   mutual **Yes** triggers the **Showtime Reveal** and opens the winning recipe immediately.
> - **Mystery Basket**: Turn 3 rescue-priority pantry items into a quick after-hours culinary
>   challenge and keep a downloadable **Hearthline** dish postcard when you clear the basket.
> - **Focus Cook Mode**: Scale servings, check off pantry ingredients, cook hands-free with
>   large-type step cards and a built-in kitchen timer, and tap **Mark Cooked!** to update your
>   shelf.
> - **Flavor Passport & Cook's Nook**: Unlock 6 culinary stamps (*15-Min Sprint*, *Pantry Rescue*,
>   *Sauce Weaver*, *Global Nomad*, *Duel Champion*, *Basket Clearer*), customize **Braise's**
>   outfits and counter themes, and try pantry-adapted postcards from **Cook's Nook**.
> - **Aisle-Grouped Shopping List**: Send missing ingredients to your list in one tap, check items
>   off as you shop, and share or copy a clean plain-text grocery list.
> - **Privacy & Full Control**: Zero ad trackers, raw scan photos are never stored, and you can wipe
>   all of your data anytime from **Settings & Privacy → Delete All My Data**.
>
> *Allergen & Food-Safety Notice: Recipe suggestions, pantry matches, Dinner Duel decks, Mystery
> Baskets, and Cook's Nook postcards are provided for meal-planning convenience only and are not
> medical or allergy-safety guarantees. Always verify product labels, cross-contact risks, and safe
> internal cooking temperatures independently.*

---

## 2. Camera & Photo Permission Justification (Play Console Permissions Declaration)

- **Requested Permission**: `android.permission.CAMERA` (optional, runtime-only via system camera /
  photo picker)
- **Justification Copy for Play Console Review**:
  > Camera and photo picker access are strictly optional and requested only when the user explicitly
  > taps **Snap Fridge** or **Scan Receipt** on the Pantry screen. Photos are used solely to detect
  > ingredient names and quantities for the user's review before saving to their pantry. Raw images
  > are never saved to device storage, never uploaded to public buckets, and never logged. Users can
  > deny camera access and use the full app—including manual quick-add, Tonight's 3 Picks, Dinner
  > Duel, Mystery Basket, Focus Cook Mode, Shopping List, and Flavor Passport—at any time.
- **Verification**:
  - [x] App launches and runs end-to-end without granting camera permission.
  - [x] Hidden `<input type="file" accept="image/*" capture="environment">` is triggered only on
    explicit user tap.
  - [x] Raw `imageBase64` is never written to `localStorage` or telemetry.

---

## 3. Google Play Data Safety Form Mapping

> **Important**: Fill out the Play Console **Data Safety** form to match the **exact mode shipped in
> the `.aab`**. If you ship Closed Testing in `mock` mode first and later enable `live` Supabase
> sync, you **must** update the Data Safety form before promoting the `live` build.

### A. Current Build — Offline v1 Mode (`VITE_WFD_DATA_MODE=mock`, Default)

| Play Console Data Safety Question | Answer | Evidence / Notes |
| --- | --- | --- |
| Does your app collect or share any of the required user data types? | **No** | All pantry items, expiry dates, taste/allergen preferences, shopping lists, Flavor Passport stamps, theme/cosmetic unlocks, and anonymous local UI event counters remain strictly on-device in `localStorage` (`wfd_mvp_v1:*`). |
| Is all data encrypted in transit? | **N/A** (no off-device transmission) | Zero backend network calls in `mock` mode; full Hearthline app works offline via Service Worker (`dist/sw.js`). |
| Do you provide a way for users to request that their data is deleted? | **Yes (in-app instant wipe)** | **Settings & Privacy → Delete All My Data** wipes every `wfd_mvp_v1:*` storage key (including `wfd_mvp_v1:hearthline`) immediately and persists empty state across reloads. |
| Third-party analytics / ad SDKs included? | **None** | Zero ad networks, zero third-party analytics SDKs, zero external image CDNs. |

### B. Future Build — Live Supabase Sync Mode (`VITE_WFD_DATA_MODE=live`)

| Data Type | Collected? | Shared with 3rd Parties? | Ephemeral? | Purpose | Security & Controls |
| --- | --- | --- | --- | --- | --- |
| **Account Info** (Email / Auth User ID) | Yes | No | No | Account management, cross-device sync | Supabase Auth JWT; TLS in transit; RLS-isolated per `auth.uid()`. |
| **User Content** (Pantry items, shopping lists) | Yes | No | No | App functionality | Stored in Postgres with per-user Row-Level Security (RLS). Plain-text share export includes grocery items only. |
| **Dietary & Allergen Preferences** | Yes | No | No | App functionality (fail-closed recipe filtering) | Stored per-user under RLS; **never** sent to analytics, crash logs, or third-party ad networks. |
| **Photos** (Optional fridge/receipt scan) | Yes (optional) | OCR/LLM inference provider only (ephemeral) | **Yes** | App functionality (ingredient extraction) | Sent over HTTPS to Edge Function `scan-pantry` for immediate OCR extraction; raw image is **not** stored or logged. |
| **App Activity** (Anonymous UI event counts) | Optional / Local-only | No | No | Diagnostics | Strictly event name + timestamp; zero PII, zero ingredients, zero allergens. |
| **Data Deletion** | Required | — | — | Play Account Deletion Policy | In-app **Delete All My Data** calls `DELETE /functions/v1/delete-account` + wipes local storage (`wfd_mvp_v1:*`); hosted web deletion URL configured via `VITE_DATA_DELETION_URL`. |

---

## 4. Privacy Policy & Account/Data Deletion Compliance

- [x] Draft privacy policy created at
  [`docs/mobile_mvp/PRIVACY_POLICY_DRAFT.md`](./PRIVACY_POLICY_DRAFT.md).
- [x] In-app **Settings & Privacy** modal (`mobile-mvp/src/components/SettingsModal.tsx`) exposes:
  - Appearance (`light` / `dark` / `system`) and reduced-motion controls
  - Active Data Mode disclosure (`Offline Prototype` vs `Live Supabase`)
  - Camera & photo usage disclosure
  - Dietary/allergen privacy statement
  - Plain-text shopping list sharing disclosure
  - Clickable **Privacy Policy** link (`VITE_PRIVACY_POLICY_URL`)
  - Clickable **Web Deletion Request** link (`VITE_DATA_DELETION_URL`)
  - Two-step **Delete All My Data** confirmation button (wipes pantry, preferences, shopping list,
    Flavor Passport stamps, Braise outfits/counter themes, duel state, and local telemetry)
- [ ] **Manual Pre-Submission Action**: Publish `PRIVACY_POLICY_DRAFT.md` to a real public HTTPS URL
  (replacing `https://whatsfordinner.example.com/privacy`) and publish a matching web data-deletion
  page (replacing `https://whatsfordinner.example.com/delete-account`) before submitting to Google
  Play Console.

---

## 5. Food-Safety & Allergen-Verification Disclaimer Audit

- [x] **Cook View above-the-fold disclaimer**: `CookViewScreen.tsx` renders the amber
  `Verify labels, allergens & safe cooking` banner above the fold (`y=308..418px`) on a `390×844`
  phone viewport (verified in automated Playwright E2E).
- [x] **Focus Cook Mode reminder**: `Focus Cook Mode` `<dialog>` repeats the allergen warning and
  explicit `Contains ...` list when applicable.
- [x] **Mystery Basket safety notice**: `Play.tsx` (`Basket`) displays a prominent amber reminder to
  check freshness, labels, allergens, and dietary needs.
- [x] **Pantry allergen setup notice**: `PantryScreen.tsx` clearly states that excluded recipes
  never surface and instructs users to verify product labels independently.
- [x] **Strict fail-closed filtering across all 4 surfaces**: Unit tests
  (`tests/mobile-mvp.test.ts`, `tests/hearth.test.ts`) and Playwright E2E
  (`tests/e2e-mobile-journey.mjs`) confirm:
  - Allergen aliases (`dairy` ↔ `milk`/`parmesan`, `peanuts` ↔ `peanut butter`) are strictly
    excluded across **Tonight's 3 Picks**, **Dinner Duel**, **Mystery Basket**, AND **Cook's Nook**
    ("Try with my pantry").
  - Local taste weights can **never** override allergen exclusions.
  - Unrecognized custom allergen strings or `null` allergy arrays fail closed
    (`insufficient_matches` / empty decks).

---

## 6. Production Bundle, PWA & Security Hygiene Audit

- **Production Build Output (`mobile-mvp/dist/`, 9 files total — `421.22 kB` raw / `139.09 kB`
  gzipped)**:
  - `dist/index.html`: `2.17 kB` (`0.88 kB` gzipped)
  - `dist/manifest.webmanifest`: `0.95 kB` (`0.42 kB` gzipped)
  - `dist/sw.js`: `2.36 kB` (`0.87 kB` gzipped) — versioned offline app-shell Service Worker
  - `dist/assets/index--shN3eDn.css`: `42.63 kB` (`10.01 kB` gzipped)
  - `dist/assets/index-2Sz9sdXw.js`: `347.04 kB` (`103.11 kB` gzipped)
  - Brand icons (`icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`): `26.07 kB`
    total
- **Automated `tests/audit-dist.mjs` Scan on `dist/`**:
  - [x] Zero occurrences of `SUPABASE_SERVICE_ROLE_KEY`, `service_role`, `OPENAI_API_KEY`,
    `GEMINI_API_KEY`, `sk-`, `AIza`, `postgres://`, `AKIA`, private keys, or hardcoded JWTs
    (`eyJhbGci`).
  - [x] Zero external image URLs (all art, icons, Braise illustrations, and Mystery Basket postcards
    are bundled local SVG/PNG assets).
  - [x] Zero missing manifest icons.
  - [x] Zero third-party IP references.
- **Adapter Switch Verification**:
  - [x] `resolveDataAdapter()` in `mobile-mvp/src/adapters/index.ts` is a single documented env
    toggle (`VITE_WFD_DATA_MODE=mock` ↔ `live`) that safely falls back to `mock` if public Supabase
    URL, publishable key, or session token is absent.
  - [x] `mobile-mvp/.env.example` documents only public `VITE_SUPABASE_URL`,
    `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_PRIVACY_POLICY_URL`, and `VITE_DATA_DELETION_URL`.

---

## 7. Remaining Manual Gates Before Flipping `mock` → `live` & Uploading `.aab`

1. **Two-User Supabase Staging RLS Check (MANDATORY before flipping `VITE_WFD_DATA_MODE=live`)**:
   - Provision two distinct test accounts (`User A` and `User B`) in the staging Supabase project.
   - Verify with `User A`'s JWT and `User B`'s JWT against PostgREST (`pantry_items`, `meal_prefs`,
     `shopping_lists`) and Edge Functions (`generate-dinner-picks`, `scan-pantry`, `delete-account`)
     that:
     - `User B` receives `0` rows (or `403`/`404`) when querying, updating, or deleting `User A`'s
       pantry items, taste profile, or shopping lists.
     - `DELETE /functions/v1/delete-account` deletes only the authenticated caller's data and
       invalidates their session.
   - Wire an authenticated Supabase Auth JWT callback (`accessToken: () => Promise<string>`) into
     `resolveDataAdapter()` in `mobile-mvp/src/App.tsx`.
2. **Host Live Compliance URLs**:
   - Publish `PRIVACY_POLICY_DRAFT.md` and a web deletion request page to real HTTPS URLs, and set
     `VITE_PRIVACY_POLICY_URL` and `VITE_DATA_DELETION_URL` before the release build.
3. **Package Signed `.aab` Locally (3-Command Capacitor Flow)**:
   - On a release workstation with Android Studio / Android SDK + JDK 17 + your local Play App
     Signing upload keystore (never committed to git):

     ```bash
     npm run build && npm install --no-save @capacitor/core @capacitor/cli @capacitor/android && npx cap add android
     npx cap sync android
     cd android && ./gradlew bundleRelease
     ```

   - Sign and upload `mobile-mvp/android/app/build/outputs/bundle/release/app-release.aab` to
     Google Play Console **Closed Testing**.
