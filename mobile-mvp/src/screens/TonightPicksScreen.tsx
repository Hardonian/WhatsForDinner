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

interface TonightPicksScreenProps {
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
  const allergies = profile?.allergies ?? [];
  const diet = profile?.diet ?? "none";

  return (
    <div className="animate-screen-in space-y-4 pb-6">
      {/* Header & Cook Time Segmented Control */}
      <section className="rounded-3xl border border-[#EAE4DC] bg-white p-4 shadow-2xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1B6B4A]">
              Ranked For Your Pantry
            </p>
            <h2 className="mt-0.5 text-xl font-bold text-[#1C1917]">
              Tonight&apos;s 3 Picks
            </h2>
          </div>
          <button
            type="button"
            onClick={onEditPantry}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 text-xs font-semibold text-[#1C1917]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tastes</span>
          </button>
        </div>

        <div
          role="group"
          aria-label="Maximum cook time filter"
          className="mt-3 grid grid-cols-3 gap-1.5 rounded-2xl bg-[#F3EFE9] p-1"
        >
          {TIME_OPTIONS.map((opt) => {
            const active = cookTimeFilter === opt.value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeCookTime(opt.value)}
                className={`min-h-[44px] rounded-xl text-xs font-bold transition ${
                  active
                    ? "bg-[#1B6B4A] text-white shadow-xs"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Active safety & local learning summary */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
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
            ) : (
              <span className="text-xs text-[#57534E]">
                No allergen exclusions set
              </span>
            )}
          </div>

          {localLearning.feedbackCount > 0 && (
            <button
              type="button"
              onClick={onResetFeedback}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full bg-stone-100 px-3 text-[11px] font-semibold text-[#1C1917] hover:bg-stone-200"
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
              className="h-44 animate-pulse rounded-3xl border border-[#EAE4DC] bg-white p-4"
            />
          ))}
        </div>
      ) : picksResponse.status === "insufficient_matches" ? (
        /* Insufficient Matches State (Fail-Closed Safety & Filter Recovery) */
        <section
          aria-live="polite"
          className="rounded-3xl border border-amber-300 bg-amber-50/90 p-5 text-center"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-200/80 text-amber-900">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-base font-bold text-[#1C1917]">
            Not enough safe matches right now
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[#57534E]">
            We need 3 eligible recipes that strictly match your cook-time limit,
            diet, and allergen exclusions. Unrecognized custom allergen terms
            also fail closed for safety.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {cookTimeFilter !== null && (
              <button
                type="button"
                onClick={() => onChangeCookTime(null)}
                className="min-h-[46px] w-full rounded-2xl bg-[#1B6B4A] px-4 text-sm font-semibold text-white"
              >
                Show Any Cook Time
              </button>
            )}
            {localLearning.feedbackCount > 0 && (
              <button
                type="button"
                onClick={onResetFeedback}
                className="min-h-[46px] w-full rounded-2xl border border-stone-300 bg-white px-4 text-sm font-semibold text-[#1C1917]"
              >
                Restore Swapped &amp; Dismissed Picks
              </button>
            )}
            <button
              type="button"
              onClick={onEditPantry}
              className="min-h-[46px] w-full rounded-2xl border border-stone-300 bg-white px-4 text-sm font-semibold text-[#1C1917]"
            >
              Edit Pantry &amp; Allergens
            </button>
          </div>
        </section>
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

            return (
              <article
                key={pick.id}
                className="rounded-3xl border border-[#EAE4DC] bg-white p-4 shadow-xs transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        index === 0
                          ? "bg-[#1B6B4A] text-white"
                          : "bg-stone-100 text-[#57534E]"
                      }`}
                    >
                      {index === 0 ? "#1 Best Match" : `Pick #${index + 1}`}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#1C1917]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {pick.cook_time_minutes} min
                    </span>
                  </div>
                  <span className="text-xs font-bold text-[#1B6B4A]">
                    {matchPercent}% pantry fit
                  </span>
                </div>

                <h3 className="mt-2 text-lg font-bold leading-snug text-[#1C1917]">
                  {pick.title}
                </h3>

                {/* Pantry Coverage Bar */}
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-stone-100">
                  <div
                    className="h-full rounded-full bg-[#1B6B4A] transition-all duration-300"
                    style={{ width: `${Math.max(8, matchPercent)}%` }}
                  />
                </div>

                {/* Matched vs Missing Badges */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200">
                    ✓ {matchedCount} in pantry
                  </span>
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
                  {pick.dietary_flags.slice(0, 2).map((flag) => (
                    <span
                      key={flag}
                      className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium capitalize text-[#57534E]"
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
                      className="rounded-lg bg-emerald-50/70 px-2 py-0.5 text-[11px] font-medium capitalize text-emerald-900"
                    >
                      {ing}
                    </span>
                  ))}
                  {pick.missing_items.map((item) => (
                    <span
                      key={`x-${item.title}`}
                      className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 px-2 py-0.5 text-[11px] font-medium capitalize text-amber-900"
                    >
                      need {item.title}
                    </span>
                  ))}
                </div>

                {pick.allergen_flags.length > 0 && (
                  <p className="mt-2 text-[11px] font-medium text-[#57534E]">
                    Contains: {pick.allergen_flags.join(", ")} (verify labels)
                  </p>
                )}

                {/* Card Actions */}
                <div className="mt-3.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectPick(pick)}
                    className="flex min-h-[46px] flex-[2] items-center justify-center gap-1.5 rounded-2xl bg-[#1B6B4A] px-3 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98]"
                  >
                    <ChefHat className="h-4 w-4" aria-hidden="true" />
                    <span>Cook This</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwapPick(pick)}
                    aria-label={`Swap ${pick.title}`}
                    className="flex min-h-[46px] flex-1 items-center justify-center gap-1 rounded-2xl border border-stone-200 bg-[#FAF8F5] px-2.5 text-xs font-semibold text-[#1C1917] transition hover:bg-stone-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Swap</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissPick(pick)}
                    aria-label={`Not tonight for ${pick.title}`}
                    className="flex min-h-[46px] min-w-[46px] items-center justify-center gap-1 rounded-2xl border border-stone-200 bg-white px-3 text-xs font-semibold text-[#57534E] transition hover:bg-stone-100 hover:text-[#1C1917]"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only sm:not-sr-only">Pass</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
