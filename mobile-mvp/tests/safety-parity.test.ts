import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MobileError,
  createLiveAdapter,
  createMockAdapter,
  type MobileDataAdapter,
} from "../src/adapters/index.ts";
import type {
  DinnerPick,
  GenerateDinnerPicksRequest,
  Ingredient,
  NewIngredient,
  NewShoppingList,
  ScanPantryRequest,
  TasteProfile,
  TasteProfileInput,
  UpdateShoppingList,
} from "../src/contracts/types.ts";
import {
  fridgeBoosts,
  initial,
  kitchen,
  matchFridgeItemsForPick,
  permits,
  rankPicksWithFridge,
  readPlaybox,
  savePlaybox,
  tableProfile,
  weekNeeds,
  type FridgeItem,
} from "../src/domain/hearth.ts";
import {
  createEmptyPreferenceLearning,
  formatShoppingListExport,
  generateDinnerPicksLocal,
} from "../src/domain/recipes.ts";
import {
  createMemoryStorage,
  wipeAllLocalData,
} from "../src/storage/localStore.ts";

/**
 * Contract-compliant in-memory HTTP harness that backs createLiveAdapter so we
 * can run the exact same contract & error-handling assertions against BOTH
 * mock and live adapters.
 */
function createLiveParityHarness(): MobileDataAdapter {
  const backing = createMockAdapter({
    storage: createMemoryStorage(),
    seedDemoData: true,
    persist: false,
  });

  const fakeFetch: typeof fetch = async (input, init) => {
    const rawUrl = typeof input === "string" ? input : input.toString();
    const url = new URL(rawUrl);
    const method = (init?.method ?? "GET").toUpperCase();
    const body =
      typeof init?.body === "string" && init.body.length > 0
        ? JSON.parse(init.body)
        : undefined;

    const json = (payload: unknown, status = 200) =>
      new Response(JSON.stringify(payload), {
        status,
        headers: { "content-type": "application/json" },
      });

    try {
      if (url.pathname === "/rest/v1/pantry_items") {
        const idParam = url.searchParams.get("id");
        const id = idParam ? Number(idParam.replace(/^eq\./, "")) : null;
        if (method === "GET") return json(await backing.pantry());
        if (method === "POST")
          return json(await backing.add(body as NewIngredient[]), 201);
        if (method === "PATCH" && id !== null)
          return json(await backing.edit(id, body as NewIngredient));
        if (method === "DELETE" && id !== null)
          return json(await backing.remove(id));
      }

      if (url.pathname === "/rest/v1/meal_prefs") {
        if (method === "GET") return json(await backing.taste());
        if (method === "POST")
          return json(await backing.saveTaste(body as TasteProfileInput));
        if (method === "DELETE") return json(await backing.clearTaste());
      }

      if (url.pathname === "/functions/v1/scan-pantry" && method === "POST") {
        return json(await backing.scan(body as ScanPantryRequest));
      }

      if (
        url.pathname === "/functions/v1/scan-pantry/confirm" &&
        method === "POST"
      ) {
        return json(await backing.add(body as NewIngredient[]));
      }

      if (
        url.pathname === "/functions/v1/generate_dinner_picks" &&
        method === "POST"
      ) {
        return json(await backing.picks(body as GenerateDinnerPicksRequest));
      }

      if (url.pathname === "/functions/v1/shopping-lists") {
        if (method === "GET") return json(await backing.lists());
        if (method === "POST")
          return json(await backing.createList(body as NewShoppingList), 201);
      }

      if (url.pathname.startsWith("/functions/v1/shopping-lists/")) {
        const rest = url.pathname.slice("/functions/v1/shopping-lists/".length);
        if (rest.endsWith("/export") && method === "GET") {
          const listId = decodeURIComponent(rest.slice(0, -"/export".length));
          const text = await backing.exportList(listId);
          return new Response(text, {
            status: 200,
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
        }
        const listId = decodeURIComponent(rest);
        if (method === "PATCH") {
          return json(
            await backing.updateList(listId, body as UpdateShoppingList),
          );
        }
        if (method === "DELETE") {
          await backing.deleteList(listId, (body as { updated_at: string }).updated_at);
          return new Response(null, { status: 204 });
        }
      }

      if (url.pathname === "/functions/v1/delete-account" && method === "POST") {
        await backing.deleteAccount();
        return new Response(null, { status: 204 });
      }

      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    } catch (error) {
      if (error instanceof MobileError) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: error.status,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "Internal error" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      });
    }
  };

  return createLiveAdapter({
    url: "https://staging.example.supabase.co",
    publishableKey: "sb_publishable_parity_test",
    accessToken: async () => "jwt-parity-token",
    fetchImpl: fakeFetch,
  });
}

