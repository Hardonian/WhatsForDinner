import type { Playbox } from "./hearth.ts";

export interface KitchenImpactSummary {
  mealsCooked: number;
  stampsEarned: number;
  totalStamps: number;
  rescuedItems: number;
  estimatedFoodSavedLbs: number;
  estimatedDollarsSaved: number;
  cuisinesExplored: number;
  rankTitle: string;
  nextMilestoneLabel: string;
  progressPct: number;
}

const RANKS: Array<{ minStamps: number; title: string; next: string }> = [
  { minStamps: 0, title: "Home Starter", next: "Earn 1 stamp to unlock Herb pot" },
  { minStamps: 1, title: "Pantry Scout", next: "Earn 2 stamps to unlock Rainy Dusk" },
  { minStamps: 2, title: "Weeknight Cook", next: "Earn 3 stamps to unlock Spice jars" },
  { minStamps: 3, title: "Flavor Weaver", next: "Earn 4 stamps to unlock Midnight Ramen" },
  { minStamps: 4, title: "Hearth Artisan", next: "Earn 5 stamps to unlock Soy cruet" },
  { minStamps: 5, title: "Kitchen Star", next: "Earn 6 stamps to master Flavor Passport" },
  { minStamps: 6, title: "Hearthline Master", next: "All 6 Flavor Passport stamps mastered!" },
];

/**
 * Computes transparent, strictly local kitchen impact estimates from Playbox progress.
 * Estimates: ~$12 saved per home-cooked meal vs. delivery + ~$3.50 / 0.6 lb per rescued ingredient.
 */
export function computeKitchenImpact(box: Playbox): KitchenImpactSummary {
  const mealsCooked = box.dishes.length;
  const stampsEarned = box.stamps.length;
  const totalStamps = 6;
  const rescuedItems = Math.max(
    box.rescuesCount ?? 0,
    box.stamps.includes("Pantry Rescue") ? 1 : 0,
  );
  const estimatedFoodSavedLbs = Number((rescuedItems * 0.6).toFixed(1));
  const estimatedDollarsSaved = Math.round(mealsCooked * 12 + rescuedItems * 3.5);
  const cuisinesExplored = box.cuisines.length;

  const rank =
    [...RANKS].reverse().find((r) => stampsEarned >= r.minStamps) ?? RANKS[0];

  return {
    mealsCooked,
    stampsEarned,
    totalStamps,
    rescuedItems,
    estimatedFoodSavedLbs,
    estimatedDollarsSaved,
    cuisinesExplored,
    rankTitle: rank.title,
    nextMilestoneLabel: rank.next,
    progressPct: Math.min(100, Math.round((stampsEarned / totalStamps) * 100)),
  };
}
