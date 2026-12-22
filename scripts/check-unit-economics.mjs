#!/usr/bin/env node
/**
 * Hearthline Unit-Economics Margin Gate (`scripts/check-unit-economics.mjs`)
 *
 * Models:
 *   - Google Play 15% service fee tier (first $1M small-business / subscription tier)
 *   - Estimated LLM & vision token costs per metered action
 *   - Supabase database, realtime, storage & egress overhead
 *   - Allergen-isolated `ai_response_cache` hit-rate savings vs. 0% uncached worst case
 *
 * Hard Gate:
 *   Exits with code 1 if ANY default Hearthline+ monthly quota cap combination
 *   produces negative gross margin under worst-case 100% uncached power-user usage
 *   (checked across Monthly, Annual-equivalent, and Blended subscription revenue).
 *
 * Usage:
 *   node scripts/check-unit-economics.mjs
 *   UE_PLAY_FEE_RATE=0.30 node scripts/check-unit-economics.mjs
 */

import path from "node:path";
import { fileURLToPath } from "node:url";

function envNum(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Default configurable cost & quota model.
 * Monthly quota caps are kept 1:1 with:
 *   - `supabase/migrations/20261222000000_hearthline_billing.sql`
 *   - `supabase/functions/_shared/entitlementGuard.ts`
 *   - `mobile-mvp/src/billing/config.ts`
 */
export function buildDefaultCostModel(overrides = {}) {
  const base = {
    playFeeRate: envNum("UE_PLAY_FEE_RATE", 0.15),
    monthlyPriceUsd: envNum("UE_MONTHLY_PRICE_USD", 4.99),
    annualPriceUsd: envNum("UE_ANNUAL_PRICE_USD", 39.99),
    annualSubscriberShare: envNum("UE_ANNUAL_SHARE", 0.4),

    // LLM & Vision token pricing (USD per 1M tokens — Gemini 2.5 Flash / GPT-4o-mini class)
    llmInputUsdPer1M: envNum("UE_LLM_INPUT_USD_PER_1M", 0.30),
    llmOutputUsdPer1M: envNum("UE_LLM_OUTPUT_USD_PER_1M", 2.50),
    visionInputUsdPer1M: envNum("UE_VISION_INPUT_USD_PER_1M", 0.50),
    visionOutputUsdPer1M: envNum("UE_VISION_OUTPUT_USD_PER_1M", 2.50),

    // Estimated tokens & edge/storage overhead per single uncached action
    actions: {
      cloud_ai_recipes: {
        inputTokens: 1400,
        outputTokens: 900,
        edgeAndEgressUsd: 0.0004,
        expectedCacheHitRate: envNum("UE_RECIPE_CACHE_HIT_RATE", 0.35),
        expectedUtilization: 0.45,
      },
      pantry_photo_scan: {
        inputTokens: 2400, // image tokens + extraction prompt
        outputTokens: 650,
        edgeAndEgressUsd: 0.006, // image upload egress + vision decode overhead
        expectedCacheHitRate: envNum("UE_SCAN_CACHE_HIT_RATE", 0.10),
        expectedUtilization: 0.40,
      },
      family_cloud_sync: {
        inputTokens: 0,
        outputTokens: 0,
        edgeAndEgressUsd: 0.00025, // PostgREST + egress per sync op
        expectedCacheHitRate: 0,
        expectedUtilization: 0.35,
      },
      remote_squad_duel: {
        inputTokens: 0,
        outputTokens: 0,
        edgeAndEgressUsd: 0.0005, // Realtime broadcast + Edge Function state op
        expectedCacheHitRate: 0,
        expectedUtilization: 0.30,
      },
      kitchen_cosmetics: {
        inputTokens: 0,
        outputTokens: 0,
        edgeAndEgressUsd: 0.0001, // Cached asset metadata / entitlement sync
        expectedCacheHitRate: 0.5,
        expectedUtilization: 0.25,
      },
    },

    // Fixed Supabase storage, auth, & egress overhead per active user / month
    fixedInfraUsdPerActiveUser: {
      free: envNum("UE_FIXED_INFRA_FREE_USD", 0.015),
      hearthline_plus: envNum("UE_FIXED_INFRA_PLUS_USD", 0.08),
    },

    // Default monthly quota caps per tier
    quotaCaps: {
      free: {
        cloud_ai_recipes: envNum("UE_FREE_AI_CAP", 5),
        pantry_photo_scan: envNum("UE_FREE_SCAN_CAP", 3),
        family_cloud_sync: 0,
        remote_squad_duel: 0,
        kitchen_cosmetics: 0,
      },
      hearthline_plus: {
        cloud_ai_recipes: envNum("UE_PLUS_AI_CAP", 80),
        pantry_photo_scan: envNum("UE_PLUS_SCAN_CAP", 40),
        family_cloud_sync: envNum("UE_PLUS_SYNC_CAP", 500),
        remote_squad_duel: envNum("UE_PLUS_DUEL_CAP", 200),
        kitchen_cosmetics: envNum("UE_PLUS_COSMETICS_CAP", 100),
      },
    },

    // Hard margin floor under worst-case 100% uncached power-user usage (> 0%)
    minWorstCaseMarginFloor: envNum("UE_MIN_WORST_CASE_MARGIN_FLOOR", 0.0),
  };

  return {
    ...base,
    ...overrides,
    actions: { ...base.actions, ...(overrides.actions ?? {}) },
    fixedInfraUsdPerActiveUser: {
      ...base.fixedInfraUsdPerActiveUser,
      ...(overrides.fixedInfraUsdPerActiveUser ?? {}),
    },
    quotaCaps: {
      free: { ...base.quotaCaps.free, ...(overrides.quotaCaps?.free ?? {}) },
      hearthline_plus: {
        ...base.quotaCaps.hearthline_plus,
        ...(overrides.quotaCaps?.hearthline_plus ?? {}),
      },
    },
  };
}

export function computeActionUnitCostUsd(actionName, model) {
  const spec = model.actions[actionName];
  if (!spec) throw new Error(`Unknown action: ${actionName}`);

  const isVision = actionName === "pantry_photo_scan";
  const inRate = isVision ? model.visionInputUsdPer1M : model.llmInputUsdPer1M;
  const outRate = isVision ? model.visionOutputUsdPer1M : model.llmOutputUsdPer1M;

  const tokenUsd =
    (spec.inputTokens / 1_000_000) * inRate +
    (spec.outputTokens / 1_000_000) * outRate;

  const uncachedUnitUsd = tokenUsd + spec.edgeAndEgressUsd;
  const cachedUnitUsd = uncachedUnitUsd * (1 - spec.expectedCacheHitRate);

  return {
    action: actionName,
    uncachedUnitUsd,
    cachedUnitUsd,
    expectedCacheHitRate: spec.expectedCacheHitRate,
    expectedUtilization: spec.expectedUtilization,
  };
}

export function evaluateUnitEconomics(overrides = {}) {
  const model = buildDefaultCostModel(overrides);
  const netFactor = 1 - model.playFeeRate;

  const monthlyNetUsd = model.monthlyPriceUsd * netFactor;
  const annualMonthlyEquivGrossUsd = model.annualPriceUsd / 12;
  const annualMonthlyEquivNetUsd = annualMonthlyEquivGrossUsd * netFactor;
  const blendedNetUsd =
    monthlyNetUsd * (1 - model.annualSubscriberShare) +
    annualMonthlyEquivNetUsd * model.annualSubscriberShare;

  const actionNames = Object.keys(model.actions);
  const perAction = {};

  let freeWorstUncachedVariableUsd = 0;
  let freeExpectedVariableUsd = 0;
  let plusWorstUncachedVariableUsd = 0;
  let plusExpectedVariableUsd = 0;

  for (const name of actionNames) {
    const unit = computeActionUnitCostUsd(name, model);
    const freeCap = model.quotaCaps.free[name] ?? 0;
    const plusCap = model.quotaCaps.hearthline_plus[name] ?? 0;

    const freeUncachedCost = freeCap * unit.uncachedUnitUsd;
    const freeExpectedCost =
      freeCap * unit.expectedUtilization * unit.cachedUnitUsd;

    const plusUncachedCost = plusCap * unit.uncachedUnitUsd;
    const plusExpectedCost =
      plusCap * unit.expectedUtilization * unit.cachedUnitUsd;

    freeWorstUncachedVariableUsd += freeUncachedCost;
    freeExpectedVariableUsd += freeExpectedCost;
    plusWorstUncachedVariableUsd += plusUncachedCost;
    plusExpectedVariableUsd += plusExpectedCost;

    // Standalone break-even monthly cap on annual-equivalent net revenue (strictest plan)
    const availableVariableBudgetAnnual = Math.max(
      0,
      annualMonthlyEquivNetUsd - model.fixedInfraUsdPerActiveUser.hearthline_plus,
    );
    const availableVariableBudgetMonthly = Math.max(
      0,
      monthlyNetUsd - model.fixedInfraUsdPerActiveUser.hearthline_plus,
    );

    perAction[name] = {
      ...unit,
      freeCap,
      plusCap,
      freeUncachedCost,
      plusUncachedCost,
      plusExpectedCost,
      breakEvenStandaloneCapAnnual:
        unit.uncachedUnitUsd > 0
          ? Math.floor(availableVariableBudgetAnnual / unit.uncachedUnitUsd)
          : Infinity,
      breakEvenStandaloneCapMonthly:
        unit.uncachedUnitUsd > 0
          ? Math.floor(availableVariableBudgetMonthly / unit.uncachedUnitUsd)
          : Infinity,
    };
  }

  const freeWorstTotalUsd =
    freeWorstUncachedVariableUsd + model.fixedInfraUsdPerActiveUser.free;
  const freeExpectedTotalUsd =
    freeExpectedVariableUsd + model.fixedInfraUsdPerActiveUser.free;

  const plusWorstTotalUsd =
    plusWorstUncachedVariableUsd +
    model.fixedInfraUsdPerActiveUser.hearthline_plus;
  const plusExpectedTotalUsd =
    plusExpectedVariableUsd + model.fixedInfraUsdPerActiveUser.hearthline_plus;

  const margin = (netRev, cost) => ({
    netRevenueUsd: netRev,
    costUsd: cost,
    grossProfitUsd: netRev - cost,
    grossMarginPct: netRev > 0 ? ((netRev - cost) / netRev) * 100 : -100,
  });

  const worstCaseMonthly = margin(monthlyNetUsd, plusWorstTotalUsd);
  const worstCaseAnnual = margin(annualMonthlyEquivNetUsd, plusWorstTotalUsd);
  const worstCaseBlended = margin(blendedNetUsd, plusWorstTotalUsd);

  const expectedMonthly = margin(monthlyNetUsd, plusExpectedTotalUsd);
  const expectedAnnual = margin(annualMonthlyEquivNetUsd, plusExpectedTotalUsd);
  const expectedBlended = margin(blendedNetUsd, plusExpectedTotalUsd);

  // Free users supported per 1 Hearthline+ subscriber (using expected blended profit)
  const freeUsersSubsidizedPerPlusSub =
    freeExpectedTotalUsd > 0
      ? Math.floor(
          Math.max(0, expectedBlended.grossProfitUsd) / freeExpectedTotalUsd,
        )
      : Infinity;

  const failures = [];
  if (worstCaseMonthly.grossProfitUsd <= 0 || worstCaseMonthly.grossMarginPct / 100 < model.minWorstCaseMarginFloor) {
    failures.push(
      `Hearthline+ Monthly worst-case uncached gross margin failed: profit=$${worstCaseMonthly.grossProfitUsd.toFixed(4)} (${worstCaseMonthly.grossMarginPct.toFixed(1)}%)`,
    );
  }
  if (worstCaseAnnual.grossProfitUsd <= 0 || worstCaseAnnual.grossMarginPct / 100 < model.minWorstCaseMarginFloor) {
    failures.push(
      `Hearthline+ Annual (monthly-equiv) worst-case uncached gross margin failed: profit=$${worstCaseAnnual.grossProfitUsd.toFixed(4)} (${worstCaseAnnual.grossMarginPct.toFixed(1)}%)`,
    );
  }
  if (worstCaseBlended.grossProfitUsd <= 0 || worstCaseBlended.grossMarginPct / 100 < model.minWorstCaseMarginFloor) {
    failures.push(
      `Hearthline+ Blended worst-case uncached gross margin failed: profit=$${worstCaseBlended.grossProfitUsd.toFixed(4)} (${worstCaseBlended.grossMarginPct.toFixed(1)}%)`,
    );
  }

  return {
    ok: failures.length === 0,
    failures,
    model,
    revenue: {
      playFeeRatePct: model.playFeeRate * 100,
      monthlyGrossUsd: model.monthlyPriceUsd,
      monthlyNetUsd,
      annualGrossUsd: model.annualPriceUsd,
      annualMonthlyEquivGrossUsd,
      annualMonthlyEquivNetUsd,
      blendedNetUsd,
    },
    perAction,
    freeTier: {
      worstUncachedMonthlyCostUsd: freeWorstTotalUsd,
      expectedMonthlyCostUsd: freeExpectedTotalUsd,
      freeUsersSubsidizedPerPlusSub,
    },
    plusTier: {
      worstUncachedMonthlyCostUsd: plusWorstTotalUsd,
      expectedMonthlyCostUsd: plusExpectedTotalUsd,
      worstCaseMonthly,
      worstCaseAnnual,
      worstCaseBlended,
      expectedMonthly,
      expectedAnnual,
      expectedBlended,
    },
  };
}

function fmtUsd(value) {
  return `$${value.toFixed(4)}`;
}

function fmtPct(value) {
  return `${value.toFixed(1)}%`;
}

export function printUnitEconomicsReport(report) {
  console.log("=== Hearthline Unit-Economics Margin Gate ===");
  console.log(
    `Play Store Fee Tier: ${report.revenue.playFeeRatePct.toFixed(1)}% | Monthly: $${report.revenue.monthlyGrossUsd.toFixed(2)} (net ${fmtUsd(report.revenue.monthlyNetUsd)}) | Annual: $${report.revenue.annualGrossUsd.toFixed(2)}/yr (net ${fmtUsd(report.revenue.annualMonthlyEquivNetUsd)}/mo) | Blended Net: ${fmtUsd(report.revenue.blendedNetUsd)}/mo\n`,
  );

  console.log("--- Per-Action Cost & Monthly Quota Caps (Free vs. Hearthline+) ---");
  console.log(
    [
      "Action".padEnd(20),
      "Uncached".padStart(10),
      "Cached".padStart(10),
      "Free Cap".padStart(10),
      "Plus Cap".padStart(10),
      "Plus Max$".padStart(11),
      "BreakEven(Yr)".padStart(15),
    ].join(" | "),
  );
  console.log("-".repeat(104));

  for (const row of Object.values(report.perAction)) {
    console.log(
      [
        row.action.padEnd(20),
        fmtUsd(row.uncachedUnitUsd).padStart(10),
        fmtUsd(row.cachedUnitUsd).padStart(10),
        String(row.freeCap).padStart(10),
        String(row.plusCap).padStart(10),
        fmtUsd(row.plusUncachedCost).padStart(11),
        String(row.breakEvenStandaloneCapAnnual).padStart(15),
      ].join(" | "),
    );
  }

  console.log("\n--- Free Tier Monthly Cost Envelope ---");
  console.log(
    `Free Active User Cost: expected=${fmtUsd(report.freeTier.expectedMonthlyCostUsd)}/mo | worst-case 100% uncached=${fmtUsd(report.freeTier.worstUncachedMonthlyCostUsd)}/mo | 1 Plus sub funds ~${report.freeTier.freeUsersSubsidizedPerPlusSub} active Free users`,
  );

  console.log("\n--- Hearthline+ Gross Margin Summary ---");
  const rows = [
    ["Monthly ($4.99)", report.plusTier.expectedMonthly, report.plusTier.worstCaseMonthly],
    ["Annual/12 ($3.33)", report.plusTier.expectedAnnual, report.plusTier.worstCaseAnnual],
    ["Blended (60/40)", report.plusTier.expectedBlended, report.plusTier.worstCaseBlended],
  ];
  console.log(
    [
      "Plan".padEnd(18),
      "Net Rev".padStart(10),
      "Exp Cost".padStart(10),
      "Exp Margin".padStart(11),
      "Max Uncached".padStart(13),
      "Floor Profit".padStart(13),
      "Floor Margin".padStart(13),
    ].join(" | "),
  );
  console.log("-".repeat(106));
  for (const [label, exp, worst] of rows) {
    console.log(
      [
        label.padEnd(18),
        fmtUsd(exp.netRevenueUsd).padStart(10),
        fmtUsd(exp.costUsd).padStart(10),
        fmtPct(exp.grossMarginPct).padStart(11),
        fmtUsd(worst.costUsd).padStart(13),
        fmtUsd(worst.grossProfitUsd).padStart(13),
        fmtPct(worst.grossMarginPct).padStart(13),
      ].join(" | "),
    );
  }

  if (report.ok) {
    console.log(
      `\n[PASS] Unit-economics gate passed. Worst-case uncached power-user margin floor: ${fmtPct(report.plusTier.worstCaseAnnual.grossMarginPct)} (Annual) / ${fmtPct(report.plusTier.worstCaseMonthly.grossMarginPct)} (Monthly).`,
    );
  } else {
    console.error("\n[FAIL] Unit-economics margin gate FAILED:");
    for (const f of report.failures) {
      console.error(`  - ${f}`);
    }
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]).toLowerCase() ===
    path.resolve(fileURLToPath(import.meta.url)).toLowerCase();

if (isMain) {
  const report = evaluateUnitEconomics();
  printUnitEconomicsReport(report);
  if (!report.ok) {
    process.exit(1);
  }
}
