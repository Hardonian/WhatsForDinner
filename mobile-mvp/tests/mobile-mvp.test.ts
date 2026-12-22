import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MobileError,
  createLiveAdapter,
  createMockAdapter,
  resolveDataAdapter,
  reviewedItems,
} from "../src/adapters/index.ts";
import type {
  DetectedIngredient,
  DinnerPick,
  Ingredient,
  ShoppingItem,
  TasteProfile,
} from "../src/contracts/types.ts";
import {
  RECIPE_CATALOG,
  applyPickFeedback,
  createEmptyPreferenceLearning,
  diffRecipeIngredients,
  generateDinnerPicksLocal,
  groupShoppingItemsByAisle,
  mergeShoppingItems,
  recipeMatchesAllergen,
  scaleMissingItems,
  type CatalogRecipe,
} from "../src/domain/recipes.ts";
import {
  STORAGE_KEYS,
  createMemoryStorage,
  loadLocalTelemetry,
  loadMockState,
  loadPantryCategories,
  loadPreferenceLearning,
  recordLocalTelemetry,
  savePantryCategories,
  savePreferenceLearning,
  wipeAllLocalData,
} from "../src/storage/localStore.ts";

describe("1. Adapter contract parity (docs/mobile_mvp/types.ts & MVP_API_CONTRACT.md)", () => {
  it("preserves exact wire keys on mock adapter responses", async () => {
    const storage = createMemoryStorage();
    const client = createMockAdapter({ storage, seedDemoData: true });

    const pantry = await client.pantry();
    assert.ok(pantry.length > 0);
    const first: Ingredient = pantry[0];
    assert.deepEqual(
      Object.keys(first).sort(),
      ["id", "ingredient", "quantity", "user_id"],
    );
    assert.equal(typeof first.id, "number");
    assert.equal(typeof first.user_id, "string");
    assert.equal(typeof first.ingredient, "string");

    const tasteRows = await client.taste();
    assert.equal(tasteRows.length, 1);
    const profile: TasteProfile = tasteRows[0];
    assert.deepEqual(
      Object.keys(profile).sort(),
      [
        "allergies",
        "cook_time_minutes",
        "cuisines",
        "diet",
        "updated_at",
        "user_id",
      ],
    );

    const scanRes = await client.scan({
      imageBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
      imageType: "receipt",
    });
    assert.equal(scanRes.success, true);
    assert.ok(scanRes.detectedItems.length > 0);
    const det: DetectedIngredient = scanRes.detectedItems[0];
    assert.deepEqual(
      Object.keys(det).sort(),
      [
        "category",
        "confidence",
        "estimatedExpiryDate",
        "id",
        "name",
        "quantity",
        "unit",
      ],
    );

    const confirmed = await client.confirmScan([det]);
    assert.equal(confirmed.length, 1);
    assert.deepEqual(
      Object.keys(confirmed[0]).sort(),
      ["id", "ingredient", "quantity", "user_id"],
    );

    const picksRes = await client.picks({ cook_time_minutes: 30 });
    assert.equal(picksRes.status, "ok");
    assert.equal(picksRes.picks.length, 3);
    const pick: DinnerPick = picksRes.picks[0];
    assert.deepEqual(
      Object.keys(pick).sort(),
      [
        "allergen_flags",
        "cook_time_minutes",
        "dietary_flags",
        "id",
        "ingredients",
        "matched_ingredients",
        "missing_items",
        "steps",
        "title",
      ],
    );

    const lists = await client.lists();
    assert.equal(lists.length, 1);
    assert.deepEqual(
      Object.keys(lists[0]).sort(),
      ["id", "items", "name", "updated_at"],
    );
    const item: ShoppingItem = lists[0].items[0];
    assert.deepEqual(
      Object.keys(item).sort(),
      ["checked", "qty", "title", "unit"],
    );
  });

  it("enforces positive integer quantities in reviewedItems and 409 conflict on stale shopping list update", async () => {
    assert.throws(
      () =>
        reviewedItems([
          {
            id: "bad-1",
            name: "rice",
            quantity: 1.5,
            unit: "bag",
            category: "pantry",
            confidence: 0.9,
            estimatedExpiryDate: "",
          },
        ]),
      (err: unknown) => err instanceof MobileError && err.status === 422,
    );

    const storage = createMemoryStorage();
    const client = createMockAdapter({ storage, seedDemoData: true });
    const [list] = await client.lists();
    await client.updateList(list.id, {
      name: list.name,
      items: list.items,
      updated_at: list.updated_at,
    });

    await assert.rejects(
      () =>
        client.updateList(list.id, {
          name: list.name,
          items: [],
          updated_at: list.updated_at, // stale timestamp
        }),
      (err: unknown) => err instanceof MobileError && err.status === 409,
    );
  });

  it("routes live adapter calls to exact Supabase endpoints with public headers only", async () => {
    const calls: Array<{
      url: string;
      method: string;
      headers: Record<string, string>;
      body?: string;
    }> = [];

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({
        url,
        method: init?.method ?? "GET",
        headers,
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (url.endsWith("/export")) {
        return new Response("[ ] lime — 1 whole", {
          status: 200,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }
      if (url.endsWith("/delete-account")) {
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const live = createLiveAdapter({
      url: "https://staging.supabase.co/",
      publishableKey: "sb_publishable_test_key",
      accessToken: async () => "user-jwt-token",
      fetchImpl: fakeFetch,
    });

    await live.pantry();
    await live.saveTaste({
      cuisines: ["mexican"],
      diet: "none",
      allergies: ["peanuts"],
      cook_time_minutes: 30,
    });
    const exported = await live.exportList("list-1");
    assert.equal(exported, "[ ] lime — 1 whole");

    assert.equal(
      calls[0].url,
      "https://staging.supabase.co/rest/v1/pantry_items?select=id,user_id,ingredient,quantity",
    );
    assert.equal(calls[0].headers.apikey, "sb_publishable_test_key");
    assert.equal(calls[0].headers.Authorization, "Bearer user-jwt-token");
    assert.equal(
      calls[1].url,
      "https://staging.supabase.co/rest/v1/meal_prefs?on_conflict=user_id",
    );
    assert.equal(
      calls[1].headers.Prefer,
      "resolution=merge-duplicates,return=representation",
    );
  });

  it("defaults to mock mode and switches to live cleanly via env toggle", () => {
    const defaultRes = resolveDataAdapter({});
    assert.equal(defaultRes.effectiveMode, "mock");
    assert.equal(defaultRes.adapter.mode, "mock");

    const placeholderLive = resolveDataAdapter({
      VITE_WFD_DATA_MODE: "live",
      VITE_SUPABASE_URL: "https://your-project-ref.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_replace_with_public_key",
    });
    assert.equal(placeholderLive.effectiveMode, "mock");
    assert.ok(placeholderLive.fallbackReason);

    const activeLive = resolveDataAdapter(
      {
        VITE_WFD_DATA_MODE: "live",
        VITE_SUPABASE_URL: "https://abc123.supabase.co",
        VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_real_public",
      },
      { accessToken: async () => "jwt-token" },
    );
    assert.equal(activeLive.effectiveMode, "live");
    assert.equal(activeLive.adapter.mode, "live");
  });
});

describe("2. Allergen exclusion filtering (strict safety & fail-closed)", () => {
  const pantry: Ingredient[] = [
    { id: 1, user_id: "u1", ingredient: "tofu", quantity: 2 },
    { id: 2, user_id: "u1", ingredient: "noodles", quantity: 2 },
    { id: 3, user_id: "u1", ingredient: "peanut butter", quantity: 1 },
    { id: 4, user_id: "u1", ingredient: "soy sauce", quantity: 1 },
    { id: 5, user_id: "u1", ingredient: "pasta", quantity: 1 },
    { id: 6, user_id: "u1", ingredient: "parmesan", quantity: 1 },
    { id: 7, user_id: "u1", ingredient: "eggs", quantity: 6 },
    { id: 8, user_id: "u1", ingredient: "salmon", quantity: 2 },
    { id: 9, user_id: "u1", ingredient: "rice", quantity: 2 },
    { id: 10, user_id: "u1", ingredient: "tomato", quantity: 3 },
  ];

  it("never surfaces allergen-flagged or alias-matching recipes even with 100% pantry match and high cuisine weight", () => {
    const restrictedAllergens = [
      "soy",
      "peanuts",
      "dairy",
      "gluten",
      "eggs",
      "fish",
      "tree nuts",
      "sesame",
    ];
    const profile: TasteProfile = {
      user_id: "u1",
      cuisines: ["asian", "italian"],
      diet: "none",
      allergies: restrictedAllergens,
      cook_time_minutes: 60,
      updated_at: new Date().toISOString(),
    };

    // Even if local weights strongly boost asian/italian, allergens MUST NOT be overridden.
    const boostedLearning = {
      ...createEmptyPreferenceLearning(),
      cuisineWeights: { asian: 10, italian: 10 },
    };

    const res = generateDinnerPicksLocal(
      pantry,
      profile,
      { cook_time_minutes: 60 },
      boostedLearning,
    );
    assert.equal(res.status, "ok");
    assert.equal(res.picks.length, 3);

    for (const pick of res.picks) {
      const catalogEntry = RECIPE_CATALOG.find((r) => r.id === pick.id);
      assert.ok(catalogEntry);
      for (const allergen of restrictedAllergens) {
        assert.equal(
          recipeMatchesAllergen(catalogEntry, allergen),
          false,
          `Recipe "${pick.title}" leaked forbidden allergen "${allergen}"`,
        );
      }
    }
  });

  it("excludes milk alias when user specifies dairy and peanut alias when user specifies peanuts", () => {
    const pastaRecipe = RECIPE_CATALOG.find((r) => r.id === "tomato-pasta");
    const peanutRecipe = RECIPE_CATALOG.find((r) => r.id === "peanut-noodles");
    assert.ok(pastaRecipe && peanutRecipe);

    assert.equal(recipeMatchesAllergen(pastaRecipe, "milk"), true);
    assert.equal(recipeMatchesAllergen(pastaRecipe, "dairy"), true);
    assert.equal(recipeMatchesAllergen(peanutRecipe, "peanut"), true);
    assert.equal(recipeMatchesAllergen(peanutRecipe, "peanuts"), true);
  });

  it("fails closed with insufficient_matches on unrecognized allergen string or null allergies", () => {
    const unknownAllergenProfile: TasteProfile = {
      user_id: "u1",
      cuisines: [],
      diet: "none",
      allergies: ["unverified_mystery_additive_xyz"],
      cook_time_minutes: 30,
      updated_at: new Date().toISOString(),
    };
    const resUnknown = generateDinnerPicksLocal(
      pantry,
      unknownAllergenProfile,
      { cook_time_minutes: 30 },
    );
    assert.equal(resUnknown.status, "insufficient_matches");
    assert.deepEqual(resUnknown.picks, []);

    const nullAllergiesProfile: TasteProfile = {
      ...unknownAllergenProfile,
      allergies: null,
    };
    const resNull = generateDinnerPicksLocal(pantry, nullAllergiesProfile, {
      cook_time_minutes: 30,
    });
    assert.equal(resNull.status, "insufficient_matches");
    assert.deepEqual(resNull.picks, []);
  });
});

describe("3. Missing-ingredient diffing, scaling, and aisle grouping", () => {
  it("accurately partitions pantry matches vs missing items with plural tolerance and ignores zero-qty items", () => {
    const pantry: Ingredient[] = [
      { id: 1, user_id: "u1", ingredient: "Tomatoes ", quantity: 2 },
      { id: 2, user_id: "u1", ingredient: "chickpea", quantity: 1 },
      { id: 3, user_id: "u1", ingredient: "lemon", quantity: 0 }, // out of stock!
    ];
    const salad = RECIPE_CATALOG.find((r) => r.id === "salad");
    assert.ok(salad);

    const diff = diffRecipeIngredients(salad, pantry);
    assert.deepEqual(diff.matched_ingredients, ["tomato", "chickpeas"]);
    assert.deepEqual(
      diff.missing_items.map((i) => i.title),
      ["lemon", "olive oil"],
    );
    assert.ok(diff.missing_items.every((i) => i.checked === false && i.qty >= 1));

    const scaledFor4 = scaleMissingItems(diff.missing_items, 4, 2);
    assert.equal(scaledFor4[0].qty, diff.missing_items[0].qty * 2);

    const merged = mergeShoppingItems(
      [{ title: "lemon", qty: 1, unit: "whole", checked: false }],
      scaledFor4,
    );
    assert.equal(merged.length, 2);
    assert.equal(merged[0].qty, 1 + scaledFor4[0].qty);

    const grouped = groupShoppingItemsByAisle(merged);
    assert.deepEqual(
      grouped.map((g) => g.aisle),
      ["Produce", "Spices & Oils"],
    );
  });
});

describe("4. Swap & Not Tonight local preference updates", () => {
  it("records swap and not_tonight feedback locally, excludes swapped picks, and adjusts cuisine ranking weights", () => {
    const pantry: Ingredient[] = [
      { id: 1, user_id: "u1", ingredient: "rice", quantity: 1 },
      { id: 2, user_id: "u1", ingredient: "black beans", quantity: 1 },
      { id: 3, user_id: "u1", ingredient: "lime", quantity: 1 },
      { id: 4, user_id: "u1", ingredient: "tomato", quantity: 2 },
      { id: 5, user_id: "u1", ingredient: "potato", quantity: 2 },
    ];
    const profile: TasteProfile = {
      user_id: "u1",
      cuisines: ["mexican"],
      diet: "none",
      allergies: [],
      cook_time_minutes: 30,
      updated_at: new Date().toISOString(),
    };

    const initial = generateDinnerPicksLocal(pantry, profile, {
      cook_time_minutes: 30,
    });
    assert.equal(initial.status, "ok");
    const firstPick = initial.picks[0];

    const afterSwap = applyPickFeedback(
      createEmptyPreferenceLearning(),
      firstPick.id,
      "swap",
    );
    assert.ok(afterSwap.swappedPickIds.includes(firstPick.id));
    assert.equal(afterSwap.feedbackCount, 1);

    const nextRes = generateDinnerPicksLocal(
      pantry,
      profile,
      {
        cook_time_minutes: 30,
        exclude_pick_ids: afterSwap.swappedPickIds,
      },
      afterSwap,
    );
    assert.equal(nextRes.status, "ok");
    assert.equal(
      nextRes.picks.some((p) => p.id === firstPick.id),
      false,
      "Swapped pick must not reappear",
    );

    const afterDismiss = applyPickFeedback(
      afterSwap,
      nextRes.picks[0].id,
      "not_tonight",
    );
    assert.ok(afterDismiss.dismissedPickIds.includes(nextRes.picks[0].id));
    assert.equal(afterDismiss.feedbackCount, 2);
    const dismissedRecipe = RECIPE_CATALOG.find(
      (r) => r.id === nextRes.picks[0].id,
    );
    assert.ok(dismissedRecipe);
    assert.ok(
      (afterDismiss.cuisineWeights[dismissedRecipe.cuisine] ?? 0) < 0,
      "Dismissing a pick should reduce its local cuisine weight",
    );
  });
});

describe("5. Full local data deletion (Delete All My Data)", () => {
  it("wipes pantry, preferences, picks feedback, shopping lists, categories, and telemetry cleanly", async () => {
    const storage = createMemoryStorage();
    storage.setItem("unrelated_app_key", "keep-me");

    const client = createMockAdapter({
      storage,
      seedDemoData: true,
      persist: true,
    });

    // Populate all local buckets
    await client.add([{ ingredient: "spinach", quantity: 2 }]);
    await client.saveTaste({
      cuisines: ["indian"],
      diet: "vegan",
      allergies: ["soy"],
      cook_time_minutes: 25,
    });
    savePantryCategories({ 1: "produce" }, storage);
    savePreferenceLearning(
      applyPickFeedback(createEmptyPreferenceLearning(), "rice", "not_tonight"),
      storage,
    );
    recordLocalTelemetry("pantry_item_added", storage);

    assert.ok(loadMockState(storage) !== null);
    assert.equal(Object.keys(loadPantryCategories(storage)).length, 1);
    assert.equal(loadPreferenceLearning(storage).feedbackCount, 1);
    assert.equal(loadLocalTelemetry(storage).length, 1);

    // Execute Delete All My Data
    await client.deleteAccount();
    wipeAllLocalData(storage);

    // Verify every wfd_mvp_v1:* key is gone
    assert.equal(storage.getItem(STORAGE_KEYS.mockState), null);
    assert.equal(storage.getItem(STORAGE_KEYS.pantryCategories), null);
    assert.equal(storage.getItem(STORAGE_KEYS.preferenceLearning), null);
    assert.equal(storage.getItem(STORAGE_KEYS.telemetry), null);
    assert.equal(loadMockState(storage), null);
    assert.deepEqual(loadPantryCategories(storage), {});
    assert.equal(loadPreferenceLearning(storage).feedbackCount, 0);
    assert.deepEqual(loadLocalTelemetry(storage), []);

    // Unrelated localStorage keys remain untouched
    assert.equal(storage.getItem("unrelated_app_key"), "keep-me");

    // Deleted adapter session rejects subsequent calls with 401 per contract
    await assert.rejects(
      () => client.pantry(),
      (err: unknown) => err instanceof MobileError && err.status === 401,
    );
  });
});

describe("6. Fail-closed allergen metadata & mock/live adapter 1:1 surface", () => {
  const pantry: Ingredient[] = [
    { id: 1, user_id: "u1", ingredient: "rice", quantity: 2 },
    { id: 2, user_id: "u1", ingredient: "tomato", quantity: 2 },
    { id: 3, user_id: "u1", ingredient: "lime", quantity: 2 },
    { id: 4, user_id: "u1", ingredient: "olive oil", quantity: 1 },
    { id: 5, user_id: "u1", ingredient: "garlic", quantity: 1 },
    { id: 6, user_id: "u1", ingredient: "black beans", quantity: 1 },
    { id: 7, user_id: "u1", ingredient: "avocado", quantity: 1 },
    { id: 8, user_id: "u1", ingredient: "tortilla", quantity: 1 },
    { id: 9, user_id: "u1", ingredient: "lemon", quantity: 1 },
    { id: 10, user_id: "u1", ingredient: "chickpeas", quantity: 1 },
  ];

  const baseProfile: TasteProfile = {
    user_id: "u1",
    cuisines: [],
    diet: "none",
    allergies: [],
    cook_time_minutes: 30,
    updated_at: "2026-09-01T00:00:00.000Z",
  };

  // Sanity: this pantry + profile yields 3 picks so failures below are caused
  // by the malformed allergen metadata, not by an empty eligible set.
  it("has a healthy baseline selection under explicit empty allergies", () => {
    const res = generateDinnerPicksLocal(pantry, baseProfile, {
      cook_time_minutes: 30,
    });
    assert.equal(res.status, "ok");
    assert.equal(res.picks.length, 3);
  });

  it("fails closed when allergen metadata is null, blank, non-string, or absent", () => {
    const malformed: Array<{ label: string; allergies: unknown }> = [
      { label: "null", allergies: null },
      { label: "undefined", allergies: undefined },
      { label: "single blank string", allergies: [""] },
      { label: "whitespace strings", allergies: ["   ", "\t"] },
      { label: "valid and blank entries", allergies: ["milk", " "] },
      { label: "inherited object property", allergies: ["constructor"] },
      { label: "non-string entry", allergies: [42] },
      { label: "null entry", allergies: [null] },
      { label: "no allergies field", allergies: undefined },
    ];
    for (const item of malformed) {
      const profile = {
        ...baseProfile,
        allergies: item.allergies,
      } as unknown as TasteProfile;
      const res = generateDinnerPicksLocal(pantry, profile, {
        cook_time_minutes: 30,
      });
      assert.equal(
        res.status,
        "insufficient_matches",
        `allergen metadata (${item.label}) must fail closed`,
      );
      assert.deepEqual(res.picks, []);
    }
  });

  it("never surfaces a recipe whose allergen metadata is missing", () => {
    const valid = RECIPE_CATALOG.filter((r) => r.allergens.length === 0).slice(0, 3);
    assert.equal(valid.length, 3);

    const missingAllergens = {
      ...valid[0],
      id: "missing-allergen-metadata",
      title: "Mystery stew",
      allergens: undefined,
    } as unknown as CatalogRecipe;

    // Even with no active allergies, a recipe with missing metadata is excluded.
    const res = generateDinnerPicksLocal(
      pantry,
      baseProfile,
      { cook_time_minutes: 60 },
      undefined,
      [...valid, missingAllergens],
    );
    assert.equal(res.status, "ok");
    assert.equal(res.picks.length, 3);
    assert.ok(res.picks.every((p) => p.id !== missingAllergens.id));

    // It also does not count toward the 3-pick minimum: 2 valid + 1 malformed fails closed.
    const short = generateDinnerPicksLocal(
      pantry,
      baseProfile,
      { cook_time_minutes: 60 },
      undefined,
      [valid[0], valid[1], missingAllergens],
    );
    assert.equal(short.status, "insufficient_matches");
    assert.deepEqual(short.picks, []);

    // And matching against a specific allergen treats missing metadata as unsafe.
    assert.equal(recipeMatchesAllergen(missingAllergens, "peanuts"), true);
    assert.equal(recipeMatchesAllergen(missingAllergens, "dairy"), true);
  });

  it("exposes the same method surface on mock and live adapters (1:1 contract)", () => {
    const functionKeys = (adapter: object) =>
      Object.entries(adapter)
        .filter(([, value]) => typeof value === "function")
        .map(([key]) => key)
        .sort();

    const mock = createMockAdapter({
      storage: createMemoryStorage(),
      seedDemoData: true,
    });
    const live = createLiveAdapter({
      url: "https://staging.supabase.co",
      publishableKey: "sb_publishable_test_key",
      accessToken: async () => "user-jwt-token",
      fetchImpl: async () => {
        throw new Error("network disabled in contract parity test");
      },
    });

    assert.equal(mock.mode, "mock");
    assert.equal(live.mode, "live");
    assert.deepEqual(functionKeys(live), functionKeys(mock));
    for (const key of functionKeys(mock)) {
      assert.equal(typeof (mock as unknown as Record<string, unknown>)[key], "function");
      assert.equal(typeof (live as unknown as Record<string, unknown>)[key], "function");
    }
  });

  it("mock picks carry the same allergen metadata shape the live adapter requires", async () => {
    const mock = createMockAdapter({
      storage: createMemoryStorage(),
      seedDemoData: true,
    });
    const res = await mock.picks({ cook_time_minutes: 30 });
    assert.equal(res.status, "ok");
    for (const pick of res.picks) {
      assert.ok(Array.isArray(pick.allergen_flags));
      assert.ok(pick.allergen_flags.every((flag) => typeof flag === "string"));
      assert.ok(Array.isArray(pick.dietary_flags));
    }
  });

  it("live adapter rejects picks that omit allergen metadata instead of showing them as safe", async () => {
    const makeLive = (payload: unknown) =>
      createLiveAdapter({
        url: "https://staging.supabase.co",
        publishableKey: "sb_publishable_test_key",
        accessToken: async () => "user-jwt-token",
        fetchImpl: async () =>
          new Response(JSON.stringify(payload), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      });

    const pickWithoutAllergens = {
      id: "mystery-stew",
      title: "Mystery stew",
      ingredients: ["water"],
      steps: ["Boil"],
      cook_time_minutes: 20,
      matched_ingredients: [],
      missing_items: [],
      dietary_flags: [],
    };
    const malformed = {
      status: "ok",
      picks: [pickWithoutAllergens, pickWithoutAllergens, pickWithoutAllergens],
    };

    await assert.rejects(
      () => makeLive(malformed).picks({ cook_time_minutes: 30 }),
      (err: unknown) => err instanceof MobileError && err.status === 502,
    );

    const validPick = { ...pickWithoutAllergens, allergen_flags: ["milk"] };
    const okRes = await makeLive({
      status: "ok",
      picks: [validPick, validPick, validPick],
    }).picks({ cook_time_minutes: 30 });
    assert.equal(okRes.status, "ok");
    assert.equal(okRes.picks.length, 3);

    const emptyRes = await makeLive({
      status: "insufficient_matches",
      picks: [],
    }).picks({ cook_time_minutes: 30 });
    assert.equal(emptyRes.status, "insufficient_matches");
    assert.deepEqual(emptyRes.picks, []);
  });
});
