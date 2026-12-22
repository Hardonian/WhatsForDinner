# Google Play Store Release Readiness Pack — Hearthline (`WhatsForDinner` Mobile MVP)

> **Scope**: Release-readiness, Data Safety, store listing copy, asset audit, and reviewer guide for **What's For Dinner: Hearthline** (`mobile-mvp/`, package ID `com.hardonian.whatsfordinner`, launcher display name `Hearthline`).
> **Default Ship Mode**: Offline-first (`VITE_WFD_DATA_MODE=mock`). Do **not** flip `VITE_WFD_DATA_MODE=live` or touch production Supabase until the staging two-user RLS audit (`scripts/audit-rls-two-user-prefs.mjs`) passes and live auth is wired.

---

## 1. Android / Capacitor Packaging Audit

| Check | Status | Actual Configuration / Evidence |
| --- | --- | --- |
| **Application ID** | Ready | `com.hardonian.whatsfordinner` (`mobile-mvp/capacitor.config.ts`) |
| **Launcher Display Name** | Ready | `Hearthline` (`capacitor.config.ts` `appName` & `manifest.webmanifest` `short_name`; avoids Android home-screen truncation) |
| **Play Store Listing Title** | Ready | `What's For Dinner: Hearthline` (29 / 30 chars max) |
| **SDK Compatibility Targets** | Spec'd (enforced on `cap add android`) | `minSdkVersion = 24` (Android 7.0+), `compileSdkVersion = 35`, `targetSdkVersion = 35` (Google Play API 35 requirement) |
| **Edge-to-Edge & Safe-Area Insets** | Ready | `viewport-fit=cover`, `adjustMarginsForEdgeToEdge: "auto"`, CSS `env(safe-area-inset-top/bottom/left/right)` across header, dock, sheets, Settings modal, and Focus Cook `<dialog>` |
| **Status-Bar Light/Dark Parity** | Ready | Runtime `syncNativeStatusBar()` updates `<meta name="theme-color">` and `@capacitor/status-bar` (`LIGHT` on `#FAF7F2`, `DARK` on `#161412`) on OS or in-app theme toggle |
| **Android Hardware Back Button** | Ready | `registerAndroidBackHandler()` closes Settings → open Focus Cook `<dialog>` → active sheets (`duel`, `basket`, `recipe`, `reward`) → returns to Tonight's 5 PM Pick tab before exiting |
| **Service Worker Update Safety** | Ready | `dist/sw.js` hashes full built bundle contents into `wfd-mobile-mvp-<hash>`, precaches with `{ cache: "reload" }`, registers with `{ updateViaCache: "none" }`, checks for updates on `visibilitychange`, and reloads once on `controllerchange` upgrades |
| **Zero-Secret & Zero-Ad Bundle** | Ready | Production deps are strictly `react`, `react-dom`, `lucide-react`, `three`. `tests/audit-dist.mjs` verifies zero keys/JWTs/external image URLs in `dist/` |

---

## 2. Google Play Data Safety Form Answers (Code-Accurate)

Fill out the Play Console **Data Safety** questionnaire for the **exact build mode** you upload.

### A. Offline-First Build (`VITE_WFD_DATA_MODE=mock` — Current Default)

- **Does your app collect or share any of the required user data types?** → **No**
  - **Code basis**: All state (`pantry`, `profile`, `lists`, `pantryCategories`, `preferenceLearning`, `telemetry`, and `hearthline` playbox including Fridge Board, Dinner Duel flavor cards, Passport stamps, theme, and sound preferences) is stored exclusively on-device in `window.localStorage` under prefix `wfd_mvp_v1:*` (`mobile-mvp/src/storage/localStore.ts`, `mobile-mvp/src/domain/hearth.ts`).
  - Zero network calls are made to Supabase or any third-party endpoint in `mock` mode.
- **Third-party ad, analytics, or tracking SDKs?** → **None**
  - `mobile-mvp/package.json` contains zero ad SDKs, zero third-party analytics SDKs, zero crash reporters, and zero external image/font CDNs.
  - Local UI event counters (`wfd_mvp_v1:telemetry`) record strictly `{ event, timestamp }` on-device — never ingredients, allergens, diets, or camera images.
- **Is data encrypted in transit?** → **N/A** (no off-device data transmission in `mock` mode).
- **Do you provide a way for users to delete their data?** → **Yes (in-app instant wipe)**
  - **Settings & Privacy (gear icon) → Delete All My Data → Yes, Delete Everything** executes `adapter.deleteAccount()` + `wipeAllLocalData()`, removing every `wfd_mvp_v1:*` key immediately and resetting all in-memory state.

### B. Optional Cloud-Sync Build (`VITE_WFD_DATA_MODE=live` — Update Form Before Promoting Live)

