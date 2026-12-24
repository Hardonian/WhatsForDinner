import { recordAllergenGate } from "../monitors/runtimeGuard.ts";
import type {
  AllergenFlag,
  DinnerPick,
  GenerateDinnerPicksRequest,
  GenerateDinnerPicksResponse,
  Ingredient,
  LocalPreferenceLearning,
  PantryCategory,
  ShoppingItem,
  TasteProfile,
} from "../contracts/types.ts";

export interface CatalogRecipe {
  id: string;
  title: string;
  ingredients: string[];
  steps: string[];
  minutes: number;
  cuisine: string;
  dietary_flags: string[];
  allergens: string[];
  defaultUnits?: Record<string, { qty: number; unit: string }>;
}

/**
 * Curated catalog preserving the 7 canonical recipes from supabase/functions/_shared/picks.ts
 * plus additional varied weeknight dishes with accurate dietary and allergen metadata.
 */
export const RECIPE_CATALOG: CatalogRecipe[] = [
  {
    id: "tofu",
    title: "Lime tofu skillet",
    ingredients: ["tofu", "lime", "olive oil"],
    allergens: ["soy"],
    cuisine: "asian",
    minutes: 15,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Drain, press briefly, and cube firm tofu into bite-size pieces.",
      "Warm olive oil in a skillet over medium-high heat and sear tofu until golden on all sides.",
      "Remove from heat, squeeze fresh lime juice over the skillet, and serve hot.",
    ],
    defaultUnits: {
      tofu: { qty: 1, unit: "block" },
      lime: { qty: 1, unit: "whole" },
      "olive oil": { qty: 1, unit: "tbsp" },
    },
  },
  {
    id: "rice",
    title: "Black bean rice bowl",
    ingredients: ["rice", "black beans", "lime"],
    allergens: [],
    cuisine: "mexican",
    minutes: 25,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Rinse rice and simmer until tender and fluffy.",
      "Drain and rinse black beans, then warm them gently in a small saucepan.",
      "Fluff rice into bowls, top with warm black beans, and finish with fresh lime juice.",
    ],
    defaultUnits: {
      rice: { qty: 1, unit: "cup" },
      "black beans": { qty: 1, unit: "can" },
      lime: { qty: 1, unit: "whole" },
    },
  },
  {
    id: "salad",
    title: "Tomato chickpea salad",
    ingredients: ["tomato", "chickpeas", "lemon", "olive oil"],
    allergens: [],
    cuisine: "mediterranean",
    minutes: 10,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Drain and rinse canned chickpeas thoroughly.",
      "Wash and dice fresh tomatoes into even chunks.",
      "Toss tomatoes and chickpeas with olive oil, lemon juice, and a pinch of salt.",
    ],
    defaultUnits: {
      tomato: { qty: 2, unit: "whole" },
      chickpeas: { qty: 1, unit: "can" },
      lemon: { qty: 1, unit: "whole" },
      "olive oil": { qty: 1, unit: "tbsp" },
    },
  },
  {
    id: "soup",
    title: "Carrot lentil soup",
    ingredients: ["carrot", "red lentils", "onion", "garlic"],
    allergens: [],
    cuisine: "indian",
    minutes: 30,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Peel and chop carrots, dice onion, and mince garlic.",
      "Sauté onion and garlic in a pot until fragrant, then stir in carrots and rinsed red lentils.",
      "Cover with water or broth and simmer 20 minutes until lentils are creamy and tender.",
    ],
    defaultUnits: {
      carrot: { qty: 3, unit: "whole" },
      "red lentils": { qty: 1, unit: "cup" },
      onion: { qty: 1, unit: "whole" },
      garlic: { qty: 2, unit: "cloves" },
    },
  },
  {
    id: "potato",
    title: "Bean topped potato",
    ingredients: ["potato", "black beans", "tomato"],
    allergens: [],
    cuisine: "american",
    minutes: 15,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Scrub and pierce the potato all over, then microwave 8–10 minutes until fork-tender.",
      "Warm drained black beans in a small bowl or pan while dicing fresh tomato.",
      "Split the hot potato open and load with warm black beans and diced tomato.",
    ],
    defaultUnits: {
      potato: { qty: 2, unit: "whole" },
      "black beans": { qty: 1, unit: "can" },
      tomato: { qty: 1, unit: "whole" },
    },
  },
  {
    id: "hash",
    title: "Skillet potato hash",
    ingredients: ["potato", "onion", "olive oil", "garlic"],
    allergens: [],
    cuisine: "american",
    minutes: 25,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Dice potatoes into small 1/2-inch cubes and thinly slice onion.",
      "Cook potatoes and onion in olive oil over medium heat, stirring occasionally until crisp and golden.",
      "Add minced garlic in the final 2 minutes until fragrant, season, and serve.",
    ],
    defaultUnits: {
      potato: { qty: 2, unit: "whole" },
      onion: { qty: 1, unit: "whole" },
      "olive oil": { qty: 2, unit: "tbsp" },
      garlic: { qty: 2, unit: "cloves" },
    },
  },
  {
    id: "slaw",
    title: "Apple carrot slaw",
    ingredients: ["apple", "carrot", "lemon"],
    allergens: [],
    cuisine: "american",
    minutes: 10,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Wash and coarsely grate crisp apple and peeled carrots.",
      "Toss immediately with fresh lemon juice so the apple stays bright and crisp.",
      "Rest 3 minutes for flavors to meld, then plate.",
    ],
    defaultUnits: {
      apple: { qty: 2, unit: "whole" },
      carrot: { qty: 2, unit: "whole" },
      lemon: { qty: 1, unit: "whole" },
    },
  },
  {
    id: "garlic-beans",
    title: "Garlic lemon white bean skillet",
    ingredients: ["white beans", "garlic", "spinach", "lemon", "olive oil"],
    allergens: [],
    cuisine: "mediterranean",
    minutes: 15,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Warm olive oil in a wide skillet and gently sizzle sliced garlic for 1 minute.",
      "Add drained white beans with a splash of water and simmer 5 minutes until glossy.",
      "Fold in fresh spinach until wilted and brighten with lemon zest and juice.",
    ],
    defaultUnits: {
      "white beans": { qty: 1, unit: "can" },
      garlic: { qty: 3, unit: "cloves" },
      spinach: { qty: 2, unit: "cups" },
      lemon: { qty: 1, unit: "whole" },
      "olive oil": { qty: 2, unit: "tbsp" },
    },
  },
  {
    id: "corn-tacos",
    title: "Crispy black bean corn tacos",
    ingredients: ["corn tortillas", "black beans", "avocado", "lime", "tomato"],
    allergens: [],
    cuisine: "mexican",
    minutes: 15,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Warm corn tortillas in a dry skillet until pliable and lightly blistered.",
      "Mash half of the warmed black beans lightly for texture; slice avocado and dice tomato.",
      "Fill tortillas with beans, tomato, and avocado, then squeeze lime on top.",
    ],
    defaultUnits: {
      "corn tortillas": { qty: 6, unit: "pack" },
      "black beans": { qty: 1, unit: "can" },
      avocado: { qty: 1, unit: "whole" },
      lime: { qty: 1, unit: "whole" },
      tomato: { qty: 1, unit: "whole" },
    },
  },
  {
    id: "tomato-pasta",
    title: "15-minute garlic basil pasta",
    ingredients: ["pasta", "tomato", "garlic", "olive oil", "parmesan"],
    allergens: ["wheat", "gluten", "dairy", "milk"],
    cuisine: "italian",
    minutes: 15,
    dietary_flags: ["vegetarian"],
    steps: [
      "Boil pasta in generously salted water until al dente; reserve 1/4 cup pasta water.",
      "Sauté sliced garlic and diced tomatoes in olive oil until saucy.",
      "Toss hot pasta with the tomato pan sauce, a splash of pasta water, and grated parmesan.",
    ],
    defaultUnits: {
      pasta: { qty: 1, unit: "box" },
      tomato: { qty: 2, unit: "whole" },
      garlic: { qty: 3, unit: "cloves" },
      "olive oil": { qty: 2, unit: "tbsp" },
      parmesan: { qty: 1, unit: "wedge" },
    },
  },
  {
    id: "peanut-noodles",
    title: "Sesame peanut stir-fry noodles",
    ingredients: ["noodles", "peanut butter", "soy sauce", "sesame oil", "carrot"],
    allergens: ["peanuts", "wheat", "gluten", "soy", "sesame"],
    cuisine: "asian",
    minutes: 15,
    dietary_flags: ["vegan", "vegetarian"],
    steps: [
      "Cook noodles according to package directions and drain, saving a splash of cooking water.",
      "Whisk peanut butter, soy sauce, sesame oil, and warm water into a silky sauce.",
      "Toss hot noodles with julienned carrot and peanut sauce until coated.",
    ],
    defaultUnits: {
      noodles: { qty: 1, unit: "pack" },
      "peanut butter": { qty: 1, unit: "jar" },
      "soy sauce": { qty: 1, unit: "bottle" },
      "sesame oil": { qty: 1, unit: "bottle" },
      carrot: { qty: 2, unit: "whole" },
    },
  },
  {
    id: "shakshuka",
    title: "Spiced skillet eggs & tomato",
    ingredients: ["eggs", "tomato", "onion", "garlic", "olive oil"],
    allergens: ["eggs"],
    cuisine: "mediterranean",
    minutes: 20,
    dietary_flags: ["vegetarian", "gluten-free"],
    steps: [
      "Sauté diced onion and garlic in olive oil until softened, then add diced tomatoes and simmer 6 minutes.",
      "Make small wells in the tomato sauce and crack eggs gently into each well.",
      "Cover and cook 5–7 minutes until egg whites are fully set to a safe temperature.",
    ],
    defaultUnits: {
      eggs: { qty: 4, unit: "count" },
      tomato: { qty: 3, unit: "whole" },
      onion: { qty: 1, unit: "whole" },
      garlic: { qty: 2, unit: "cloves" },
      "olive oil": { qty: 1, unit: "tbsp" },
    },
  },
  {
    id: "salmon-bowl",
    title: "Lemon herb salmon rice bowl",
    ingredients: ["salmon", "rice", "spinach", "lemon", "olive oil"],
    allergens: ["fish"],
    cuisine: "american",
    minutes: 20,
    dietary_flags: ["gluten-free"],
    steps: [
      "Cook rice until tender and wilt spinach briefly in the warm pot.",
      "Pat salmon dry, brush with olive oil, and pan-sear 4 minutes per side until internal temp reaches 145°F (63°C).",
      "Serve salmon over rice and spinach with fresh lemon.",
    ],
    defaultUnits: {
      salmon: { qty: 2, unit: "fillets" },
      rice: { qty: 1, unit: "cup" },
      spinach: { qty: 2, unit: "cups" },
      lemon: { qty: 1, unit: "whole" },
      "olive oil": { qty: 1, unit: "tbsp" },
    },
  },
  {
    id: "chicken-fajita",
    title: "Sheet-pan lime chicken & peppers",
    ingredients: ["chicken breast", "bell pepper", "onion", "lime", "olive oil"],
    allergens: [],
    cuisine: "mexican",
    minutes: 25,
    dietary_flags: ["gluten-free"],
    steps: [
      "Slice chicken breast, bell pepper, and onion into even strips and toss with olive oil.",
      "Roast at 425°F (220°C) or sear in a hot skillet until chicken reaches an internal temperature of 165°F (74°C).",
      "Finish with a generous squeeze of lime juice and serve.",
    ],
    defaultUnits: {
      "chicken breast": { qty: 1, unit: "lb" },
      "bell pepper": { qty: 2, unit: "whole" },
      onion: { qty: 1, unit: "whole" },
      lime: { qty: 1, unit: "whole" },
      "olive oil": { qty: 1, unit: "tbsp" },
    },
  },
  {
    id: "chickpea-curry",
    title: "Coconut tomato chickpea curry",
    ingredients: ["chickpeas", "coconut milk", "tomato", "onion", "garlic", "rice"],
    allergens: [],
    cuisine: "indian",
    minutes: 30,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Start rice simmering in a separate pot.",
      "Sauté diced onion and garlic until soft, add diced tomato, rinsed chickpeas, and coconut milk.",
      "Simmer 12–15 minutes until rich and thickened, then ladle over warm rice.",
    ],
    defaultUnits: {
      chickpeas: { qty: 1, unit: "can" },
      "coconut milk": { qty: 1, unit: "can" },
      tomato: { qty: 2, unit: "whole" },
      onion: { qty: 1, unit: "whole" },
      garlic: { qty: 2, unit: "cloves" },
      rice: { qty: 1, unit: "cup" },
    },
  },
  {
    id: "pesto-zucchini",
    title: "Walnut basil tomato risotto",
    ingredients: ["rice", "walnuts", "tomato", "garlic", "olive oil"],
    allergens: ["tree nuts"],
    cuisine: "italian",
    minutes: 35,
    dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    steps: [
      "Toast rice with minced garlic in olive oil for 2 minutes.",
      "Gradually ladle warm water or broth into rice, stirring until creamy and al dente.",
      "Fold in diced tomatoes and toasted chopped walnuts before serving.",
    ],
    defaultUnits: {
      rice: { qty: 1, unit: "cup" },
      walnuts: { qty: 1, unit: "bag" },
      tomato: { qty: 2, unit: "whole" },
      garlic: { qty: 2, unit: "cloves" },
      "olive oil": { qty: 2, unit: "tbsp" },
    },
  },
];

