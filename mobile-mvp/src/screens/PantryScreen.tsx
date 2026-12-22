import { sound } from "../audio/sound";
import { Braise, Produce } from "../components/Braise";
import { rescue, daysTo, type Playbox, type Update } from "../domain/hearth";
import { MarketBag } from "../components/FoodArt";
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  Minus,
  Plus,
  ReceiptText,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import {
  CLOUD_FEATURE_META,
  evaluateFeatureAccess,
  type CloudFeatureKey,
  type EntitlementSnapshot,
} from "../billing/index.ts";
import type {
  DetectedIngredient,
  Ingredient,
  PantryCategory,
  ScanPantryRequest,
  TasteProfile,
  TasteProfileInput,
} from "../contracts/types.ts";
import {
  COMMON_ALLERGENS,
  COMMON_CUISINES,
  SUPPORTED_DIETS,
  inferPantryCategory,
  normalizeToken,
} from "../domain/recipes.ts";

interface PantryScreenProps {
  box: Playbox;
  update: Update;
  pantry: Ingredient[];
  pantryCategories: Record<number, PantryCategory>;
  profile: TasteProfile | null;
  isMockMode: boolean;
  entitlement: EntitlementSnapshot;
  onOpenPlus: (feature?: CloudFeatureKey) => void;
  onAddManual: (
    ingredient: string,
    quantity: number,
    category: PantryCategory,
  ) => Promise<void>;
  onEditItem: (
    id: number,
    ingredient: string,
    quantity: number,
    category?: PantryCategory,
  ) => Promise<void>;
  onRemoveItem: (id: number) => Promise<void>;
  onScanImage: (request: ScanPantryRequest) => Promise<DetectedIngredient[]>;
  onConfirmScan: (items: DetectedIngredient[]) => Promise<void>;
  onSaveTaste: (input: TasteProfileInput) => Promise<void>;
  onSeedSamplePantry?: () => Promise<void>;
  onGoToPicks: () => void;
}

const CATEGORY_META: Array<{ id: PantryCategory | "all"; label: string }> = [
  { id: "all", label: "All" },
  { id: "produce", label: "Produce" },
  { id: "protein", label: "Protein" },
  { id: "pantry", label: "Pantry" },
  { id: "dairy_alt", label: "Dairy & Alt" },
  { id: "spices", label: "Spices & Oils" },
];

const CATEGORY_DOT: Record<PantryCategory, string> = {
  produce: "bg-emerald-600",
  protein: "bg-amber-600",
  pantry: "bg-stone-500",
  dairy_alt: "bg-amber-800",
  spices: "bg-orange-600",
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Unable to read selected image"));
    reader.readAsDataURL(file);
  });
}

