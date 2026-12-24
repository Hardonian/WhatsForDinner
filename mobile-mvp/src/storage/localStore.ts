import type {
  Ingredient,
  LocalPreferenceLearning,
  LocalTelemetryEntry,
  PantryCategory,
  ShoppingList,
  TasteProfile,
} from "../contracts/types.ts";
import { createEmptyPreferenceLearning } from "../domain/recipes.ts";
import {
  recordStorageRecovery,
  recordStorageWriteError,
  resetRuntimeHealth,
} from "../monitors/runtimeGuard.ts";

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
  if (typeof window !== "undefined") {
    try {
      if (typeof window.localStorage !== "undefined") return window.localStorage;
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
    recordStorageRecovery();
    return fallback;
  }
}

function safeWriteJson(storage: StorageLike, key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    recordStorageWriteError();
    // Storage quota or restricted mode; degrade gracefully without crashing UI.
  }
}

function isValidPersistedMockState(value: unknown): value is PersistedMockState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (!Array.isArray(candidate.pantry) || !Array.isArray(candidate.lists)) {
    return false;
  }
  if (
    typeof candidate.sequence !== "number" ||
    !Number.isFinite(candidate.sequence) ||
    typeof candidate.deleted !== "boolean"
  ) {
    return false;
  }
  if (candidate.profile !== null && typeof candidate.profile !== "object") {
    return false;
  }
  return true;
}

export function loadMockState(
  storage: StorageLike = getDefaultStorage(),
): PersistedMockState | null {
  const loaded = safeReadJson<unknown>(storage, STORAGE_KEYS.mockState, null);
  if (loaded === null) return null;
  if (!isValidPersistedMockState(loaded)) {
    recordStorageRecovery();
    return null;
  }
  const pantry = loaded.pantry.filter(
    (item): item is Ingredient =>
      Boolean(item) &&
      typeof item.id === "number" &&
      Number.isFinite(item.id) &&
      typeof item.ingredient === "string" &&
      item.ingredient.trim().length > 0 &&
      (item.quantity === null ||
        (typeof item.quantity === "number" && Number.isFinite(item.quantity))),
  );
  const lists = loaded.lists.filter(
    (list): list is ShoppingList =>
      Boolean(list) &&
      typeof list.id === "string" &&
      Array.isArray(list.items) &&
      typeof list.updated_at === "string",
  );
  if (pantry.length !== loaded.pantry.length || lists.length !== loaded.lists.length) {
    recordStorageRecovery();
  }
  return {
    ...loaded,
    pantry,
    lists,
  };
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
  if (typeof window !== "undefined") {
    try {
      const sessionKeys: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith(STORAGE_PREFIX)) {
          sessionKeys.push(key);
        }
      }
      for (const key of sessionKeys) {
        window.sessionStorage.removeItem(key);
      }
    } catch {
      /* Session storage may be restricted in private browsing. */
    }
  }
  resetRuntimeHealth();
  return keysToRemove;
}
