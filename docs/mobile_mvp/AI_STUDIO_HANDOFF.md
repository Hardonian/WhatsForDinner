# What's For Dinner for Android

Build a pantry-first app that helps someone pick dinner in under a minute. Start with local data and a typed transport boundary. Use live services after the API and row isolation gates in [MVP_API_CONTRACT.md](MVP_API_CONTRACT.md) pass.

| Screen | v1 behavior |
| --- | --- |
| Snap/Add Pantry | Open directly to the pantry or camera action. Let users capture a fridge photo or receipt, see editable detections, remove incorrect guesses, and confirm additions. Keep manual quick-add usable when camera permission is denied or OCR is unavailable. Show uncertainty and never persist the source image in the client. |
| Tonight's 3 Picks | Show three distinct options, cook time, matched count, and missing count. Apply the cook-time limit and dietary exclusions first, then weigh cuisine likes and pantry coverage. Swapping excludes the current pick; dismissal preferences stay local in v1, are editable, and never override allergen exclusions. If three suitable picks cannot be supplied, show an insufficient-matches state with a way back to edit the pantry or time budget. |
| Recipe & Cook View | Show steps in order with a large next-step control. Separate matched ingredients from missing items. Show relevant dietary flags and a visible instruction to verify ingredient labels, dietary suitability, cross-contact and safe temperatures independently. Add missing ingredients to the shopping list. |
| Missing-Item Shopping List | Check items off in one tap, reverse accidental changes, edit quantities, and add/remove entries. On version conflicts reload and offer the edit again. Share selected items as plain text through Android's share sheet, excluding profile and account data. |

Google Play release checklist:

- Publish a public privacy policy and link it in the Play listing and app. Explain camera uploads, OCR and AI processors, stored pantry and dietary data, retention, deletion, sharing, and contact details. Align Play Data safety disclosures with actual SDKs, network requests, and storage.
- Ask for camera access when the user taps Scan. Explain that it reads receipts and fridge photos. Use Android's system photo picker for existing images and avoid broad media access. Preserve manual input if permission is declined.
- Put account and data deletion under Settings. Provide a public deletion request link for Play, describe any retained data, verify deletion with a disposable account, and clear the local account data when the deletion completes.
- Display allergen and food-safety language in the cook flow and in appropriate listing copy. Never market OCR or AI suggestions as guaranteed allergy-safe or capable of judging freshness.
- Position the listing around pantry scanning, three dinner ideas, and a shareable shopping list. Use screenshots of the verified feature set. Test permission denial, offline/retry states, accessibility labels, large text, Android back behavior, and sensitive data handling before submitting the signed Android App Bundle.

## Paste into Google AI Studio

```text
Build an Android-first v1 called What's For Dinner. Use a single-thumb layout,
large readable controls, native camera/photo picker and native share behavior
where supported. If this builder produces a prototype rather than a native
Android bundle, expose the mobile flows and list the native integrations still
required for a Play release. Do not claim a release artifact exists.

Use these exact data keys. Ingredient is {id:number,user_id:string,
ingredient:string,quantity:number|null}. TasteProfile is {user_id:string,
cuisines:string[]|null,diet:string|null,allergies:string[]|null,
cook_time_minutes:number|null,updated_at:string|null}. An AllergenFlag is a
user-entered string. ShoppingItem is {title:string,qty:number,unit:string,
checked:boolean}. DinnerPick is {id:string,title:string,ingredients:string[],
steps:string[],cook_time_minutes:number,matched_ingredients:string[],
missing_items:ShoppingItem[],dietary_flags:string[],allergen_flags:string[]}. Keep wire names intact at the adapter boundary.

Build four screens: (1) Snap/Add Pantry with receipt or fridge-photo capture,
editable scan suggestions and manual quick add; (2) Tonight's 3 Picks with a
time limit, matched/missing counts, cuisine weighting, and swap/dismiss;
(3) Recipe & Cook with steps, matched/missing ingredients, and a prompt to
verify allergens, labels, cross-contact and safe cooking; (4) Missing-Item
Shopping List with check-off, add/edit/delete and plain-text Android sharing.
Keep rejection learning and unconfirmed scans local. Sensitive photos and
dietary flags must not enter analytics or ordinary logs.

Use createMobileClient from client.ts with offline:true. Supply the project URL, publishable key and accessToken callback, then set offline:false after staging verification. Use pantry_items and meal_prefs only
after owner policies are verified. The staged scan-pantry function accepts
imageBase64 and imageType (fridge_photo or receipt) and returns detectedItems
(id, name, quantity, unit, category, confidence, estimatedExpiryDate).
The staged generate_dinner_picks function accepts optional cook_time_minutes
and exclude_pick_ids, derives ownership from the session, and returns status ok
with exactly three picks or insufficient_matches with no picks. Shopping uses
the shopping-lists adapter and updated_at for conflict detection. Account
deletion uses the delete-account adapter after reauthentication. Do not send
personal data to the legacy pantry, preferences, vision or deletion demo routes.

Configure only the Supabase URL and publishable or legacy anon key as public
build inputs. Use the signed-in user's access token, store sessions in Android
secure storage, and keep OCR/AI credentials, service-role keys and database
credentials on the server. Include privacy and deletion links under Settings.
Do not add Storybook, Vitest, agents, advertising, social sharing beyond the
native share sheet, or web-only UI libraries.
```
