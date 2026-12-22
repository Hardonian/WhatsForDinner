import {
  CLOUD_FEATURE_KEYS,
  CLOUD_FEATURE_META,
  DEFAULT_GRACE_PERIOD_DAYS,
  DEFAULT_TRIAL_DAYS,
  MONTHLY_QUOTA_CAPS,
  SACRED_FREE_FEATURES,
  getPeriodDaysForSku,
} from "./config.ts";
import type {
  BillingProviderKind,
  CloudFeatureKey,
  EntitlementSnapshot,
  EntitlementStatus,
  FeatureAccessDecision,
  HearthlineFeatureKey,
  LifecycleEvent,
  PlanTier,
  QuotaBucket,
  SacredFreeFeatureKey,
} from "./types.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

export function nextUtcMonthResetIso(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1, 0, 0, 0, 0),
  ).toISOString();
}

export function buildQuotaBuckets(
  tier: PlanTier,
  existing?: Partial<Record<CloudFeatureKey, Partial<QuotaBucket>>>,
  nowMs: number = Date.now(),
): Record<CloudFeatureKey, QuotaBucket> {
  const resetsAt = nextUtcMonthResetIso(nowMs);
  const caps = MONTHLY_QUOTA_CAPS[tier];
  const result = {} as Record<CloudFeatureKey, QuotaBucket>;

  for (const action of CLOUD_FEATURE_KEYS) {
    const prev = existing?.[action];
    // Reset monthly usage cleanly when the UTC billing period rolls over.
    const sameCycle =
      typeof prev?.resetsAt === "string" &&
      Date.parse(prev.resetsAt) > nowMs;
    const used =
      sameCycle && typeof prev?.used === "number" && prev.used >= 0
        ? Math.floor(prev.used)
        : 0;
    const limit = caps[action];
    result[action] = {
      action,
      used,
      limit,
      remaining: Math.max(0, limit - used),
      resetsAt: sameCycle && prev?.resetsAt ? prev.resetsAt : resetsAt,
    };
  }

  return result;
}

export function createFreeEntitlementSnapshot(
  nowMs: number = Date.now(),
  provider: BillingProviderKind = "mock",
): EntitlementSnapshot {
  return {
    tier: "free",
    status: "free",
    productId: null,
    expiresAt: null,
    graceEndsAt: null,
    updatedAt: new Date(nowMs).toISOString(),
    provider,
    quotas: buildQuotaBuckets("free", undefined, nowMs),
  };
}

export function isSacredFreeFeature(
  feature: HearthlineFeatureKey,
): feature is SacredFreeFeatureKey {
  return (SACRED_FREE_FEATURES as readonly string[]).includes(feature);
}

/**
 * Resolves time-dependent entitlement transitions (e.g. trial/active expiring
 * into grace_period or expired, grace_period expiring into expired).
 * Never mutates the input snapshot.
 */
export function resolveEffectiveEntitlement(
  snapshot: EntitlementSnapshot,
  nowMs: number = Date.now(),
): EntitlementSnapshot {
  const expiresMs = snapshot.expiresAt ? Date.parse(snapshot.expiresAt) : null;
  const graceEndsMs = snapshot.graceEndsAt
    ? Date.parse(snapshot.graceEndsAt)
    : null;

  let effectiveTier: PlanTier = snapshot.tier;
  let effectiveStatus: EntitlementStatus = snapshot.status;

  if (
    snapshot.status === "free" ||
    snapshot.status === "expired" ||
    snapshot.status === "refunded" ||
    snapshot.status === "revoked"
  ) {
    effectiveTier = "free";
  } else if (snapshot.status === "active" || snapshot.status === "trial") {
    if (expiresMs !== null && !Number.isNaN(expiresMs) && expiresMs <= nowMs) {
      if (
        graceEndsMs !== null &&
        !Number.isNaN(graceEndsMs) &&
        graceEndsMs > nowMs
      ) {
        effectiveTier = "hearthline_plus";
        effectiveStatus = "grace_period";
      } else {
        effectiveTier = "free";
        effectiveStatus = "expired";
      }
    } else {
      effectiveTier = "hearthline_plus";
    }
  } else if (snapshot.status === "grace_period") {
    if (
      graceEndsMs !== null &&
      !Number.isNaN(graceEndsMs) &&
      graceEndsMs > nowMs
    ) {
      effectiveTier = "hearthline_plus";
    } else {
      effectiveTier = "free";
      effectiveStatus = "expired";
    }
  }

  return {
    ...snapshot,
    tier: effectiveTier,
    status: effectiveStatus,
    quotas: buildQuotaBuckets(effectiveTier, snapshot.quotas, nowMs),
  };
}

