import { Fragment } from "react";
import { Hearth } from "../components/Hearth";
import { Swords, ShoppingBasket } from "lucide-react";
import { Dish } from "../components/FoodArt";
import { useRef } from "react";
import {
  AlertTriangle,
  ChefHat,
  Clock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  ThumbsDown,
} from "lucide-react";
import type {
  CookTimeFilter,
  DinnerPick,
  GenerateDinnerPicksResponse,
  LocalPreferenceLearning,
  TasteProfile,
} from "../contracts/types.ts";
import {
  matchFridgeItemsForPick,
  type FridgeItem,
} from "../domain/hearth.ts";

interface TonightPicksScreenProps {
  pin: (pick: DinnerPick) => React.ReactNode;
  fridge: React.ReactNode;
  fridgeItems: FridgeItem[];
  duelReady: boolean;
  basketReady: boolean;
  launch: (game: "duel" | "basket") => void;
  picksResponse: GenerateDinnerPicksResponse;
  loading: boolean;
  cookTimeFilter: CookTimeFilter;
  profile: TasteProfile | null;
  localLearning: LocalPreferenceLearning;
  onChangeCookTime: (filter: CookTimeFilter) => void;
  onSelectPick: (pick: DinnerPick) => void;
  onSwapPick: (pick: DinnerPick) => void;
  onDismissPick: (pick: DinnerPick) => void;
  onResetFeedback: () => void;
  onEditPantry: () => void;
}

const TIME_OPTIONS: Array<{ value: CookTimeFilter; label: string }> = [
  { value: 15, label: "≤ 15 min" },
  { value: 30, label: "≤ 30 min" },
  { value: null, label: "Any time" },
];

