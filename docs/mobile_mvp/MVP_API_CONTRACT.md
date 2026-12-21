# Android v1 backend

The [wire types](types.ts) and [client](client.ts) are the integration boundary. Import createMobileClient and supply a single configuration object. Start with offline set to true. Supply url (Supabase project origin without trailing slash), publishableKey and an async accessToken callback that returns the current signed-in user's access token, then switch offline to false after staging verification. Offline state lives in memory for one client instance. Sign-out must discard the client. The same client methods and result types serve both modes. Fixtures simulate recognition and account removal, with no remote persistence or auth challenge.

Use EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY or Android build settings SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. A legacy anon key can serve as the public input. Keep sessions in Android secure storage. Never bundle SUPABASE_SERVICE_ROLE_KEY, database credentials, signing secrets or OPENAI_API_KEY. The server reads SUPABASE_URL and SUPABASE_ANON_KEY for Supabase Auth and PostgREST. It uses OPENAI_API_KEY for vision and SUPABASE_SERVICE_ROLE_KEY only for the verified caller's Auth admin deletion.

## HTTP contract

All requests use apikey and a signed-in Bearer session. The Edge handlers check the session with Auth and forward the caller's credentials for RLS. Use the root schema plus the reviewed [owner patch](../../supabase/patches/mobile_owner_access.sql). Avoid the web demo routes, which use shared memory, simulated recognition or stub responses.

| Client | Route | Request and result |
| --- | --- | --- |
| pantry, add, edit, remove | GET/POST /rest/v1/pantry_items, PATCH/DELETE with ?id=eq.<id> | Select id,user_id,ingredient,quantity. POST an array of ingredient and integer quantity, PATCH one object. Prefer return=representation. Each returns Ingredient[]. Ownership defaults to auth.uid(). |
| scan, confirmScan | POST /functions/v1/scan-pantry then POST /functions/v1/scan-pantry/confirm | Send ScanPantryRequest with raw base64 PNG/JPEG and receipt or fridge_photo. The server sends the image to OpenAI for extraction. Review detectedItems before writing. An empty estimatedExpiryDate indicates an unknown date. Correct amounts to positive integer counts, then confirm an array of ingredient and quantity. Success returns persisted Ingredient[] (201). Unit, expiry and confidence stay in review. |
| taste, saveTaste, clearTaste | GET/POST/DELETE /rest/v1/meal_prefs | Use cuisines, diet, allergies, cook_time_minutes. POST with on_conflict=user_id and Prefer resolution=merge-duplicates,return=representation. DELETE uses user_id=not.is.null under owner RLS. Returns TasteProfile[]. |
| picks | POST /functions/v1/generate_dinner_picks | GenerateDinnerPicksRequest accepts cook_time_minutes and exclude_pick_ids. The server ranks a fixed plant-based catalog by pantry matches and cuisine. Diets supported are none, vegan, vegetarian and gluten-free. Allergy flags match normalized ingredient names or catalog allergens. Unknown restrictions, absent profile or fewer than three eligible choices yield insufficient_matches and an empty array. Success returns three distinct DinnerPick values with dietary_flags and allergen_flags. Check labels and cross-contact independently. Quantities are shopping suggestions. |
| lists, createList | GET/POST /functions/v1/shopping-lists | GET returns ShoppingList[]. POST accepts optional name and items, returning a ShoppingList (201). Each item has title, qty, unit and checked. |
| updateList, deleteList, exportList | /functions/v1/shopping-lists/<id> | PATCH UpdateShoppingList returns the updated list. DELETE sends updated_at in a JSON body and returns 204. A version mismatch or inaccessible row yields 409. Reload before retrying. GET /<id>/export returns plain text. |
| deleteAccount | POST /functions/v1/delete-account | Requires a verified session with password, OTP or TOTP authentication in the preceding five minutes. Hard-deletes the verified Auth identity. Foreign keys cascade to pantry, private lists, preferences and telemetry in the same database transaction. On 204 clear local sessions and caches. Other application data, public.users, Storage objects and external processors require a separate retention review. |

Use 401 to refresh the session, 403 to request reauthentication, 422 to correct input, and bounded backoff for 429. Never silently repeat a create request after an ambiguous timeout.

## Schema audit and staging gate

- Root [master SQL](../../supabase/migrations/99999999999999_master_consolidated_schema.sql) enables RLS on meal_prefs with explicit owner USING and WITH CHECK. telemetry_events originally permits owner SELECT, INSERT and DELETE. This patch grants owner UPDATE as requested. Shared grocery_lists allows household members and owners through FOR ALL. PostgreSQL defaults an omitted ALL/UPDATE WITH CHECK to USING. That still allows household sharing. Mobile therefore uses a separate mobile_shopping_lists table.
- [Legacy web migration 006](../../apps/web/supabase/migrations/006_gap_closure_features.sql#L75) creates an unrestricted SELECT policy on user_preferences. The same statement appears in archived 032. The root migration chain does not create that policy. Legacy pantry policies include tenant access. The patch removes the unrestricted policy when that table exists, restricts the admin_user_analytics view, and adds a restrictive guard plus explicit owner policies to all five target tables. This changes tenant visibility on any existing pantry_items table. Review effects on shared tenants and integrations before rollout.
- The root master uses the maximum 14-digit migration version. The forward SQL is staged separately to avoid duplicate migration versions or rewriting history. Apply transactionally after the master in isolated staging. Confirm auth.users.id and public.users.id correspond, provision matching public.users rows for meal_prefs and telemetry_events, and reconcile any existing legacy profile foreign keys or tenant requirements. Existing orphan records must be reconciled before validating each mobile_auth_owner constraint. NOT VALID still checks new writes and cascades deletes.
- Inspect the effective database before and after applying the patch. Review all policy roles, grants, views, RPCs and membership paths. The repo alone cannot establish deployed state.

~~~sql
select tablename, policyname, roles, permissive, cmd, qual, with_check
from pg_policies where schemaname = 'public'
and tablename in ('pantry_items','meal_prefs','user_preferences','mobile_shopping_lists','grocery_lists','telemetry_events');
select relname, relrowsecurity, relforcerowsecurity
from pg_class where relnamespace='public'::regnamespace
and relname in ('pantry_items','meal_prefs','user_preferences','mobile_shopping_lists','telemetry_events');
~~~

- Deploy the four Edge Functions. Verify real Supabase Auth, PostgREST upserts, two-user isolation, stale list conflicts, deletion and revocation with disposable identities. Set gateway request limits and per-user OCR quotas, verify image handling and provider retention, keep telemetry opt-in, and test on Android before enabling live mode.
- Run from the repo root with Deno 2. The first suite creates disposable PostgreSQL in memory, substitutes auth.uid() and minimal identity tables, extracts actual preference and telemetry DDL, applies the patch twice, and exercises authenticated roles. HTTP tests use isolated provider doubles.

~~~sh
deno run --no-config --node-modules-dir=none --allow-read --allow-env supabase/tests/mobile-rls.mjs
deno test --no-config --node-modules-dir=none --allow-env supabase/tests/mobile.test.ts
~~~
