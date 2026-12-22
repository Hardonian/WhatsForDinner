import type {
  DataMode,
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

export class MobileError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    message = "Mobile request failed",
    code?: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "MobileError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Validates reviewed OCR detections before writing to pantry_items.
 * Matches docs/mobile_mvp/client.ts reviewedItems() contract 1:1.
 */
export function reviewedItems(items: DetectedIngredient[]): NewIngredient[] {
  return items.map(({ name, quantity }) => {
    const trimmed = name.trim();
    if (!trimmed || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new MobileError(422, "Each confirmed item needs a name and positive integer quantity");
    }
    return { ingredient: trimmed, quantity };
  });
}

export interface MobileDataAdapter {
  readonly mode: DataMode;
  readonly endpointLabel: string;
  pantry(): Promise<Ingredient[]>;
  add(input: NewIngredient[]): Promise<Ingredient[]>;
  edit(id: number, input: NewIngredient): Promise<Ingredient[]>;
  remove(id: number): Promise<Ingredient[]>;
  taste(): Promise<TasteProfile[]>;
  saveTaste(input: TasteProfileInput): Promise<TasteProfile[]>;
  clearTaste(): Promise<TasteProfile[]>;
  scan(input: ScanPantryRequest): Promise<ScanPantryResponse>;
  confirmScan(items: DetectedIngredient[]): Promise<Ingredient[]>;
  picks(
    input: GenerateDinnerPicksRequest,
    localLearning?: LocalPreferenceLearning,
  ): Promise<GenerateDinnerPicksResponse>;
  lists(): Promise<ShoppingList[]>;
  createList(input: NewShoppingList): Promise<ShoppingList>;
  updateList(id: string, input: UpdateShoppingList): Promise<ShoppingList>;
  deleteList(id: string, updated_at: string): Promise<void>;
  exportList(id: string): Promise<string>;
  deleteAccount(): Promise<void>;
}

export type AdapterConfig =
  | {
      mode: "mock";
      seedDemoData?: boolean;
    }
  | {
      mode: "live";
      url: string;
      publishableKey: string;
      accessToken: () => Promise<string>;
    };