export const SUPPORTED_DIETS = ["none", "vegan", "vegetarian", "gluten-free"] as const;

export const COMMON_CUISINES = [
  "mexican",
  "asian",
  "mediterranean",
  "italian",
  "indian",
  "american",
] as const;

export const COMMON_ALLERGENS = [
  "dairy",
  "eggs",
  "peanuts",
  "tree nuts",
  "soy",
  "wheat",
  "gluten",
  "sesame",
  "fish",
  "shellfish",
] as const;

const FORBIDDEN_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
  "tostring",
  "valueof",
  "hasownproperty",
]);

/** Canonical allergen family map so aliases (e.g., milk/dairy, peanut/peanuts, tree nut/tree nuts) are strictly excluded. */
const ALLERGEN_FAMILIES: Record<string, string[]> = {
  dairy: [
    "dairy",
    "milk",
    "cheese",
    "parmesan",
    "mozzarella",
    "cheddar",
    "butter",
    "cream",
    "yogurt",
    "feta",
    "whey",
    "casein",
    "ghee",
    "ricotta",
    "brie",
    "gouda",
    "sour cream",
    "buttermilk",
    "paneer",
    "pecorino",
    "lactose",
  ],
  milk: [
    "dairy",
    "milk",
    "cheese",
    "parmesan",
    "mozzarella",
    "cheddar",
    "butter",
    "cream",
    "yogurt",
    "feta",
    "whey",
    "casein",
    "ghee",
    "ricotta",
    "brie",
    "gouda",
    "sour cream",
    "buttermilk",
    "paneer",
    "pecorino",
    "lactose",
  ],
  egg: ["egg", "eggs", "mayonnaise", "aioli", "meringue"],
  eggs: ["egg", "eggs", "mayonnaise", "aioli", "meringue"],
  fish: [
    "fish",
    "salmon",
    "tuna",
    "cod",
    "anchovy",
    "anchovies",
    "fish sauce",
    "sardine",
    "trout",
    "halibut",
    "tilapia",
    "mackerel",
  ],
  shellfish: [
    "shellfish",
    "shrimp",
    "prawn",
    "prawns",
    "crab",
    "lobster",
    "clams",
    "clam",
    "mussels",
    "mussel",
    "scallop",
    "scallops",
    "oyster",
    "oysters",
    "oyster sauce",
    "squid",
    "calamari",
    "octopus",
    "crawfish",
    "crayfish",
    "crustacean",
  ],
  seafood: [
    "fish",
    "salmon",
    "tuna",
    "cod",
    "anchovy",
    "fish sauce",
    "shellfish",
    "shrimp",
    "prawn",
    "crab",
    "lobster",
    "clams",
    "mussels",
    "scallop",
    "oyster",
    "squid",
    "calamari",
  ],
  peanut: ["peanut", "peanuts", "peanut butter", "peanut sauce", "peanut oil"],
  peanuts: ["peanut", "peanuts", "peanut butter", "peanut sauce", "peanut oil"],
  "tree nuts": [
    "tree nuts",
    "tree nut",
    "nuts",
    "nut",
    "almond",
    "almonds",
    "walnut",
    "walnuts",
    "cashew",
    "cashews",
    "pecan",
    "pecans",
    "pine nuts",
    "pine nut",
    "pistachio",
    "pistachios",
    "hazelnut",
    "hazelnuts",
    "macadamia",
    "brazil nut",
    "chestnut",
    "pesto",
  ],
  "tree nut": [
    "tree nuts",
    "tree nut",
    "nuts",
    "nut",
    "almond",
    "almonds",
    "walnut",
    "walnuts",
    "cashew",
    "cashews",
    "pecan",
    "pecans",
    "pine nuts",
    "pine nut",
    "pistachio",
    "pistachios",
    "hazelnut",
    "hazelnuts",
    "macadamia",
    "brazil nut",
    "chestnut",
    "pesto",
  ],
  nuts: [
    "tree nuts",
    "tree nut",
    "nuts",
    "nut",
    "almond",
    "almonds",
    "walnut",
    "walnuts",
    "cashew",
    "cashews",
    "pecan",
    "pecans",
    "pine nuts",
    "pine nut",
    "pistachio",
    "pistachios",
    "hazelnut",
    "hazelnuts",
    "macadamia",
    "brazil nut",
    "chestnut",
    "pesto",
  ],
  nut: [
    "tree nuts",
    "tree nut",
    "nuts",
    "nut",
    "almond",
    "almonds",
    "walnut",
    "walnuts",
    "cashew",
    "cashews",
    "pecan",
    "pecans",
    "pine nuts",
    "pine nut",
    "pistachio",
    "pistachios",
    "hazelnut",
    "hazelnuts",
    "macadamia",
    "brazil nut",
    "chestnut",
    "pesto",
  ],
  wheat: [
    "wheat",
    "gluten",
    "pasta",
    "noodles",
    "bread",
    "flour",
    "couscous",
    "soy sauce",
    "barley",
    "rye",
    "spelt",
    "seitan",
    "breadcrumbs",
    "panko",
    "ramen",
    "udon",
    "orzo",
    "farro",
    "semolina",
    "bulgur",
  ],
  gluten: [
    "wheat",
    "gluten",
    "pasta",
    "noodles",
    "bread",
    "flour",
    "couscous",
    "soy sauce",
    "barley",
    "rye",
    "spelt",
    "seitan",
    "breadcrumbs",
    "panko",
    "ramen",
    "udon",
    "orzo",
    "farro",
    "semolina",
    "bulgur",
  ],
  soy: [
    "soy",
    "soya",
    "soybean",
    "soybeans",
    "tofu",
    "edamame",
    "soy sauce",
    "tamari",
    "shoyu",
    "teriyaki",
    "miso",
    "tempeh",
  ],
  sesame: [
    "sesame",
    "sesame oil",
    "tahini",
    "sesame seeds",
    "sesame seed",
    "halva",
    "gomashio",
    "hummus",
  ],
};