describe("Safety Parity 1: Live vs Mock adapter contract & error-handling parity", () => {
  const factories: Array<{ name: string; create: () => MobileDataAdapter }> = [
    {
      name: "mock",
      create: () =>
        createMockAdapter({
          storage: createMemoryStorage(),
          seedDemoData: true,
          persist: false,
        }),
    },
    {
      name: "live",
      create: () => createLiveParityHarness(),
    },
  ];

  for (const { name, create } of factories) {
    it(`[${name}] returns identical response shapes and error statuses across all adapter operations`, async () => {
      const adapter = create();

      const pantry = await adapter.pantry();
      assert.ok(Array.isArray(pantry) && pantry.length > 0);
      assert.deepEqual(Object.keys(pantry[0]).sort(), [
        "id",
        "ingredient",
        "quantity",
        "user_id",
      ]);

      const added = await adapter.add([{ ingredient: "spinach", quantity: 2 }]);
      assert.equal(added.length, 1);
      assert.equal(added[0].ingredient, "spinach");

      const edited = await adapter.edit(added[0].id, {
        ingredient: "baby spinach",
        quantity: 3,
      });
      assert.equal(edited.length, 1);
      assert.equal(edited[0].quantity, 3);

      const removed = await adapter.remove(added[0].id);
      assert.equal(removed.length, 1);

      const taste = await adapter.taste();
      assert.equal(taste.length, 1);
      assert.deepEqual(Object.keys(taste[0]).sort(), [
        "allergies",
        "cook_time_minutes",
        "cuisines",
        "diet",
        "updated_at",
        "user_id",
      ]);

      const savedTaste = await adapter.saveTaste({
        cuisines: ["mexican"],
        diet: "none",
        allergies: ["peanuts"],
        cook_time_minutes: 30,
      });
      assert.deepEqual(savedTaste[0].allergies, ["peanuts"]);

      const scan = await adapter.scan({
        imageBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
        imageType: "fridge_photo",
      });
      assert.equal(scan.success, true);
      assert.ok(scan.detectedItems.length > 0);

      // 422 on invalid confirmScan payload
      await assert.rejects(
        () => Promise.resolve().then(() => adapter.confirmScan([])),
        (err: unknown) => err instanceof MobileError && err.status === 422,
      );

      const picksRes = await adapter.picks({ cook_time_minutes: 30 });
      assert.equal(picksRes.status, "ok");
      assert.equal(picksRes.picks.length, 3);
      for (const pick of picksRes.picks) {
        assert.deepEqual(Object.keys(pick).sort(), [
          "allergen_flags",
          "cook_time_minutes",
          "dietary_flags",
          "id",
          "ingredients",
          "matched_ingredients",
          "missing_items",
          "steps",
          "title",
        ]);
      }

      const lists = await adapter.lists();
      assert.ok(lists.length >= 1);
      const created = await adapter.createList({
        name: "Parity Run",
        items: [{ title: "lime", qty: 2, unit: "whole", checked: false }],
      });
      assert.deepEqual(Object.keys(created).sort(), [
        "id",
        "items",
        "name",
        "updated_at",
      ]);

      const updated = await adapter.updateList(created.id, {
        name: "Parity Run",
        items: [{ title: "lime", qty: 3, unit: "whole", checked: false }],
        updated_at: created.updated_at,
      });
      assert.notEqual(updated.updated_at, created.updated_at);

      // 409 on stale updated_at
      await assert.rejects(
        () =>
          adapter.updateList(created.id, {
            name: "Parity Run",
            items: [],
            updated_at: created.updated_at,
          }),
        (err: unknown) => err instanceof MobileError && err.status === 409,
      );

      const exported = await adapter.exportList(created.id);
      assert.match(exported, /\[ \] lime — 3 whole/);

      await adapter.deleteList(created.id, updated.updated_at);

      // 401 after account deletion
      await adapter.deleteAccount();
      await assert.rejects(
        () => adapter.pantry(),
        (err: unknown) => err instanceof MobileError && err.status === 401,
      );
    });
  }
});

