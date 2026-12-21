import type {
  DetectedIngredient,
  GenerateDinnerPicksRequest,
  GenerateDinnerPicksResponse,
  Ingredient,
  LocalPreferenceLearning,
  NewIngredient,
  NewShoppingList,
  ScanPantryRequest,
  ScanPantryResponse,
  ShoppingList,
  TasteProfile,
  TasteProfileInput,
  UpdateShoppingList,
} from "../contracts/types.ts";
import {
  formatShoppingListExport,
  generateDinnerPicksLocal,
} from "../domain/recipes.ts";
import {
  getDefaultStorage,
  loadMockState,
  saveMockState,
  wipeAllLocalData,
  type PersistedMockState,
  type StorageLike,
} from "../storage/localStore.ts";
import {
  MobileError,
  reviewedItems,
  type MobileDataAdapter,
} from "./types.ts";

const OFFLINE_OWNER_ID = "00000000-0000-4000-8000-000000000001";

function daysFromNowIso(days: number): string {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

function buildSeedState(): PersistedMockState {
  const now = new Date().toISOString();
  const seedIngredients: Array<{ ingredient: string; quantity: number }> = [
    { ingredient: "rice", quantity: 2 },
    { ingredient: "black beans", quantity: 2 },
    { ingredient: "tomato", quantity: 3 },
    { ingredient: "lime", quantity: 2 },
    { ingredient: "olive oil", quantity: 1 },
    { ingredient: "garlic", quantity: 1 },
    { ingredient: "carrot", quantity: 4 },
    { ingredient: "potato", quantity: 3 },
    { ingredient: "chickpeas", quantity: 2 },
  ];

  const pantry: Ingredient[] = seedIngredients.map((item, idx) => ({
    id: idx + 1,
    user_id: OFFLINE_OWNER_ID,
    ingredient: item.ingredient,
    quantity: item.quantity,
  }));

  const profile: TasteProfile = {
    user_id: OFFLINE_OWNER_ID,
    cuisines: ["mexican", "mediterranean"],
    diet: "none",
    allergies: [],
    cook_time_minutes: 30,
    updated_at: now,
  };

  const lists: ShoppingList[] = [
    {
      id: "list-tonight-default",
      name: "Tonight's Run",
      items: [
        { title: "avocado", qty: 2, unit: "whole", checked: false },
        { title: "corn tortillas", qty: 1, unit: "pack", checked: false },
        { title: "lemon", qty: 2, unit: "whole", checked: true },
      ],
      updated_at: now,
    },
  ];

  return {
    pantry,
    profile,
    lists,
    sequence: pantry.length + 1,
    deleted: false,
  };
}

function buildEmptyState(): PersistedMockState {
  return {
    pantry: [],
    profile: {
      user_id: OFFLINE_OWNER_ID,
      cuisines: [],
      diet: "none",
      allergies: [],
      cook_time_minutes: 30,
      updated_at: new Date().toISOString(),
    },
    lists: [],
    sequence: 1,
    deleted: false,
  };
}

function buildMockDetections(
  imageType: ScanPantryRequest["imageType"],
): DetectedIngredient[] {
  if (imageType === "receipt") {
    return [
      {
        id: "receipt-1",
        name: "spinach",
        quantity: 1,
        unit: "bag",
        category: "produce",
        confidence: 0.94,
        estimatedExpiryDate: daysFromNowIso(5),
      },
      {
        id: "receipt-2",
        name: "white beans",
        quantity: 2,
        unit: "can",
        category: "protein",
        confidence: 0.91,
        estimatedExpiryDate: "",
      },
      {
        id: "receipt-3",
        name: "avocado",
        quantity: 2,
        unit: "whole",
        category: "produce",
        confidence: 0.86,
        estimatedExpiryDate: daysFromNowIso(3),
      },
      {
        id: "receipt-4",
        name: "corn tortillas",
        quantity: 1,
        unit: "pack",
        category: "pantry",
        confidence: 0.67,
        estimatedExpiryDate: daysFromNowIso(10),
      },
    ];
  }

  return [
    {
      id: "fridge-1",
      name: "tofu",
      quantity: 1,
      unit: "block",
      category: "protein",
      confidence: 0.89,
      estimatedExpiryDate: daysFromNowIso(6),
    },
    {
      id: "fridge-2",
      name: "bell pepper",
      quantity: 2,
      unit: "whole",
      category: "produce",
      confidence: 0.92,
      estimatedExpiryDate: daysFromNowIso(2),
    },
    {
      id: "fridge-3",
      name: "onion",
      quantity: 1,
      unit: "whole",
      category: "produce",
      confidence: 0.71,
      estimatedExpiryDate: "",
    },
    {
      id: "fridge-4",
      name: "lemon",
      quantity: 2,
      unit: "whole",
      category: "produce",
      confidence: 0.95,
      estimatedExpiryDate: daysFromNowIso(12),
    },
  ];
}

export interface CreateMockAdapterOptions {
  storage?: StorageLike;
  seedDemoData?: boolean;
  persist?: boolean;
}

export function createMockAdapter(
  options: CreateMockAdapterOptions = {},
): MobileDataAdapter {
  const storage = options.storage ?? getDefaultStorage();
  const persist = options.persist ?? true;
  const seedDemoData = options.seedDemoData ?? true;

  const state: PersistedMockState = (() => {
    if (persist) {
      const existing = loadMockState(storage);
      if (existing && !existing.deleted) {
        return existing;
      }
    }
    const fresh = seedDemoData ? buildSeedState() : buildEmptyState();
    if (persist) saveMockState(fresh, storage);
    return fresh;
  })();

  const sync = () => {
    if (persist) saveMockState(state, storage);
  };

  const stamp = () => {
    state.sequence += 1;
    return new Date(Date.now() + state.sequence).toISOString();
  };

  const assertActive = () => {
    if (state.deleted) {
      throw new MobileError(401, "Account deleted; session invalidated");
    }
  };

  const findList = (id: string, version?: string): ShoppingList => {
    const row = state.lists.find((l) => l.id === id);
    if (!row || (version !== undefined && row.updated_at !== version)) {
      throw new MobileError(
        version !== undefined ? 409 : 404,
        version !== undefined
          ? "Shopping list changed elsewhere. Reload and retry."
          : "Shopping list not found",
      );
    }
    return row;
  };

  const addRows = (input: NewIngredient[]): Ingredient[] => {
    const rows = input.map((item) => {
      const name = item.ingredient.trim();
      if (!name) {
        throw new MobileError(422, "Ingredient name is required");
      }
      if (
        item.quantity !== null &&
        (!Number.isSafeInteger(item.quantity) || item.quantity < 0)
      ) {
        throw new MobileError(422, "Quantity must be an integer");
      }
      state.sequence += 1;
      return {
        id: state.sequence,
        user_id: OFFLINE_OWNER_ID,
        ingredient: name,
        quantity: item.quantity,
      };
    });
    state.pantry.push(...rows);
    sync();
    return structuredClone(rows);
  };

  return {
    mode: "mock",
    endpointLabel: "Offline Prototype (Local Device)",

    async pantry() {
      assertActive();
      return structuredClone(state.pantry);
    },

    async add(input) {
      assertActive();
      return addRows(input);
    },

    async edit(id, input) {
      assertActive();
      const row = state.pantry.find((i) => i.id === id);
      if (!row) return [];
      const name = input.ingredient.trim();
      if (!name) throw new MobileError(422, "Ingredient name is required");
      row.ingredient = name;
      row.quantity = input.quantity;
      sync();
      return structuredClone([row]);
    },

    async remove(id) {
      assertActive();
      const removed = state.pantry.filter((i) => i.id === id);
      state.pantry = state.pantry.filter((i) => i.id !== id);
      sync();
      return structuredClone(removed);
    },

    async taste() {
      assertActive();
      return state.profile ? structuredClone([state.profile]) : [];
    },

    async saveTaste(input: TasteProfileInput) {
      assertActive();
      state.profile = {
        ...input,
        user_id: OFFLINE_OWNER_ID,
        updated_at: stamp(),
      };
      sync();
      return structuredClone([state.profile]);
    },

    async clearTaste() {
      assertActive();
      const previous = state.profile;
      state.profile = null;
      sync();
      return previous ? structuredClone([previous]) : [];
    },

    async scan(input: ScanPantryRequest): Promise<ScanPantryResponse> {
      assertActive();
      if (!input.imageBase64 || input.imageBase64.trim().length < 4) {
        throw new MobileError(422, "Image payload required for scan");
      }
      // Never persist input.imageBase64 to storage or logs.
      return {
        success: true,
        detectedItems: structuredClone(buildMockDetections(input.imageType)),
      };
    },

    async confirmScan(items: DetectedIngredient[]) {
      assertActive();
      const rows = reviewedItems(items);
      if (!rows.length) {
        throw new MobileError(422, "Select at least one detected ingredient");
      }
      return addRows(rows);
    },

    async picks(
      input: GenerateDinnerPicksRequest,
      localLearning?: LocalPreferenceLearning,
    ): Promise<GenerateDinnerPicksResponse> {
      assertActive();
      return structuredClone(
        generateDinnerPicksLocal(
          state.pantry,
          state.profile ?? undefined,
          input,
          localLearning,
        ),
      );
    },

    async lists() {
      assertActive();
      return structuredClone(state.lists);
    },

    async createList(input: NewShoppingList) {
      assertActive();
      const id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `list-${Date.now()}-${state.sequence + 1}`;
      const row: ShoppingList = {
        id,
        name: input.name ?? null,
        items: structuredClone(input.items),
        updated_at: stamp(),
      };
      state.lists.push(row);
      sync();
      return structuredClone(row);
    },

    async updateList(id: string, input: UpdateShoppingList) {
      assertActive();
      const row = findList(id, input.updated_at);
      if (input.name !== undefined) {
        row.name = input.name;
      }
      row.items = structuredClone(input.items);
      row.updated_at = stamp();
      sync();
      return structuredClone(row);
    },

    async deleteList(id: string, updated_at: string) {
      assertActive();
      findList(id, updated_at);
      state.lists = state.lists.filter((l) => l.id !== id);
      sync();
    },

    async exportList(id: string) {
      assertActive();
      const row = findList(id);
      return formatShoppingListExport(row.items);
    },

    async deleteAccount() {
      assertActive();
      state.pantry = [];
      state.lists = [];
      state.profile = null;
      state.deleted = true;
      wipeAllLocalData(storage);
    },
  };
}
