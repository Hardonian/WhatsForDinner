import type {
  DinnerPick,
  GenerateDinnerPicksRequest,
  GenerateDinnerPicksResponse,
  Ingredient,
  TasteProfile,
} from "../../../docs/mobile_mvp/types.ts";

interface Recipe {
  id: string;
  title: string;
  ingredients: string[];
  steps: string[];
  minutes: number;
  cuisine: string;
  allergens?: string[];
}

// All recipes are plant based. Unknown restrictions require manual review.
const recipes: Recipe[] = [
  {
    id: "tofu",
    title: "Lime tofu skillet",
    ingredients: ["tofu", "lime", "olive oil"],
    allergens: ["soy"],
    cuisine: "asian",
    minutes: 15,
    steps: [
      "Drain and cube firm tofu.",
      "Pan-fry in olive oil until hot and golden. Finish with lime juice.",
    ],
  },
  {
    id: "rice",
    title: "Black bean rice bowl",
    ingredients: ["rice", "black beans", "lime"],
    steps: [
      "Cook rice until tender.",
      "Drain and heat canned beans. Serve over rice with lime.",
    ],
    minutes: 25,
    cuisine: "mexican",
  },
  {
    id: "salad",
    title: "Tomato chickpea salad",
    ingredients: ["tomato", "chickpeas", "lemon"],
    steps: [
      "Rinse canned chickpeas.",
      "Dice washed tomatoes and toss with chickpeas and lemon juice.",
    ],
    minutes: 10,
    cuisine: "mediterranean",
  },
  {
    id: "soup",
    title: "Carrot lentil soup",
    ingredients: ["carrot", "red lentils", "onion"],
    steps: [
      "Peel and chop vegetables.",
      "Cover with water and simmer with rinsed lentils until tender.",
    ],
    minutes: 30,
    cuisine: "indian",
  },
  {
    id: "potato",
    title: "Bean topped potato",
    ingredients: ["potato", "black beans", "tomato"],
    steps: [
      "Scrub, pierce and microwave potato until tender.",
      "Heat canned beans and top the split potato with beans and diced tomato.",
    ],
    minutes: 15,
    cuisine: "american",
  },
  {
    id: "hash",
    title: "Skillet potato hash",
    ingredients: ["potato", "onion", "olive oil"],
    steps: [
      "Dice potato and onion.",
      "Cook in oil over medium heat until tender and browned.",
    ],
    minutes: 25,
    cuisine: "american",
  },
  {
    id: "slaw",
    title: "Apple carrot slaw",
    ingredients: ["apple", "carrot", "lemon"],
    steps: ["Wash and grate apple and carrot.", "Toss with lemon juice."],
    minutes: 10,
    cuisine: "american",
  },
];
const normalize = (s: string) => s.trim().toLowerCase();
const recognized = new Set([
  "milk",
  "dairy",
  "egg",
  "eggs",
  "fish",
  "shellfish",
  "peanut",
  "peanuts",
  "tree nuts",
  "nuts",
  "wheat",
  "gluten",
  "soy",
  "sesame",
]);
export function dinner(
  pantry: Ingredient[],
  profile: TasteProfile | undefined,
  request: GenerateDinnerPicksRequest,
): GenerateDinnerPicksResponse {
  const empty: GenerateDinnerPicksResponse = {
    status: "insufficient_matches",
    picks: [],
  };
  if (
    !profile || !profile.allergies ||
    !["none", "vegan", "vegetarian", "gluten-free"].includes(
      normalize(profile.diet ?? "none"),
    )
  ) {
    return empty;
  }
  const allergies = profile.allergies.map(normalize);
  if (
    allergies.some((a) =>
      !recognized.has(a) && !recipes.some((r) => r.ingredients.includes(a))
    )
  ) return empty;
  const have = new Set(
    pantry.filter((i) => (i.quantity ?? 0) > 0).map((i) =>
      normalize(i.ingredient)
    ),
  );
  const likes = profile.cuisines?.map(normalize) ?? [];
  const candidates = recipes.filter((r) =>
    r.minutes <=
      (request.cook_time_minutes ?? profile.cook_time_minutes ?? 30) &&
    !request.exclude_pick_ids?.includes(r.id) &&
    !r.ingredients.some((i) => allergies.includes(i)) &&
    !r.allergens?.some((a) => allergies.includes(a))
  );
  const score = (r: Recipe) =>
    r.ingredients.filter((i) => have.has(i)).length * 2 +
    Number(likes.includes(r.cuisine));
  const picks = candidates.sort((a, b) => score(b) - score(a)).slice(0, 3).map((
    r,
  ): DinnerPick => ({
    id: r.id,
    title: r.title,
    steps: r.steps,
    ingredients: r.ingredients,
    cook_time_minutes: r.minutes,
    matched_ingredients: r.ingredients.filter((i) => have.has(i)),
    missing_items: r.ingredients.filter((i) => !have.has(i)).map((title) => ({
      title,
      qty: 1,
      unit: "item",
      checked: false,
    })),
    dietary_flags: ["vegan", "vegetarian"],
    allergen_flags: r.allergens ?? [],
  }));
  return picks.length === 3
    ? { status: "ok", picks: [picks[0], picks[1], picks[2]] }
    : { status: "insufficient_matches", picks: [] };
}
export function exportList(items: DinnerPick["missing_items"]): string {
  return items.map((i) =>
    `${i.checked ? "[x]" : "[ ]"} ${i.title} — ${i.qty} ${i.unit}`
  ).join("\n");
}
