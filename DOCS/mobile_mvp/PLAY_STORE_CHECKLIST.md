# Google Play Store Pre-Submission Checklist — `What's For Dinner` Mobile MVP

> **Status**: Prepared for **Google Play Closed Testing (Internal / Closed Track)** in `mock` (offline-first) mode. Do **not** submit to Production or flip `VITE_WFD_DATA_MODE=live` until the gating items in Section 7 are completed.

---

## 1. Store Listing Copy

- **App Name (≤ 30 chars)**: `What's For Dinner` *(17 chars)*
- **Short Description (≤ 80 chars)**:
  `Use what's in your fridge: 3 fast dinner picks, cook mode & aisle shopping list.` *(80 chars)*
- **Category**: Food & Drink
- **Package ID (`capacitor.config.ts`)**: `com.hardonian.whatsfordinner`

### Full Description Draft

> Stop staring at an open fridge at 6 PM. **What's For Dinner** turns the ingredients you already have into 3 practical weeknight meals—with step-by-step cook mode and an auto-grouped grocery list for anything you're missing.
>
> **How it works:**
> - **Pantry-First Inventory**: Add ingredients manually in seconds, or optionally snap a fridge photo or grocery receipt and review every item before saving.
> - **Tonight's 3 Picks**: Get 3 ranked dinner ideas tailored to what's on hand, your preferred cook time (≤ 15 min, ≤ 30 min, or any time), diet, and strict allergen exclusions.
> - **Swap & Refine**: Not feeling a pick? Tap **Swap** or **Not tonight** to refresh your lineup while teaching the app your tastes locally.
> - **Focus Cook Mode**: Scale servings, check off pantry ingredients, and cook hands-free with large-type step cards and a built-in kitchen timer.
> - **Aisle-Grouped Shopping List**: Send missing ingredients to your list in one tap, check items off as you shop, and share or copy a clean plain-text grocery list.
> - **Privacy & Control**: No ad trackers, raw scan photos are never stored, and you can wipe all of your data anytime from **Settings & Privacy → Delete All My Data**.
>
> *Allergen & Food-Safety Notice: Recipe suggestions and pantry matches are provided for meal-planning convenience only and are not medical or allergy-safety guarantees. Always verify product labels, cross-contact risks, and safe internal cooking temperatures independently.*

---

## 2. Camera & Photo Permission Justification (Play Console Permissions Declaration)

- **Requested Permission**: `android.permission.CAMERA` (optional, runtime-only via system camera / photo picker)
- **Justification Copy for Play Console Review**:
  > Camera and photo picker access are strictly optional and requested only when the user explicitly taps **Snap Fridge** or **Scan Receipt** on the Pantry screen. Photos are used solely to detect ingredient names and quantities for the user's review before saving to their pantry. Raw images are never saved to device storage, never uploaded to public buckets, and never logged. Users can deny camera access and use the full app via manual ingredient entry at any time.
- **Verification**:
  - [x] App launches and runs end-to-end without granting camera permission.
  - [x] Hidden `<input type="file" accept="image/*" capture="environment">` is triggered only on explicit user tap.
  - [x] Raw `imageBase64` is never written to `localStorage` or telemetry.

---

## 3. Google Play Data Safety Form Mapping

> **Important**: Fill out the Play Console **Data Safety** form to match the **exact mode shipped in the `.aab`**. If you ship Closed Testing in `mock` mode first and later enable `live` Supabase sync, you **must** update the Data Safety form before promoting the `live` build.

### A. Current Build — Offline Prototype Mode (`VITE_WFD_DATA_MODE=mock`, Default)

| Play Console Data Safety Question | Answer | Evidence / Notes |
| --- | --- | --- |
| Does your app collect or share any of the required user data types? | **No** | All pantry items, taste/allergen preferences, shopping lists, and local UI event counters remain strictly on-device in `localStorage` (`wfd_mvp_v1:*`). |
| Is all data encrypted in transit? | **N/A** (no off-device transmission) | Zero backend network calls in `mock` mode; app works completely offline via Service Worker (`dist/sw.js`). |
| Do you provide a way for users to request that their data is deleted? | **Yes (in-app instant wipe)** | **Settings & Privacy → Delete All My Data** wipes all `wfd_mvp_v1:*` storage keys immediately and persists empty state across reloads. |
| Third-party analytics / ad SDKs included? | **None** | Zero ad networks, zero third-party analytics SDKs. |

### B. Future Build — Live Supabase Sync Mode (`VITE_WFD_DATA_MODE=live`)