export function TonightPicksScreen({
  pin,
  fridge,
  fridgeItems,
  duelReady,
  basketReady,
  launch,
  picksResponse,
  loading,
  cookTimeFilter,
  profile,
  localLearning,
  onChangeCookTime,
  onSelectPick,
  onSwapPick,
  onDismissPick,
  onResetFeedback,
  onEditPantry,
}: TonightPicksScreenProps) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const allergies = profile?.allergies ?? [];
  const diet = profile?.diet ?? "none";

  const games = (
    <div className="pair games">
      <button onClick={() => launch("duel")} disabled={!duelReady}>
        <Swords />
        Dinner Duel
        <em>{duelReady ? "2–4 players · 60 sec" : "Needs eligible picks"}</em>
      </button>
      <button onClick={() => launch("basket")} disabled={!basketReady}>
        <ShoppingBasket />
        Mystery Basket
        <em>
          {basketReady ? "3 ingredients · 10 min" : "Needs 3 eligible items"}
        </em>
      </button>
    </div>
  );
  return (
    <div className="animate-screen-in space-y-4 pb-6">
      {/* Header & Cook Time Segmented Control */}
      <section className="picks-heading">
        <div className="between">
          <h2>
            Tonight in <i>Hearthline</i>
          </h2>
          <button
            type="button"
            onClick={onEditPantry}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200 bg-paper px-3 text-xs font-semibold text-ink"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tastes</span>
          </button>
        </div>

        <Hearth />
        <div
          role="group"
          aria-label="Maximum cook time filter"
          className="filters"
        >
          <span
            className="slider"
            style={{
              transform: `translateX(${TIME_OPTIONS.findIndex((o) => o.value === cookTimeFilter) * 100}%)`,
            }}
          />
          {TIME_OPTIONS.map((opt) => {
            const active = cookTimeFilter === opt.value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeCookTime(opt.value)}
                className="relative"
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Active safety & local learning summary */}
        <div className="summary flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-1.5">
            {diet !== "none" && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold capitalize text-emerald-900 ring-1 ring-emerald-200">
                {diet}
              </span>
            )}
            {allergies.length > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 font-semibold text-red-800 ring-1 ring-red-200">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Excluding: {allergies.join(", ")}
              </span>
            ) : null}
          </div>

          {localLearning.feedbackCount > 0 && (
            <button
              type="button"
              onClick={onResetFeedback}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-stone-100 px-3 text-xs font-semibold text-ink hover:bg-stone-200"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset swaps ({localLearning.feedbackCount})</span>
            </button>
          )}
        </div>
      </section>

      {/* Loading State */}
      {loading ? (
        <div className="space-y-3" aria-live="polite">
          {[1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="h-44 animate-pulse rounded-3xl border border-line bg-surface p-4"
            />
          ))}
        </div>
      ) : picksResponse.status === "insufficient_matches" ? (
        /* Insufficient Matches State (Fail-Closed Safety & Filter Recovery) */
        <>
          {games}
          {fridge}
          <section
            aria-live="polite"
            className="rounded-3xl border border-amber-300 bg-amber-50/90 p-5 text-center"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-200/80 text-amber-900">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-base font-bold text-ink">
              Not enough safe matches right now
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">
              We need 3 eligible recipes that strictly match your cook-time
              limit, diet, and allergen exclusions. Unrecognized custom allergen
              terms also fail closed for safety.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {cookTimeFilter !== null && (
                <button
                  type="button"
                  onClick={() => onChangeCookTime(null)}
                  className="min-h-[46px] w-full rounded-2xl bg-primary px-4 text-sm font-semibold text-white"
                >
                  Show Any Cook Time
                </button>
              )}
              {localLearning.feedbackCount > 0 && (
                <button
                  type="button"
                  onClick={onResetFeedback}
                  className="min-h-[46px] w-full rounded-2xl border border-stone-300 bg-surface px-4 text-sm font-semibold text-ink"
                >
                  Restore Swapped &amp; Dismissed Picks
                </button>
              )}
              <button
                type="button"
                onClick={onEditPantry}
                className="min-h-[46px] w-full rounded-2xl border border-stone-300 bg-surface px-4 text-sm font-semibold text-ink"
              >
                Edit Pantry &amp; Allergens
              </button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-muted">
              Ingredient matching does not guarantee cross-contact safety. Check
              labels and shared equipment before cooking.
            </p>
          </section>
        </>
      ) : (
        /* 3 Ranked Dinner Cards */
        <div className="space-y-3.5" aria-live="polite">
          {picksResponse.picks.map((pick, index) => {
            const totalIngredients = pick.ingredients.length;
            const matchedCount = pick.matched_ingredients.length;
            const missingCount = pick.missing_items.length;
            const matchPercent =
              totalIngredients > 0
                ? Math.round((matchedCount / totalIngredients) * 100)
                : 0;
            const rescuedItems = matchFridgeItemsForPick(pick, fridgeItems);
            const topRescued = rescuedItems[0];

            return (
              <Fragment key={pick.id}>
                <article className="pick animate-screen-in">
                  <div
                    className="plating"
                    onPointerDown={(e) => {
                      if (!e.isPrimary) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      start.current = { x: e.clientX, y: e.clientY };
                    }}
                    onPointerMove={(e) => {
                      if (!start.current || !e.isPrimary) return;
                      const dx = e.clientX - start.current.x;
                      e.currentTarget.style.transform = `translateX(${Math.max(-42, Math.min(42, dx * 0.35))}px)`;
                    }}
                    onLostPointerCapture={(e) => {
                      if (e.isPrimary) {
                        start.current = null;
                        e.currentTarget.style.transform = "";
                      }
                    }}
                    onPointerUp={(e) => {
                      if (!start.current || !e.isPrimary) return;
                      const dx = e.clientX - start.current.x;
                      if (
                        Math.abs(dx) > 85 &&
                        Math.abs(e.clientY - start.current.y) < 45
                      ) {
                        if (dx > 0) onSwapPick(pick);
                        else onDismissPick(pick);
                      }
                    }}
                  >
                    <Dish title={pick.title} />
                    <span className="rank">
                      {index === 0 ? "✦ Tonight’s pick" : `Pick #${index + 1}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 justify-between">
                    <div>
                      <span className="time">
                        <Clock size={14} />
                        {pick.cook_time_minutes} min
                      </span>
                      <h3>{pick.title}</h3>
                    </div>
                    <div className="match">
                      <svg viewBox="0 0 64 64" aria-hidden="true">
                        <circle cx="32" cy="32" r="29" />
                        <circle
                          cx="32"
                          cy="32"
                          r="29"
                          pathLength="100"
                          strokeDasharray={`${matchPercent} 100`}
                        />
                      </svg>
                      <b>
                        {matchedCount}/{totalIngredients}
                      </b>{" "}
                      on hand
                    </div>
                  </div>
                  {/* Matched vs Missing Badges */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${
                        missingCount === 0
                          ? "bg-emerald-50 text-emerald-900 ring-emerald-200"
                          : "bg-amber-50 text-amber-900 ring-amber-200"
                      }`}
                    >
                      {missingCount === 0
                        ? "Ready to cook!"
                        : `+ ${missingCount} missing`}
                    </span>
                    {topRescued && (
                      <span
                        className="fridge-nudge-pill"
                        data-expiry={topRescued.expiry}
                      >
                        <i className="expiry-dot" aria-hidden="true" />
                        Uses your {topRescued.name}
                      </span>
                    )}
                    {pick.dietary_flags.slice(0, 2).map((flag) => (
                      <span
                        key={flag}
                        className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium capitalize text-muted"
                      >
                        {flag}
                      </span>
                    ))}
                  </div>

                  {/* Ingredient Preview Chips */}
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {pick.matched_ingredients.map((ing) => (
                      <span
                        key={`m-${ing}`}
                        className="rounded-lg bg-emerald-50/70 px-2 py-0.5 text-xs font-medium capitalize text-emerald-900"
                      >
                        {ing}
                      </span>
                    ))}
                    {pick.missing_items.map((item) => (
                      <span
                        key={`x-${item.title}`}
                        className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 px-2 py-0.5 text-xs font-medium capitalize text-amber-900"
                      >
                        need {item.title}
                      </span>
                    ))}
                  </div>

                  {pick.allergen_flags.length > 0 && (
                    <p className="mt-2 text-xs font-medium text-muted">
                      Contains: {pick.allergen_flags.join(", ")} (verify labels)
                    </p>
                  )}

                  {/* Card Actions */}
                  <div className="actions mt-3.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectPick(pick)}
                      className="flex min-h-[46px] flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-primary px-3 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98]"
                    >
                      <ChefHat className="h-4 w-4" aria-hidden="true" />
                      <span>Cook This</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSwapPick(pick)}
                      aria-label={`Swap ${pick.title}`}
                      className="flex min-h-[46px] flex-1 items-center justify-center gap-1 rounded-2xl border border-stone-200 bg-paper px-2.5 text-xs font-semibold text-ink transition hover:bg-stone-100"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Swap</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismissPick(pick)}
                      aria-label={`Not tonight for ${pick.title}`}
                      className="flex min-h-[46px] min-w-[46px] items-center justify-center gap-1 rounded-2xl border border-stone-200 bg-surface px-3 text-xs font-semibold text-muted transition hover:bg-stone-100 hover:text-ink"
                    >
                      <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Not tonight</span>
                    </button>
                  </div>
                  {pin(pick)}
                </article>
                {index === 0 && (
                  <>
                    <p className="px-1 text-[11px] leading-relaxed text-muted">
                      Ingredient matching does not guarantee cross-contact
                      safety. Check labels and shared equipment before cooking.
                    </p>
                    {games}
                    {fridge}
                    <h3 className="aisle">More from your pantry</h3>
                  </>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
