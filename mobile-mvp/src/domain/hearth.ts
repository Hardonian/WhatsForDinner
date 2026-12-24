import type {
  DinnerPick,
  DinnerPicks,
  GenerateDinnerPicksResponse,
  ShoppingItem,
  Ingredient,
  TasteProfile,
  LocalPreferenceLearning,
} from "../contracts/types.ts";
import {
  generateDinnerPicksLocal,
  diffRecipeIngredients,
  ingredientNamesMatch,
  RECIPE_CATALOG,
  recipeMatchesAllergen,
  recipeMatchesDiet,
  isRecognizedAllergen,
} from "./recipes.ts";
import { STORAGE_PREFIX, getDefaultStorage } from "../storage/localStore.ts";
import {
  recordStorageRecovery,
  recordStorageWriteError,
} from "../monitors/runtimeGuard.ts";

export const branches = [
  "15-Min Sprint",
  "Pantry Rescue",
  "Sauce Weaver",
  "Global Nomad",
  "Duel Champion",
  "Basket Clearer",
] as const;
export const counters = ["Morning Linen", "Rainy Dusk", "Midnight Ramen"];
export const outfits = [
  "Classic",
  "Sprout cap",
  "Chef & apron",
  "Market headband",
];
export const props = [
  "Herb pot",
  "Copper kettle",
  "Spice jars",
  "Bamboo whisk",
  "Soy cruet",
];
export interface FlavorCard {
  name: string;
  color: string;
  tastes: string[];
  allergies: string[];
}
export interface Plating {
  glaze: number;
  garnish: number;
  mood: number;
}
export type FridgeExpiryBucket = "today" | "2days" | "week";

export interface FridgeItem {
  id: string;
  name: string;
  expiry: FridgeExpiryBucket;
  addedAt: string;
}

export const FRIDGE_EXPIRY_WEIGHT: Record<FridgeExpiryBucket, number> = {
  today: 8,
  "2days": 4.5,
  week: 2,
};

export const FRIDGE_EXPIRY_LABEL: Record<FridgeExpiryBucket, string> = {
  today: "Today",
  "2days": "2 days",
  week: "Week",
};

