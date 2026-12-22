import { MobileError } from "../adapters/types.ts";
import {
  HEARTHLINE_PACKAGE_NAME,
  PLAY_MANAGE_SUBSCRIPTIONS_URL,
  buildBillingProducts,
  type PricingConfigInput,
} from "./config.ts";
import {
  buildQuotaBuckets,
  createFreeEntitlementSnapshot,
  resolveEffectiveEntitlement,
} from "./stateMachine.ts";
import type {
  BillingAdapter,
  BillingProduct,
  BillingSku,
  CloudFeatureKey,
  EntitlementSnapshot,
  EntitlementStatus,
  PlanTier,
  PurchaseResult,
  QuotaConsumeResult,
  RestoreResult,
} from "./types.ts";

/**
 * Typed native bridge seam compatible with `@capacitor-community/billing`
 * or `@revenuecat/purchases-capacitor`. Inject once native plugins are added
 * during post-launch billing activation.
 */
export interface NativePlayPurchaseToken {
  packageName: string;
  productId: BillingSku;
  purchaseToken: string;
}

export interface NativePlayBillingBridge {
  queryProducts(skus: BillingSku[]): Promise<BillingProduct[]>;
  purchaseSubscription(
    sku: BillingSku,
  ): Promise<
    | { status: "purchased"; receipt: NativePlayPurchaseToken }
    | { status: "cancelled" }
    | { status: "pending" }
  >;
  queryActivePurchases(): Promise<NativePlayPurchaseToken[]>;
}

export interface ServerVerifiedEntitlementPayload {
  verified: boolean;
  entitlement: {
    effectiveTier: PlanTier;
    effectiveStatus: Exclude<EntitlementStatus, "free"> | "free";
    storeProductId: BillingSku | null;
    expiresAt: string | null;
    graceEndsAt: string | null;
  };
}

export interface PlayBillingAdapterOptions {
  supabaseUrl: string;
  publishableKey: string;
  accessToken: () => Promise<string>;
  bridge?: NativePlayBillingBridge;
  providerKind?: "play_billing" | "revenuecat";
  pricing?: PricingConfigInput;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

/**
 * Production Google Play Billing / RevenueCat adapter seam.
 *
 * Security invariants:
 *   - NEVER trusts local purchase state alone: every purchase/restore receipt
 *     is verified server-side via `POST /functions/v1/verify-play-purchase`
 *     using the signed-in user's Supabase Bearer JWT.
 *   - NEVER sends client-supplied tier or entitlement headers.
 *   - Fails closed to Free tier (while preserving all Sacred Free invariants)
 *     if native billing plugin or server verification is unavailable.
 */
export function createPlayBillingAdapter(
  options: PlayBillingAdapterOptions,
): BillingAdapter {
  const origin = options.supabaseUrl.replace(/\/+$/, "");
  const fetcher = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => Date.now());
  const providerKind = options.providerKind ?? "play_billing";
  const fallbackProducts = buildBillingProducts({
    ...options.pricing,
    isPlaceholder: true,
  });

  let cachedSnapshot: EntitlementSnapshot = createFreeEntitlementSnapshot(
    now(),
    providerKind,
  );

