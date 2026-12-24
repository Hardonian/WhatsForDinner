# What's For Dinner: Hearthline — Multi-Horizon Star Roadmap

This roadmap captures the concrete engineering, product, safety, and 3D craft milestones to take
**Hearthline** from a verified offline-first MVP into a category-defining daily kitchen companion.

---

## Completed Foundation (Current Baseline)

- **Fail-Closed Allergen & Dietary Architecture**: Unified household + 2–4 player Squad Dinner Duel
  allergen filtering with canonical derivative/alias expansion (`ALLERGEN_FAMILIES`),
  prototype-pollution defense, strict live-adapter contract validation, and allergen-safe
  ingredient substitution hints.
- **Zero-PII Runtime Safeguards & Observability**: React `ErrorBoundary` fault isolation (root +
  3D/Studio), `runtimeGuard` live health monitor (3D FPS/p95, WebGL context loss, allergen gate
  checks/blocks, storage integrity, network/timeout tracking), zero-secret & bundle-budget CI
  gates, and hardened Supabase Edge Functions (`search-ai`, `app-health`, `ingest-events`,
  `webhook-ingest`).
- **Studio-Lit 3D Hearth Diorama**: Custom WebGL2 PBR-lite ceramic & copper shader (hemisphere
  sky/ground lighting, wrapped ceramic diffuse, dual-lobe clearcoat, dynamic flickering hearth
  ember bounce, grounded AO, procedural wood grain & kiln speckle, filmic tone-map), curved 3D
  handles, simmering golden broth interior, 5 interactive miniatures, flick-spin inertia, VAO
  caching, back-face culling, and automatic sustained-slow-frame budget watchdog (`38 → 19`).
- **Flagship Cook Experience**: Focus Cook Mode with Screen Wake Lock + ambient rain audio, 7-Day
  Fridge Board expiring-item nudge, Kitchen Impact & Zero-Waste tracker in Flavor Passport,
  1800×1200 local Plating Studio postcards, and lightweight GoTrue Supabase Auth session wiring.

---

## Horizon 1 — Launch & Live Cloud Activation (Weeks 1–4)

### 1.1 Production Supabase Backend & RLS Verification

- Deploy and smoke-test the live Edge Function suite (`scan-pantry`, `generate_dinner_picks`,
  `shopping-lists`, `delete-account`, `search-ai`, `ingest-events`, `webhook-ingest`,
  `app-health`) with strict JWT verification and rate limits.
- Run two-user staging isolation checks via `scripts/audit-rls-two-user-prefs.mjs` in CI against an
  ephemeral staging project before every production schema migration.
- Configure real HTTPS legal URLs (`VITE_PRIVACY_POLICY_URL`, `VITE_DATA_DELETION_URL`) and sign
  in via the live account card in `SettingsModal` (`VITE_WFD_DATA_MODE=live`).

### 1.2 Play Store Closed Testing & Physical Android Validation

- Package the signed `.aab` via Capacitor (`mobile-mvp/README.md`) and enroll Closed Testing
  tracks on Google Play Console.
- Run physical-device hardware QA across low-, mid-, and flagship Android GPUs (Adreno, Mali,
  PowerVR): validate WebGL2 thermal pacing, haptic vibration patterns, speaker balance for Focus
  Rain + ceramic chimes, camera capture lifecycle, and native Android Share Sheet PNG handling.
- Add Capacitor `@capacitor/preferences` / Keystore-backed secure token storage adapter plug-in
  for `supabaseAuth.ts` on native iOS/Android builds.

---

## Horizon 2 — Multimodal Intelligence & Household Collaboration (Months 2–4)

### 2.1 On-Device + Hybrid Pantry Vision & Barcode Intelligence

- **On-device fast path**: Integrate lightweight barcode/UPC scanning (BarcodeDetector API /
  native ML Kit) for instant packaged-food allergen label verification (`OpenFoodFacts` cached
  subset) with zero image upload.
- **Receipt & Fridge multi-frame fusion**: Upgrade `scan-pantry` to extract quantities, units
  (`oz`, `lb`, `can`, `bunch`), and confidence-calibrated freshness windows, feeding directly into
  the 7-Day Fridge Board rescue loop.