| Data Type | Collected? | Shared? | Ephemeral? | Purpose | Code Basis & Controls |
| --- | --- | --- | --- | --- | --- |
| **Personal Info — Email / User ID** | Yes | No | No | Account management | Supabase Auth Bearer JWT; TLS in transit; RLS-isolated by `auth.uid()`. |
| **User Content — Pantry, Lists, Preferences** | Yes | No | No | App functionality | PostgREST (`pantry_items`, `meal_prefs`) & Edge Function (`shopping-lists`) under per-user RLS. Share export sends plain-text grocery items only. |
| **Health / Dietary & Allergen Flags** | Yes | No | No | App functionality (fail-closed filtering) | Stored per-user in `meal_prefs` under RLS; never sent to analytics, crash logs, or ad networks. |
| **Photos (Optional Fridge/Receipt Scan)** | Yes (optional) | Inference provider only (ephemeral) | **Yes** | App functionality (OCR ingredient extraction) | Sent over HTTPS to `/functions/v1/scan-pantry` only when user taps Snap Fridge / Scan Receipt; raw image is never persisted or logged. |
| **Account & Data Deletion** | Required | — | — | Play Account Deletion Policy | In-app **Delete All My Data** calls `POST /functions/v1/delete-account` + `wipeAllLocalData()`; web deletion link configured via `VITE_DATA_DELETION_URL`. |

---

## 3. Google Play Store Listing Copy

- **App Title (29 / 30 chars)**: `What's For Dinner: Hearthline`
- **Short Description (78 / 80 chars)**:
  `1-tap 5 PM dinner picks, Fridge Board rescue nudges, and Squad Dinner Duel.`
- **Category**: Food & Drink
- **Tags**: Meal planner, Pantry recipes, Grocery list, Cooking, Offline

### Full Description