  async function verifyReceiptOnServer(
    receipt: NativePlayPurchaseToken,
  ): Promise<EntitlementSnapshot> {
    const jwt = await options.accessToken();
    const res = await fetcher(`${origin}/functions/v1/verify-play-purchase`, {
      method: "POST",
      headers: {
        apikey: options.publishableKey,
        Authorization: `Bearer ${jwt}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        packageName: receipt.packageName || HEARTHLINE_PACKAGE_NAME,
        productId: receipt.productId,
        purchaseToken: receipt.purchaseToken,
        provider: providerKind === "revenuecat" ? "revenuecat" : "google_play",
      }),
    });

    if (!res.ok) {
      let code = "verification_failed";
      let message = `Purchase verification failed (HTTP ${res.status})`;
      try {
        const body = (await res.json()) as { code?: string; message?: string };
        if (body.code) code = body.code;
        if (body.message) message = body.message;
      } catch {
        // Keep generic message on non-JSON failure.
      }
      throw new MobileError(res.status, message, code);
    }

    const payload = (await res.json()) as ServerVerifiedEntitlementPayload;
    const ent = payload.entitlement;
    const status: EntitlementStatus =
      ent.effectiveTier === "free" && ent.effectiveStatus === "active"
        ? "free"
        : ent.effectiveStatus;

    const nowMs = now();
    cachedSnapshot = resolveEffectiveEntitlement(
      {
        tier: ent.effectiveTier,
        status,
        productId: ent.storeProductId,
        expiresAt: ent.expiresAt,
        graceEndsAt: ent.graceEndsAt,
        updatedAt: new Date(nowMs).toISOString(),
        provider: providerKind,
        quotas: buildQuotaBuckets(ent.effectiveTier, cachedSnapshot.quotas, nowMs),
      },
      nowMs,
    );
    return structuredClone(cachedSnapshot);
  }

  return {
    provider: providerKind,
    isMock: false,

    async getEntitlement(): Promise<EntitlementSnapshot> {
      const resolved = resolveEffectiveEntitlement(cachedSnapshot, now());
      cachedSnapshot = resolved;
      return structuredClone(resolved);
    },

    async getProducts(): Promise<BillingProduct[]> {
      if (!options.bridge) {
        return structuredClone(fallbackProducts);
      }
      try {
        const liveProducts = await options.bridge.queryProducts([
          "hearthline_plus_annual",
          "hearthline_plus_monthly",
        ]);
        return liveProducts.length > 0
          ? liveProducts
          : structuredClone(fallbackProducts);
      } catch {
        return structuredClone(fallbackProducts);
      }
    },

    async startTrial(sku: BillingSku): Promise<PurchaseResult> {
      // On Google Play Billing, free trials are attached as base-plan offers on the SKU.
      return this.purchase(sku);
    },

    async purchase(sku: BillingSku): Promise<PurchaseResult> {
      if (!options.bridge) {
        return {
          ok: false,
          status: "unavailable",
          entitlement: await this.getEntitlement(),
          message:
            "Google Play Billing is not active in this build yet. All core Hearthline features remain free.",
        };
      }
      try {
        const result = await options.bridge.purchaseSubscription(sku);
        if (result.status === "cancelled") {
          return {
            ok: false,
            status: "cancelled",
            entitlement: await this.getEntitlement(),
            message: "Purchase canceled. No charge was made.",
          };
        }
        if (result.status === "pending") {
          return {
            ok: false,
            status: "pending",
            entitlement: await this.getEntitlement(),
            message:
              "Google Play payment is pending confirmation. Cloud features will unlock automatically once confirmed.",
          };
        }
        const verified = await verifyReceiptOnServer(result.receipt);
        return {
          ok: true,
          status: "purchased",
          entitlement: verified,
          message: "Welcome to Hearthline+! Your membership is active.",
        };
      } catch (error) {
        const msg =
          error instanceof Error
            ? error.message
            : "Could not complete purchase right now.";
        return {
          ok: false,
          status: "error",
          entitlement: await this.getEntitlement(),
          message: msg,
        };
      }
    },

    async restorePurchases(): Promise<RestoreResult> {
      if (!options.bridge) {
        return {
          ok: false,
          restored: false,
          entitlement: await this.getEntitlement(),
          message:
            "Google Play Billing is not connected in this build. Free features remain fully available.",
        };
      }
      const receipts = await options.bridge.queryActivePurchases();
      if (!receipts.length) {
        cachedSnapshot = createFreeEntitlementSnapshot(now(), providerKind);
        return {
          ok: true,
          restored: false,
          entitlement: structuredClone(cachedSnapshot),
          message: "No active Google Play subscription found for this account.",
        };
      }
      const verified = await verifyReceiptOnServer(receipts[0]);
      const restored = verified.tier === "hearthline_plus";
      return {
        ok: true,
        restored,
        entitlement: verified,
        message: restored
          ? "Hearthline+ restored from Google Play."
          : "Subscription found but is no longer active. Free features remain ready.",
      };
    },

    async consumeQuota(
      feature: CloudFeatureKey,
    ): Promise<QuotaConsumeResult> {
      // Authoritative quota enforcement runs server-side inside Supabase Edge Functions
      // via `consume_compute_quota` RPC. Client reads current snapshot for display only.
      const current = await this.getEntitlement();
      const bucket = current.quotas[feature];
      return {
        allowed: bucket.remaining > 0,
        entitlement: current,
        remaining: bucket.remaining,
        resetsAt: bucket.resetsAt,
        message: null,
      };
    },

    getManageSubscriptionUrl(): string {
      return PLAY_MANAGE_SUBSCRIPTIONS_URL;
    },

    clearLocalState(): void {
      cachedSnapshot = createFreeEntitlementSnapshot(now(), providerKind);
    },
  };
}
