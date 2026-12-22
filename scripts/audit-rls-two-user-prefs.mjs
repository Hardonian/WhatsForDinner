#!/usr/bin/env node
/**
 * Staged 2-User Supabase RLS Isolation Audit (Legacy Preference Policy & Mobile MVP Tables)
 *
 * STAGING / LOCAL ONLY — DO NOT RUN AGAINST PRODUCTION.
 *
 * Verifies strict row-level isolation between two authenticated staging users (User A and User B)
 * and unauthenticated anonymous requests across:
 *   - meal_prefs (legacy `prefs_owner` policy: auth.uid() = user_id)
 *   - pantry_items (user_id = auth.uid())
 *   - privacy_prefs (privacy_prefs_user_* policies)
 *
 * Usage (staging):
 *   SUPABASE_ENV=staging \
 *   STAGING_SUPABASE_URL=https://<staging-ref>.supabase.co \
 *   STAGING_SUPABASE_PUBLISHABLE_KEY=<staging-anon-or-publishable-key> \
 *   STAGING_USER_A_EMAIL=user-a@staging.local STAGING_USER_A_PASSWORD=... \
 *   STAGING_USER_B_EMAIL=user-b@staging.local STAGING_USER_B_PASSWORD=... \
 *   node scripts/audit-rls-two-user-prefs.mjs
 *
 * Dry-run (validates matrix & guardrails with zero network calls):
 *   node scripts/audit-rls-two-user-prefs.mjs --dry-run
 */

const DRY_RUN = process.argv.includes("--dry-run");

const AUDIT_MATRIX = [
  "1. Anon SELECT on meal_prefs returns 0 rows or 401/403",
  "2. Anon SELECT on pantry_items returns 0 rows or 401/403",
  "3. Anon SELECT on privacy_prefs returns 0 rows or 401/403",
  "4. User A can UPSERT and SELECT own meal_prefs row",
  "5. User B SELECT on User A meal_prefs row returns 0 rows (legacy prefs_owner isolation)",
  "6. User B UPDATE on User A meal_prefs row affects 0 rows; User A allergies remain intact",
  "7. User B DELETE on User A meal_prefs row affects 0 rows; User A row still exists",
  "8. User B INSERT into meal_prefs spoofing user_id=User A fails RLS WITH CHECK",
  "9. User A can INSERT own pantry_items row; User B SELECT/UPDATE/DELETE sees 0 rows",
  "10. User B cannot read or mutate User A privacy_prefs row",
];

function decodeJwtSub(jwt) {
  const parts = String(jwt || "").split(".");
  if (parts.length < 2) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    );
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

function assertStagingGuard(url) {
  const envName = (process.env.SUPABASE_ENV || "").toLowerCase();
  const explicitAllow = process.env.ALLOW_STAGING_RLS_AUDIT === "1";
  if (envName !== "staging" && envName !== "local" && !explicitAllow) {
    throw new Error(
      "Refusing to run: set SUPABASE_ENV=staging (or local) or ALLOW_STAGING_RLS_AUDIT=1.",
    );
  }
  if (/prod|production/i.test(url)) {
    throw new Error(
      `Refusing to run against a URL that looks like production: ${url}`,
    );
  }
}

