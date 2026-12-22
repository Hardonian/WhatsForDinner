import type {
  BillingProduct,
  BillingSku,
  CloudFeatureKey,
  PlanTier,
  SacredFreeFeatureKey,
} from "./types.ts";

export const HEARTHLINE_PACKAGE_NAME = "com.hardonian.whatsfordinner";

export const PLAY_MANAGE_SUBSCRIPTIONS_URL =
  "https://play.google.com/store/account/subscriptions?package=com.hardonian.whatsfordinner";

export const SACRED_FREE_PLEDGE =
  "Allergen safety and your 5 PM pick are always free.";

export const DEFAULT_TRIAL_DAYS = 7;
export const DEFAULT_GRACE_PERIOD_DAYS = 3;

export const SACRED_FREE_FEATURES: readonly SacredFreeFeatureKey[] = [
  "five_pm_pick",
  "fridge_board_basics",
  "pass_the_phone_duel",
  "allergen_safety",
] as const;

export const CLOUD_FEATURE_KEYS: readonly CloudFeatureKey[] = [
  "cloud_ai_recipes",
  "pantry_photo_scan",
  "family_cloud_sync",
  "remote_squad_duel",
  "kitchen_cosmetics",
] as const;

/**
 * Monthly quota defaults synchronized with:
 *   - `supabase/migrations/20261222000000_hearthline_billing.sql`
 *   - `supabase/functions/_shared/entitlementGuard.ts`
 *   - `scripts/check-unit-economics.mjs`
 */
export const MONTHLY_QUOTA_CAPS: Record<
  PlanTier,
  Record<CloudFeatureKey, number>
> = {
  free: {
    cloud_ai_recipes: 5,
    pantry_photo_scan: 3,
    family_cloud_sync: 0,
    remote_squad_duel: 0,
    kitchen_cosmetics: 0,
  },
  hearthline_plus: {
    cloud_ai_recipes: 80,
    pantry_photo_scan: 40,
    family_cloud_sync: 500,
    remote_squad_duel: 200,
    kitchen_cosmetics: 100,
  },
};

export interface CloudFeatureMeta {
  key: CloudFeatureKey;
  label: string;
  freeSummary: string;
  plusSummary: string;
  fallbackMessage: string;
}

export const CLOUD_FEATURE_META: Record<CloudFeatureKey, CloudFeatureMeta> = {
  cloud_ai_recipes: {
    key: "cloud_ai_recipes",
    label: "Cloud AI Recipe Ideas",
    freeSummary: "5 / month",
    plusSummary: "80 / month",
    fallbackMessage:
      "Using your local Hearthline catalog instead—your 5 PM picks, pantry, and allergen filters remain fully ready.",
  },
  pantry_photo_scan: {
    key: "pantry_photo_scan",
    label: "Fridge & Receipt Photo Scans",
    freeSummary: "3 / month",
    plusSummary: "40 / month",
    fallbackMessage:
      "Cloud photo scans are paused right now. Quick-add below and all local pantry picks still work offline.",
  },
  family_cloud_sync: {
    key: "family_cloud_sync",
    label: "Family Cloud Sync",
    freeSummary: "On-device only",
    plusSummary: "Multi-device sync",
    fallbackMessage:
      "Keeping your pantry, Fridge Board, and shopping list safely saved on this device.",
  },
  remote_squad_duel: {
    key: "remote_squad_duel",
    label: "Remote Squad Duel",
    freeSummary: "Pass-the-phone free",
    plusSummary: "Play across phones",
    fallbackMessage:
      "Pass-the-phone Squad Dinner Duel is always free and ready with union allergen blocking.",
  },
  kitchen_cosmetics: {
    key: "kitchen_cosmetics",
    label: "Hearthline+ Kitchen Cosmetics",
    freeSummary: "Earn via stamps",
    plusSummary: "Bonus themes & hats",
    fallbackMessage:
      "Your earned Passport stamps and classic kitchen looks remain unlocked.",
  },
};

export interface PricingConfigInput {
  monthlyDisplayPrice?: string;
  annualDisplayPrice?: string;
  isPlaceholder?: boolean;
}

export function buildBillingProducts(
  config: PricingConfigInput = {},
): BillingProduct[] {
  const monthly = config.monthlyDisplayPrice?.trim() || "$4.99/mo";
  const annual = config.annualDisplayPrice?.trim() || "$39.99/yr";
  const isPlaceholder = config.isPlaceholder ?? true;

  return [
    {
      sku: "hearthline_plus_annual",
      title: "Hearthline+ Annual",
      intervalLabel: "Yearly",
      displayPrice: annual,
      sublabel: "About $3.33/mo · 7-day free trial",
      badge: "Save 33%",
      isPlaceholderPrice: isPlaceholder,
    },
    {
      sku: "hearthline_plus_monthly",
      title: "Hearthline+ Monthly",
      intervalLabel: "Monthly",
      displayPrice: monthly,
      sublabel: "Billed monthly · Cancel anytime",
      isPlaceholderPrice: isPlaceholder,
    },
  ];
}

export function getPeriodDaysForSku(sku: BillingSku): number {
  return sku === "hearthline_plus_annual" ? 365 : 30;
}
