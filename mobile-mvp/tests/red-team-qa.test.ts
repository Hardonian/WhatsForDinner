import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createLiveAdapter,
  MobileError,
  resolveDataAdapter,
  sanitizeExternalUrl,
} from "../src/adapters/index.ts";
import {
  AUTH_SESSION_KEY,
  createSupabaseAuth,
} from "../src/auth/supabaseAuth.ts";
import { frameBudget } from "../src/components/frameBudget.ts";
import type {
  GenerateDinnerPicksResponse,
  Ingredient,
  TasteProfile,
} from "../src/contracts/types.ts";
import { initial, readPlaybox } from "../src/domain/hearth.ts";
import { computeKitchenImpact } from "../src/domain/impact.ts";
import {
  generateDinnerPicksLocal,
  isRecognizedAllergen,
  recipeMatchesAllergen,
  RECIPE_CATALOG,
} from "../src/domain/recipes.ts";
import { getSafeSubstitutions } from "../src/domain/substitutions.ts";
import {
  getRuntimeHealth,
  resetRuntimeHealth,
} from "../src/monitors/runtimeGuard.ts";
import {
  createMemoryStorage,
  loadMockState,
  STORAGE_KEYS,
  STORAGE_PREFIX,
  wipeAllLocalData,
} from "../src/storage/localStore.ts";

const PANTRY: Ingredient[] = [
  { id: 1, user_id: "u1", ingredient: "rice", quantity: 2 },
  { id: 2, user_id: "u1", ingredient: "walnuts", quantity: 2 },
  { id: 3, user_id: "u1", ingredient: "tomato", quantity: 3 },
  { id: 4, user_id: "u1", ingredient: "garlic", quantity: 2 },
  { id: 5, user_id: "u1", ingredient: "olive oil", quantity: 1 },
  { id: 6, user_id: "u1", ingredient: "pasta", quantity: 1 },
  { id: 7, user_id: "u1", ingredient: "parmesan", quantity: 1 },
  { id: 8, user_id: "u1", ingredient: "salmon", quantity: 2 },
  { id: 9, user_id: "u1", ingredient: "spinach", quantity: 2 },
  { id: 10, user_id: "u1", ingredient: "lemon", quantity: 2 },
  { id: 11, user_id: "u1", ingredient: "lime", quantity: 2 },
  { id: 12, user_id: "u1", ingredient: "black beans", quantity: 2 },
  { id: 13, user_id: "u1", ingredient: "chickpeas", quantity: 2 },
];