export function PantryScreen({
  box,
  update,
  pantry,
  pantryCategories,
  profile,
  isMockMode,
  entitlement,
  onOpenPlus,
  onAddManual,
  onEditItem,
  onRemoveItem,
  onScanImage,
  onConfirmScan,
  onSaveTaste,
  onSeedSamplePantry,
  onGoToPicks,
}: PantryScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingScanType, setPendingScanType] =
    useState<ScanPantryRequest["imageType"]>("fridge_photo");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [reviewItems, setReviewItems] = useState<DetectedIngredient[] | null>(
    null,
  );
  const [savingReview, setSavingReview] = useState(false);

  const [quickName, setQuickName] = useState("");
  const [quickQty, setQuickQty] = useState(1);
  const [quickCategory, setQuickCategory] = useState<PantryCategory>("produce");
  const [selectedCategory, setSelectedCategory] = useState<
    PantryCategory | "all"
  >("all");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");

  const [tastesOpen, setTastesOpen] = useState(false);
  const [customAllergen, setCustomAllergen] = useState("");

  const currentDiet = profile?.diet ?? "none";
  const currentCuisines = profile?.cuisines ?? [];
  const currentAllergies = profile?.allergies ?? [];
  const currentCookTime = profile?.cook_time_minutes ?? 30;

  const [shelf, toggle] = useState(true);
  const [selected, inspect] = useState<number>();
  const urgent = pantry.filter((p) => rescue(box.expiry[p.id])).length;
  const getItemCategory = (item: Ingredient): PantryCategory =>
    pantryCategories[item.id] ?? inferPantryCategory(item.ingredient);

  const filteredPantry =
    selectedCategory === "all"
      ? pantry
      : pantry.filter((item) => getItemCategory(item) === selectedCategory);

  const scanQuota = entitlement.quotas.pantry_photo_scan;
  const scanAccess = evaluateFeatureAccess(entitlement, "pantry_photo_scan", {
    isOnline: isMockMode || (typeof navigator === "undefined" ? true : navigator.onLine),
  });

  const triggerScanPicker = (imageType: ScanPantryRequest["imageType"]) => {
    setScanError(null);
    if (!scanAccess.allowed) {
      setScanError(
        scanAccess.userMessage ??
          CLOUD_FEATURE_META.pantry_photo_scan.fallbackMessage,
      );
      return;
    }
    setPendingScanType(imageType);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const scanWithPreview = async (request: ScanPantryRequest) => {
    const items = await onScanImage(request);
    if (
      isMockMode &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      await new Promise((resolve) => window.setTimeout(resolve, 1050));
    }
    return items;
  };
  const runDemoScan = async (imageType: ScanPantryRequest["imageType"]) => {
    setScanError(null);
    setScanning(true);
    try {
      // Minimal valid placeholder base64 for offline OCR fixture (never stored).
      const items = await scanWithPreview({
        imageBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
        imageType,
      });
      setReviewItems(items);
    } catch (error) {
      setScanError(
        error instanceof Error && error.message
          ? error.message
          : "Scan failed. You can still type ingredients directly below.",
      );
    } finally {
      setScanning(false);
    }
  };

  const handleFileSelected = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setScanError(null);
    setScanning(true);
    try {
      const base64 = await readFileAsBase64(file);
      const items = await scanWithPreview({
        imageBase64: base64 || "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
        imageType: pendingScanType,
      });
      setReviewItems(items);
    } catch {
      setScanError(
        "Could not read that photo. Manual quick-add below is always ready.",
      );
    } finally {
      setScanning(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleConfirmReview = async () => {
    if (!reviewItems || reviewItems.length === 0) return;
    const valid = reviewItems.filter(
      (item) => item.name.trim().length > 0 && item.quantity >= 1,
    );
    if (valid.length === 0) {
      setScanError("Keep at least one ingredient with a name and quantity.");
      return;
    }
    setSavingReview(true);
    try {
      await onConfirmScan(valid);
      setReviewItems(null);
      toggle(true);
      setSelectedCategory("all");
      setScanError(null);
    } catch {
      setScanError("Unable to save scanned items. Check names and quantities.");
    } finally {
      setSavingReview(false);
    }
  };

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = quickName.trim();
    if (!cleaned) return;
    await onAddManual(
      cleaned,
      Math.max(1, quickQty),
      quickCategory || inferPantryCategory(cleaned),
    );
    setQuickName("");
    setQuickQty(1);
  };

  const updateTaste = async (patch: Partial<TasteProfileInput>) => {
    await onSaveTaste({
      cuisines: patch.cuisines !== undefined ? patch.cuisines : currentCuisines,
      diet: patch.diet !== undefined ? patch.diet : currentDiet,
      allergies:
        patch.allergies !== undefined ? patch.allergies : currentAllergies,
      cook_time_minutes:
        patch.cook_time_minutes !== undefined
          ? patch.cook_time_minutes
          : currentCookTime,
    });
  };

  const toggleCuisine = async (cuisine: string) => {
    const exists = currentCuisines.includes(cuisine);
    const next = exists
      ? currentCuisines.filter((c) => c !== cuisine)
      : [...currentCuisines, cuisine];
    await updateTaste({ cuisines: next });
  };

  const toggleAllergen = async (allergen: string) => {
    const norm = normalizeToken(allergen);
    const exists = currentAllergies.some((a) => normalizeToken(a) === norm);
    const next = exists
      ? currentAllergies.filter((a) => normalizeToken(a) !== norm)
      : [...currentAllergies, norm];
    await updateTaste({ allergies: next });
  };

  const addCustomAllergen = async (e: FormEvent) => {
    e.preventDefault();
    const norm = normalizeToken(customAllergen);
    if (!norm) return;
    if (!currentAllergies.some((a) => normalizeToken(a) === norm)) {
      await updateTaste({ allergies: [...currentAllergies, norm] });
    }
    setCustomAllergen("");
  };

  const customOnlyAllergens = currentAllergies.filter(
    (a) => !(COMMON_ALLERGENS as readonly string[]).includes(normalizeToken(a)),
  );

  return (
    <div className="animate-screen-in space-y-4 pb-6">
      {/* Hidden native camera / system photo picker input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="hidden"
        aria-label="Choose fridge or receipt photo"
      />

      {/* Hero Camera / Receipt Scan Card */}
      <div className="page-heading">
        <h2>My Pantry</h2>
        <span>{pantry.length} items</span>
      </div>
      <section
        aria-label="Scan pantry or receipt"
        className={scanning ? "scan scanning" : "scan"}
      >
        <div className="scene">
          <div>
            <h3 aria-live="polite">
              {scanning ? (
                "Scanning…"
              ) : (
                <>
                  What’s in
                  <br />
                  your fridge?
                </>
              )}
            </h3>
            <p>
              Review before saving.
              <br />
              Photos aren’t stored.
            </p>
          </div>
          <div className="finder">
            <MarketBag />
            <i />
            <i />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={scanning}
            className="cta"
            onClick={() => triggerScanPicker("fridge_photo")}
          >
            <Camera size={18} /> Snap Fridge
          </button>
          <button
            disabled={scanning}
            className="secondary"
            onClick={() => triggerScanPicker("receipt")}
          >
            <ReceiptText size={17} /> Scan Receipt
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 pb-2 text-xs">
          <span>
            Cloud scans: <strong>{scanQuota.remaining}/{scanQuota.limit}</strong> left this month
          </span>
          <button
            type="button"
            onClick={() => onOpenPlus("pantry_photo_scan")}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-surface px-2.5 text-[11px] font-bold text-herb ring-1 ring-line"
          >
            <Sparkles size={12} aria-hidden="true" />
            <span>Hearthline+</span>
          </button>
        </div>
        {isMockMode && (
          <div className="demos">
            <span>Try a demo</span>
            <button
              disabled={scanning}
              onClick={() => runDemoScan("fridge_photo")}
            >
              Demo Fridge
            </button>
            <button disabled={scanning} onClick={() => runDemoScan("receipt")}>
              Demo Receipt
            </button>
          </div>
        )}
        {scanError && (
          <p
            role="alert"
            className="mt-2.5 rounded-xl bg-amber-950/60 px-3 py-2 text-xs font-medium text-amber-100"
          >
            {scanError}
          </p>
        )}
      </section>

      {/* Review OCR Detections Drawer Card */}
      {reviewItems && (
        <section
          aria-label="Review detected ingredients"
          className="rounded-3xl border-2 border-herb bg-surface p-4 shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-ink">
                Review Scanned Items ({reviewItems.length})
              </h3>
              <p className="text-xs text-muted">
                Fix names, integer counts, or remove wrong guesses before
                saving.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReviewItems(null)}
              aria-label="Discard scan suggestions"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-muted hover:bg-stone-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="scan-chips">
            {reviewItems.map((item, i) => (
              <span
                key={item.id}
                style={{ animationDelay: `${Math.min(i, 8) * 65}ms` }}
              >
                {item.confidence >= 0.75 ? (
                  <Check size={14} />
                ) : (
                  <ShieldAlert size={14} />
                )}
                {item.name}
              </span>
            ))}
          </div>
          <div className="mt-3 space-y-2.5">
            {reviewItems.map((det, index) => {
              const uncertain = det.confidence < 0.75;
              return (
                <div
                  key={det.id}
                  style={{ animationDelay: `${Math.min(index, 8) * 65}ms` }}
                  className={`detected rounded-2xl border p-3 ${
                    uncertain
                      ? "border-amber-300 bg-amber-50/70"
                      : "border-stone-200 bg-stone-50/60"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={det.name}
                      onChange={(e) =>
                        setReviewItems((prev) =>
                          prev
                            ? prev.map((row) =>
                                row.id === det.id
                                  ? { ...row, name: e.target.value }
                                  : row,
                              )
                            : prev,
                        )
                      }
                      aria-label={`Ingredient name for ${det.name}`}
                      className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-stone-300 bg-surface px-3 text-sm font-medium text-ink focus:border-herb focus:outline-none"
                    />
                    <div className="flex items-center rounded-xl border border-stone-300 bg-surface">
                      <button
                        type="button"
                        aria-label={`Decrease quantity for ${det.name}`}
                        onClick={() =>
                          setReviewItems((prev) =>
                            prev
                              ? prev.map((row) =>
                                  row.id === det.id
                                    ? {
                                        ...row,
                                        quantity: Math.max(1, row.quantity - 1),
                                      }
                                    : row,
                                )
                              : prev,
                          )
                        }
                        className="flex h-11 w-11 items-center justify-center text-ink"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold">
                        {det.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity for ${det.name}`}
                        onClick={() =>
                          setReviewItems((prev) =>
                            prev
                              ? prev.map((row) =>
                                  row.id === det.id
                                    ? { ...row, quantity: row.quantity + 1 }
                                    : row,
                                )
                              : prev,
                          )
                        }
                        className="flex h-11 w-11 items-center justify-center text-ink"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${det.name} from scan`}
                      onClick={() =>
                        setReviewItems((prev) =>
                          prev ? prev.filter((row) => row.id !== det.id) : prev,
                        )
                      }
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-200/70 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-medium">
                    <span
                      className={`rounded-full px-2 py-0.5 ${
                        uncertain
                          ? "bg-amber-200 text-amber-950"
                          : "bg-emerald-100 text-emerald-900"
                      }`}
                    >
                      {Math.round(det.confidence * 100)}% match
                      {uncertain ? " · verify" : ""}
                    </span>
                    <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-stone-700">
                      {det.unit} · {det.category}
                    </span>
                    <span className="text-stone-500">
                      {det.estimatedExpiryDate
                        ? `Est. exp ${det.estimatedExpiryDate}`
                        : "Expiry unknown"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3.5 flex gap-2">
            <button
              type="button"
              onClick={() => setReviewItems(null)}
              className="min-h-[46px] flex-1 rounded-2xl border border-stone-300 bg-surface px-4 text-sm font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingReview || reviewItems.length === 0}
              onClick={handleConfirmReview}
              className="min-h-[46px] flex-[2] rounded-2xl bg-primary px-4 text-sm font-semibold text-white shadow-xs disabled:opacity-50"
            >
              {savingReview
                ? "Saving..."
                : `Confirm & Add (${reviewItems.length})`}
            </button>
          </div>
        </section>
      )}

      {/* Tastes & Allergens Quick-Setup Pill Bar */}
      <section
        aria-label="Tastes and allergens setup"
        className="rounded-3xl border border-line bg-surface p-3.5 shadow-2xs"
      >
        <button
          type="button"
          onClick={() => setTastesOpen((v) => !v)}
          aria-expanded={tastesOpen}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <ShieldAlert
                className={`h-4 w-4 shrink-0 ${
                  currentAllergies.length > 0 ? "text-red-900" : "text-herb"
                }`}
                aria-hidden="true"
              />
              <span className="text-sm font-bold text-ink">
                Tastes &amp; Allergens
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              Diet: <strong className="capitalize">{currentDiet}</strong> ·{" "}
              {currentCuisines.length} cuisines ·{" "}
              <span
                className={
                  currentAllergies.length > 0
                    ? "font-semibold text-red-900"
                    : ""
                }
              >
                {currentAllergies.length} allergen
                {currentAllergies.length === 1 ? "" : "s"} excluded
              </span>
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-ink">
            {tastesOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </span>
        </button>

        {/* Always-visible quick allergen pill strip when collapsed */}
        {!tastesOpen && currentAllergies.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {currentAllergies.map((flag) => (
              <span
                key={flag}
                className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800 ring-1 ring-red-200"
              >
                No {flag}
              </span>
            ))}
          </div>
        )}

        {tastesOpen && (
          <div className="mt-3 space-y-3.5 border-t border-stone-100 pt-3">
            {/* Diet */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Diet
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {SUPPORTED_DIETS.map((diet) => {
                  const active = normalizeToken(currentDiet) === diet;
                  return (
                    <button
                      key={diet}
                      type="button"
                      onClick={() => updateTaste({ diet })}
                      className={`min-h-[44px] rounded-full px-3.5 text-xs font-semibold capitalize transition ${
                        active
                          ? "bg-sage text-white"
                          : "bg-stone-100 text-ink hover:bg-stone-200"
                      }`}
                    >
                      {diet}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cuisines */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Favorite Cuisines
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {COMMON_CUISINES.map((cuisine) => {
                  const active = currentCuisines.includes(cuisine);
                  return (
                    <button
                      key={cuisine}
                      type="button"
                      onClick={() => toggleCuisine(cuisine)}
                      className={`min-h-[44px] rounded-full px-3.5 text-xs font-semibold capitalize transition ${
                        active
                          ? "bg-espresso text-white"
                          : "bg-stone-100 text-ink hover:bg-stone-200"
                      }`}
                    >
                      {cuisine}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Allergens */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-red-900">
                Allergen Exclusions (Strict Filter)
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Excluded recipes never surface in Tonight&apos;s Picks. Always
                verify product labels independently.
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {COMMON_ALLERGENS.map((allergen) => {
                  const active = currentAllergies.some(
                    (a) => normalizeToken(a) === allergen,
                  );
                  return (
                    <button
                      key={allergen}
                      type="button"
                      onClick={() => toggleAllergen(allergen)}
                      className={`min-h-[44px] rounded-full px-3 text-xs font-semibold capitalize transition ${
                        active
                          ? "bg-[#B91C1C] text-white"
                          : "bg-red-50/70 text-red-950 ring-1 ring-red-200/80 hover:bg-red-100"
                      }`}
                    >
                      {active ? `✕ ${allergen}` : allergen}
                    </button>
                  );
                })}
                {customOnlyAllergens.map((allergen) => (
                  <button
                    key={allergen}
                    type="button"
                    onClick={() => toggleAllergen(allergen)}
                    className="min-h-[44px] rounded-full bg-[#B91C1C] px-3 text-xs font-semibold text-white"
                  >
                    ✕ {allergen}
                  </button>
                ))}
              </div>

              <form onSubmit={addCustomAllergen} className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  value={customAllergen}
                  onChange={(e) => setCustomAllergen(e.target.value)}
                  placeholder="Add specific ingredient to avoid..."
                  aria-label="Custom allergen or ingredient to exclude"
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm text-ink placeholder:text-stone-400 focus:border-[#B91C1C] focus:bg-surface focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[44px] shrink-0 rounded-xl bg-stone-800 px-3.5 text-xs font-semibold text-white"
                >
                  Exclude
                </button>
              </form>
            </div>
          </div>
        )}
      </section>

      {/* Manual Quick-Add Bar */}
      <section
        aria-label="Quick add pantry ingredient"
        className="rounded-3xl border border-line bg-surface p-3.5 shadow-2xs"
      >
        <form onSubmit={handleQuickAdd} className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="text"
              value={quickName}
              onChange={(e) => {
                setQuickName(e.target.value);
                if (e.target.value.trim().length > 2) {
                  setQuickCategory(inferPantryCategory(e.target.value));
                }
              }}
              placeholder="Add an ingredient"
              aria-label="Add pantry ingredient"
              className="min-h-[46px] min-w-0 flex-1 rounded-2xl border border-stone-300 bg-paper px-3.5 text-sm text-ink placeholder:text-stone-400 focus:border-herb focus:bg-surface focus:outline-none"
            />
            <button
              type="submit"
              disabled={!quickName.trim()}
              aria-label="Add ingredient to pantry"
              className="flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center gap-1 rounded-2xl bg-primary px-4 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-40"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-muted">Qty</span>
              <div className="flex items-center rounded-xl border border-stone-200 bg-paper">
                <button
                  type="button"
                  aria-label="Decrease quick-add quantity"
                  onClick={() => setQuickQty((q) => Math.max(1, q - 1))}
                  className="flex h-11 w-11 items-center justify-center text-ink"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center text-sm font-bold">
                  {quickQty}
                </span>
                <button
                  type="button"
                  aria-label="Increase quick-add quantity"
                  onClick={() => setQuickQty((q) => q + 1)}
                  className="flex h-11 w-11 items-center justify-center text-ink"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <select
              value={quickCategory}
              onChange={(e) =>
                setQuickCategory(e.target.value as PantryCategory)
              }
              aria-label="Ingredient category"
              className="min-h-[44px] rounded-xl border border-stone-200 bg-paper px-2.5 text-xs font-semibold text-ink"
            >
              <option value="produce">Produce</option>
              <option value="protein">Protein</option>
              <option value="pantry">Pantry</option>
              <option value="dairy_alt">Dairy &amp; Alt</option>
              <option value="spices">Spices &amp; Oils</option>
            </select>
          </div>
        </form>
      </section>

      <div className="between counter-title">
        <Braise
          outfit={box.outfit}
          mood={!pantry.length ? "sleepy" : urgent ? "excited" : "calm"}
        />
        <div>
          <h3 className="aisle">My counter</h3>
          <p>
            {urgent
              ? urgent + " to rescue"
              : pantry.length
                ? pantry.length + " on the shelf"
                : "Room to grow"}
          </p>
        </div>
        <div className="choices">
          {["Shelf", "List"].map((v, i) => (
            <button
              key={v}
              aria-pressed={shelf === !i}
              onClick={() => toggle(!i)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <div
        role="group"
        aria-label="Filter pantry by category"
        className="grid grid-cols-3 gap-1.5"
      >
        {CATEGORY_META.map((cat) => {
          const count =
            cat.id === "all"
              ? pantry.length
              : pantry.filter((i) => getItemCategory(i) === cat.id).length;
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"

              aria-pressed={active}
              onClick={() => setSelectedCategory(cat.id)}
              className={`min-h-[44px] rounded-full px-1 text-xs font-semibold transition ${
                active
                  ? "bg-espresso text-white"
                  : "border border-line bg-surface text-muted hover:bg-stone-50"
              }`}
            >
              {cat.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Pantry Items List */}
      <section
        aria-label="Your pantry items"
        data-counter={box.counter}
        className={shelf && filteredPantry.length ? "shelf" : "space-y-2"}
      >
        {filteredPantry.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-stone-300 bg-surface/80 p-6 text-center">
            <p className="text-sm font-semibold text-ink">
              {pantry.length === 0 && <MarketBag empty />}
              {pantry.length === 0
                ? "Your pantry is empty"
                : "No items in this category"}
            </p>
            <p className="mt-1 text-xs text-muted">
              Snap a fridge photo, scan a receipt, or quick-add ingredients
              above.
            </p>
            {pantry.length === 0 && isMockMode && onSeedSamplePantry && (
              <button
                type="button"
                onClick={onSeedSamplePantry}
                className="mt-3.5 inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-primary px-4 text-xs font-semibold text-white"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Load Sample Pantry</span>
              </button>
            )}
          </div>
        ) : (
          filteredPantry.map((item, index) => {
            const date = box.expiry[item.id];
            if (shelf && selected !== item.id)
              return (
                <button
                  key={item.id}
                  className={rescue(date) ? "tile rescue" : "tile"}
                  style={{ animationDelay: (index % 6) * 55 + "ms" }}
                  onClick={() => {
                    sound("clink");
                    inspect(item.id);
                  }}
                >
                  <Produce name={item.ingredient} />
                  {item.ingredient} × {item.quantity ?? 1}
                  {rescue(date) && <b>Rescue me!</b>}
                  {daysTo(date) < 0 && <b>Check date</b>}
                </button>
              );
            const cat = getItemCategory(item);
            const isEditing = editingId === item.id;
            const qty = item.quantity ?? 1;

            return (
              <div key={item.id} className="stock">
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-2 py-2 shadow-2xs">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${CATEGORY_DOT[cat]}`}
                      aria-hidden="true"
                    />
                    {isEditing ? (
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          aria-label="Edit ingredient name"
                          className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-herb px-2.5 text-sm font-medium text-ink focus:outline-none"
                        />
                        <button
                          type="button"
                          aria-label="Save edited name"
                          onClick={async () => {
                            if (editingName.trim()) {
                              await onEditItem(
                                item.id,
                                editingName.trim(),
                                qty,
                              );
                            }
                            setEditingId(null);
                          }}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sage text-white"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditingName(item.ingredient);
                        }}
                        className="group flex min-h-[44px] min-w-0 flex-1 items-center gap-1.5 text-left"
                      >
                        <span className="text-sm font-semibold capitalize text-ink">
                          {item.ingredient}
                        </span>
                        <Edit3
                          className="h-3.5 w-3.5 shrink-0 text-stone-400 opacity-60 group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex shrink-0 items-center gap-1">
                      <div className="flex items-center rounded-xl border border-stone-200 bg-paper">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.ingredient} quantity`}
                          onClick={() =>
                            qty <= 1
                              ? onRemoveItem(item.id)
                              : onEditItem(item.id, item.ingredient, qty - 1)
                          }
                          className="flex h-11 w-11 items-center justify-center text-ink"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-6 text-center text-sm font-bold text-ink">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.ingredient} quantity`}
                          onClick={() =>
                            onEditItem(item.id, item.ingredient, qty + 1)
                          }
                          className="flex h-11 w-11 items-center justify-center text-ink"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete ${item.ingredient}`}
                        onClick={() => onRemoveItem(item.id)}
                        className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-400 transition hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
                {(shelf || isEditing) && (
                  <div className="between">
                    <label>
                      Use by{" "}
                      <input
                        type="date"
                        value={date ?? ""}
                        onChange={(e) =>
                          update({
                            expiry: {
                              ...box.expiry,
                              [item.id]: e.target.value,
                            },
                          })
                        }
                      />
                    </label>
                    {shelf && (
                      <button
                        onClick={() => {
                          inspect(undefined);
                          setEditingId(null);
                        }}
                      >
                        Done
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {pantry.length > 0 && (
        <button
          type="button"
          onClick={onGoToPicks}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-espresso px-4 text-sm font-semibold text-white shadow-sm transition active:scale-[0.99]"
        >
          <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
          <span>See Tonight&apos;s 3 Picks</span>
        </button>
      )}
    </div>
  );
}
