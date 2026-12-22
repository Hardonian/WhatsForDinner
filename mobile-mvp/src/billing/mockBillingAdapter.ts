import {
  STORAGE_KEYS,
  getDefaultStorage,
  type StorageLike,
} from "../storage/localStore.ts";
import {
  CLOUD_FEATURE_META,
  PLAY_MANAGE_SUBSCRIPTIONS_URL,
  buildBillingProducts,
  type PricingConfigInput,
} from "./config.ts";
import {
  consumeLocalQuota,
  createFreeEntitlementSnapshot,
  resolveEffectiveEntitlement,
  transitionEntitlement,
} from "./stateMachine.ts";
import type {
  BillingAdapter,
  BillingSku,
  CloudFeatureKey,
  EntitlementSnapshot,
  LifecycleEvent,
  PurchaseResult,
  QuotaConsumeResult,
  RestoreResult,
} from "./types.ts";

export interface MockBillingAdapterOptions {
  storage?: StorageLike;
  persist?: boolean;
  pricing?: PricingConfigInput;
  now?: () => number;
}

function loadPersistedEntitlement(
  storage: StorageLike,
  nowMs: number,
): EntitlementSnapshot | null {
  try {
    const raw = storage.getItem(STORAGE_KEYS.billingState);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EntitlementSnapshot;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.tier !== "string" ||
      typeof parsed.status !== "string"
    ) {
      return null;
    }
    return resolveEffectiveEntitlement(parsed, nowMs);
  } catch {
    return null;
  }
}

function savePersistedEntitlement(
  storage: StorageLike,
  snapshot: EntitlementSnapshot,
): void {
  try {
    storage.setItem(STORAGE_KEYS.billingState, JSON.stringify(snapshot));
  } catch {
    // Storage quota or restricted mode; keep running in memory.
  }
}

/**
 * Default offline-first billing adapter.
 * Persists mock entitlement and monthly quota counters under `wfd_mvp_v1:billing_state`
 * so `wipeAllLocalData()` (Delete All My Data) wipes it cleanly with zero residue.
 */
export function createMockBillingAdapter(
  options: MockBillingAdapterOptions = {},
): BillingAdapter {
  const storage = options.storage ?? getDefaultStorage();
  const persist = options.persist ?? true;
  const now = options.now ?? (() => Date.now());
  const products = buildBillingProducts({
    ...options.pricing,
    isPlaceholder: true,
  });

  const readCurrent = (): EntitlementSnapshot => {
    const nowMs = now();
    if (persist) {
      const loaded = loadPersistedEntitlement(storage, nowMs);
      if (loaded) return loaded;
    }
    return state ? resolveEffectiveEntitlement(state, nowMs) : createFreeEntitlementSnapshot(nowMs, "mock");
  };

  let state: EntitlementSnapshot | null = persist
    ? loadPersistedEntitlement(storage, now())
    : createFreeEntitlementSnapshot(now(), "mock");

  const commit = (next: EntitlementSnapshot): EntitlementSnapshot => {
    state = next;
    if (persist) {
      savePersistedEntitlement(storage, next);
    }
    return structuredClone(next);
  };

  return {
    provider: "mock",
    isMock: true,

    async getEntitlement(): Promise<EntitlementSnapshot> {
      const current = readCurrent();
      state = current;
      return structuredClone(current);
    },

    async getProducts() {
      return structuredClone(products);
    },

    async startTrial(sku: BillingSku): Promise<PurchaseResult> {
      const current = readCurrent();
      const next = commit(
        transitionEntitlement(
          current,
          { type: "start_trial", productId: sku },
          now(),
        ),
      );
      return {
        ok: true,
        status: "purchased",
        entitlement: next,
        message:
          "7-day Hearthline+ preview trial active (offline mock mode—no charge).",
      };
    },

    async purchase(sku: BillingSku): Promise<PurchaseResult> {
      const current = readCurrent();
      const next = commit(
        transitionEntitlement(
          current,
          { type: "activate_subscription", productId: sku },
          now(),
        ),
      );
      return {
        ok: true,
        status: "purchased",
        entitlement: next,
        message:
          "Hearthline+ activated in offline prototype mode (no real payment processed).",
      };
    },

    async restorePurchases(): Promise<RestoreResult> {
      const current = readCurrent();
      const hasActivePlus =
        current.tier === "hearthline_plus" &&
        (current.status === "active" ||
          current.status === "trial" ||
          current.status === "grace_period");
      return {
        ok: true,
        restored: hasActivePlus,
        entitlement: structuredClone(current),
        message: hasActivePlus
          ? "Your Hearthline+ access is active on this device."
          : "No prior Hearthline+ purchase found on this device. Free features remain ready.",
      };
    },

    async consumeQuota(
      feature: CloudFeatureKey,
      cost = 1,
    ): Promise<QuotaConsumeResult> {
      const current = readCurrent();
      const result = consumeLocalQuota(current, feature, cost, now());
      const committed = commit(result.next);
      return {
        allowed: result.allowed,
        entitlement: committed,
        remaining: result.remaining,
        resetsAt: result.resetsAt,
        message: result.allowed
          ? null
          : CLOUD_FEATURE_META[feature].fallbackMessage,
      };
    },

    async applyLifecycleEvent(
      event: LifecycleEvent,
    ): Promise<EntitlementSnapshot> {
      const current = readCurrent();
      return commit(transitionEntitlement(current, event, now()));
    },

    getManageSubscriptionUrl(): string {
      return PLAY_MANAGE_SUBSCRIPTIONS_URL;
    },

    clearLocalState(): void {
      state = createFreeEntitlementSnapshot(now(), "mock");
      try {
        storage.removeItem(STORAGE_KEYS.billingState);
      } catch {
        // Ignore storage removal errors in restricted modes.
      }
    },
  };
}