function profileWith(allergies: string[]): TasteProfile {
  return {
    user_id: "u1",
    cuisines: ["italian", "asian", "american"],
    diet: "none",
    allergies,
    cook_time_minutes: 60,
    updated_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("Red-Team QA 1: Allergen alias bypass & prototype pollution hardening", () => {
  it("blocks walnuts when user enters singular 'tree nut' or 'nut' even if allergen_flags is empty", () => {
    const walnutRecipe = {
      ...RECIPE_CATALOG.find((r) => r.id === "pesto-zucchini")!,
      allergens: [], // Simulate missing flag metadata on ingredient-bearing recipe
    };
    assert.equal(isRecognizedAllergen("tree nut"), true);
    assert.equal(isRecognizedAllergen("nut"), true);
    assert.equal(recipeMatchesAllergen(walnutRecipe, "tree nut"), true);
    assert.equal(recipeMatchesAllergen(walnutRecipe, "nut"), true);
  });

  it("blocks dairy, wheat, sesame, and fish derivatives via canonical family expansion", () => {
    const pasta = RECIPE_CATALOG.find((r) => r.id === "tomato-pasta")!;
    const noodles = RECIPE_CATALOG.find((r) => r.id === "peanut-noodles")!;
    const salmon = RECIPE_CATALOG.find((r) => r.id === "salmon-bowl")!;

    assert.equal(recipeMatchesAllergen(pasta, "whey"), true);
    assert.equal(recipeMatchesAllergen(pasta, "barley"), true);
    assert.equal(recipeMatchesAllergen(noodles, "tahini"), true);
    assert.equal(recipeMatchesAllergen(salmon, "seafood"), true);

    const picks = generateDinnerPicksLocal(PANTRY, profileWith(["tree nut", "whey", "seafood"]), {
      cook_time_minutes: 60,
    });
    assert.equal(picks.status, "ok");
    for (const pick of picks.picks) {
      assert.notEqual(pick.id, "pesto-zucchini");
      assert.notEqual(pick.id, "tomato-pasta");
      assert.notEqual(pick.id, "salmon-bowl");
    }
  });

  it("fails closed on Object.prototype pollution keys in allergen list", () => {
    for (const hostile of ["__proto__", "constructor", "toString", "valueOf"]) {
      assert.equal(isRecognizedAllergen(hostile), false);
      const res = generateDinnerPicksLocal(PANTRY, profileWith([hostile]), {
        cook_time_minutes: 60,
      });
      assert.equal(res.status, "insufficient_matches");
      assert.equal(res.picks.length, 0);
    }
  });
});

describe("Red-Team QA 2: Corrupted localStorage & Playbox schema resilience", () => {
  it("recovers safely from corrupted mockState JSON and non-array payloads", () => {
    resetRuntimeHealth();
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEYS.mockState, "{not valid json");
    assert.equal(loadMockState(storage), null);

    storage.setItem(
      STORAGE_KEYS.mockState,
      JSON.stringify({ pantry: "broken", lists: null, sequence: "NaN", deleted: false }),
    );
    assert.equal(loadMockState(storage), null);
    assert.ok(getRuntimeHealth().storageRecoveries >= 2);
  });

  it("clamps out-of-range Playbox cosmetics and strips malformed pins", () => {
    const storage = createMemoryStorage();
    storage.setItem(
      `${STORAGE_PREFIX}hearthline`,
      JSON.stringify({
        stamps: ["15-Min Sprint"],
        dishes: [],
        expiry: {},
        counter: 99,
        outfit: -3,
        theme: "hacked",
        reduced: "yes",
        pins: {
          Mon: { bad: true },
          InvalidDay: { id: "rice", title: "x", ingredients: [], allergen_flags: [], dietary_flags: [] },
        },
      }),
    );
    const box = readPlaybox(storage);
    assert.equal(box.counter, 0);
    assert.equal(box.outfit, 0);
    assert.equal(box.theme, "light");
    assert.equal(box.reduced, true);
    assert.deepEqual(box.pins, {});
  });
});

describe("Red-Team QA 3: URL scheme XSS guardrail & Live Adapter contract enforcement", () => {
  it("blocks javascript:, data:, and insecure remote http: URLs", () => {
    const fallback = "https://safe.example.com/privacy";
    assert.equal(sanitizeExternalUrl("javascript:alert(1)", fallback), fallback);
    assert.equal(sanitizeExternalUrl("data:text/html,<h1>x</h1>", fallback), fallback);
    assert.equal(sanitizeExternalUrl("http://evil.example.com/p", fallback), fallback);
    assert.equal(
      sanitizeExternalUrl("https://app.example.com/privacy", fallback),
      "https://app.example.com/privacy",
    );
    assert.equal(
      sanitizeExternalUrl("http://127.0.0.1:54321/", fallback),
      "http://127.0.0.1:54321",
    );

    const resolved = resolveDataAdapter({
      VITE_WFD_DATA_MODE: "live",
      VITE_SUPABASE_URL: "javascript:alert(1)",
      VITE_SUPABASE_PUBLISHABLE_KEY: "pk_test",
      VITE_PRIVACY_POLICY_URL: "javascript:alert(1)",
      VITE_DATA_DELETION_URL: "data:text/html,bad",
    });
    assert.equal(resolved.effectiveMode, "mock");
    assert.ok(resolved.privacyPolicyUrl.startsWith("https://"));
    assert.ok(resolved.dataDeletionUrl.startsWith("https://"));
  });

  it("rejects live picks containing blank allergen strings, empty ingredients, oversized scans, and timeouts", async () => {
    resetRuntimeHealth();
    const malformedPickResponse: GenerateDinnerPicksResponse = {
      status: "ok",
      picks: [
        {
          id: "r1",
          title: "Dish 1",
          ingredients: ["rice"],
          steps: ["cook"],
          cook_time_minutes: 10,
          matched_ingredients: ["rice"],
          missing_items: [],
          dietary_flags: ["vegan"],
          allergen_flags: ["   "], // Blank allergen string must fail closed!
        },
        {
          id: "r2",
          title: "Dish 2",
          ingredients: ["rice"],
          steps: ["cook"],
          cook_time_minutes: 10,
          matched_ingredients: ["rice"],
          missing_items: [],
          dietary_flags: ["vegan"],
          allergen_flags: [],
        },
        {
          id: "r3",
          title: "Dish 3",
          ingredients: ["rice"],
          steps: ["cook"],
          cook_time_minutes: 10,
          matched_ingredients: ["rice"],
          missing_items: [],
          dietary_flags: ["vegan"],
          allergen_flags: [],
        },
      ],
    };

    const adapter = createLiveAdapter({
      url: "https://demo.supabase.co",
      publishableKey: "pk_live_demo",
      accessToken: async () => "jwt-token",
      fetchImpl: async () =>
        new Response(JSON.stringify(malformedPickResponse), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });

    await assert.rejects(
      () => adapter.picks({ cook_time_minutes: 30 }),
      (err: unknown) => err instanceof MobileError && err.status === 502,
    );
    assert.ok(getRuntimeHealth().contractRejections >= 1);

    // Oversized scan payload (> 10 MB base64) rejected before network call
    await assert.rejects(
      () =>
        adapter.scan({
          imageBase64: "A".repeat(14_000_005),
          imageType: "fridge_photo",
        }),
      (err: unknown) => err instanceof MobileError && err.status === 413,
    );

    // Timeout enforcement returns 504
    const slowAdapter = createLiveAdapter({
      url: "https://demo.supabase.co",
      publishableKey: "pk_live_demo",
      accessToken: async () => "jwt-token",
      timeoutMs: 25,
      fetchImpl: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const abortErr = new Error("Aborted");
            abortErr.name = "AbortError";
            reject(abortErr);
          });
        }),
    });
    await assert.rejects(
      () => slowAdapter.pantry(),
      (err: unknown) => err instanceof MobileError && err.status === 504,
    );
    assert.ok(getRuntimeHealth().adapterTimeouts >= 1);
  });
});

