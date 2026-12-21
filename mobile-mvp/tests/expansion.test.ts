import assert from "node:assert/strict";
import { test } from "node:test";
import { createMockAdapter } from "../src/adapters/mockAdapter.ts";
import {
  createMemoryStorage,
  STORAGE_PREFIX,
  wipeAllLocalData,
} from "../src/storage/localStore.ts";
import {
  initial,
  kitchen,
  tableProfile,
  permits,
  requirements,
  weekNeeds,
  syncWeek,
  readPlaybox,
  savePlaybox,
  branches,
  props,
} from "../src/domain/hearth.ts";
import { createEmptyPreferenceLearning } from "../src/domain/recipes.ts";
import { drawPostcard } from "../src/domain/postcard.ts";
import { frameBudget } from "../src/components/frameBudget.ts";
import { enableSound, sound, ambience } from "../src/audio/sound.ts";
import { play, close } from "../src/audio/hearthAudio.ts";

const client = createMockAdapter({ persist: false });
const [profile] = await client.taste();
const pantry = await client.pantry();
const learning = createEmptyPreferenceLearning();
const solo = kitchen(pantry, profile, learning, 30, {});
test("a single guest veto is enforced before ranking and through the reveal", () => {
  const pantry = [{ id: 1, user_id: "x", ingredient: "tofu", quantity: 2 }];
  const host = { ...profile, allergies: ["dairy"] };
  const tofu = kitchen(pantry, host, learning, 30, {}).deck.find(
    (p) => p.id === "tofu",
  );
  assert.ok(tofu);
  for (const size of [2, 3, 4]) {
    for (let i = 0; i < size; i++) {
      const cards = initial.cards
        .slice(0, size)
        .map((c, j) => ({
          ...c,
          allergies: i === j ? ["soy"] : [],
          tastes: ["asian"],
        }));
      const table = tableProfile(host, cards)!;
      assert.deepEqual(table.allergies, ["dairy", "soy"]);
      assert.equal(permits(tofu, table), false);
      const { deck } = kitchen(pantry, host, learning, 30, {}, cards);
      assert.equal(deck.length, 5);
      assert.ok(deck.every((p) => permits(p, table) && p.id !== "tofu"));
    }
  }
  const squad = initial.cards.map((c, i) => ({
    ...c,
    allergies: [["eggs", "gluten", "fish", "soy"][i]],
  }));
  assert.deepEqual(tableProfile(host, squad)?.allergies, [
    "dairy",
    "eggs",
    "gluten",
    "fish",
    "soy",
  ]);
  squad[3].allergies = ["unknown"];
  assert.deepEqual(kitchen(pantry, host, learning, 30, {}, squad).deck, []);
  assert.equal(tableProfile({ ...host, allergies: null }, squad), null);
});
test("week recomputes on-hand and missing quantities, subtracts stock once, respects aliases and expires safely", () => {
  const item = { title: "tomato", qty: 2, unit: "whole", checked: false };
  const pick = {
    ...solo.deck[0],
    ingredients: ["tomato", "rice"],
    matched_ingredients: ["rice"],
    missing_items: [item],
  };
  const stock = (quantity: number, id = 1) => ({
    ingredient: "Tomatoes",
    quantity,
    id,
    user_id: "x",
  });
  const pins = { Mon: pick, Fri: pick };
  const needs = weekNeeds(
    pins,
    [stock(1), stock(2, 2), stock(100, 3)],
    profile,
    { 3: "2000-01-01" },
  );
  assert.equal(needs.length, 2);
  assert.equal(needs.find((i) => i.title === "tomato")?.qty, 1);
  assert.equal(needs.find((i) => i.title === "rice")?.qty, 2);
  const list = syncWeek(
    [
      { ...item, title: " Tomatoes ", qty: 3 },
      { ...item, qty: 1 },
      { ...item, title: "rice", checked: true },
    ],
    needs,
  );
  assert.equal(list.length, 2);
  assert.deepEqual(
    list.map((i) => i.qty),
    [4, 2],
  );
  assert.ok(list.every((i) => !i.checked));
  assert.deepEqual(syncWeek(list, needs), list);
  assert.deepEqual(
    weekNeeds(pins, [], { ...profile, allergies: ["tomato"] }),
    [],
  );
  assert.deepEqual(weekNeeds(pins, [], null), []);
  const salad = {
    ...pick,
    id: "salad",
    title: "Tomato chickpea salad",
    ingredients: ["tomato"],
    missing_items: [],
  };
  assert.deepEqual(requirements(salad), [item]);
});
test("delete removes saved cards, pins, audio, plating, prop unlocks and future namespaced keys", () => {
  const storage = createMemoryStorage();
  storage.setItem("other", "ok");
  const saved = {
    ...initial,
    players: 4,
    cards: initial.cards.map((c) => ({ ...c, allergies: ["fish"] })),
    pins: { Sat: solo.deck[0] },
    quiet: false,
    plating: { glaze: 2, garnish: 1, mood: 2 },
    stamps: [...branches],
  };
  savePlaybox(saved, storage);
  assert.deepEqual(readPlaybox(storage), saved);
  assert.equal(props.slice(0, readPlaybox(storage).stamps.length).length, 5);
  for (const name of ["audio", "week", "props", "cards", "studio", "future"])
    storage.setItem(STORAGE_PREFIX + name, "x");
  wipeAllLocalData(storage);
  assert.deepEqual(readPlaybox(storage), initial);
  assert.equal(storage.length, 1);
  assert.equal(storage.getItem("other"), "ok");
});
test("watchdog ignores isolated stalls, fades smoothly and holds half budget", () => {
  const frame = frameBudget();
  for (let i = 0; i < 48; i++) assert.equal(frame(i % 3 ? 16 : 60), 1);
  for (let i = 0; i < 23; i++) assert.equal(frame(33), 1);
  const fade = frame(33);
  assert.ok(fade > 0 && fade < 1);
  for (let i = 0; i < 20; i++) frame(33);
  assert.equal(frame(16), 0);
});
test("mute never constructs a context, blocked and unsupported audio are silent", async () => {
  const prior = Object.getOwnPropertyDescriptors(globalThis);
  let calls = 0;
  try {
    Object.defineProperty(globalThis, "AudioContext", {
      value: undefined,
      configurable: true,
    });
    assert.doesNotThrow(() => play("chord"));
    Object.defineProperty(globalThis, "document", {
      value: { hidden: false },
      configurable: true,
    });
    Object.defineProperty(globalThis, "AudioContext", {
      value: class {
        constructor() {
          calls++;
          throw Error("blocked");
        }
      },
      configurable: true,
    });
    enableSound(false);
    sound("lid");
    ambience(true);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(calls, 0);
    for (const cue of ["lid", "rain", "clink", "chord"] as const)
      assert.doesNotThrow(() => play(cue));
    assert.equal(calls, 4);
  } finally {
    close();
    for (const name of ["AudioContext", "document"])
      if (prior[name]) Object.defineProperty(globalThis, name, prior[name]);
      else Reflect.deleteProperty(globalThis, name);
  }
});
test("postcard draws at print resolution for every stamp and fails gracefully without Canvas", () => {
  const labels: string[] = [];
  const ctx = new Proxy(
    {
      fillText: (s: string) => labels.push(s),
      createLinearGradient: () => ({ addColorStop() {} }),
    },
    {
      get: (target, key) => Reflect.get(target, key) ?? (() => {}),
    },
  );
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
  for (let i = 0; i < 4; i++)
    assert.ok(
      drawPostcard(
        canvas,
        "Tonight",
        ["rice", "tomato", "spinach"],
        { glaze: i, garnish: i, mood: i % 3 },
        new Date(),
      ),
    );
  assert.deepEqual([canvas.width, canvas.height], [1800, 1200]);
  assert.equal(labels.filter((l) => l === "Tonight").length, 4);
  assert.equal(
    drawPostcard(
      { getContext: () => null } as unknown as HTMLCanvasElement,
      "",
      [],
      initial.plating,
      new Date(),
    ),
    false,
  );
});