function resolveAllergenFamily(norm: string): string[] | null {
  if (!norm || FORBIDDEN_KEYS.has(norm)) return null;
  if (Object.hasOwn(ALLERGEN_FAMILIES, norm)) return ALLERGEN_FAMILIES[norm];
  const singular = singularize(norm);
  if (Object.hasOwn(ALLERGEN_FAMILIES, singular)) {
    return ALLERGEN_FAMILIES[singular];
  }
  const plural = `${norm}s`;
  if (Object.hasOwn(ALLERGEN_FAMILIES, plural)) {
    return ALLERGEN_FAMILIES[plural];
  }
  for (const [familyKey, terms] of Object.entries(ALLERGEN_FAMILIES)) {
    if (terms.some((term) => ingredientNamesMatch(term, norm))) {
      return ALLERGEN_FAMILIES[familyKey];
    }
  }
  return null;
}

export function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function singularize(token: string): string {
  if (token.endsWith("oes") && token.length > 4) return token.slice(0, -2);
  if (token.endsWith("ies") && token.length > 4) return token.slice(0, -3) + "y";
  if (token.endsWith("s") && !token.endsWith("ss") && token.length > 3) return token.slice(0, -1);
  return token;
}

export function ingredientNamesMatch(a: string, b: string): boolean {
  const na = normalizeToken(a);
  const nb = normalizeToken(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (singularize(na) === singularize(nb)) return true;
  return false;
}

export function isRecognizedAllergen(
  allergen: AllergenFlag,
  catalog: CatalogRecipe[] = RECIPE_CATALOG,
): boolean {
  const norm = normalizeToken(allergen);
  if (!norm) return true;
  if (FORBIDDEN_KEYS.has(norm)) return false;
  if (resolveAllergenFamily(norm)) return true;
  return catalog.some(
    (recipe) =>
      recipe.allergens.some((flag) => ingredientNamesMatch(flag, norm)) ||
      recipe.ingredients.some((item) => ingredientNamesMatch(item, norm)),
  );
}

/**
 * Returns true if the recipe triggers ANY user allergen flag — via explicit allergen_flags,
 * family aliases (milk <-> dairy, peanut <-> peanuts, tree nut <-> walnuts, etc.), or ingredient names.
 */
export function recipeMatchesAllergen(
  recipe: CatalogRecipe,
  allergen: AllergenFlag,
): boolean {
  const norm = normalizeToken(allergen);
  if (!norm) return false;
  if (FORBIDDEN_KEYS.has(norm)) return true;
  // Missing or malformed allergen/ingredient metadata can never be proven safe.
  if (!Array.isArray(recipe.allergens) || !Array.isArray(recipe.ingredients)) {
    return true;
  }
  const familyTerms = resolveAllergenFamily(norm) ?? [norm];

  for (const term of familyTerms) {
    if (recipe.allergens.some((flag) => ingredientNamesMatch(flag, term))) {
      return true;
    }
    if (
      recipe.ingredients.some(
        (ing) =>
          ingredientNamesMatch(ing, term) ||
          normalizeToken(ing).includes(term),
      )
    ) {
      return true;
    }
  }
  return false;
}

export function recipeMatchesDiet(
  recipe: CatalogRecipe,
  diet: string | null | undefined,
): boolean {
  const normDiet = normalizeToken(diet ?? "none");
  if (!normDiet || normDiet === "none") return true;
  return recipe.dietary_flags.map(normalizeToken).includes(normDiet);
}

export function diffRecipeIngredients(
  recipe: Pick<CatalogRecipe, "ingredients" | "defaultUnits">,
  pantry: Ingredient[],
  scaleFactor = 1,
): { matched_ingredients: string[]; missing_items: ShoppingItem[] } {
  const availablePantry = pantry
    .filter((item) => (item.quantity ?? 0) > 0)
    .map((item) => item.ingredient);

  const matched_ingredients: string[] = [];
  const missing_items: ShoppingItem[] = [];

  for (const ingredient of recipe.ingredients) {
    const inPantry = availablePantry.some((p) =>
      ingredientNamesMatch(p, ingredient),
    );
    if (inPantry) {
      matched_ingredients.push(ingredient);
    } else {
      const defaults = recipe.defaultUnits?.[ingredient] ?? {
        qty: 1,
        unit: "item",
      };
      missing_items.push({
        title: ingredient,
        qty: Math.max(1, Math.round(defaults.qty * scaleFactor)),
        unit: defaults.unit,
        checked: false,
      });
    }
  }

  return { matched_ingredients, missing_items };
}

export function scaleMissingItems(
  items: ShoppingItem[],
  servings: number,
  baseServings = 2,
): ShoppingItem[] {
  const factor = Math.max(0.5, servings / baseServings);
  return items.map((item) => ({
    ...item,
    qty: Math.max(1, Math.round(item.qty * factor)),
  }));
}

export function createEmptyPreferenceLearning(): LocalPreferenceLearning {
  return {
    cuisineWeights: {},
    dismissedPickIds: [],
    swappedPickIds: [],
    feedbackCount: 0,
  };
}

export function applyPickFeedback(
  current: LocalPreferenceLearning,
  pickId: string,
  action: "swap" | "not_tonight",
  catalog: CatalogRecipe[] = RECIPE_CATALOG,
): LocalPreferenceLearning {
  const recipe = catalog.find((r) => r.id === pickId);
  const nextWeights = { ...current.cuisineWeights };
  const nextDismissed = new Set(current.dismissedPickIds);
  const nextSwapped = new Set(current.swappedPickIds);

  if (action === "swap") {
    nextSwapped.add(pickId);
    if (recipe) {
      const prev = nextWeights[recipe.cuisine] ?? 0;
      nextWeights[recipe.cuisine] = Math.max(-3, Number((prev - 0.5).toFixed(2)));
    }
  } else {
    nextDismissed.add(pickId);
    if (recipe) {
      const prev = nextWeights[recipe.cuisine] ?? 0;
      nextWeights[recipe.cuisine] = Math.max(-5, Number((prev - 1.5).toFixed(2)));
    }
  }

  return {
    cuisineWeights: nextWeights,
    dismissedPickIds: Array.from(nextDismissed),
    swappedPickIds: Array.from(nextSwapped),
    feedbackCount: current.feedbackCount + 1,
  };
}

/**
 * Generates strictly 3 eligible DinnerPicks or returns insufficient_matches (fail-closed).
 * Allergen and dietary exclusions ALWAYS run first and can never be overridden by local weights.
 */
export function generateDinnerPicksLocal(
  pantry: Ingredient[],
  profile: TasteProfile | undefined,
  request: GenerateDinnerPicksRequest,
  localLearning?: LocalPreferenceLearning,
  catalog: CatalogRecipe[] = RECIPE_CATALOG,
): GenerateDinnerPicksResponse {
  const empty: GenerateDinnerPicksResponse = {
    status: "insufficient_matches",
    picks: [],
  };

  if (!profile || !Array.isArray(profile.allergies)) {
    recordAllergenGate(true);
    return empty;
  }

  const normDiet = normalizeToken(profile.diet ?? "none");
  if (!(SUPPORTED_DIETS as readonly string[]).includes(normDiet)) {
    recordAllergenGate(true);
    return empty;
  }

  const allergiesRaw: unknown[] = profile.allergies;
  const allergies = allergiesRaw
    .filter((a): a is string => typeof a === "string")
    .map(normalizeToken)
    .filter((a) => a.length > 0);

  // Present-but-blank or non-string entries mean the allergen metadata is
  // missing or corrupted. Never read that as "no allergies".
  if (
    allergiesRaw.some((a) => typeof a !== "string" || !normalizeToken(a))
  ) {
    recordAllergenGate(true);
    return empty;
  }

  // Fail closed on unrecognized allergen strings (parity with supabase/functions/_shared/picks.ts)
  if (allergies.some((flag) => !isRecognizedAllergen(flag, catalog))) {
    recordAllergenGate(true);
    return empty;
  }

  const maxMinutes = request.cook_time_minutes ?? profile.cook_time_minutes ?? 30;
  const excludedIds = new Set(request.exclude_pick_ids ?? []);
  const likedCuisines = new Set((profile.cuisines ?? []).map(normalizeToken));
  const localCuisineWeights = localLearning?.cuisineWeights ?? {};

  const eligible = catalog.filter((recipe) => {
    if (recipe.minutes > maxMinutes) return false;
    if (excludedIds.has(recipe.id)) return false;
    // Recipes with missing allergen metadata are never surfaced, with or
    // without active allergies: their flags cannot be shown or trusted.
    if (!Array.isArray(recipe.allergens)) {
      recordAllergenGate(true);
      return false;
    }
    if (!Array.isArray(recipe.ingredients)) {
      recordAllergenGate(true);
      return false;
    }
    if (!recipeMatchesDiet(recipe, normDiet)) return false;
    if (allergies.some((flag) => recipeMatchesAllergen(recipe, flag))) {
      recordAllergenGate(true);
      return false;
    }
    recordAllergenGate(false);
    return true;
  });

  if (eligible.length < 3) {
    return empty;
  }

  const expiringBoosts = localLearning?.expiringBoosts ?? [];

  const scored = eligible.map((recipe) => {
    const diff = diffRecipeIngredients(recipe, pantry);
    const coverageRatio =
      recipe.ingredients.length > 0
        ? diff.matched_ingredients.length / recipe.ingredients.length
        : 0;
    const cuisineLikeBonus = likedCuisines.has(recipe.cuisine) ? 1.5 : 0;
    const localWeight = localCuisineWeights[recipe.cuisine] ?? 0;
    const dismissedPenalty = localLearning?.dismissedPickIds.includes(recipe.id)
      ? -2
      : 0;
    const expiringBonus = expiringBoosts.reduce(
      (sum, item) =>
        recipe.ingredients.some((ing) => ingredientNamesMatch(ing, item.name))
          ? sum + item.weight
          : sum,
      0,
    );
    const score =
      diff.matched_ingredients.length * 2 +
      coverageRatio +
      cuisineLikeBonus +
      localWeight +
      dismissedPenalty +
      expiringBonus;

    return { recipe, diff, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.recipe.minutes - b.recipe.minutes;
  });

  const topThree = scored.slice(0, 3).map(
    ({ recipe, diff }): DinnerPick => ({
      id: recipe.id,
      title: recipe.title,
      ingredients: [...recipe.ingredients],
      steps: [...recipe.steps],
      cook_time_minutes: recipe.minutes,
      matched_ingredients: diff.matched_ingredients,
      missing_items: diff.missing_items,
      dietary_flags: [...recipe.dietary_flags],
      allergen_flags: [...recipe.allergens],
    }),
  );

  return {
    status: "ok",
    picks: [topThree[0], topThree[1], topThree[2]],
  };
}

export function formatShoppingListExport(items: ShoppingItem[]): string {
  return items
    .map(
      (item) =>
        `${item.checked ? "[x]" : "[ ]"} ${item.title} — ${item.qty} ${item.unit}`,
    )
    .join("\n");
}

export function inferPantryCategory(name: string): PantryCategory {
  const n = normalizeToken(name);
  if (
    /tomato|carrot|onion|garlic|lime|lemon|apple|spinach|avocado|pepper|broccoli|lettuce|potato|herb|basil|cilantro/.test(
      n,
    )
  ) {
    return "produce";
  }
  if (/tofu|chicken|salmon|egg|bean|chickpea|lentil|shrimp|beef|turkey/.test(n)) {
    return "protein";
  }
  if (/milk|cheese|parmesan|yogurt|butter|cream|coconut milk/.test(n)) {
    return "dairy_alt";
  }
  if (/oil|salt|pepper|sauce|spice|cumin|paprika|vinegar|sesame/.test(n)) {
    return "spices";
  }
  return "pantry";
}

export type ShoppingAisle =
  | "Produce"
  | "Proteins & Dairy"
  | "Pantry & Grains"
  | "Spices & Oils";

export function inferShoppingAisle(title: string): ShoppingAisle {
  const cat = inferPantryCategory(title);
  switch (cat) {
    case "produce":
      return "Produce";
    case "protein":
    case "dairy_alt":
      return "Proteins & Dairy";
    case "spices":
      return "Spices & Oils";
    default:
      return "Pantry & Grains";
  }
}

export interface GroupedShoppingEntry {
  index: number;
  item: ShoppingItem;
}

export function groupShoppingItemsByAisle(
  items: ShoppingItem[],
): Array<{ aisle: ShoppingAisle; entries: GroupedShoppingEntry[] }> {
  const order: ShoppingAisle[] = [
    "Produce",
    "Proteins & Dairy",
    "Pantry & Grains",
    "Spices & Oils",
  ];
  const buckets = new Map<ShoppingAisle, GroupedShoppingEntry[]>(
    order.map((aisle) => [aisle, []]),
  );

  items.forEach((item, index) => {
    const aisle = inferShoppingAisle(item.title);
    buckets.get(aisle)?.push({ index, item });
  });

  return order
    .map((aisle) => ({ aisle, entries: buckets.get(aisle) ?? [] }))
    .filter((group) => group.entries.length > 0);
}

export function mergeShoppingItems(
  existing: ShoppingItem[],
  additions: ShoppingItem[],
): ShoppingItem[] {
  const next = existing.map((item) => ({ ...item }));
  for (const add of additions) {
    const matchIndex = next.findIndex((item) =>
      ingredientNamesMatch(item.title, add.title),
    );
    if (matchIndex >= 0) {
      const current = next[matchIndex];
      next[matchIndex] = {
        ...current,
        qty: current.checked ? add.qty : current.qty + add.qty,
        checked: false,
      };
    } else {
      next.push({ ...add, checked: false });
    }
  }
  return next;
}
