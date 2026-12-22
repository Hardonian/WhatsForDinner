import type { StorageLike } from "../storage/localStore.ts";
import { createMockBillingAdapter } from "./mockBillingAdapter.ts";
import {
  createPlayBillingAdapter,
  type NativePlayBillingBridge,
} from "./playBillingAdapter.ts";
import type { BillingAdapter } from "./types.ts";

export {
  CLOUD_FEATURE_KEYS,
  CLOUD_FEATURE_META,
  DEFAULT_GRACE_PERIOD_DAYS,
  DEFAULT_TRIAL_DAYS,
  HEARTHLINE_PACKAGE_NAME,
  MONTHLY_QUOTA_CAPS,
  PLAY_MANAGE_SUBSCRIPTIONS_URL,
  SACRED_FREE_FEATURES,
  SACRED_FREE_PLEDGE,
  buildBillingProducts,
  getPeriodDaysForSku,
} from "./config.ts";
export { createMockBillingAdapter } from "./mockBillingAdapter.ts";
export {
  createPlayBillingAdapter,
  type NativePlayBillingBridge,
  type NativePlayPurchaseToken,
  type PlayBillingAdapterOptions,
} from "./playBillingAdapter.ts";
export {
  buildQuotaBuckets,
  consumeLocalQuota,
  createFreeEntitlementSnapshot,
  evaluateFeatureAccess,
  formatEntitlementStatusLabel,
  isSacredFreeFeature,
  nextUtcMonthResetIso,
  resolveEffectiveEntitlement,
  transitionEntitlement,
} from "./stateMachine.ts";
export type {
  BillingAdapter,
  BillingProduct,
  BillingProviderKind,
  BillingSku,
  CloudFeatureKey,
  EntitlementSnapshot,
  EntitlementStatus,
  FeatureAccessDecision,
  FeatureAccessReason,
  HearthlineFeatureKey,
  LifecycleEvent,
  PlanTier,
  PurchaseResult,
  QuotaBucket,
  QuotaConsumeResult,
  RestoreResult,
  SacredFreeFeatureKey,
} from "./types.ts";

export interface BillingRuntimeEnv {
  VITE_BILLING_PROVIDER?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PLAY_PRICE_MONTHLY?: string;
  VITE_PLAY_PRICE_ANNUAL?: string;
}

/**
 * Resolves the active BillingAdapter.
 * Defaults to `MockBillingAdapter` (offline-first, localStorage-persisted, wiped
 * cleanly on Delete All My Data). Switches to `PlayBillingAdapter` only when
 * `VITE_BILLING_PROVIDER` is explicitly `"play"` or `"revenuecat"` with live
 * Supabase config and an authenticated token provider.
 */
export function resolveBillingAdapter(
  env: BillingRuntimeEnv,
  options?: {
    storage?: StorageLike;
    accessToken?: () => Promise<string>;
    bridge?: NativePlayBillingBridge;
  },
): BillingAdapter {
  const provider = env.VITE_BILLING_PROVIDER?.trim().toLowerCase() ?? "mock";
  const pricing = {
    monthlyDisplayPrice: env.VITE_PLAY_PRICE_MONTHLY,
    annualDisplayPrice: env.VITE_PLAY_PRICE_ANNUAL,
  };

  if (
    (provider === "play" || provider === "play_billing" || provider === "revenuecat") &&
    env.VITE_SUPABASE_URL &&
    env.VITE_SUPABASE_PUBLISHABLE_KEY &&
    !env.VITE_SUPABASE_URL.includes("your-project-ref") &&
    !env.VITE_SUPABASE_PUBLISHABLE_KEY.includes("replace_with") &&
    options?.accessToken
  ) {
    return createPlayBillingAdapter({
      supabaseUrl: env.VITE_SUPABASE_URL,
      publishableKey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      accessToken: options.accessToken,
      bridge: options.bridge,
      providerKind: provider === "revenuecat" ? "revenuecat" : "play_billing",
      pricing,
    });
  }

  return createMockBillingAdapter({
    storage: options?.storage,
    persist: true,
    pricing,
  });
}
