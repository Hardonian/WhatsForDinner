import type {
  DetectedIngredient,
  GenerateDinnerPicksRequest,
  GenerateDinnerPicksResponse,
  Ingredient,
  ScanPantryRequest,
  ScanPantryResponse,
  ShoppingItem,
  ShoppingList,
  TasteProfile,
  UpdateShoppingList,
} from "./types.ts";
import { dinner, exportList } from "../../supabase/functions/_shared/picks.ts";

type Config = { offline: true } | {
  offline: false;
  url: string;
  publishableKey: string;
  accessToken: () => Promise<string>;
};
type NewIngredient = Pick<Ingredient, "ingredient" | "quantity">;
type NewList = { name?: string | null; items: ShoppingItem[] };
type Profile = Omit<TasteProfile, "user_id" | "updated_at">;

export class MobileError extends Error {
  constructor(public status: number) {
    super("Mobile request failed");
  }
}

// Call only after the user confirms the recognized foods and integer quantities.
export function reviewedItems(items: DetectedIngredient[]): NewIngredient[] {
  return items.map(({ name, quantity }) => {
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      throw new MobileError(422);
    }
    return { ingredient: name, quantity };
  });
}

export function createMobileClient(config: Config) {
  const owner = "00000000-0000-4000-8000-000000000001";
  let pantry: Ingredient[] = [];
  let profile: TasteProfile | null = null;
  let lists: ShoppingList[] = [];
  let sequence = 0;
  let deleted = false;
  const stamp = () => new Date(Date.now() + sequence++).toISOString();
  async function call<T>(
    path: string,
    method: string,
    body: unknown,
    fixture: () => T,
    prefer = "return=representation",
  ): Promise<T> {
    if (deleted) throw new MobileError(401);
    if (config.offline) return structuredClone(fixture());
    const res = await fetch(config.url + path, {
      method,
      headers: {
        apikey: config.publishableKey,
        Authorization: "Bearer " + await config.accessToken(),
        "Content-Type": "application/json",
        Prefer: prefer,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new MobileError(res.status);
    if (res.status === 204) return undefined as T;
    return res.headers.get("content-type")?.startsWith("text/plain")
      ? await res.text() as T
      : await res.json();
  }
  const base = "/rest/v1/pantry_items?select=id,user_id,ingredient,quantity";
  const prefs = "/rest/v1/meal_prefs";
  const shopping = "/functions/v1/shopping-lists";
  const path = (id: string) => shopping + "/" + encodeURIComponent(id);
  const find = (id: string, version?: string) => {
    const row = lists.find((l) => l.id === id);
    if (!row || (version && row.updated_at !== version)) {
      throw new MobileError(version ? 409 : 404);
    }
    return row;
  };
  function addRows(input: NewIngredient[]) {
    const rows = input.map((i) => ({ ...i, id: ++sequence, user_id: owner }));
    pantry.push(...rows);
    return rows;
  }
  return {
    confirmScan: (items: DetectedIngredient[]) => {
      const rows = reviewedItems(items);
      if (!rows.length) throw new MobileError(422);
      return call<Ingredient[]>(
        "/functions/v1/scan-pantry/confirm",
        "POST",
        rows,
        () => addRows(rows),
      );
    },
    pantry: () => call<Ingredient[]>(base, "GET", undefined, () => pantry),
    add: (input: NewIngredient[]) =>
      call<Ingredient[]>(base, "POST", input, () => addRows(input)),
    edit: (id: number, input: NewIngredient) =>
      call<Ingredient[]>(base + "&id=eq." + id, "PATCH", input, () => {
        const row = pantry.find((i) => i.id === id);
        return row ? [Object.assign(row, input)] : [];
      }),
    remove: (id: number) =>
      call<Ingredient[]>(base + "&id=eq." + id, "DELETE", undefined, () => {
        const removed = pantry.filter((i) => i.id === id);
        pantry = pantry.filter((i) => i.id !== id);
        return removed;
      }),
    taste: () =>
      call<TasteProfile[]>(
        prefs,
        "GET",
        undefined,
        () => profile ? [profile] : [],
      ),
    saveTaste: (input: Profile) =>
      call<TasteProfile[]>(
        prefs + "?on_conflict=user_id",
        "POST",
        input,
        () => {
          profile = { ...input, user_id: owner, updated_at: stamp() };
          return [profile];
        },
        "resolution=merge-duplicates,return=representation",
      ),
    clearTaste: () =>
      call<TasteProfile[]>(
        prefs + "?user_id=not.is.null",
        "DELETE",
        undefined,
        () => {
          const old = profile;
          profile = null;
          return old ? [old] : [];
        },
      ),
    scan: (input: ScanPantryRequest) =>
      call<ScanPantryResponse>(
        "/functions/v1/scan-pantry",
        "POST",
        input,
        () => ({
          success: true,
          detectedItems: [{
            id: "review-1",
            name: "rice",
            quantity: 1,
            unit: "bag",
            category: "grain",
            confidence: 0.8,
            estimatedExpiryDate: "",
          }],
        }),
      ),
    picks: (input: GenerateDinnerPicksRequest) =>
      call<GenerateDinnerPicksResponse>(
        "/functions/v1/generate_dinner_picks",
        "POST",
        input,
        () => dinner(pantry, profile ?? undefined, input),
      ),
    lists: () => call<ShoppingList[]>(shopping, "GET", undefined, () => lists),
    createList: (input: NewList) =>
      call<ShoppingList>(shopping, "POST", input, () => {
        const row = {
          id: crypto.randomUUID(),
          name: input.name ?? null,
          items: input.items,
          updated_at: stamp(),
        };
        lists.push(row);
        return row;
      }),
    updateList: (id: string, input: UpdateShoppingList) =>
      call<ShoppingList>(
        path(id),
        "PATCH",
        input,
        () =>
          Object.assign(find(id, input.updated_at), input, {
            updated_at: stamp(),
          }),
      ),
    deleteList: (id: string, updated_at: string) =>
      call<void>(path(id), "DELETE", { updated_at }, () => {
        find(id, updated_at);
        lists = lists.filter((l) => l.id !== id);
      }),
    exportList: (id: string) =>
      call<string>(
        path(id) + "/export",
        "GET",
        undefined,
        () => exportList(find(id).items),
      ),
    deleteAccount: async () => {
      await call<void>(
        "/functions/v1/delete-account",
        "POST",
        undefined,
        () => {
          pantry = [];
          lists = [];
          profile = null;
        },
      );
      deleted = true;
    },
  };
}
