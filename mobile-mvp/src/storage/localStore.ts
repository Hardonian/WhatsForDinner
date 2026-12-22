import type {
  Ingredient,
  LocalPreferenceLearning,
  LocalTelemetryEntry,
  PantryCategory,
  ShoppingList,
  TasteProfile,
} from "../contracts/types.ts";
import { createEmptyPreferenceLearning } from "../domain/recipes.ts";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

export const STORAGE_PREFIX = "wfd_mvp_v1:";

export const STORAGE_KEYS = {
  mockState: `${STORAGE_PREFIX}mock_state`,
  pantryCategories: `${STORAGE_PREFIX}pantry_categories`,
  preferenceLearning: `${STORAGE_PREFIX}preference_learning`,
  telemetry: `${STORAGE_PREFIX}telemetry`,
  billingState: `${STORAGE_PREFIX}billing_state`,
} as const;

export interface PersistedMockState {
  pantry: Ingredient[];
  profile: TasteProfile | null;
  lists: ShoppingList[];
  sequence: number;
  deleted: boolean;
}

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
}

export function createMemoryStorage(): StorageLike {
  return new MemoryStorage();
}

export function getDefaultStorage(): StorageLike {
  if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
    try {
      return window.localStorage;
    } catch {
      return createMemoryStorage();
    }
  }
  return createMemoryStorage();
}

function safeReadJson<T>(storage: StorageLike, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(storage: StorageLike, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or restricted mode; degrade gracefully without crashing UI.
  }
}

export function loadMockState(
  storage: StorageLike = getDefaultStorage(),
): PersistedMockState | null {
  return safeReadJson<PersistedMockState | null>(
    storage,
    STORAGE_KEYS.mockState,
    null,
  );
}

export function saveMockState(
  state: PersistedMockState,
  storage: StorageLike = getDefaultStorage(),
): void {
  safeWriteJson(storage, STORAGE_KEYS.mockState, state);
}

export function loadPantryCategories(
  storage: StorageLike = getDefaultStorage(),
): Record<number, PantryCategory> {
  return safeReadJson<Record<number, PantryCategory>>(
    storage,
    STORAGE_KEYS.pantryCategories,
    {},
  );
}

export function savePantryCategories(
  categories: Record<number, PantryCategory>,
  storage: StorageLike = getDefaultStorage(),
): void {
  safeWriteJson(storage, STORAGE_KEYS.pantryCategories, categories);
}

export function loadPreferenceLearning(
  storage: StorageLike = getDefaultStorage(),
): LocalPreferenceLearning {
  const loaded = safeReadJson<LocalPreferenceLearning | null>(
    storage,
    STORAGE_KEYS.preferenceLearning,
    null,
  );
  if (!loaded || typeof loaded !== "object") {
    return createEmptyPreferenceLearning();
  }
  return {
    cuisineWeights: loaded.cuisineWeights ?? {},
    dismissedPickIds: Array.isArray(loaded.dismissedPickIds)
      ? loaded.dismissedPickIds
      : [],
    swappedPickIds: Array.isArray(loaded.swappedPickIds)
      ? loaded.swappedPickIds
      : [],
    feedbackCount:
      typeof loaded.feedbackCount === "number" ? loaded.feedbackCount : 0,
  };
}

export function savePreferenceLearning(
  learning: LocalPreferenceLearning,
  storage: StorageLike = getDefaultStorage(),
): void {
  safeWriteJson(storage, STORAGE_KEYS.preferenceLearning, learning);
}

/**
 * Privacy-safe local telemetry: records strictly event type + ISO timestamp.
 * Never logs camera images, ingredient strings, dietary flags, or allergies.
 */
export function recordLocalTelemetry(
  event: LocalTelemetryEntry["event"],
  storage: StorageLike = getDefaultStorage(),
): void {
  const current = safeReadJson<LocalTelemetryEntry[]>(
    storage,
    STORAGE_KEYS.telemetry,
    [],
  );
  const next = [
    ...current.slice(-49),
    { event, timestamp: new Date().toISOString() },
  ];
  safeWriteJson(storage, STORAGE_KEYS.telemetry, next);
}

export function loadLocalTelemetry(
  storage: StorageLike = getDefaultStorage(),
): LocalTelemetryEntry[] {
  return safeReadJson<LocalTelemetryEntry[]>(
    storage,
    STORAGE_KEYS.telemetry,
    [],
  );
}

/**
 * Removes every local storage key owned by WhatsForDinner Mobile MVP:
 * pantry state, taste profile, shopping lists, pantry categories,
 * swap/reject preference weights, and local telemetry.
 */
export function wipeAllLocalData(
  storage: StorageLike = getDefaultStorage(),
): string[] {
  const keysToRemove: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key && key.startsWith(STORAGE_PREFIX)) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    storage.removeItem(key);
  }
  return keysToRemove;
}
