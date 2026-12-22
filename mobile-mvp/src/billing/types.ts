export type PlanTier = "free" | "hearthline_plus";

export type EntitlementStatus =
  | "free"
  | "trial"
  | "active"
  | "grace_period"
  | "expired"
  | "refunded"
  | "revoked";

/**
 * Features that incur cloud compute, vision OCR, realtime, or storage cost.
 * Strictly gated behind server-verified entitlement + monthly quota caps.
 */
export type CloudFeatureKey =
  | "cloud_ai_recipes"
  | "pantry_photo_scan"
  | "family_cloud_sync"
  | "remote_squad_duel"
  | "kitchen_cosmetics";

/**
 * Sacred Free Invariants: ALWAYS available across every tier, quota state
 * (including quota=0), expired/revoked status, and offline mode.
 */
export type SacredFreeFeatureKey =
  | "five_pm_pick"
  | "fridge_board_basics"
  | "pass_the_phone_duel"
  | "allergen_safety";

export type HearthlineFeatureKey = CloudFeatureKey | SacredFreeFeatureKey;

export type BillingSku = "hearthline_plus_monthly" | "hearthline_plus_annual";

export type BillingProviderKind = "mock" | "play_billing" | "revenuecat";

export interface BillingProduct {
  sku: BillingSku;
  title: string;
  intervalLabel: string;
  displayPrice: string;
  sublabel: string;
  badge?: string;
  isPlaceholderPrice: boolean;
}

export interface QuotaBucket {
  action: CloudFeatureKey;
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string;
}

export interface EntitlementSnapshot {
  tier: PlanTier;
  status: EntitlementStatus;
  productId: BillingSku | null;
  expiresAt: string | null;
  graceEndsAt: string | null;
  updatedAt: string;
  provider: BillingProviderKind;
  quotas: Record<CloudFeatureKey, QuotaBucket>;
}

export type FeatureAccessReason =
  | "sacred_free"
  | "entitled"
  | "quota_exhausted"
  | "plus_required"
  | "offline_fallback"
  | "entitlement_inactive";

export interface FeatureAccessDecision {
  allowed: boolean;
  feature: HearthlineFeatureKey;
  isSacredFree: boolean;
  reason: FeatureAccessReason;
  fallbackMode: "none" | "local_catalog";
  userMessage: string | null;
  remainingUnits: number | null;
  resetsAt: string | null;
}

export type LifecycleEvent =
  | { type: "start_trial"; productId: BillingSku; trialDays?: number }
  | { type: "activate_subscription"; productId: BillingSku; periodDays?: number }
  | { type: "enter_grace_period"; graceDays?: number }
  | { type: "recover_from_grace"; periodDays?: number }
  | { type: "expire" }
  | { type: "refund" }
  | { type: "revoke" }
  | { type: "reset_to_free" };

export interface PurchaseResult {
  ok: boolean;
  status: "purchased" | "cancelled" | "pending" | "unavailable" | "error";
  entitlement: EntitlementSnapshot;
  message: string;
}

export interface RestoreResult {
  ok: boolean;
  restored: boolean;
  entitlement: EntitlementSnapshot;
  message: string;
}

export interface QuotaConsumeResult {
  allowed: boolean;
  entitlement: EntitlementSnapshot;
  remaining: number;
  resetsAt: string;
  message: string | null;
}

export interface BillingAdapter {
  readonly provider: BillingProviderKind;
  readonly isMock: boolean;
  getEntitlement(): Promise<EntitlementSnapshot>;
  getProducts(): Promise<BillingProduct[]>;
  startTrial(sku: BillingSku): Promise<PurchaseResult>;
  purchase(sku: BillingSku): Promise<PurchaseResult>;
  restorePurchases(): Promise<RestoreResult>;
  consumeQuota(
    feature: CloudFeatureKey,
    cost?: number,
  ): Promise<QuotaConsumeResult>;
  applyLifecycleEvent?(event: LifecycleEvent): Promise<EntitlementSnapshot>;
  getManageSubscriptionUrl(): string;
  clearLocalState(): void;
}