describe("Red-Team QA 4: Runtime monitor telemetry & full data wipe reset", () => {
  it("computes rolling FPS/p95 telemetry in frameBudget and resets all monitor counters on wipeAllLocalData", () => {
    const samples: Array<{ fps: number; p95Ms: number; low: boolean }> = [];
    const step = frameBudget((s) => samples.push(s));
    for (let i = 0; i < 24; i++) {
      step(16.7);
    }
    assert.equal(samples.length, 1);
    assert.ok(samples[0].fps >= 55 && samples[0].fps <= 65);
    assert.equal(samples[0].low, false);

    const storage = createMemoryStorage();
    storage.setItem(`${STORAGE_PREFIX}test`, "1");
    wipeAllLocalData(storage);
    assert.equal(storage.getItem(`${STORAGE_PREFIX}test`), null);
    assert.equal(getRuntimeHealth().contractRejections, 0);
    assert.equal(getRuntimeHealth().allergenChecks, 0);
  });
});

describe("Red-Team QA 5: Supabase GoTrue auth, Kitchen Impact & Allergen-Safe Substitutions", () => {
  it("authenticates, auto-refreshes expiring JWTs, and wipes auth session on Delete All My Data", async () => {
    const storage = createMemoryStorage();
    let calls = 0;
    const auth = createSupabaseAuth({
      url: "https://demo.supabase.co",
      publishableKey: "pk_live_demo",
      storage,
      fetchImpl: async (input) => {
        calls++;
        const url = String(input);
        if (url.includes("grant_type=password")) {
          return new Response(
            JSON.stringify({
              access_token: "jwt-initial",
              refresh_token: "refresh-1",
              expires_in: 30, // Immediately inside 60s refresh window
              user: { id: "u-123", email: "chef@example.com" },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        if (url.includes("grant_type=refresh_token")) {
          return new Response(
            JSON.stringify({
              access_token: "jwt-refreshed",
              refresh_token: "refresh-2",
              expires_in: 3600,
              user: { id: "u-123", email: "chef@example.com" },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(null, { status: 204 });
      },
    });

    assert.equal(auth.configured, true);
    const session = await auth.signInWithPassword("chef@example.com", "strongpass1");
    assert.equal(session.email, "chef@example.com");
    assert.ok(storage.getItem(AUTH_SESSION_KEY));

    // Expiring token (<60s left) should transparently refresh
    const refreshed = await auth.getAccessToken();
    assert.equal(refreshed, "jwt-refreshed");
    assert.equal(calls, 2);

    // Delete All My Data wipes the stored session key cleanly
    wipeAllLocalData(storage);
    assert.equal(storage.getItem(AUTH_SESSION_KEY), null);
  });

  it("blocks insecure non-HTTPS Supabase auth endpoints", () => {
    const insecure = createSupabaseAuth({
      url: "http://evil.example.com",
      publishableKey: "pk_test",
      storage: createMemoryStorage(),
    });
    assert.equal(insecure.configured, false);
  });

  it("enforces fail-closed allergen & diet checks on smart ingredient substitutions", () => {
    const safeProfile = profileWith([]);
    const limeSwaps = getSafeSubstitutions("lime", safeProfile);
    assert.ok(limeSwaps.some((s) => s.substitute === "lemon"));

    // Custom exclusion on "lemon" must filter out lemon while preserving safe alternatives
    const noLemon = getSafeSubstitutions("lime", profileWith(["lemon"]));
    assert.equal(noLemon.some((s) => s.substitute === "lemon"), false);

    // Null or unrecognized allergen profile fails closed with zero suggestions
    assert.deepEqual(getSafeSubstitutions("lime", null), []);
    assert.deepEqual(
      getSafeSubstitutions("lime", profileWith(["unrecognized-allergen-xyz"])),
      [],
    );
  });

  it("computes accurate local Kitchen Impact rank and savings milestones", () => {
    const impact = computeKitchenImpact({
      ...initial,
      stamps: ["15-Min Sprint", "Pantry Rescue", "Duel Champion"],
      dishes: ["Black bean rice bowl", "Tomato chickpea salad"],
      cuisines: ["mexican", "mediterranean"],
      rescuesCount: 3,
    });
    assert.equal(impact.mealsCooked, 2);
    assert.equal(impact.rescuedItems, 3);
    assert.equal(impact.estimatedFoodSavedLbs, 1.8);
    assert.equal(impact.estimatedDollarsSaved, 35);
    assert.equal(impact.rankTitle, "Flavor Weaver");
    assert.equal(impact.progressPct, 50);
  });
});