- **Unit-aware Pantry Ledger**: Extend `Ingredient` with optional `unit` and `expires_at` columns
  so weekly shopping sync computes exact pantry deductions instead of integer counts.

### 2.2 Real-Time Household & Squad Sync

- **Live Dinner Duel Rooms**: Upgrade pass-the-phone Dinner Duel with optional short-code QR/share
  links over Supabase Realtime Broadcast so partners or roommates can swipe simultaneously on their
  own phones while enforcing the strict union allergen wall on every connected client.
- **Shared Fridge Board & Live Grocery Check-Off**: Real-time optimistic CRDT / version-checked
  sync (`409` auto-merge) so two people shopping different aisles see live check-offs without
  losing edits.

### 2.3 Hands-Free Kitchen Copilot

- **Voice Step Control in Focus Cook Mode**: Add local Web Speech / native voice commands (`"Next
  step"`, `"Start 5 minute timer"`, `"Repeat step"`, `"What can I swap for lime?"`) so cooks never
  touch the screen with messy hands.
- **Multi-Timer Orchestration**: Parse step durations automatically (`"simmer 12 minutes"`,
  `"roast 20 minutes"`) into parallel named Braise timers with gentle culinary chime alerts.

---

## Horizon 3 — Living 3D Kitchen Ecosystem & Category Leadership (Months 5–12)

### 3.1 Living Procedural 3D Kitchen & Seasonal Dioramas

- **Dynamic Recipe-Reactive Pot**: Render dish-specific steaming interiors inside Braise (golden
  curry, crimson tomato shakshuka, emerald herb broth, sizzling skillet noodles) and react live to
  Focus Cook Mode timer urgency and weather/clock time-of-day.
- **Expandable Shelf & Collectible Craft Props**: Introduce seasonal kitchen windows (Autumn
  Harvest, Winter Snowfall, Spring Farmers' Market) and tactile 3D ceramic/cast-iron cookware
  earned strictly through zero-waste cooking streaks and global cuisine mastery—never pay-to-win.
- **Interactive 3D Plating Postcards**: Export high-res WebGL snapshots of Braise + plated dish
  stamps alongside the 1800×1200 illustrated postcard.

### 3.2 Curated Creator & Dietitian Recipe Packs

- **Signed Offline Recipe Packs**: Package vetted, allergen-audited seasonal & regional recipe
  bundles (e.g., *20-Minute Mediterranean*, *Dorm Skillet*, *Nut-Free Family Weeknights*) as
  versioned, signed JSON packs with mandatory allergen metadata validation before import.
- **Zero-Waste Weekly Autopilot**: One-tap 5-night meal plan optimizer that minimizes total
  missing grocery SKUs across the entire week (e.g., buying one bunch of cilantro + one bag of
  spinach and using 100% of both across Mon–Thu).

### 3.3 Measurable Household Impact & Closed-Loop Grocery

- **Verified Waste & Budget Ledger**: Upgrade local impact estimates with optional receipt price
  parsing so households see exact monthly grocery dollars saved and pounds of produce rescued.
- **1-Tap Aisle & Pickup Export**: Deep-link plain-text / structured grocery lists into Apple
  Reminders, Google Keep, and major grocery pickup carts while keeping dietary/allergen profiles
  strictly private on-device.

---

## North-Star Quality Invariants (Non-Negotiable Across All Horizons)

1. **Allergen Fail-Closed Always**: Missing, blank, or unrecognized allergen metadata NEVER renders
   as safe in any mode (picks, duel, basket, swaps, or creator packs).
2. **Offline-First & Zero-Secret Client**: The full daily cooking loop remains usable offline;
   service-role keys and AI API keys never ship in client bundles (`audit-dist.mjs` enforced in
   CI).
3. **60 fps Mobile Craft Under Strict Budgets**: Keep initial gzip under 135 kB, lazy 3D diorama
   under 40 kB gzip, zero leaked WebGL resources, automatic frame-budget degradation, and WCAG AA
   contrast + 44×44 px touch targets across all viewports and themes.
