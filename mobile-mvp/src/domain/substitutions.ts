import type { TasteProfile } from "../contracts/types.ts";
import {
  ingredientNamesMatch,
  isRecognizedAllergen,
  normalizeToken,
  recipeMatchesAllergen,
  recipeMatchesDiet,
  SUPPORTED_DIETS,
  type CatalogRecipe,
} from "./recipes.ts";

interface SwapCandidate {
  substitute: string;
  note: string;
  allergens: string[];
  dietary_flags: string[];
}

const SWAP_TABLE: Record<string, SwapCandidate[]> = {
  lime: [
    {
      substitute: "lemon",
      note: "bright citrus swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
    {
      substitute: "apple cider vinegar",
      note: "1 tsp splash for acidity",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  lemon: [
    {
      substitute: "lime",
      note: "bright citrus swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
    {
      substitute: "rice vinegar",
      note: "1 tsp splash for acidity",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  "black beans": [
    {
      substitute: "chickpeas",
      note: "hearty protein swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
    {
      substitute: "white beans",
      note: "creamy bean swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  "white beans": [
    {
      substitute: "chickpeas",
      note: "hearty legume swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
    {
      substitute: "black beans",
      note: "earthy bean swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  chickpeas: [
    {
      substitute: "white beans",
      note: "mild creamy swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  spinach: [
    {
      substitute: "kale",
      note: "sauté 2 min longer",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
    {
      substitute: "arugula",
      note: "fold in off heat",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  "olive oil": [
    {
      substitute: "avocado oil",
      note: "high-heat neutral swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
    {
      substitute: "sunflower oil",
      note: "neutral cooking oil",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  onion: [
    {
      substitute: "shallot",
      note: "milder aromatic swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
    {
      substitute: "scallions",
      note: "quick crisp swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  "coconut milk": [
    {
      substitute: "oat cream",
      note: "rich plant-based swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
    {
      substitute: "vegetable broth",
      note: "lighter savory base",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  parmesan: [
    {
      substitute: "nutritional yeast",
      note: "dairy-free savory umami",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  "soy sauce": [
    {
      substitute: "coconut aminos",
      note: "soy- & gluten-free umami",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  "peanut butter": [
    {
      substitute: "sunflower seed butter",
      note: "nut-free creamy swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  pasta: [
    {
      substitute: "rice noodles",
      note: "gluten-free noodle swap",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  "corn tortillas": [
    {
      substitute: "rice",
      note: "serve as a burrito bowl",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
  avocado: [
    {
      substitute: "olive oil drizzle",
      note: "rich finishing fat",
      allergens: [],
      dietary_flags: ["vegan", "vegetarian", "gluten-free"],
    },
  ],
};

/**
 * Returns strictly allergen- and diet-safe substitution suggestions for a missing ingredient.
 * Fails closed whenever profile allergen metadata is absent, blank, or unrecognized.
 */
export function getSafeSubstitutions(
  ingredient: string,
  profile: TasteProfile | null,
): Array<{ substitute: string; note: string }> {
  if (!profile || !Array.isArray(profile.allergies)) return [];
  const normDiet = normalizeToken(profile.diet ?? "none");
  if (!(SUPPORTED_DIETS as readonly string[]).includes(normDiet)) return [];
  if (
    profile.allergies.some((a) => typeof a !== "string" || !normalizeToken(a))
  ) {
    return [];
  }
  const allergies = profile.allergies.map(normalizeToken);
  if (allergies.some((a) => !isRecognizedAllergen(a))) return [];

  const entry = Object.entries(SWAP_TABLE).find(([key]) =>
    ingredientNamesMatch(key, ingredient),
  );
  if (!entry) return [];

  return entry[1]
    .filter((candidate) => {
      const synthetic: CatalogRecipe = {
        id: `swap:${candidate.substitute}`,
        title: candidate.substitute,
        ingredients: [candidate.substitute],
        steps: [],
        minutes: 5,
        cuisine: "any",
        dietary_flags: candidate.dietary_flags,
        allergens: candidate.allergens,
      };
      if (!recipeMatchesDiet(synthetic, normDiet)) return false;
      if (allergies.some((flag) => recipeMatchesAllergen(synthetic, flag))) {
        return false;
      }
      return true;
    })
    .map(({ substitute, note }) => ({ substitute, note }));
}
