import { HearthEffects } from "../components/hearthEffects";
import { Braise } from "../components/Braise";
import { ambience, sound } from "../audio/sound";
import { Dish } from "../components/FoodArt";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBasket,
  Sparkles,
  Users,
} from "lucide-react";
import { useContext, useState, useRef, useEffect } from "react";
import type {
  DinnerPick,
  ShoppingItem,
  TasteProfile,
} from "../contracts/types.ts";
import { scaleMissingItems } from "../domain/recipes.ts";
import { getSafeSubstitutions } from "../domain/substitutions.ts";

interface CookViewScreenProps {
  finish: () => void;
  pick: DinnerPick | null;
  profile?: TasteProfile | null;
  onBackToPicks: () => void;
  onAddMissingToList: (items: ShoppingItem[]) => Promise<void>;
  onGoToShoppingList: () => void;
}

const SERVING_PRESETS = [1, 2, 4, 6] as const;

function KitchenTimer({ step }: { step: number }) {
  const { outfit } = useContext(HearthEffects)!;
  const [excited, setExcited] = useState(false);
  useEffect(() => {
    setExcited(true);
    const id = setTimeout(() => setExcited(false), 750);
    return () => clearTimeout(id);
  }, [step]);
  const [seconds, setSeconds] = useState(300);
  const [end, setEnd] = useState<number | null>(null);
  useEffect(() => {
    if (!end) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setSeconds(left);
      if (!left) setEnd(null);
    };
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [end]);
  return (
    <div className="timer">
      <button
        aria-label="Play with Braise"
        onClick={() => sound("lid")}
        className={"buddy" + (end && seconds <= 30 ? " hurry" : "")}
      >
        <span key={step}>
          <Braise
            outfit={outfit}
            mood={excited ? "excited" : end ? "calm" : "sleepy"}
          />
        </span>
      </button>
      <button
        aria-label="Subtract one minute"
        disabled={!!end || seconds <= 60}
        onClick={() => setSeconds(seconds - 60)}
      >
        <Minus size={16} />
      </button>
      <button
        onClick={() => setEnd(end ? null : Date.now() + seconds * 1000)}
        disabled={!seconds}
      >
        <Clock size={16} />
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}{" "}
        {end ? "Pause" : "Start"}
      </button>
      <button
        aria-label="Add one minute"
        disabled={!!end}
        onClick={() => setSeconds(seconds + 60)}
      >
        <Plus size={16} />
      </button>
      <button
        onClick={() => {
          setEnd(null);
          setSeconds(300);
        }}
      >
        Reset
      </button>
      <span role="status">{!seconds && "Time’s up!"}</span>
    </div>
  );
}
export function CookViewScreen({
  finish,
  pick,
  profile = null,
  onBackToPicks,
  onAddMissingToList,
  onGoToShoppingList,
}: CookViewScreenProps) {
  const { quiet } = useContext(HearthEffects)!;
  const [loop, setLoop] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [wakeLocked, setWakeLocked] = useState(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  useEffect(() => () => ambience(false), []);
  // Keep phone screen awake during hands-busy Focus Cook Mode (degrades silently where unsupported).
  useEffect(() => {
    if (!focusOpen) {
      void wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLocked(false);
      return;
    }
    let active = true;
    const requestLock = async () => {
      try {
        const wl = (
          navigator as unknown as {
            wakeLock?: {
              request: (type: "screen") => Promise<{
                release: () => Promise<void>;
                addEventListener?: (ev: string, fn: () => void) => void;
              }>;
            };
          }
        ).wakeLock;
        if (!wl || document.hidden) return;
        const sentinel = await wl.request("screen");
        if (!active) {
          void sentinel.release().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
        setWakeLocked(true);
        sentinel.addEventListener?.("release", () => {
          if (active) setWakeLocked(false);
        });
      } catch {
        /* Wake Lock permission denied or unsupported; continue cooking normally. */
      }
    };
    void requestLock();
    const onVisibility = () => {
      if (!document.hidden && active) void requestLock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibility);
      void wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLocked(false);
    };
  }, [focusOpen]);
  const [rain, setRain] = useState(false);
  const focus = useRef<HTMLDialogElement>(null);
  const [servings, setServings] = useState(2);
  const [activeStep, setActiveStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Record<number, boolean>>(
    {},
  );
  const [checkedPantry, setCheckedPantry] = useState<Record<string, boolean>>(
    {},
  );
  const [addedMissing, setAddedMissing] = useState(false);
  const [addingMissing, setAddingMissing] = useState(false);

  if (!pick) {
    return (
      <div className="animate-screen-in flex flex-col items-center justify-center rounded-3xl border border-dashed border-stone-300 bg-surface p-8 text-center">
        <Sparkles className="h-8 w-8 text-herb" aria-hidden="true" />
        <h2 className="mt-3 text-base font-bold text-ink">
          Pick a dinner to start cooking
        </h2>
        <p className="mt-1 text-xs text-muted">
          Choose one of Tonight&apos;s 3 Picks to scale servings, send missing
          items to your list, and follow step-by-step cook mode.
        </p>
        <button
          type="button"
          onClick={onBackToPicks}
          className="mt-4 min-h-[46px] rounded-2xl bg-primary px-5 text-sm font-semibold text-white"
        >
          Go to Tonight&apos;s 3 Picks
        </button>
      </div>
    );
  }

  const scaledMissing = scaleMissingItems(pick.missing_items, servings, 2);
  const totalSteps = pick.steps.length;
  const clampedStep = Math.min(activeStep, Math.max(0, totalSteps - 1));
  const isLastStep = clampedStep === totalSteps - 1;

  const handleAddMissing = async () => {
    if (scaledMissing.length === 0) return;
    setAddingMissing(true);
    try {
      await onAddMissingToList(scaledMissing);
      setAddedMissing(true);
    } finally {
      setAddingMissing(false);
    }
  };

  const handleNextStep = () => {
    setCompletedSteps((prev) => ({ ...prev, [clampedStep]: true }));
    if (!isLastStep) {
      setActiveStep(clampedStep + 1);
    } else {
      focus.current?.close();
      finish();
    }
  };

  return (
    <div className="animate-screen-in space-y-4 pb-6">
      {/* Recipe Header */}
      <section className="recipe">
        <Dish title={pick.title} />
        <button
          type="button"
          onClick={onBackToPicks}
          className="-ml-1.5 inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2 text-xs font-semibold text-herb"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <h2 className="mt-1 text-xl font-bold leading-snug text-ink">
          {pick.title}
        </h2>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="time inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-ink">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {pick.cook_time_minutes} min
          </span>
          {pick.dietary_flags.map((flag) => (
            <span
              key={flag}
              className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-900 ring-1 ring-emerald-200"
            >
              {flag}
            </span>
          ))}
          {pick.allergen_flags.map((flag) => (
            <span
              key={flag}
              className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold capitalize text-amber-950 ring-1 ring-amber-300"
            >
              Allergen: {flag}
            </span>
          ))}
        </div>
      </section>

      {/* Mandatory Allergen & Food-Safety Disclaimer */}
      <section
        role="note"
        aria-label="Allergen and dietary verification disclaimer"
        className="rounded-3xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950"
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-800"
            aria-hidden="true"
          />
          <div className="text-xs leading-relaxed">
            <p className="font-bold text-amber-950">
              Verify labels, allergens &amp; safe cooking
            </p>
            <p className="mt-0.5 text-amber-900">
              Suggestions can miss allergens. Check every label, dietary needs,
              cross-contact and safe cooking temperatures.
            </p>
          </div>
        </div>
      </section>

      {totalSteps > 0 && (
        <button
          className="cta w-full"
          onClick={() => {
            setFocusOpen(true);
            focus.current?.showModal();
          }}
        >
          Start Focus Cook Mode <ChevronRight size={17} />
        </button>
      )}
      <dialog
        ref={focus}
        onClose={() => {
          setFocusOpen(false);
          ambience(false);
          setLoop(false);
        }}
        className={rain ? "focus-cook rain" : "focus-cook"}
        aria-label="Focus Cook Mode"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <strong>{pick.title}</strong>
            {wakeLocked && (
              <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                Screen awake
              </span>
            )}
          </div>
          <button
            className="secondary shrink-0 px-4"
            onClick={() => focus.current?.close()}
          >
            Exit
          </button>
        </div>
        <div className="my-5 rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">
          <ShieldAlert className="inline" size={18} />{" "}
          <b>Verify labels, diet and allergens</b>
          {pick.allergen_flags.length > 0 && (
            <p>Contains {pick.allergen_flags.join(", ")}</p>
          )}
          <p>Check cross-contact and safe cooking temperatures.</p>
        </div>
        <div className="focus-step" aria-live="polite">
          <span>
            Step {clampedStep + 1} of {totalSteps}
          </span>
          <p className="animate-screen-in" key={clampedStep}>
            {pick.steps[clampedStep]}
          </p>
        </div>
        <KitchenTimer step={clampedStep} />
        {!quiet && (
          <button
            className="line"
            aria-pressed={loop}
            onClick={() => {
              ambience(!loop);
              setLoop(!loop);
            }}
          >
            Rain sounds · {loop ? "On" : "Off"}
          </button>
        )}
        <button
          className="line"
          aria-pressed={rain}
          onClick={() => setRain(!rain)}
        >
          Visual mood · {rain ? "Warm Rain" : "Quiet"}
        </button>
        {isLastStep && (
          <p className="text-xs">
            Uses one pantry unit per matched ingredient.
          </p>
        )}
        <div className="flex gap-2 mt-6">
          <button
            className="secondary px-5"
            disabled={!clampedStep}
            onClick={() => setActiveStep(clampedStep - 1)}
          >
            Previous
          </button>
          <button
            className="cta flex-1"
            onClick={() => {
              handleNextStep();
            }}
          >
            {isLastStep ? "Mark Cooked!" : "Next step"} <ChevronRight />
          </button>
        </div>
      </dialog>
      {/* Serving Scaler */}
      <section
        aria-label="Serving scaler"
        className="rounded-3xl border border-line bg-surface p-4 shadow-2xs"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-herb" aria-hidden="true" />
            <span className="text-sm font-bold text-ink">Servings</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Decrease servings"
              onClick={() => {
                setServings((s) => Math.max(1, s - 1));
                setAddedMissing(false);
              }}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-paper text-ink"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span
              aria-live="polite"
              className="w-10 text-center text-base font-bold text-ink"
            >
              <span className="roll" key={servings}>
                {servings}
              </span>
            </span>
            <button
              type="button"
              aria-label="Increase servings"
              onClick={() => {
                setServings((s) => Math.min(8, s + 1));
                setAddedMissing(false);
              }}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-paper text-ink"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {SERVING_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setServings(preset);
                setAddedMissing(false);
              }}
              className={`min-h-[44px] rounded-xl text-xs font-bold transition ${
                servings === preset
                  ? "bg-espresso text-white"
                  : "bg-stone-100 text-muted"
              }`}
            >
              {preset}x
            </button>
          ))}
        </div>
      </section>

      {/* Ingredient Checklist (Matched vs Missing) */}
      <section
        aria-label="Ingredient checklist"
        className="rounded-3xl border border-line bg-surface p-4 shadow-2xs"
      >
        <h3 className="text-sm font-bold text-ink">
          Ingredients ({pick.ingredients.length})
        </h3>

        {/* Matched in Pantry */}
        {pick.matched_ingredients.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
              In Your Pantry ({pick.matched_ingredients.length})
            </p>
            <ul className="mt-1.5 space-y-1.5">
              {pick.matched_ingredients.map((ing) => {
                const checked = Boolean(checkedPantry[ing]);
                return (
                  <li key={ing}>
                    <button
                      type="button"
                      onClick={() =>
                        setCheckedPantry((prev) => ({
                          ...prev,
                          [ing]: !prev[ing],
                        }))
                      }
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl bg-emerald-50/60 px-3 py-2 text-left"
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                            checked
                              ? "border-herb bg-sage text-white"
                              : "border-emerald-400 bg-surface"
                          }`}
                        >
                          {checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <span
                          className={`text-sm font-medium capitalize ${
                            checked ? "text-stone-500 line-through" : "text-ink"
                          }`}
                        >
                          {ing}
                        </span>
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                        Have it
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Missing Items */}
        <div className="mt-4">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
            Missing ({scaledMissing.length})
          </p>
          {scaledMissing.length === 0 ? (
            <p className="mt-1.5 rounded-2xl bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900">
              You have everything needed for this recipe!
            </p>
          ) : (
            <>
              <ul className="mt-1.5 space-y-1.5">
                {scaledMissing.map((item) => {
                  const swaps = getSafeSubstitutions(item.title, profile);
                  return (
                    <li
                      key={item.title}
                      className="rounded-2xl border border-amber-200 bg-amber-50/50 px-3 py-2"
                    >
                      <div className="flex min-h-[32px] items-center justify-between gap-2">
                        <span className="text-sm font-semibold capitalize text-ink">
                          {item.title}
                        </span>
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                          {item.qty} {item.unit}
                        </span>
                      </div>
                      {swaps.length > 0 && (
                        <p className="mt-1 text-xs text-muted">
                          Safe swap:{" "}
                          <strong className="capitalize text-ink">
                            {swaps[0].substitute}
                          </strong>{" "}
                          ({swaps[0].note})
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={addingMissing || addedMissing}
                  onClick={handleAddMissing}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-60"
                >
                  <ShoppingBasket
                    key={String(addedMissing)}
                    data-added={addedMissing}
                    className="h-4 w-4"
                    aria-hidden="true"
                  />
                  <span>
                    {addingMissing
                      ? "Adding..."
                      : addedMissing
                        ? "Added to Shopping List"
                        : `Add ${scaledMissing.length} Missing to List`}
                  </span>
                </button>
                {addedMissing && (
                  <button
                    type="button"
                    onClick={onGoToShoppingList}
                    className="min-h-[48px] shrink-0 rounded-2xl border border-herb bg-surface px-3.5 text-xs font-bold text-herb"
                  >
                    Open List
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Step-by-Step Cook Mode */}
      <section
        aria-label="Step-by-step cook mode"
        className="rounded-3xl border border-line bg-surface p-4 shadow-2xs"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">Cook Mode</h3>
          <span className="text-xs font-semibold text-herb">
            Step {clampedStep + 1} of {totalSteps}
          </span>
        </div>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-100">
          <div
            className="h-full rounded-full bg-sage transition-all duration-300"
            style={{
              width: `${Math.round(((clampedStep + 1) / Math.max(1, totalSteps)) * 100)}%`,
            }}
          />
        </div>

        {/* Active Step Spotlight */}
        <div className="mt-3.5 rounded-2xl bg-espresso p-4 text-white">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Step {clampedStep + 1}
          </p>
          <p className="mt-1.5 text-base font-medium leading-relaxed">
            {pick.steps[clampedStep]}
          </p>
        </div>

        {isLastStep && (
          <p className="text-xs mt-3">
            Uses one pantry unit per matched ingredient.
          </p>
        )}
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={clampedStep === 0}
            onClick={() => setActiveStep((s) => Math.max(0, s - 1))}
            className="flex min-h-[48px] items-center justify-center gap-1 rounded-2xl border border-stone-200 bg-paper px-4 text-sm font-semibold text-ink disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            onClick={handleNextStep}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-primary px-4 text-sm font-bold text-white shadow-xs transition active:scale-[0.98]"
          >
            {isLastStep ? (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Mark Cooked!</span>
              </>
            ) : (
              <>
                <span>Next Step</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>
        </div>

        {/* Full Step Overview */}
        <ol className="mt-4 space-y-1.5">
          {pick.steps.map((stepText, idx) => {
            const done = Boolean(completedSteps[idx]);
            const isCurrent = idx === clampedStep;
            return (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => setActiveStep(idx)}
                  className={`flex min-h-[44px] w-full items-start gap-2.5 rounded-2xl px-3 py-2 text-left text-xs transition ${
                    isCurrent
                      ? "bg-emerald-50 ring-1 ring-herb"
                      : "bg-stone-50 hover:bg-stone-100"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      done
                        ? "bg-sage text-white"
                        : isCurrent
                          ? "bg-espresso text-white"
                          : "bg-stone-200 text-muted"
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" /> : idx + 1}
                  </span>
                  <span
                    className={`leading-relaxed ${
                      done
                        ? "text-stone-500 line-through"
                        : "font-medium text-ink"
                    }`}
                  >
                    {stepText}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
