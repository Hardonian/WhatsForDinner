import type {
  DinnerPick,
  Ingredient,
  TasteProfile,
  LocalPreferenceLearning,
} from "../contracts/types.ts";
import {
  generateDinnerPicksLocal,
  ingredientNamesMatch,
  RECIPE_CATALOG,
  recipeMatchesAllergen,
  recipeMatchesDiet,
  isRecognizedAllergen,
} from "./recipes.ts";
import { STORAGE_PREFIX, getDefaultStorage } from "../storage/localStore.ts";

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
export interface Playbox {
  theme: "light" | "dark" | "system";
  reduced: boolean;
  quiet: boolean;
  counter: number;
  outfit: number;
  expiry: Record<number, string>;
  stamps: string[];
  dishes: string[];
  cuisines: string[];
}
export const initial: Playbox = {
  theme: "light",
  reduced: false,
  quiet: true,
  counter: 0,
  outfit: 0,
  expiry: {},
  stamps: [],
  dishes: [],
  cuisines: [],
};
const key = STORAGE_PREFIX + "hearthline";
export function readPlaybox(storage = getDefaultStorage()): Playbox {
  try {
    const data = JSON.parse(storage.getItem(key) ?? "null");
    return Array.isArray(data?.stamps) &&
      Array.isArray(data.dishes) &&
      data.expiry
      ? { ...initial, ...data }
      : initial;
  } catch {
    return initial;
  }
}
export function savePlaybox(data: Playbox, storage = getDefaultStorage()) {
  try {
    storage.setItem(key, JSON.stringify(data));
  } catch {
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
  if (!profile || !Array.isArray(profile.allergies)) return false;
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
) {
  const excluded = [...learning.dismissedPickIds, ...learning.swappedPickIds];
  const batch = (ids: string[], time = 120) =>
    generateDinnerPicksLocal(
      pantry,
      profile ?? undefined,
      { cook_time_minutes: time, exclude_pick_ids: ids },
      learning,
    ).picks;
  const first = batch(excluded, minutes ?? 120);
  const next = batch(
    [...excluded, ...first.slice(0, 2).map((p) => p.id)],
    minutes ?? 120,
  );
  const deck = [
    ...first,
    ...next.filter((p) => !first.some((f) => f.id === p.id)),
  ];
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
  return {
    ...box,
    cuisines: [...cuisines],
    stamps: [...stamps],
    dishes: [...new Set([...box.dishes, pick?.title ?? "Mystery Basket"])],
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