| Data Type | Collected? | Shared with 3rd Parties? | Ephemeral? | Purpose | Security & Controls |
| --- | --- | --- | --- | --- | --- |
| **Account Info** (Email / Auth User ID) | Yes | No | No | Account management, cross-device sync | Supabase Auth JWT; TLS in transit; RLS-isolated per `auth.uid()`. |
| **User Content** (Pantry items, shopping lists) | Yes | No | No | App functionality | Stored in Postgres with per-user Row-Level Security (RLS). Plain-text share export includes grocery items only. |
| **Dietary & Allergen Preferences** | Yes | No | No | App functionality (recipe filtering) | Stored per-user under RLS; **never** sent to analytics, crash logs, or third-party ad networks. |
| **Photos** (Optional fridge/receipt scan) | Yes (optional) | OCR/LLM inference provider only (ephemeral) | **Yes** | App functionality (ingredient extraction) | Sent over HTTPS to Edge Function `scan-pantry` for immediate OCR extraction; raw image is **not** stored or logged. |
| **App Activity** (Anonymous UI event counts) | Optional / Local-only | No | No | Diagnostics | Strictly event name + timestamp; zero PII, zero ingredients, zero allergens. |
| **Data Deletion** | Required | — | — | Play Account Deletion Policy | In-app **Delete All My Data** calls `DELETE /functions/v1/delete-account` + wipes local storage; hosted web deletion URL configured via `VITE_DATA_DELETION_URL`. |

---

## 4. Privacy Policy & Account/Data Deletion Compliance

- [x] Draft privacy policy created at [`docs/mobile_mvp/PRIVACY_POLICY_DRAFT.md`](./PRIVACY_POLICY_DRAFT.md).
- [x] In-app **Settings & Privacy** modal (`mobile-mvp/src/components/SettingsModal.tsx`) exposes:
  - Camera & photo usage disclosure
  - Dietary/allergen privacy statement
  - Plain-text shopping list sharing disclosure
  - Clickable **Privacy Policy** link (`VITE_PRIVACY_POLICY_URL`)
  - Clickable **Web Deletion Request** link (`VITE_DATA_DELETION_URL`)
  - Two-step **Delete All My Data** confirmation button
- [ ] **Manual Pre-Submission Action**: Publish `PRIVACY_POLICY_DRAFT.md` to a real public HTTPS URL (replacing `https://whatsfordinner.example.com/privacy`) and publish a matching web data-deletion page (replacing `https://whatsfordinner.example.com/delete-account`) before submitting to Google Play Console.

---

## 5. Food-Safety & Allergen-Verification Disclaimer Audit

- [x] **Cook View above-the-fold disclaimer**: `CookViewScreen.tsx` renders the amber `Verify labels, allergens & safe cooking` banner at `y=409..558px` on a `390×844` phone viewport (verified visible without scrolling in automated Playwright E2E).
- [x] **Focus Cook Mode reminder**: `Focus Cook Mode` `<dialog>` repeats the allergen warning and explicit `Contains ...` list when applicable.
- [x] **Pantry allergen setup notice**: `PantryScreen.tsx` clearly states that excluded recipes never surface in Tonight's Picks and instructs users to verify product labels independently.
- [x] **Strict fail-closed filtering**: Unit tests (`tests/mobile-mvp.test.ts`) and E2E tests (`tests/e2e-mobile-journey.mjs`) confirm:
  - Allergen aliases (`dairy` ↔ `milk`/`parmesan`, `peanuts` ↔ `peanut butter`) are strictly excluded.
  - Local taste weights can **never** override allergen exclusions.
  - Unrecognized custom allergen strings or `null` allergy arrays fail closed (`insufficient_matches`).

---

## 6. Production Bundle & Secret-Hygiene Check

- **Production Build Output (`mobile-mvp/dist/`)**:
  - `dist/index.html`: `2.19 kB` (`0.89 kB` gzipped)
  - `dist/sw.js`: `2.41 kB` (offline app-shell Service Worker)
  - `dist/assets/*.css`: `37.92 kB` (`8.76 kB` gzipped)
  - `dist/assets/*.js`: `329.69 kB` (`97.43 kB` gzipped)
- **Zero-Secret Scan on `dist/`**:
  - [x] Confirmed zero occurrences of `SUPABASE_SERVICE_ROLE_KEY`, `service_role`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `sk-`, `AIza`, `postgres://`, or `eyJhbGci` (hardcoded JWTs) in `mobile-mvp/dist/`.
  - [x] `.env.example` documents only public `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` placeholders.

---

## 7. Remaining Manual Gate Before Flipping `mock` → `live`

Before changing `VITE_WFD_DATA_MODE=mock` to `live` for production or open testing:

1. **Two-User Supabase Staging RLS Check (MANDATORY)**:
   - Provision two distinct test accounts (`User A` and `User B`) in the staging Supabase project.
   - Verify with `User A`'s JWT and `User B`'s JWT against PostgREST (`pantry_items`, `meal_prefs`, `shopping_lists`) and Edge Functions (`generate-dinner-picks`, `scan-pantry`, `delete-account`) that:
     - `User B` receives `0` rows (or `403`/`404`) when querying, updating, or deleting `User A`'s pantry items, taste profile, or shopping lists.
     - `DELETE /functions/v1/delete-account` deletes only the authenticated caller's data and invalidates their session.
2. **Host Live Compliance URLs**:
   - Set real HTTPS values for `VITE_PRIVACY_POLICY_URL` and `VITE_DATA_DELETION_URL` in the release build environment and Play Console listing.
3. **Package Signed `.aab` Locally**:
   - Follow the 3-command Capacitor `.aab` build steps in `mobile-mvp/README.md` using your local Android upload keystore (never commit keystores or signing passwords).
