import type {
  DetectedIngredient,
  GenerateDinnerPicksRequest,
  GenerateDinnerPicksResponse,
  Ingredient,
  NewIngredient,
  NewShoppingList,
  ScanPantryRequest,
  ScanPantryResponse,
  ShoppingList,
  TasteProfile,
  TasteProfileInput,
  UpdateShoppingList,
} from "../contracts/types.ts";
import { wipeAllLocalData } from "../storage/localStore.ts";
import {
  MobileError,
  reviewedItems,
  type MobileDataAdapter,
} from "./types.ts";

/**
 * A live picks response is only usable when every pick carries explicit
 * allergen metadata (and dietary flags) as string arrays. A pick without
 * `allergen_flags` is rejected rather than rendered as if it had no allergens.
 */
function assertUsablePicksResponse(
  response: GenerateDinnerPicksResponse,
): GenerateDinnerPicksResponse {
  if (!response || (response.status !== "ok" && response.status !== "insufficient_matches")) {
    throw new MobileError(502, "Malformed generate_dinner_picks response");
  }
  if (response.status === "insufficient_matches") {
    if (!Array.isArray(response.picks) || response.picks.length !== 0) {
      throw new MobileError(502, "Malformed insufficient_matches response");
    }
    return response;
  }
  if (!Array.isArray(response.picks) || response.picks.length !== 3) {
    throw new MobileError(502, "generate_dinner_picks must return exactly 3 picks");
  }
  for (const pick of response.picks) {
    if (
      !pick ||
      !Array.isArray(pick.allergen_flags) ||
      pick.allergen_flags.some((flag) => typeof flag !== "string") ||
      !Array.isArray(pick.dietary_flags)
    ) {
      throw new MobileError(
        502,
        "Pick is missing allergen metadata; refusing to treat it as safe",
      );
    }
  }
  return response;
}

export interface LiveAdapterOptions {
  url: string;
  publishableKey: string;
  accessToken: () => Promise<string>;
  fetchImpl?: typeof fetch;
}

/**
 * Live Supabase adapter matching docs/mobile_mvp/MVP_API_CONTRACT.md and client.ts 1:1.
 * Uses only the public project URL, publishable/anon key, and signed-in user's Bearer token.
 * OCR/AI credentials and service-role keys stay strictly on Supabase Edge Functions.
 */
export function createLiveAdapter(
  options: LiveAdapterOptions,
): MobileDataAdapter {
  const origin = options.url.replace(/\/+$/, "");
  const fetcher = options.fetchImpl ?? fetch;
  let deleted = false;

  async function call<T>(
    path: string,
    method: string,
    body: unknown,
    prefer = "return=representation",
  ): Promise<T> {
    if (deleted) {
      throw new MobileError(401, "Account deleted; session invalidated");
    }
    const token = await options.accessToken();
    const res = await fetcher(origin + path, {
      method,
      headers: {
        apikey: options.publishableKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: prefer,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (!res.ok) {
      let message = `Request failed with HTTP ${res.status}`;
      let code: string | undefined;
      let details: Record<string, unknown> | undefined;
      try {
        const contentType = res.headers.get("content-type") ?? "";
        if (contentType.includes("application/json")) {
          const errBody = (await res.json()) as Record<string, unknown>;
          if (typeof errBody.message === "string" && errBody.message.trim()) {
            message = errBody.message;
          } else if (typeof errBody.error === "string" && errBody.error.trim()) {
            message = errBody.error;
          }
          if (typeof errBody.code === "string") {
            code = errBody.code;
          } else if (typeof errBody.error === "string") {
            code = errBody.error;
          }
          details = errBody;
        }
      } catch {
        // Keep generic HTTP error message when error body is not parseable JSON.
      }
      throw new MobileError(res.status, message, code, details);
    }
    if (res.status === 204) {
      return undefined as T;
    }
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.startsWith("text/plain")) {
      return (await res.text()) as T;
    }
    return (await res.json()) as T;
  }

  const pantryBase = "/rest/v1/pantry_items?select=id,user_id,ingredient,quantity";
  const prefsBase = "/rest/v1/meal_prefs";
  const shoppingBase = "/functions/v1/shopping-lists";
  const listPath = (id: string) => `${shoppingBase}/${encodeURIComponent(id)}`;

  let hostLabel = "Live Supabase";
  try {
    hostLabel = `Live Supabase (${new URL(origin).host})`;
  } catch {
    // Keep generic label if URL is malformed.
  }

  return {
    mode: "live",
    endpointLabel: hostLabel,

    pantry: () => call<Ingredient[]>(pantryBase, "GET", undefined),

    add: (input: NewIngredient[]) =>
      call<Ingredient[]>(pantryBase, "POST", input),

    edit: (id: number, input: NewIngredient) =>
      call<Ingredient[]>(`${pantryBase}&id=eq.${id}`, "PATCH", input),

    remove: (id: number) =>
      call<Ingredient[]>(`${pantryBase}&id=eq.${id}`, "DELETE", undefined),

    taste: () => call<TasteProfile[]>(prefsBase, "GET", undefined),

    saveTaste: (input: TasteProfileInput) =>
      call<TasteProfile[]>(
        `${prefsBase}?on_conflict=user_id`,
        "POST",
        input,
        "resolution=merge-duplicates,return=representation",
      ),

    clearTaste: () =>
      call<TasteProfile[]>(`${prefsBase}?user_id=not.is.null`, "DELETE", undefined),

    scan: (input: ScanPantryRequest) =>
      call<ScanPantryResponse>("/functions/v1/scan-pantry", "POST", input),

    confirmScan: (items: DetectedIngredient[]) => {
      const rows = reviewedItems(items);
      if (!rows.length) {
        throw new MobileError(422, "Select at least one detected ingredient");
      }
      return call<Ingredient[]>("/functions/v1/scan-pantry/confirm", "POST", rows);
    },

    picks: async (input: GenerateDinnerPicksRequest) =>
      assertUsablePicksResponse(
        await call<GenerateDinnerPicksResponse>(
          "/functions/v1/generate_dinner_picks",
          "POST",
          input,
        ),
      ),

    lists: () => call<ShoppingList[]>(shoppingBase, "GET", undefined),

    createList: (input: NewShoppingList) =>
      call<ShoppingList>(shoppingBase, "POST", input),

    updateList: (id: string, input: UpdateShoppingList) =>
      call<ShoppingList>(listPath(id), "PATCH", input),

    deleteList: (id: string, updated_at: string) =>
      call<void>(listPath(id), "DELETE", { updated_at }),

    exportList: (id: string) =>
      call<string>(`${listPath(id)}/export`, "GET", undefined),

    deleteAccount: async () => {
      await call<void>("/functions/v1/delete-account", "POST", undefined);
      deleted = true;
      wipeAllLocalData();
    },
  };
}
