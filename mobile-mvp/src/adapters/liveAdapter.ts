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
import {
  recordAdapterCall,
  recordContractRejection,
} from "../monitors/runtimeGuard.ts";
import { wipeAllLocalData } from "../storage/localStore.ts";
import {
  MobileError,
  reviewedItems,
  type MobileDataAdapter,
} from "./types.ts";

const MAX_SCAN_BASE64_CHARS = 14_000_000; // ~10 MB raw image upper bound
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

function rejectContract(message: string): never {
  recordContractRejection();
  throw new MobileError(502, message);
}

/**
 * A live picks response is only usable when every pick carries explicit
 * allergen metadata (and dietary flags) as non-blank string arrays plus valid
 * recipe structure. A pick without complete metadata is rejected fail-closed.
 */
function assertUsablePicksResponse(
  response: GenerateDinnerPicksResponse,
): GenerateDinnerPicksResponse {
  if (!response || (response.status !== "ok" && response.status !== "insufficient_matches")) {
    rejectContract("Malformed generate_dinner_picks response");
  }
  if (response.status === "insufficient_matches") {
    if (!Array.isArray(response.picks) || response.picks.length !== 0) {
      rejectContract("Malformed insufficient_matches response");
    }
    return response;
  }
  if (!Array.isArray(response.picks) || response.picks.length !== 3) {
    rejectContract("generate_dinner_picks must return exactly 3 picks");
  }
  for (const pick of response.picks) {
    if (
      !pick ||
      typeof pick.id !== "string" ||
      !pick.id.trim() ||
      typeof pick.title !== "string" ||
      !pick.title.trim() ||
      typeof pick.cook_time_minutes !== "number" ||
      !Number.isFinite(pick.cook_time_minutes) ||
      pick.cook_time_minutes <= 0 ||
      !Array.isArray(pick.ingredients) ||
      pick.ingredients.length === 0 ||
      pick.ingredients.some((i) => typeof i !== "string" || !i.trim()) ||
      !Array.isArray(pick.steps) ||
      pick.steps.some((s) => typeof s !== "string") ||
      !Array.isArray(pick.matched_ingredients) ||
      pick.matched_ingredients.some((m) => typeof m !== "string") ||
      !Array.isArray(pick.missing_items) ||
      pick.missing_items.some(
        (m) =>
          !m ||
          typeof m.title !== "string" ||
          !m.title.trim() ||
          typeof m.qty !== "number" ||
          !Number.isFinite(m.qty) ||
          typeof m.unit !== "string",
      ) ||
      !Array.isArray(pick.allergen_flags) ||
      pick.allergen_flags.some(
        (flag) => typeof flag !== "string" || !flag.trim(),
      ) ||
      !Array.isArray(pick.dietary_flags) ||
      pick.dietary_flags.some((flag) => typeof flag !== "string" || !flag.trim())
    ) {
      rejectContract(
        "Pick is missing allergen metadata; refusing to treat it as safe",
      );
    }
  }
  return response;
}

function assertUsableScanResponse(
  response: ScanPantryResponse,
): ScanPantryResponse {
  if (
    !response ||
    response.success !== true ||
    !Array.isArray(response.detectedItems)
  ) {
    rejectContract("Malformed scan-pantry response");
  }
  return response;
}

export interface LiveAdapterOptions {
  url: string;
  publishableKey: string;
  accessToken: () => Promise<string>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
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
  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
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
    const token = (await options.accessToken()).trim();
    if (!token) {
      throw new MobileError(401, "Missing active session token");
    }
    const started = typeof performance !== "undefined" ? performance.now() : Date.now();
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : undefined;
    const timer =
      controller && timeoutMs > 0
        ? setTimeout(() => controller.abort(), timeoutMs)
        : undefined;

    let res: Response;
    try {
      res = await fetcher(origin + path, {
        method,
        headers: {
          apikey: options.publishableKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Prefer: prefer,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch (err) {
      const elapsed =
        (typeof performance !== "undefined" ? performance.now() : Date.now()) -
        started;
      const timedOut =
        err instanceof Error &&
        (err.name === "AbortError" || err.name === "TimeoutError");
      recordAdapterCall(elapsed, timedOut ? "timeout" : "error");
      throw new MobileError(
        timedOut ? 504 : 503,
        timedOut ? "Request timed out" : "Network request failed",
      );
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }

    const elapsed =
      (typeof performance !== "undefined" ? performance.now() : Date.now()) -
      started;

    if (!res.ok) {
      recordAdapterCall(elapsed, "error");
      throw new MobileError(res.status, `Request failed with HTTP ${res.status}`);
    }
    recordAdapterCall(elapsed, "ok");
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

    scan: async (input: ScanPantryRequest) => {
      if (!input.imageBase64 || input.imageBase64.trim().length < 4) {
        throw new MobileError(422, "Image payload required for scan");
      }
      if (input.imageBase64.length > MAX_SCAN_BASE64_CHARS) {
        throw new MobileError(413, "Image payload exceeds 10 MB safety limit");
      }
      return assertUsableScanResponse(
        await call<ScanPantryResponse>("/functions/v1/scan-pantry", "POST", input),
      );
    },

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
