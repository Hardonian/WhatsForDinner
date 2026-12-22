import {
  Check,
  Cloud,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  CLOUD_FEATURE_META,
  SACRED_FREE_PLEDGE,
  formatEntitlementStatusLabel,
  type BillingProduct,
  type BillingSku,
  type CloudFeatureKey,
  type EntitlementSnapshot,
} from "../billing/index.ts";

interface HearthlinePlusSheetProps {
  open: boolean;
  entitlement: EntitlementSnapshot;
  products: BillingProduct[];
  isMockBilling: boolean;
  manageUrl: string;
  highlightedFeature?: CloudFeatureKey | null;
  onClose: () => void;
  onStartTrial: (sku: BillingSku) => Promise<string>;
  onPurchase: (sku: BillingSku) => Promise<string>;
  onRestorePurchases: () => Promise<string>;
}

const COMPARISON_ROWS: Array<{
  feature: string;
  free: string;
  plus: string;
  sacred?: boolean;
}> = [
  {
    feature: "1-tap 5 PM Pick",
    free: "Always free",
    plus: "Included",
    sacred: true,
  },
  {
    feature: "Allergen safety & fail-closed filters",
    free: "Always free",
    plus: "Included",
    sacred: true,
  },
  {
    feature: "Fridge Board basics & rescue nudges",
    free: "Always free",
    plus: "Included",
    sacred: true,
  },
  {
    feature: "Pass-the-phone Squad Duel",
    free: "Always free",
    plus: "Included",
    sacred: true,
  },
  {
    feature: "Cloud AI recipe ideas",
    free: CLOUD_FEATURE_META.cloud_ai_recipes.freeSummary,
    plus: CLOUD_FEATURE_META.cloud_ai_recipes.plusSummary,
  },
  {
    feature: "Fridge & receipt photo scans",
    free: CLOUD_FEATURE_META.pantry_photo_scan.freeSummary,
    plus: CLOUD_FEATURE_META.pantry_photo_scan.plusSummary,
  },
  {
    feature: "Family cloud sync",
    free: CLOUD_FEATURE_META.family_cloud_sync.freeSummary,
    plus: CLOUD_FEATURE_META.family_cloud_sync.plusSummary,
  },
  {
    feature: "Remote Squad Duel",
    free: CLOUD_FEATURE_META.remote_squad_duel.freeSummary,
    plus: CLOUD_FEATURE_META.remote_squad_duel.plusSummary,
  },
  {
    feature: "Kitchen cosmetics",
    free: CLOUD_FEATURE_META.kitchen_cosmetics.freeSummary,
    plus: CLOUD_FEATURE_META.kitchen_cosmetics.plusSummary,
  },
];

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function HearthlinePlusSheet({
  open,
  entitlement,
  products,
  isMockBilling,
  manageUrl,
  highlightedFeature,
  onClose,
  onStartTrial,
  onPurchase,
  onRestorePurchases,
}: HearthlinePlusSheetProps) {
  const [selectedSku, setSelectedSku] = useState<BillingSku>(
    "hearthline_plus_annual",
  );
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!open) return null;

  const isPlusActive =
    entitlement.tier === "hearthline_plus" &&
    (entitlement.status === "active" ||
      entitlement.status === "trial" ||
      entitlement.status === "grace_period");

  const statusLabel = formatEntitlementStatusLabel(entitlement.status);
  const expiresLabel = formatShortDate(entitlement.expiresAt);
  const graceLabel = formatShortDate(entitlement.graceEndsAt);
  const selectedProduct =
    products.find((p) => p.sku === selectedSku) ?? products[0];

  const aiQuota = entitlement.quotas.cloud_ai_recipes;
  const scanQuota = entitlement.quotas.pantry_photo_scan;
  const highlightedMeta = highlightedFeature
    ? CLOUD_FEATURE_META[highlightedFeature]
    : null;

  const runAction = async (fn: () => Promise<string>) => {
    setWorking(true);
    setFeedback(null);
    try {
      const msg = await fn();
      setFeedback(msg);
    } catch {
      setFeedback(
        "Could not reach billing right now. Your local pantry, Fridge Board, and 5 PM picks remain ready.",
      );
    } finally {
      setWorking(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="hearthline-plus-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="max-h-[90dvh] w-full max-w-[430px] overflow-y-auto rounded-t-3xl bg-paper p-5 shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900 ring-1 ring-emerald-200">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>Optional Cloud Extras</span>
            </span>
            <h2
              id="hearthline-plus-title"
              className="mt-1 text-lg font-bold text-ink"
            >
              Hearthline+
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Hearthline Plus"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface text-ink ring-1 ring-stone-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3.5 space-y-3.5">
          {/* Sacred Free Pledge Banner */}
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-900"
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-bold text-emerald-900">
                  {SACRED_FREE_PLEDGE}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-emerald-800">
                  Zero ads, zero launch pop-ups, and zero locked safety filters.
                  Hearthline+ strictly funds optional cloud AI, vision scanning,
                  and multi-device family sync.
                </p>
              </div>
            </div>
          </section>

          {/* Highlighted Cloud Feature Context (if opened from a badged cloud feature) */}
          {highlightedMeta && (
            <section className="rounded-2xl border border-line bg-surface p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <Cloud className="h-3.5 w-3.5 text-herb" aria-hidden="true" />
                <span>{highlightedMeta.label}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {highlightedMeta.fallbackMessage}
              </p>
            </section>
          )}

          {/* Current Plan & Quota Summary */}
          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                Current Status
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  entitlement.status === "grace_period"
                    ? "bg-amber-100 text-amber-950"
                    : isPlusActive
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-stone-100 text-ink"
                }`}
              >
                {statusLabel}
              </span>
            </div>

            {entitlement.status === "grace_period" && (
              <p className="mt-2 rounded-xl bg-amber-50 p-2.5 text-xs font-medium text-amber-950">
                Payment renewal needs attention
                {graceLabel ? ` before ${graceLabel}` : ""}. Your cloud features
                stay active during Google Play&apos;s grace period, and your
                local data is always safe.
              </p>
            )}

            {(entitlement.status === "expired" ||
              entitlement.status === "refunded" ||
              entitlement.status === "revoked") && (
              <p className="mt-2 rounded-xl bg-stone-100 p-2.5 text-xs text-muted">
                Your membership ended ({entitlement.status}). Nothing in your
                pantry, Fridge Board, or allergen profile was removed.
              </p>
            )}

            {isPlusActive && expiresLabel && entitlement.status !== "grace_period" && (
              <p className="mt-1.5 text-xs text-muted">
                {entitlement.status === "trial" ? "Trial ends" : "Renews"}{" "}
                {expiresLabel}.
              </p>
            )}

            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-paper p-2.5 ring-1 ring-stone-200">
                <span className="block text-[11px] font-medium text-muted">
                  Cloud AI Recipes
                </span>
                <strong className="mt-0.5 block text-sm text-ink">
                  {aiQuota.remaining} / {aiQuota.limit} left
                </strong>
              </div>
              <div className="rounded-xl bg-paper p-2.5 ring-1 ring-stone-200">
                <span className="block text-[11px] font-medium text-muted">
                  Photo Scans
                </span>
                <strong className="mt-0.5 block text-sm text-ink">
                  {scanQuota.remaining} / {scanQuota.limit} left
                </strong>
              </div>
            </div>
          </section>

          {/* Free vs. Hearthline+ Comparison Table */}
          <section
            aria-label="Free versus Hearthline Plus comparison"
            className="overflow-hidden rounded-2xl border border-line bg-surface"
          >
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-stone-50 text-ink">
                  <th scope="col" className="px-3 py-2.5 font-bold">
                    Feature
                  </th>
                  <th scope="col" className="px-2 py-2.5 font-bold">
                    Free
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-bold text-herb">
                    Plus
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature}>
                    <td className="px-3 py-2 font-medium text-ink">
                      {row.feature}
                    </td>
                    <td className="px-2 py-2 text-muted">
                      {row.sacred ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-herb">
                          <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {row.free}
                        </span>
                      ) : (
                        row.free
                      )}
                    </td>
                    <td className="px-3 py-2 font-semibold text-ink">
                      {row.plus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Config-Driven Plan Selector */}
          <section aria-label="Hearthline Plus plans" className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {products.map((product) => {
                const selected = product.sku === selectedSku;
                return (
                  <button
                    key={product.sku}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedSku(product.sku)}
                    className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                      selected
                        ? "border-herb bg-emerald-50 ring-1 ring-herb"
                        : "border-line bg-surface"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-bold text-ink">
                        {product.intervalLabel}
                      </span>
                      {product.badge && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                          {product.badge}
                        </span>
                      )}
                    </div>
                    <strong className="mt-1 text-base font-bold text-ink">
                      {product.displayPrice}
                    </strong>
                    <span className="mt-0.5 text-[11px] leading-snug text-muted">
                      {product.sublabel}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedProduct?.isPlaceholderPrice && (
              <p className="text-[11px] text-muted">
                {isMockBilling
                  ? "Preview placeholder pricing (offline prototype mode—no real charge will be made)."
                  : "Placeholder pricing shown until Google Play Billing returns localized store prices."}
              </p>
            )}

            {!isPlusActive ? (
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  disabled={working}
                  onClick={() =>
                    void runAction(() => onStartTrial(selectedSku))
                  }
                  className="min-h-[48px] w-full rounded-2xl bg-primary px-4 text-sm font-semibold text-white shadow-xs disabled:opacity-60"
                >
                  {working
                    ? "Updating..."
                    : `Start 7-Day Trial (${selectedProduct?.displayPrice ?? "$39.99/yr"})`}
                </button>
                <button
                  type="button"
                  disabled={working}
                  onClick={() => void runAction(() => onPurchase(selectedSku))}
                  className="min-h-[44px] w-full rounded-2xl border border-stone-200 bg-surface px-4 text-xs font-semibold text-ink disabled:opacity-60"
                >
                  Subscribe Directly ({selectedProduct?.displayPrice})
                </button>
              </div>
            ) : (
              <a
                href={manageUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-surface px-4 text-xs font-semibold text-ink"
              >
                <span>Manage or Cancel in Google Play</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}

            <button
              type="button"
              disabled={working}
              onClick={() => void runAction(() => onRestorePurchases())}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-line bg-paper px-4 text-xs font-semibold text-ink disabled:opacity-60"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restore Purchases</span>
            </button>

            {feedback && (
              <p
                role="status"
                aria-live="polite"
                className="rounded-xl bg-surface p-2.5 text-xs font-medium text-ink ring-1 ring-line"
              >
                {feedback}
              </p>
            )}
          </section>

          {/* Plain-language Play Billing cancel & grace-period disclosure */}
          <p className="text-[11px] leading-relaxed text-muted">
            Cancel anytime in Google Play Subscriptions at least 24 hours before
            renewal. If a renewal payment fails, Google Play provides a short
            grace period to update your payment method before cloud extras
            pause. If your plan expires or is refunded, Hearthline falls back to
            your local catalog without deleting your pantry, Fridge Board, or
            allergen rules.
          </p>
        </div>
      </div>
    </div>
  );
}