> **End the 5 PM "what's for dinner?" spiral in one tap.**
>
> **What's For Dinner: Hearthline** turns the ingredients already in your kitchen into 3 fast, realistic dinner picks—guided by **Braise**, your cheerful copper-pot kitchen companion. Works offline, keeps zero ad clutter, and respects your household's dietary and allergen rules.
>
> **What makes Hearthline different:**
>
> - **1-Tap 5 PM Pick (Tonight's 3 Picks)**: Open the app and get 3 ranked dinner ideas matched to your pantry, cook-time filter (≤ 15 min, ≤ 30 min, or any time), diet, and strict fail-closed allergen exclusions. Tap **Cook This** in one tap, or **Swap** / **Not Tonight** to tune your local tastes.
> - **7-Day Fridge Board**: Pin items that need to be used soon (*Today*, *2 Days*, or *This Week*). Hearthline automatically nudges safe recipes that rescue your expiring ingredients right to the #1 5 PM pick—with instant undo if you change your mind.
> - **2–4 Player Squad Dinner Duel**: Can't agree on dinner? Pick 2–4 players, select each player's flavor card and allergen exclusions (hard-blocked across the union of all players), and pass the phone for a fast swipe round. The first mutual **Yes** triggers the **Showtime Reveal** with prep time, Braise's reaction, and a one-tap **Missing Ingredients** checklist.
> - **Mystery Basket & Focus Cook Mode**: Turn 3 rescue-priority pantry items into a quick culinary challenge, then cook hands-free with large-type step cards, serving scaling, and a built-in kitchen timer.
> - **Aisle-Grouped Shopping List & Flavor Passport**: Send missing ingredients to your grocery list in one tap, share a clean plain-text list, and collect culinary Passport stamps as you cook.
> - **Privacy-First by Design**: Zero ad networks, zero third-party tracking SDKs, optional camera scanning that never saves raw photos, and one-tap **Delete All My Data** in Settings.
>
> **Honest Allergen & Food-Safety Caveat**: Hearthline filters recipes by allergen flags and ingredient aliases—and fails closed when allergen metadata is missing or unrecognized—but **ingredient matching does not guarantee cross-contact safety**. The app cannot inspect shared fryers, factory lines, packaging warnings, or "may contain" labels. Always verify product labels, cross-contact risks, and safe internal cooking temperatures before serving.

---

## 4. Visual Asset Spec & Screenshot Shotlist

### Bundled & Verified Assets
- `mobile-mvp/public/icon.svg` — Primary vector emblem (Braise copper pot on `#D94F30` Ember)
- `mobile-mvp/public/icon-192.png` (`192×192` PNG)
- `mobile-mvp/public/icon-512.png` (`512×512` PNG)
- `mobile-mvp/public/icon-maskable-512.png` (`512×512` maskable PNG)
- `mobile-mvp/assets/icon-foreground.svg` — Adaptive icon foreground spec (`108×108`, safe-zone centered)
- `mobile-mvp/assets/icon-background.svg` — Adaptive icon background spec (`108×108`, `#D94F30`)
- `mobile-mvp/assets/splash-light.svg` — Light launch splash spec (`#FAF7F2`)
- `mobile-mvp/assets/splash-dark.svg` — Dark launch splash spec (`#161412`)

### Missing Manual High-Res Raster Assets (Generate Before Store Upload)
- [ ] **Adaptive Icon Raster Pack** (`1024×1024` PNGs exported from `mobile-mvp/assets/icon-foreground.svg` and `icon-background.svg`, plus `icon-only.png` for `@capacitor/assets`)
- [ ] **Android Splash Raster Pack** (`2732×2732` PNGs exported from `mobile-mvp/assets/splash-light.svg` and `splash-dark.svg`)
- [ ] **Play Store Feature Graphic** (`1024×500` PNG/JPEG, no transparency, showcasing Hearthline + Braise + 1-Tap 5 PM Pick)
- [ ] **Phone Screenshots** (6 portrait PNGs at `1080×1920` or `1080×2340` — shotlist below)

### Recommended 6-Shot Screenshot Shotlist (`1080×2340` Portrait)
1. **Tonight's 5 PM Pick (Light Mode)**: Top pick card with match ring, `Uses your ...` Fridge Board rescue pill, and 1-tap **Cook This** button clearly above the bottom dock.
2. **7-Day Fridge Board Expanded**: Expiring items tagged *Today / 2 Days / Week* with weekly pin sync.
3. **Squad Dinner Duel Setup & Union Allergen Pill**: 3-player setup showing `Hard-blocked for all 3 players: ...` safety pill.
4. **Dinner Duel Winner Reveal**: Winning dish card with prep time, Braise reaction, Missing Ingredients checklist, and cross-contact notice.
5. **Focus Cook Mode (Dark Mode)**: Large-type cooking step, active kitchen timer, and dark status-bar parity (`#161412`).
6. **Aisle-Grouped Shopping List & Settings/Privacy**: Clean grocery checklist with one-tap share + zero-tracker privacy controls.

---

## 5. App Reviewer Test Notes (Paste into Play Console → App Access)

> **Login Required?** No. In this release (`Offline Prototype` mode), the app launches directly into a fully functional sample pantry and Tonight's 3 Picks with zero sign-in or credentials required.
>
> **Suggested 3-Minute Reviewer Walkthrough:**
> 1. **1-Tap 5 PM Pick**: On launch, tap **Cook This** on the #1 pick to open the recipe sheet (note the allergen cross-contact disclaimer), tap **Focus Cook Mode** to test the step-by-step timer, then press the Android **Back** button to verify clean step-by-step dismissal (dialog → sheet → Tonight home tab).
> 2. **7-Day Fridge Board**: On Tonight's tab, expand **Fridge Board**, select **Today**, add an ingredient (e.g., `apple`), and confirm the #1 pick surfaces a `Uses your apple` rescue pill. Tap remove + **Undo** to verify instant recovery.
> 3. **Squad Dinner Duel**: Tap **Dinner Duel**, choose **3** players, toggle an allergen (e.g., `soy`), confirm the `Hard-blocked for all 3 players` banner appears, start the duel, and vote **Yes** across players to view the Winner card and Missing Ingredients checklist.
> 4. **Optional Camera Permission**: On the **Pantry** tab, camera/photo access is requested only if you tap **Snap Fridge** or **Scan Receipt**. Denying permission still allows full manual pantry management.
> 5. **Data Deletion**: Tap the **Settings** gear icon (top right) → **Delete All My Data** → **Yes, Delete Everything** to confirm all local data wipes cleanly and persists empty across app restart.

---

## 6. Privacy Policy, Account Deletion & Signing Checklist

- [ ] **Host Privacy Policy over HTTPS**: Publish `docs/mobile_mvp/PRIVACY_POLICY_DRAFT.md` (with real effective date and contact email) to your production domain (e.g., `https://<your-domain>/privacy`) and set `VITE_PRIVACY_POLICY_URL` in your release `.env.local` (replacing `https://whatsfordinner.example.com/privacy`).
- [ ] **Host Web Data/Account Deletion Page over HTTPS**: Publish a public deletion instructions/request page (e.g., `https://<your-domain>/delete-account`) and set `VITE_DATA_DELETION_URL` (replacing `https://whatsfordinner.example.com/delete-account`). Enter the same URL in Play Console **Data Safety → Delete account URL**.
- [ ] **Play App Signing Upload Keystore (Local Only — NEVER Commit)**:
  - Generate your upload keystore outside git (e.g., `~/keystores/hearthline-upload.jks`).
  - Pass signing credentials via local `keystore.properties` (gitignored) or CI secrets:
    - `HEARTHLINE_UPLOAD_STORE_FILE=<path-to-local-jks>`
    - `HEARTHLINE_UPLOAD_STORE_PASSWORD=<secret>`
    - `HEARTHLINE_UPLOAD_KEY_ALIAS=<alias>`
    - `HEARTHLINE_UPLOAD_KEY_PASSWORD=<secret>`
- [ ] **Before Enabling `VITE_WFD_DATA_MODE=live`**:
  - Run `node scripts/audit-rls-two-user-prefs.mjs` against **staging** Supabase (`SUPABASE_ENV=staging`) and confirm 10/10 isolation checks pass.
  - Update the Play Console Data Safety form to Section 2B above.