/**
 * Deterministic client lifecycle state machine covering:
 *   free <-> trial -> active -> grace_period -> expired / refunded / revoked
 */
export function transitionEntitlement(
  current: EntitlementSnapshot,
  event: LifecycleEvent,
  nowMs: number = Date.now(),
): EntitlementSnapshot {
  const nowIso = new Date(nowMs).toISOString();

  switch (event.type) {
    case "start_trial": {
      const days = event.trialDays ?? DEFAULT_TRIAL_DAYS;
      return {
        ...current,
        tier: "hearthline_plus",
        status: "trial",
        productId: event.productId,
        expiresAt: new Date(nowMs + days * DAY_MS).toISOString(),
        graceEndsAt: null,
        updatedAt: nowIso,
        quotas: buildQuotaBuckets("hearthline_plus", current.quotas, nowMs),
      };
    }

    case "activate_subscription": {
      const days = event.periodDays ?? getPeriodDaysForSku(event.productId);
      return {
        ...current,
        tier: "hearthline_plus",
        status: "active",
        productId: event.productId,
        expiresAt: new Date(nowMs + days * DAY_MS).toISOString(),
        graceEndsAt: null,
        updatedAt: nowIso,
        quotas: buildQuotaBuckets("hearthline_plus", current.quotas, nowMs),
      };
    }

    case "enter_grace_period": {
      const days = event.graceDays ?? DEFAULT_GRACE_PERIOD_DAYS;
      return {
        ...current,
        tier: "hearthline_plus",
        status: "grace_period",
        expiresAt: current.expiresAt ?? nowIso,
        graceEndsAt: new Date(nowMs + days * DAY_MS).toISOString(),
        updatedAt: nowIso,
        quotas: buildQuotaBuckets("hearthline_plus", current.quotas, nowMs),
      };
    }

    case "recover_from_grace": {
      const sku = current.productId ?? "hearthline_plus_monthly";
      const days = event.periodDays ?? getPeriodDaysForSku(sku);
      return {
        ...current,
        tier: "hearthline_plus",
        status: "active",
        productId: sku,
        expiresAt: new Date(nowMs + days * DAY_MS).toISOString(),
        graceEndsAt: null,
        updatedAt: nowIso,
        quotas: buildQuotaBuckets("hearthline_plus", current.quotas, nowMs),
      };
    }

    case "expire":
      return {
        ...current,
        tier: "free",
        status: "expired",
        graceEndsAt: null,
        updatedAt: nowIso,
        quotas: buildQuotaBuckets("free", current.quotas, nowMs),
      };

    case "refund":
      return {
        ...current,
        tier: "free",
        status: "refunded",
        expiresAt: nowIso,
        graceEndsAt: null,
        updatedAt: nowIso,
        quotas: buildQuotaBuckets("free", current.quotas, nowMs),
      };

    case "revoke":
      return {
        ...current,
        tier: "free",
        status: "revoked",
        expiresAt: nowIso,
        graceEndsAt: null,
        updatedAt: nowIso,
        quotas: buildQuotaBuckets("free", current.quotas, nowMs),
      };

    case "reset_to_free":
      return createFreeEntitlementSnapshot(nowMs, current.provider);
  }
}

export function consumeLocalQuota(
  snapshot: EntitlementSnapshot,
  feature: CloudFeatureKey,
  cost = 1,
  nowMs: number = Date.now(),
): { allowed: boolean; next: EntitlementSnapshot; remaining: number; resetsAt: string } {
  const resolved = resolveEffectiveEntitlement(snapshot, nowMs);
  const bucket = resolved.quotas[feature];

  if (!Number.isSafeInteger(cost) || cost <= 0) {
    return {
      allowed: false,
      next: resolved,
      remaining: bucket.remaining,
      resetsAt: bucket.resetsAt,
    };
  }

  if (bucket.used + cost > bucket.limit) {
    return {
      allowed: false,
      next: resolved,
      remaining: bucket.remaining,
      resetsAt: bucket.resetsAt,
    };
  }

  const nextUsed = bucket.used + cost;
  const nextRemaining = Math.max(0, bucket.limit - nextUsed);
  const next: EntitlementSnapshot = {
    ...resolved,
    updatedAt: new Date(nowMs).toISOString(),
    quotas: {
      ...resolved.quotas,
      [feature]: {
        ...bucket,
        used: nextUsed,
        remaining: nextRemaining,
      },
    },
  };

  return {
    allowed: true,
    next,
    remaining: nextRemaining,
    resetsAt: bucket.resetsAt,
  };
}

