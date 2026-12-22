// Source of truth: docs/mobile_mvp/types.ts (origin/chore/hygiene-and-mobile-mvp-spec).
// Keep all wire field names intact at the adapter boundary.

/** Legacy pantry_items row projection. Storage uses an integer quantity. */
export interface Ingredient {
  id: number;
  user_id: string;
  ingredient: string;
  quantity: number | null;
}

/** Root meal_prefs row. Defaults alone do not make the SQL columns non-null. */
export interface TasteProfile {
  user_id: string;
  cuisines: string[] | null;
  diet: string | null;
  allergies: AllergenFlag[] | null;
  cook_time_minutes: number | null;
  updated_at: string | null;
}

/** User-entered element of meal_prefs.allergies, not an AI safety verdict. */
export type AllergenFlag = string;

/** Existing grocery_lists.items element in packages/server/src/db/schema.ts. */
export interface ShoppingItem {
  title: string;
  qty: number;
  unit: string;
  checked: boolean;
}

/** Public projection of the existing grocery_lists row. */
export interface ShoppingList {
  id: string;
  name: string | null;
  items: ShoppingItem[];
  updated_at: string;
}

export interface UpdateShoppingList {
  name?: string | null;
  items: ShoppingItem[];
  updated_at: string;
}

/** Adapter result combining recipe fields and explicit match metadata. */
export interface DinnerPick {
  id: string;
  title: string;
  ingredients: string[];
  steps: string[];
  cook_time_minutes: number;
  matched_ingredients: string[];
  missing_items: ShoppingItem[];
  dietary_flags: string[];
  allergen_flags: AllergenFlag[];
}

export type DinnerPicks = [DinnerPick, DinnerPick, DinnerPick];

export interface GenerateDinnerPicksRequest {
  cook_time_minutes?: number;
  exclude_pick_ids?: string[];
}

export type GenerateDinnerPicksResponse =
  | { status: "ok"; picks: DinnerPicks }
  | { status: "insufficient_matches"; picks: [] };

/** Existing scan wire names, used by the authenticated OCR adapter. */
export interface DetectedIngredient {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  confidence: number;
  estimatedExpiryDate: string;
}

export interface ScanPantryRequest {
  imageBase64: string;
  imageType: "fridge_photo" | "receipt";
}

export interface ScanPantryResponse {
  success: true;
  detectedItems: DetectedIngredient[];
}

// --- Client-side non-wire helper types (never sent as extra keys on wire payloads) ---

export type NewIngredient = Pick<Ingredient, "ingredient" | "quantity">;

export type TasteProfileInput = Omit<TasteProfile, "user_id" | "updated_at">;

export interface NewShoppingList {
  name?: string | null;
  items: ShoppingItem[];
}

export type DataMode = "mock" | "live";

export type PantryCategory =
  | "produce"
  | "pantry"
  | "protein"
  | "dairy_alt"
  | "spices";

export type CookTimeFilter = 15 | 30 | null;

export interface LocalPreferenceLearning {
  cuisineWeights: Record<string, number>;
  dismissedPickIds: string[];
  swappedPickIds: string[];
  feedbackCount: number;
  /** Client-only expiring-item ranking nudges (never sent on wire payloads). */
  expiringBoosts?: Array<{ name: string; weight: number }>;
}

export interface LocalTelemetryEntry {
  event:
    | "pantry_item_added"
    | "scan_started"
    | "scan_confirmed"
    | "pick_swapped"
    | "pick_dismissed"
    | "cook_started"
    | "missing_added_to_list"
    | "list_exported";
  timestamp: string;
}