export interface Playbox {
  cards: FlavorCard[];
  players: number;
  pins: Record<string, DinnerPick>;
  fridgeItems: FridgeItem[];
  favorites: DinnerPick[];
  plating: Plating;
  theme: "light" | "dark" | "system";
  reduced: boolean;
  quiet: boolean;
  counter: number;
  outfit: number;
  expiry: Record<number, string>;
  stamps: string[];
  dishes: string[];
  cuisines: string[];
  rescuesCount?: number;
}
export const initial: Playbox = {
  cards: ["Chef", "Partner", "Little Explorer", "Spice Fiend"].map(
    (name, i) => ({
      name,
      color: ["#c44928", "#3a795c", "#8961ab", "#dd9929"][i],
      tastes: [],
      allergies: [],
    }),
  ),
  players: 2,
  pins: {},
  fridgeItems: [],
  favorites: [],
  plating: { glaze: 0, garnish: 0, mood: 0 },
  theme: "light",
  reduced: false,
  quiet: true,
  counter: 0,
  outfit: 0,
  expiry: {},
  stamps: [],
  dishes: [],
  cuisines: [],
  rescuesCount: 0,
};
function validPlating(p: Plating) {
  return (
    p &&
    [0, 1, 2, 3].includes(p.glaze) &&
    [0, 1, 2, 3].includes(p.garnish) &&
    [0, 1, 2].includes(p.mood)
  );
}
const key = STORAGE_PREFIX + "hearthline";
export function readPlaybox(storage = getDefaultStorage()): Playbox {
  try {
    const data = JSON.parse(storage.getItem(key) ?? "null");
    if (
      !Array.isArray(data?.stamps) ||
      !Array.isArray(data.dishes) ||
      !data.expiry
    )
      return initial;
    const saved: Playbox = { ...initial, ...data };
    // Older installs kept titles alone. Recover catalog dishes for planning.
    if (!Array.isArray(data.favorites)) {
      saved.favorites = [...RECIPE_CATALOG, ...variants]
        .filter((r) => saved.dishes.includes(r.title))
        .map((r) => ({
          id: r.id,
          title: r.title,
          ingredients: r.ingredients,
          steps: r.steps,
          cook_time_minutes: r.minutes,
          dietary_flags: r.dietary_flags,
          allergen_flags: r.allergens,
          ...diffRecipeIngredients(r, []),
        }));
    }
    if (!saved.pins || typeof saved.pins !== "object") {
      saved.pins = {};
    } else {
      const cleanPins: Record<string, DinnerPick> = {};
      for (const [day, pick] of Object.entries(saved.pins)) {
        if (
          days.includes(day) &&
          pick &&
          typeof pick === "object" &&
          typeof pick.id === "string" &&
          typeof pick.title === "string" &&
          Array.isArray(pick.ingredients) &&
          Array.isArray(pick.allergen_flags) &&
          Array.isArray(pick.dietary_flags)
        ) {
          cleanPins[day] = pick;
        } else {
          recordStorageRecovery();
        }
      }
      saved.pins = cleanPins;
    }
    if (
      saved.theme !== "light" &&
      saved.theme !== "dark" &&
      saved.theme !== "system"
    ) {
      saved.theme = initial.theme;
      recordStorageRecovery();
    }
    saved.reduced = Boolean(saved.reduced);
    if (
      typeof saved.counter !== "number" ||
      !Number.isInteger(saved.counter) ||
      saved.counter < 0 ||
      saved.counter >= counters.length
    ) {
      saved.counter = 0;
      recordStorageRecovery();
    }
    if (
      typeof saved.outfit !== "number" ||
      !Number.isInteger(saved.outfit) ||
      saved.outfit < 0 ||
      saved.outfit >= outfits.length
    ) {
      saved.outfit = 0;
      recordStorageRecovery();
    }
    saved.fridgeItems = Array.isArray(data.fridgeItems)
      ? data.fridgeItems
          .filter(
            (item: unknown): item is FridgeItem =>
              Boolean(item) &&
              typeof (item as FridgeItem).id === "string" &&
              typeof (item as FridgeItem).name === "string" &&
              (item as FridgeItem).name.trim().length > 0,
          )
          .map((item: FridgeItem) => ({
            id: item.id,
            name: item.name.trim(),
            expiry:
              item.expiry === "today" ||
              item.expiry === "2days" ||
              item.expiry === "week"
                ? item.expiry
                : "2days",
            addedAt:
              typeof item.addedAt === "string"
                ? item.addedAt
                : new Date().toISOString(),
          }))
      : [];
    if (!validPlating(saved.plating)) saved.plating = initial.plating;
    if (![2, 3, 4].includes(saved.players)) saved.players = 4;
    if (
      !Array.isArray(saved.cards) ||
      saved.cards.length !== 4 ||
      saved.cards.some(
        (c) =>
          !Array.isArray(c?.allergies) ||
          !Array.isArray(c.tastes) ||
          ![...c.allergies, ...c.tastes].every((a) => typeof a === "string"),
      )
    ) {
      // Require a fresh review before playing with incomplete local safety data.
      saved.cards = initial.cards.map((c) => ({
        ...c,
        allergies: ["review required"],
      }));
    }
    saved.quiet = saved.quiet !== false;
    saved.rescuesCount =
      typeof saved.rescuesCount === "number" &&
      Number.isInteger(saved.rescuesCount) &&
      saved.rescuesCount >= 0
        ? saved.rescuesCount
        : 0;
    return saved;
  } catch {
    recordStorageRecovery();
    return initial;
  }
}
export function savePlaybox(data: Playbox, storage = getDefaultStorage()) {
  try {
    storage.setItem(key, JSON.stringify(data));
  } catch {
    recordStorageWriteError();
    /* Keep playing in memory if storage is unavailable. */
  }
}
export type Update = (change: Partial<Playbox>) => void;
export function daysTo(date?: string) {
  if (!date) return Infinity;
  const now = new Date();
  return (
    (Date.parse(date) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
    86400000
  );
}
export function rescue(date?: string) {
  const d = daysTo(date);
  return d >= 0 && d <= 3;
}

export function permits(pick: DinnerPick, profile: TasteProfile | null) {
  if (
    !profile ||
    !Array.isArray(profile.allergies) ||
    profile.allergies.some((a) => typeof a !== "string" || !a.trim()) ||
    !pick ||
    ![
      pick.ingredients,
      pick.matched_ingredients,
      pick.dietary_flags,
      pick.allergen_flags,
    ].every(
      (rows) => Array.isArray(rows) && rows.every((r) => typeof r === "string"),
    ) ||
    !Array.isArray(pick.missing_items) ||
    !pick.missing_items.every((row) => typeof row?.title === "string")
  )
    return false;
  const recipe = {
    ...pick,
    ingredients: [
      ...pick.ingredients,
      ...pick.matched_ingredients,
      ...pick.missing_items.map((i) => i.title),
    ],
    minutes: pick.cook_time_minutes,
    cuisine: "",
    allergens: pick.allergen_flags,
  };
  return (
    recipeMatchesDiet(recipe, profile.diet) &&
    profile.allergies.every(
      (a) => isRecognizedAllergen(a) && !recipeMatchesAllergen(recipe, a),
    )
  );
}

// Curated postcards use the same ranking and exclusion rules as Tonight.
const swaps: Record<string, [string, string, string]> = {
  salad: ["lemon", "lime", "Lime & tomato chickpea salad"],
  rice: ["black beans", "white beans", "White bean rice bowl"],
  potato: ["black beans", "chickpeas", "Chickpea stuffed potato"],
  "garlic-beans": ["white beans", "chickpeas", "Garlic lemon chickpea skillet"],
  "corn-tacos": ["black beans", "white beans", "Crispy white bean corn tacos"],
  slaw: ["lemon", "lime", "Apple carrot slaw with lime"],
  tofu: ["lime", "lemon", "Lemon tofu skillet"],
  "chicken-fajita": ["lime", "lemon", "Sheet-pan lemon chicken & peppers"],
};
const variants = RECIPE_CATALOG.flatMap((recipe) => {
  const pair = swaps[recipe.id];
  if (!pair) return [];
  const [from, to, title] = pair;
  return [
    {
      ...recipe,
      title,
      steps: recipe.steps.map((step) => step.replaceAll(from, to)),
      ingredients: recipe.ingredients.map((i) => (i === from ? to : i)),
      defaultUnits: {
        ...recipe.defaultUnits,
        [to]: recipe.defaultUnits?.[from] ?? { qty: 1, unit: "item" },
      },
    },
  ];
});
export function kitchen(
  pantry: Ingredient[],
  profile: TasteProfile | null,
  learning: LocalPreferenceLearning,
  minutes: number | null,
  expiry: Playbox["expiry"],
  squad?: FlavorCard[],
) {
  const table = squad ? tableProfile(profile, squad) : profile;
  const excluded = [...learning.dismissedPickIds, ...learning.swappedPickIds];
  const batch = (ids: string[], time = 120, tastes = profile) =>
    generateDinnerPicksLocal(
      pantry,
      tastes ?? undefined,
      { cook_time_minutes: time, exclude_pick_ids: ids },
      learning,
    ).picks;
  const first = batch(excluded, minutes ?? 120, table);
  const next = batch(
    [...excluded, ...first.slice(0, 2).map((p) => p.id)],
    minutes ?? 120,
    table,
  );
  const deck = [
    ...first,
    ...next.filter((p) => !first.some((f) => f.id === p.id)),
  ].filter((p) => permits(p, table));
  const eligible = batch(excluded);
  const gallery = eligible.length
    ? generateDinnerPicksLocal(
        pantry,
        profile ?? undefined,
        { cook_time_minutes: 120, exclude_pick_ids: excluded },
        learning,
        variants,
      ).picks.filter((p) => permits(p, profile))
    : [];

  // Restrict free-form pantry entries to ingredients from eligible recipes.
  const allowed = new Set<string>();
  if (eligible.length && profile?.allergies) {
    for (const r of RECIPE_CATALOG) {
      if (
        recipeMatchesDiet(r, profile.diet) &&
        !profile.allergies.some((a) => recipeMatchesAllergen(r, a))
      )
        r.ingredients.forEach((i) => allowed.add(i));
    }
  }
  const basket = pantry
    .filter(
      (p) =>
        (p.quantity ?? 0) > 0 &&
        daysTo(expiry[p.id]) >= 0 &&
        Array.from(allowed).some((i) => ingredientNamesMatch(i, p.ingredient)),
    )
    .sort(
      (a, b) =>
        daysTo(expiry[a.id]) - daysTo(expiry[b.id]) ||
        (a.quantity ?? 0) - (b.quantity ?? 0),
    )
    .filter(
      (p, i, rows) =>
        rows.findIndex((r) =>
          ingredientNamesMatch(p.ingredient, r.ingredient),
        ) === i,
    )
    .slice(0, 3);
  return { deck, gallery, basket };
}

export function match(first: string[], id: string, yes: boolean) {
  return yes && first.includes(id);
}
export function award(
  box: Playbox,
  pick: DinnerPick | null,
  saved: boolean,
  duel = false,
): Playbox {
  const stamps = new Set(box.stamps);
  const cuisines = new Set(box.cuisines);
  if (saved) stamps.add(branches[1]);
  if (!pick) stamps.add(branches[5]);
  else {
    if (pick.cook_time_minutes <= 15) stamps.add(branches[0]);
    if (pick.steps.some((s) => /\bsauce\b|saucy|coconut milk/i.test(s)))
      stamps.add(branches[2]);
    if (duel) stamps.add(branches[4]);
    const cuisine = RECIPE_CATALOG.find((r) => r.id === pick.id)?.cuisine;
    if (cuisine) cuisines.add(cuisine);
    if (cuisines.size >= 2) stamps.add(branches[3]);
  }
  const dishTitle = pick?.title ?? "Mystery Basket";
  const isNewDish = !box.dishes.includes(dishTitle);
  return {
    ...box,
    cuisines: [...cuisines],
    stamps: [...stamps],
    rescuesCount:
      (box.rescuesCount ?? 0) +
      (saved && (isNewDish || !box.stamps.includes(branches[1])) ? 1 : 0),
    favorites: pick
      ? [pick, ...box.favorites.filter((p) => p.title !== pick.title)]
      : box.favorites,
    dishes: [...new Set([...box.dishes, dishTitle])],
  };
}
export function usedRows(
  pantry: Ingredient[],
  matched: string[],
  expiry: Playbox["expiry"],
) {
  return [...pantry]
    .sort((a, b) => daysTo(expiry[a.id]) - daysTo(expiry[b.id]))
    .filter(
      (p) =>
        daysTo(expiry[p.id]) >= 0 &&
        (p.quantity ?? 0) > 0 &&
        matched.some((m) => ingredientNamesMatch(m, p.ingredient)),
    )
    .filter(
      (p, i, rows) =>
        rows.findIndex((r) =>
          ingredientNamesMatch(r.ingredient, p.ingredient),
        ) === i,
    );
}

export function tableProfile(
  profile: TasteProfile | null,
  cards: FlavorCard[],
): TasteProfile | null {
  if (
    !profile ||
    !Array.isArray(profile.allergies) ||
    profile.allergies.some((a) => typeof a !== "string" || !a.trim()) ||
    cards.length < 2 ||
    cards.length > 4 ||
    cards.some(
      (c) =>
        !Array.isArray(c?.allergies) ||
        !c.allergies.every((a) => typeof a === "string" && a.trim()) ||
        !Array.isArray(c.tastes),
    )
  )
    return null;
  return {
    ...profile,
    allergies: [
      ...new Set([...profile.allergies, ...cards.flatMap((c) => c.allergies)]),
    ],
    cuisines: [
      ...new Set([
        ...(profile.cuisines ?? []),
        ...cards.flatMap((c) => c.tastes),
      ]),
    ],
  };
}

export const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// Rebuild requirements even for ingredients that were on hand when pinned.
export function requirements(pick: DinnerPick): ShoppingItem[] {
  const recipe = [...RECIPE_CATALOG, ...variants].find(
    (r) => r.id === pick.id && r.title === pick.title,
  );
  const rows = pick.ingredients.map(
    (title) =>
      pick.missing_items.find((m) => ingredientNamesMatch(title, m.title)) ??
      diffRecipeIngredients(
        { ingredients: [title], defaultUnits: recipe?.defaultUnits },
        [],
      ).missing_items[0],
  );
  for (const item of pick.missing_items)
    if (!rows.some((r) => ingredientNamesMatch(r.title, item.title)))
      rows.push(item);
  return rows;
}

export function weekNeeds(
  pins: Playbox["pins"],
  pantry: Ingredient[],
  profile: TasteProfile | null,
  expiry: Playbox["expiry"] = {},
) {
  const totals: ShoppingItem[] = [];
  for (const day of days) {
    const pick = pins[day];
    if (!pick || !permits(pick, profile)) continue;
    for (const item of requirements(pick)) {
      const row = totals.find((r) => ingredientNamesMatch(item.title, r.title));
      if (row) row.qty += item.qty;
      else totals.push({ ...item, checked: false });
    }
  }
  for (const row of pantry) {
    if (daysTo(expiry[row.id]) < 0) continue;
    const match = totals.find((i) =>
      ingredientNamesMatch(i.title, row.ingredient),
    );
    if (match) match.qty -= Math.max(0, row.quantity ?? 0);
  }
  return totals.filter((i) => i.qty > 0);
}

// Top up outstanding requests. Running sync twice leaves the same cart.
export function syncWeek(existing: ShoppingItem[], needs: ShoppingItem[]) {
  const list: ShoppingItem[] = [];
  for (const item of existing) {
    const prior = list.find((i) => ingredientNamesMatch(i.title, item.title));
    if (!prior) list.push({ ...item });
    else if (prior.checked === item.checked) prior.qty += item.qty;
    else if (!item.checked) Object.assign(prior, item);
  }
  for (const item of needs) {
    const prior = list.find((i) => ingredientNamesMatch(i.title, item.title));
    if (!prior) list.push({ ...item });
    else if (prior.checked || prior.qty < item.qty) Object.assign(prior, item);
  }
  return list;
}

export function fridgeBoosts(
  items: FridgeItem[],
): Array<{ name: string; weight: number }> {
  return items
    .filter((item) => item.name.trim().length > 0)
    .map((item) => ({
      name: item.name.trim(),
      weight: FRIDGE_EXPIRY_WEIGHT[item.expiry] ?? FRIDGE_EXPIRY_WEIGHT["2days"],
    }));
}

const EXPIRY_ORDER: Record<FridgeExpiryBucket, number> = {
  today: 0,
  "2days": 1,
  week: 2,
};

export function matchFridgeItemsForPick(
  pick: DinnerPick,
  fridgeItems: FridgeItem[],
): FridgeItem[] {
  return fridgeItems
    .filter((item) =>
      pick.ingredients.some((ing) => ingredientNamesMatch(ing, item.name)),
    )
    .sort((a, b) => EXPIRY_ORDER[a.expiry] - EXPIRY_ORDER[b.expiry]);
}

export function rankPicksWithFridge(
  response: GenerateDinnerPicksResponse,
  fridgeItems: FridgeItem[],
  profile: TasteProfile | null,
): GenerateDinnerPicksResponse {
  if (
    response.status !== "ok" ||
    !response.picks.every((pick) => permits(pick, profile))
  ) {
    return { status: "insufficient_matches", picks: [] };
  }
  if (!fridgeItems.length) return response;
  const ranked = response.picks
    .map((pick, index) => ({
      pick,
      index,
      boost: matchFridgeItemsForPick(pick, fridgeItems).reduce(
        (sum, item) => sum + FRIDGE_EXPIRY_WEIGHT[item.expiry],
        0,
      ),
    }))
    .sort((a, b) => b.boost - a.boost || a.index - b.index)
    .map((entry) => entry.pick);
  return {
    status: "ok",
    picks: [ranked[0], ranked[1], ranked[2]] as DinnerPicks,
  };
}