/**
 * Evaluates access to any Hearthline feature.
 *
 * Sacred Free Invariants (`five_pm_pick`, `fridge_board_basics`,
 * `pass_the_phone_duel`, `allergen_safety`) ALWAYS return `allowed: true`
 * across every tier, status (including expired/refunded/revoked), quota=0,
 * and offline state.
 *
 * Compute/cloud features degrade cleanly to `fallbackMode: "local_catalog"`
 * with clear user messaging—never losing local pantry/fridge data.
 */
export function evaluateFeatureAccess(
  snapshot: EntitlementSnapshot,
  feature: HearthlineFeatureKey,
  options: { isOnline?: boolean; nowMs?: number } = {},
): FeatureAccessDecision {
  if (isSacredFreeFeature(feature)) {
    return {
      allowed: true,
      feature,
      isSacredFree: true,
      reason: "sacred_free",
      fallbackMode: "none",
      userMessage: null,
      remainingUnits: null,
      resetsAt: null,
    };
  }

  const nowMs = options.nowMs ?? Date.now();
  const isOnline = options.isOnline ?? true;
  const resolved = resolveEffectiveEntitlement(snapshot, nowMs);
  const bucket = resolved.quotas[feature];
  const meta = CLOUD_FEATURE_META[feature];

  if (!isOnline) {
    return {
      allowed: false,
      feature,
      isSacredFree: false,
      reason: "offline_fallback",
      fallbackMode: "local_catalog",
      userMessage: `Offline mode: ${meta.fallbackMessage}`,
      remainingUnits: bucket.remaining,
      resetsAt: bucket.resetsAt,
    };
  }

  if (
    resolved.status === "expired" ||
    resolved.status === "refunded" ||
    resolved.status === "revoked"
  ) {
    // Expired/revoked users still retain Free-tier monthly quota for metered features
    // if remaining > 0, and degrade cleanly to local catalog if limit === 0 or remaining === 0.
    if (bucket.limit === 0) {
      return {
        allowed: false,
        feature,
        isSacredFree: false,
        reason: "entitlement_inactive",
        fallbackMode: "local_catalog",
        userMessage: `Hearthline+ is ${resolved.status}. ${meta.fallbackMessage}`,
        remainingUnits: 0,
        resetsAt: bucket.resetsAt,
      };
    }
    if (bucket.remaining <= 0) {
      return {
        allowed: false,
        feature,
        isSacredFree: false,
        reason: "quota_exhausted",
        fallbackMode: "local_catalog",
        userMessage: `Monthly free quota reached (${bucket.limit}/${bucket.limit}). ${meta.fallbackMessage}`,
        remainingUnits: 0,
        resetsAt: bucket.resetsAt,
      };
    }
    return {
      allowed: true,
      feature,
      isSacredFree: false,
      reason: "entitled",
      fallbackMode: "none",
      userMessage: null,
      remainingUnits: bucket.remaining,
      resetsAt: bucket.resetsAt,
    };
  }

  if (bucket.limit === 0) {
    return {
      allowed: false,
      feature,
      isSacredFree: false,
      reason: "plus_required",
      fallbackMode: "local_catalog",
      userMessage: `${meta.label} is part of Hearthline+. ${meta.fallbackMessage}`,
      remainingUnits: 0,
      resetsAt: bucket.resetsAt,
    };
  }

  if (bucket.remaining <= 0) {
    return {
      allowed: false,
      feature,
      isSacredFree: false,
      reason: "quota_exhausted",
      fallbackMode: "local_catalog",
      userMessage: `Monthly cloud limit reached (${bucket.limit}/${bucket.limit}). ${meta.fallbackMessage}`,
      remainingUnits: 0,
      resetsAt: bucket.resetsAt,
    };
  }

  return {
    allowed: true,
    feature,
    isSacredFree: false,
    reason: "entitled",
    fallbackMode: "none",
    userMessage: null,
    remainingUnits: bucket.remaining,
    resetsAt: bucket.resetsAt,
  };
}

export function formatEntitlementStatusLabel(
  status: EntitlementStatus,
): string {
  switch (status) {
    case "free":
      return "Free";
    case "trial":
      return "Hearthline+ Trial";
    case "active":
      return "Hearthline+ Active";
    case "grace_period":
      return "Grace Period";
    case "expired":
      return "Expired (Free)";
    case "refunded":
      return "Refunded (Free)";
    case "revoked":
      return "Revoked (Free)";
  }
}