describe("Safety Parity 2: Missing/unknown allergen metadata fails closed across ALL modes", () => {
  const pantry: Ingredient[] = [
    { id: 1, user_id: "u1", ingredient: "rice", quantity: 2 },
    { id: 2, user_id: "u1", ingredient: "black beans", quantity: 2 },
    { id: 3, user_id: "u1", ingredient: "tomato", quantity: 3 },
    { id: 4, user_id: "u1", ingredient: "lime", quantity: 2 },
    { id: 5, user_id: "u1", ingredient: "olive oil", quantity: 1 },
    { id: 6, user_id: "u1", ingredient: "garlic", quantity: 2 },
    { id: 7, user_id: "u1", ingredient: "carrot", quantity: 2 },
    { id: 8, user_id: "u1", ingredient: "potato", quantity: 2 },
    { id: 9, user_id: "u1", ingredient: "chickpeas", quantity: 2 },
    { id: 10, user_id: "u1", ingredient: "lemon", quantity: 2 },
  ];

  const validProfile: TasteProfile = {
    user_id: "u1",
    cuisines: ["mexican", "mediterranean"],
    diet: "none",
    allergies: [],
    cook_time_minutes: 30,
    updated_at: "2026-12-22T00:00:00.000Z",
  };

  const learning = createEmptyPreferenceLearning();
  const baselinePicks = generateDinnerPicksLocal(pantry, validProfile, {
    cook_time_minutes: 30,
  });
  assert.equal(baselinePicks.status, "ok");
  const samplePick: DinnerPick = baselinePicks.picks[0];

  const badAllergyCases: Array<{ label: string; allergies: unknown }> = [
    { label: "null allergies", allergies: null },
    { label: "undefined allergies", allergies: undefined },
    { label: "blank string entry", allergies: [""] },
    { label: "whitespace entry", allergies: ["   "] },
    { label: "non-string entry", allergies: [123] },
    { label: "null array element", allergies: [null] },
    { label: "unknown allergen term", allergies: ["mystery_seed_xyz"] },
  ];

  it("fails closed in 5 PM Pick, Dinner Duel, Mystery Basket, and Fridge Board for every malformed/unknown profile", () => {
    const fridgeItems: FridgeItem[] = [
      {
        id: "f-1",
        name: "tomato",
        expiry: "today",
        addedAt: "2026-12-22T00:00:00.000Z",
      },
    ];

    for (const { label, allergies } of badAllergyCases) {
      const badProfile = {
        ...validProfile,
        allergies,
      } as unknown as TasteProfile;

      // 1. 5 PM Pick
      const pickRes = generateDinnerPicksLocal(
        pantry,
        badProfile,
        { cook_time_minutes: 30 },
        { ...learning, expiringBoosts: fridgeBoosts(fridgeItems) },
      );
      assert.equal(
        pickRes.status,
        "insufficient_matches",
        `5 PM pick must fail closed for ${label}`,
      );
      assert.deepEqual(pickRes.picks, []);

      // 2. Dinner Duel (tableProfile + deck)
      const squad = initial.cards.slice(0, 2);
      const table = tableProfile(badProfile, squad);
      const { deck, basket } = kitchen(
        pantry,
        badProfile,
        learning,
        30,
        {},
        squad,
      );
      assert.deepEqual(
        deck,
        [],
        `Dinner Duel deck must fail closed for ${label}`,
      );
      if (label !== "unknown allergen term") {
        assert.equal(
          table,
          null,
          `tableProfile must reject malformed profile for ${label}`,
        );
      }

      // 3. Mystery Basket
      assert.deepEqual(
        basket,
        [],
        `Mystery Basket must fail closed for ${label}`,
      );

      // 4. Fridge Board (pins + weekNeeds + fridge re-ranking)
      assert.equal(
        permits(samplePick, badProfile),
        false,
        `Fridge Board permits() must fail closed for ${label}`,
      );
      assert.deepEqual(
        weekNeeds({ Mon: samplePick }, [], badProfile, {}),
        [],
        `Fridge Board weekNeeds() must fail closed for ${label}`,
      );
      const ranked = rankPicksWithFridge(baselinePicks, fridgeItems, badProfile);
      assert.equal(
        ranked.status,
        "insufficient_matches",
        `Fridge Board rankPicksWithFridge() must fail closed for ${label}`,
      );
    }
  });

  it("fails closed when a recipe pick itself is missing allergen_flags metadata", () => {
    const pickWithoutAllergens = {
      ...samplePick,
      allergen_flags: undefined,
    } as unknown as DinnerPick;

    assert.equal(permits(pickWithoutAllergens, validProfile), false);
    assert.deepEqual(
      weekNeeds({ Tue: pickWithoutAllergens }, [], validProfile, {}),
      [],
    );
  });
});

