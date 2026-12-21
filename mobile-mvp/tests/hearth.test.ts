import { test } from "node:test";
import assert from "node:assert/strict";
import {
  award,
  initial,
  kitchen,
  match,
  permits,
  readPlaybox,
  savePlaybox,
  usedRows,
} from "../src/domain/hearth.ts";
import { createEmptyPreferenceLearning } from "../src/domain/recipes.ts";
import { createMockAdapter } from "../src/adapters/mockAdapter.ts";
import {
  createMemoryStorage,
  STORAGE_PREFIX,
} from "../src/storage/localStore.ts";

test("Duel needs two yes votes on the same dish", () => {
  assert.ok(match(["rice"], "rice", true));
  assert.ok(!match(["rice"], "rice", false));
  assert.ok(!match(["rice"], "salad", true));
});
test("Duel, Nook and Basket respect exclusions and fail closed for unknown terms", async () => {
  const client = createMockAdapter({ persist: false });
  await client.add(
    [
      "peanut butter",
      "parmesan",
      "pasta",
      "noodles",
      "soy sauce",
      "tofu",
      "sesame oil",
    ].map((ingredient) => ({ ingredient, quantity: 1 })),
  );
  const pantry = await client.pantry();
  const [profile] = await client.taste();
  const build = () =>
    kitchen(pantry, profile, createEmptyPreferenceLearning(), 30, {});
  const unsafe = build().deck.find((p) => p.id === "peanut-noodles");
  assert.ok(unsafe);
  profile.allergies = ["peanuts", "dairy", "soy", "wheat"];
  const { deck, gallery, basket } = build();
  assert.equal(new Set(deck.map((p) => p.id)).size, 5);
  assert.equal(gallery.length, 3);
  assert.equal(basket.length, 3);
  assert.ok(!permits(unsafe, profile));
  for (const pick of [...deck, ...gallery]) {
    assert.ok(permits(pick, profile));
    assert.doesNotMatch(
      pick.ingredients.join(","),
      /peanut|parmesan|pasta|noodles|tofu|soy/,
    );
  }
  assert.doesNotMatch(
    basket.map((r) => r.ingredient).join(","),
    /peanut|parmesan|pasta|noodles|tofu|soy/,
  );
  profile.allergies = ["unrecognized term"];
  assert.deepEqual(build(), { deck: [], basket: [], gallery: [] });
});
test("cooking earns unique stamps, with a separate basket stamp", async () => {
  const client = createMockAdapter({ persist: false });
  const pantry = await client.pantry();
  const { deck } = kitchen(
    pantry,
    (await client.taste())[0],
    createEmptyPreferenceLearning(),
    15,
    {},
  );
  const box = award(initial, deck[0], true, true);
  assert.ok(
    box.stamps.includes("15-Min Sprint") &&
      box.stamps.includes("Duel Champion") &&
      box.stamps.includes("Pantry Rescue"),
  );
  assert.deepEqual(award(box, deck[0], true, true), box);
  assert.ok(award(box, null, false).stamps.includes("Basket Clearer"));
  assert.equal(usedRows([...pantry, ...pantry], ["rice"], {}).length, 1);
});
test("delete clears all Hearthline keys while preserving unrelated storage", async () => {
  const storage = createMemoryStorage();
  const client = createMockAdapter({ storage });
  storage.setItem("other", "keep");
  storage.setItem(STORAGE_PREFIX + "hearthline:duel", "example");
  savePlaybox(
    { ...initial, stamps: ["Duel Champion"], theme: "dark", outfit: 1 },
    storage,
  );
  assert.equal(readPlaybox(storage).outfit, 1);
  await client.deleteAccount();
  assert.deepEqual(readPlaybox(storage), initial);
  assert.equal(storage.length, 1);
  assert.equal(storage.getItem("other"), "keep");
});

test("Nook substitutions update titles, steps, pantry match and exclusions together", async () => {
  const client = createMockAdapter({ persist: false });
  const [profile] = await client.taste();
  const pantry = await client.pantry();
  const cards = () =>
    kitchen(pantry, profile, createEmptyPreferenceLearning(), 30, {}).gallery;
  const salad = cards().find((c) => c.id === "salad");
  assert.ok(salad?.matched_ingredients.includes("lime"));
  assert.doesNotMatch(JSON.stringify(salad), /lemon/i);
  profile.allergies = ["lime"];
  for (const card of cards())
    assert.doesNotMatch(JSON.stringify(card), /lime/i);
});