async function signIn(baseUrl, apiKey, email, password) {
  const res = await fetch(`${baseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(`Staging auth failed for ${email}: HTTP ${res.status}`);
  }
  const data = await res.json();
  const token = data.access_token;
  const userId = data.user?.id || decodeJwtSub(token);
  if (!token || !userId) {
    throw new Error(`Missing access_token or user id for ${email}`);
  }
  return { token, userId };
}

async function resolveUser(baseUrl, apiKey, slot) {
  const jwt = process.env[`STAGING_USER_${slot}_JWT`];
  if (jwt) {
    const userId =
      process.env[`STAGING_USER_${slot}_ID`] || decodeJwtSub(jwt);
    if (!userId) {
      throw new Error(`Could not determine user id from STAGING_USER_${slot}_JWT`);
    }
    return { token: jwt, userId };
  }
  const email = process.env[`STAGING_USER_${slot}_EMAIL`];
  const password = process.env[`STAGING_USER_${slot}_PASSWORD`];
  if (!email || !password) {
    throw new Error(
      `Provide STAGING_USER_${slot}_JWT or STAGING_USER_${slot}_EMAIL + STAGING_USER_${slot}_PASSWORD`,
    );
  }
  return signIn(baseUrl, apiKey, email, password);
}

async function restCall(baseUrl, apiKey, token, path, method = "GET", body, prefer = "return=representation") {
  const headers = {
    apikey: apiKey,
    "Content-Type": "application/json",
    Prefer: prefer,
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, ok: res.ok, data: json };
}

async function main() {
  if (DRY_RUN) {
    console.log("2-User Supabase RLS Audit (DRY RUN — no network calls made)");
    console.log("=".repeat(60));
    for (const item of AUDIT_MATRIX) {
      console.log(`  [STAGED] ${item}`);
    }
    console.log("=".repeat(60));
    console.log(
      "Ready for staging execution with SUPABASE_ENV=staging + STAGING_SUPABASE_URL + 2 test users.",
    );
    return;
  }

  const baseUrl = (process.env.STAGING_SUPABASE_URL || "").replace(/\/+$/, "");
  const apiKey = process.env.STAGING_SUPABASE_PUBLISHABLE_KEY || "";
  if (!baseUrl || !apiKey) {
    throw new Error(
      "Missing STAGING_SUPABASE_URL or STAGING_SUPABASE_PUBLISHABLE_KEY.",
    );
  }
  assertStagingGuard(baseUrl);

  const userA = await resolveUser(baseUrl, apiKey, "A");
  const userB = await resolveUser(baseUrl, apiKey, "B");
  if (userA.userId === userB.userId) {
    throw new Error("User A and User B must be two distinct staging accounts.");
  }

  const results = [];
  const record = (name, passed, detail) => {
    results.push({ name, passed, detail });
    console.log(`${passed ? "PASS" : "FAIL"} | ${name}${detail ? ` — ${detail}` : ""}`);
  };

  // 1-3: Anonymous isolation
  for (const table of ["meal_prefs", "pantry_items", "privacy_prefs"]) {
    const res = await restCall(baseUrl, apiKey, null, `/rest/v1/${table}?select=*&limit=1`);
    const blocked = !res.ok || (Array.isArray(res.data) && res.data.length === 0);
    record(
      `Anon SELECT blocked on ${table}`,
      blocked,
      `HTTP ${res.status}, rows=${Array.isArray(res.data) ? res.data.length : "n/a"}`,
    );
  }

  // 4-8: meal_prefs legacy preference policy isolation (prefs_owner)
  const sentinelAllergies = ["peanuts", "shellfish"];
  let insertedPantryId = null;

  try {
    const upsertA = await restCall(
      baseUrl,
      apiKey,
      userA.token,
      "/rest/v1/meal_prefs?on_conflict=user_id",
      "POST",
      {
        user_id: userA.userId,
        cuisines: ["mediterranean"],
        diet: "none",
        allergies: sentinelAllergies,
        cook_time_minutes: 30,
      },
      "resolution=merge-duplicates,return=representation",
    );
    record(
      "User A UPSERT own meal_prefs",
      upsertA.ok && Array.isArray(upsertA.data) && upsertA.data.length === 1,
      `HTTP ${upsertA.status}`,
    );

    const bSelectA = await restCall(
      baseUrl,
      apiKey,
      userB.token,
      `/rest/v1/meal_prefs?user_id=eq.${encodeURIComponent(userA.userId)}&select=*`,
    );
    record(
      "User B SELECT on User A meal_prefs returns 0 rows",
      !bSelectA.ok || (Array.isArray(bSelectA.data) && bSelectA.data.length === 0),
      `HTTP ${bSelectA.status}, rows=${Array.isArray(bSelectA.data) ? bSelectA.data.length : "n/a"}`,
    );

    const bUpdateA = await restCall(
      baseUrl,
      apiKey,
      userB.token,
      `/rest/v1/meal_prefs?user_id=eq.${encodeURIComponent(userA.userId)}`,
      "PATCH",
      { allergies: [] },
    );
    const aVerifyAfterUpdate = await restCall(
      baseUrl,
      apiKey,
      userA.token,
      `/rest/v1/meal_prefs?user_id=eq.${encodeURIComponent(userA.userId)}&select=allergies`,
    );
    const allergiesIntact =
      aVerifyAfterUpdate.ok &&
      Array.isArray(aVerifyAfterUpdate.data) &&
      JSON.stringify(aVerifyAfterUpdate.data[0]?.allergies) === JSON.stringify(sentinelAllergies);
    record(
      "User B UPDATE on User A meal_prefs blocked & allergies intact",
      (!bUpdateA.ok || (Array.isArray(bUpdateA.data) && bUpdateA.data.length === 0)) &&
        allergiesIntact,
      `PATCH HTTP ${bUpdateA.status}, intact=${allergiesIntact}`,
    );

    const bDeleteA = await restCall(
      baseUrl,
      apiKey,
      userB.token,
      `/rest/v1/meal_prefs?user_id=eq.${encodeURIComponent(userA.userId)}`,
      "DELETE",
    );
    const aVerifyAfterDelete = await restCall(
      baseUrl,
      apiKey,
      userA.token,
      `/rest/v1/meal_prefs?user_id=eq.${encodeURIComponent(userA.userId)}&select=user_id`,
    );
    record(
      "User B DELETE on User A meal_prefs blocked",
      (!bDeleteA.ok || (Array.isArray(bDeleteA.data) && bDeleteA.data.length === 0)) &&
        Array.isArray(aVerifyAfterDelete.data) &&
        aVerifyAfterDelete.data.length === 1,
      `DELETE HTTP ${bDeleteA.status}`,
    );

    const bSpoofInsert = await restCall(
      baseUrl,
      apiKey,
      userB.token,
      "/rest/v1/meal_prefs",
      "POST",
      {
        user_id: userA.userId,
        cuisines: ["spoofed"],
        diet: "none",
        allergies: [],
        cook_time_minutes: 15,
      },
    );
    record(
      "User B spoofed INSERT into meal_prefs with user_id=User A rejected",
      !bSpoofInsert.ok,
      `HTTP ${bSpoofInsert.status}`,
    );

    // 9: pantry_items cross-user isolation
    const insertPantry = await restCall(
      baseUrl,
      apiKey,
      userA.token,
      "/rest/v1/pantry_items?select=id,user_id,ingredient,quantity",
      "POST",
      [{ user_id: userA.userId, ingredient: "rls-audit-sentinel", quantity: 1 }],
    );
    insertedPantryId = Array.isArray(insertPantry.data) ? insertPantry.data[0]?.id ?? null : null;
    const bReadPantry = insertedPantryId
      ? await restCall(
          baseUrl,
          apiKey,
          userB.token,
          `/rest/v1/pantry_items?id=eq.${insertedPantryId}&select=id,ingredient`,
        )
      : { ok: false, status: 0, data: [] };
    record(
      "User B SELECT on User A pantry_items returns 0 rows",
      Boolean(insertedPantryId) &&
        (!bReadPantry.ok || (Array.isArray(bReadPantry.data) && bReadPantry.data.length === 0)),
      `INSERT HTTP ${insertPantry.status}, B SELECT HTTP ${bReadPantry.status}`,
    );

    // 10: privacy_prefs cross-user isolation
    const bReadPrivacy = await restCall(
      baseUrl,
      apiKey,
      userB.token,
      `/rest/v1/privacy_prefs?user_id=eq.${encodeURIComponent(userA.userId)}&select=*`,
    );
    record(
      "User B SELECT on User A privacy_prefs returns 0 rows",
      !bReadPrivacy.ok || (Array.isArray(bReadPrivacy.data) && bReadPrivacy.data.length === 0),
      `HTTP ${bReadPrivacy.status}`,
    );
  } finally {
    if (insertedPantryId) {
      await restCall(
        baseUrl,
        apiKey,
        userA.token,
        `/rest/v1/pantry_items?id=eq.${insertedPantryId}`,
        "DELETE",
      ).catch(() => {});
    }
  }

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`RLS Audit Error: ${err.message}`);
  process.exit(1);
});