describe("Safety Parity 3: 7-Day Fridge Board -> 5 PM Pick nudge & offline persistence", () => {
  const pantry: Ingredient[] = [
    { id: 1, user_id: "u1", ingredient: "rice", quantity: 2 },
    { id: 2, user_id: "u1", ingredient: "black beans", quantity: 2 },
    { id: 3, user_id: "u1", ingredient: "lime", quantity: 2 },
    { id: 4, user_id: "u1", ingredient: "apple", quantity: 2 },
    { id: 5, user_id: "u1", ingredient: "carrot", quantity: 2 },
    { id: 6, user_id: "u1", ingredient: "lemon", quantity: 2 },
    { id: 7, user_id: "u1", ingredient: "tofu", quantity: 1 },
    { id: 8, user_id: "u1", ingredient: "olive oil", quantity: 1 },
  ];

  const profile: TasteProfile = {
    user_id: "u1",
    cuisines: ["mexican"],
    diet: "none",
    allergies: ["soy"],
    cook_time_minutes: 30,
    updated_at: "2026-12-22T00:00:00.000Z",
  };

  it("promotes a safe recipe using an expiring Fridge Board item to Tonight's #1 pick without bypassing allergens", () => {
    const expiring: FridgeItem[] = [
      {
        id: "f-apple",
        name: "apple",
        expiry: "today",
        addedAt: "2026-12-22T00:00:00.000Z",
      },
      {
        id: "f-tofu",
        name: "tofu",
        expiry: "today",
        addedAt: "2026-12-22T00:00:00.000Z",
      },
    ];

    const res = generateDinnerPicksLocal(
      pantry,
      profile,
      { cook_time_minutes: 30 },
      { ...createEmptyPreferenceLearning(), expiringBoosts: fridgeBoosts(expiring) },
    );
    assert.equal(res.status, "ok");
    // Apple carrot slaw is safe and uses expiring "apple" -> boosted to #1
    assert.equal(res.picks[0].id, "slaw");
    const matched = matchFridgeItemsForPick(res.picks[0], expiring);
    assert.equal(matched[0]?.name, "apple");

    // Tofu (soy allergen) is NEVER surfaced despite being marked expiring today
    assert.ok(res.picks.every((p) => p.id !== "tofu"));
  });

  it("persists Fridge Board items offline and clears them on Delete All My Data", () => {
    const storage = createMemoryStorage();
    const item: FridgeItem = {
      id: "f-spinach",
      name: "spinach",
      expiry: "2days",
      addedAt: "2026-12-22T00:00:00.000Z",
    };
    savePlaybox({ ...initial, fridgeItems: [item] }, storage);
    const loaded = readPlaybox(storage);
    assert.equal(loaded.fridgeItems.length, 1);
    assert.deepEqual(loaded.fridgeItems[0], item);

    wipeAllLocalData(storage);
    assert.deepEqual(readPlaybox(storage).fridgeItems, []);
  });

  it("formats Dinner Duel winner missing ingredients cleanly for clipboard copy", () => {
    const text = formatShoppingListExport([
      { title: "avocado", qty: 1, unit: "whole", checked: false },
      { title: "corn tortillas", qty: 6, unit: "pack", checked: false },
    ]);
    assert.equal(
      text,
      "[ ] avocado — 1 whole\n[ ] corn tortillas — 6 pack",
    );
  });
});
