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
  pantry: Ingredient[];
  pantryCategories: Record<number, PantryCategory>;
  profile: TasteProfile | null;
  isMockMode: boolean;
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
  dairy_alt: "bg-sky-600",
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
  pantry,
  pantryCategories,
  profile,
  isMockMode,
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

  const getItemCategory = (item: Ingredient): PantryCategory =>
    pantryCategories[item.id] ?? inferPantryCategory(item.ingredient);

  const filteredPantry =
    selectedCategory === "all"
      ? pantry
      : pantry.filter((item) => getItemCategory(item) === selectedCategory);

  const triggerScanPicker = (imageType: ScanPantryRequest["imageType"]) => {
    setScanError(null);
    setPendingScanType(imageType);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const runDemoScan = async (imageType: ScanPantryRequest["imageType"]) => {
    setScanError(null);
    setScanning(true);
    try {
      // Minimal valid placeholder base64 for offline OCR fixture (never stored).
      const items = await onScanImage({
        imageBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
        imageType,
      });
      setReviewItems(items);
    } catch {
      setScanError(
        "Scan failed. You can still type ingredients directly below.",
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
      const items = await onScanImage({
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
        className="sr-only"
        aria-label="Choose fridge or receipt photo"
      />

      {/* Hero Camera / Receipt Scan Card */}
      <section
        aria-label="Scan pantry or receipt"
        className="rounded-3xl bg-[#1B6B4A] p-4 text-white shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-100">
              Pantry First
            </p>
            <h2 className="mt-0.5 text-lg font-bold leading-snug">
              Snap your fridge or receipt
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-emerald-50/90">
              Review detected items before saving. Photos are processed on demand
              and never saved on your device.
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
            {pantry.length} items
          </span>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={scanning}
            onClick={() => triggerScanPicker("fridge_photo")}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-white px-3 py-2.5 text-sm font-semibold text-[#14553A] shadow-xs transition active:scale-[0.98] disabled:opacity-60"
          >
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Snap Fridge</span>
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={() => triggerScanPicker("receipt")}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-[#134E36] px-3 py-2.5 text-sm font-semibold text-white ring-1 ring-white/25 transition active:scale-[0.98] disabled:opacity-60"
          >
            <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Scan Receipt</span>
          </button>
        </div>

        {isMockMode && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/15 px-3 py-2">
            <span className="text-xs text-emerald-50">
              Offline prototype OCR:
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={scanning}
                onClick={() => runDemoScan("fridge_photo")}
                className="min-h-[44px] rounded-xl bg-white/15 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/25"
              >
                {scanning ? "Scanning..." : "Demo Fridge"}
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => runDemoScan("receipt")}
                className="min-h-[44px] rounded-xl bg-white/15 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/25"
              >
                Demo Receipt
              </button>
            </div>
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
          className="rounded-3xl border-2 border-[#1B6B4A] bg-white p-4 shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#1C1917]">
                Review Scanned Items ({reviewItems.length})
              </h3>
              <p className="text-xs text-[#57534E]">
                Fix names, integer counts, or remove wrong guesses before saving.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReviewItems(null)}
              aria-label="Discard scan suggestions"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#57534E] hover:bg-stone-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-3 space-y-2.5">
            {reviewItems.map((det) => {
              const uncertain = det.confidence < 0.75;
              return (
                <div
                  key={det.id}
                  className={`rounded-2xl border p-3 ${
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
                      className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-[#1C1917] focus:border-[#1B6B4A] focus:outline-none"
                    />
                    <div className="flex items-center rounded-xl border border-stone-300 bg-white">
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
                        className="flex h-11 w-11 items-center justify-center text-[#1C1917]"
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
                        className="flex h-11 w-11 items-center justify-center text-[#1C1917]"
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

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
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
              className="min-h-[46px] flex-1 rounded-2xl border border-stone-300 bg-white px-4 text-sm font-semibold text-[#1C1917]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={savingReview || reviewItems.length === 0}
              onClick={handleConfirmReview}
              className="min-h-[46px] flex-[2] rounded-2xl bg-[#1B6B4A] px-4 text-sm font-semibold text-white shadow-xs disabled:opacity-50"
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
        className="rounded-3xl border border-[#EAE4DC] bg-white p-3.5 shadow-2xs"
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
                  currentAllergies.length > 0
                    ? "text-[#B91C1C]"
                    : "text-[#1B6B4A]"
                }`}
                aria-hidden="true"
              />
              <span className="text-sm font-bold text-[#1C1917]">
                Tastes &amp; Allergens
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-[#57534E]">
              Diet: <strong className="capitalize">{currentDiet}</strong> ·{" "}
              {currentCuisines.length} cuisines ·{" "}
              <span
                className={
                  currentAllergies.length > 0
                    ? "font-semibold text-[#B91C1C]"
                    : ""
                }
              >
                {currentAllergies.length} allergen
                {currentAllergies.length === 1 ? "" : "s"} excluded
              </span>
            </p>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-[#1C1917]">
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
              <p className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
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
                          ? "bg-[#1B6B4A] text-white"
                          : "bg-stone-100 text-[#1C1917] hover:bg-stone-200"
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
              <p className="text-xs font-semibold uppercase tracking-wide text-[#57534E]">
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
                          ? "bg-[#1C1917] text-white"
                          : "bg-stone-100 text-[#1C1917] hover:bg-stone-200"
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
              <p className="text-xs font-semibold uppercase tracking-wide text-[#B91C1C]">
                Allergen Exclusions (Strict Filter)
              </p>
              <p className="mt-0.5 text-[11px] text-[#57534E]">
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
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#B91C1C] focus:bg-white focus:outline-none"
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
        className="rounded-3xl border border-[#EAE4DC] bg-white p-3.5 shadow-2xs"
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
              placeholder="Quick add (e.g., spinach, pasta, lime)..."
              aria-label="Add pantry ingredient"
              className="min-h-[46px] min-w-0 flex-1 rounded-2xl border border-stone-300 bg-[#FAF8F5] px-3.5 text-sm text-[#1C1917] placeholder:text-stone-400 focus:border-[#1B6B4A] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!quickName.trim()}
              aria-label="Add ingredient to pantry"
              className="flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center gap-1 rounded-2xl bg-[#1B6B4A] px-4 text-sm font-semibold text-white shadow-xs transition active:scale-[0.98] disabled:opacity-40"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-[#57534E]">Qty</span>
              <div className="flex items-center rounded-xl border border-stone-200 bg-[#FAF8F5]">
                <button
                  type="button"
                  aria-label="Decrease quick-add quantity"
                  onClick={() => setQuickQty((q) => Math.max(1, q - 1))}
                  className="flex h-11 w-11 items-center justify-center text-[#1C1917]"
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
                  className="flex h-11 w-11 items-center justify-center text-[#1C1917]"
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
              className="min-h-[44px] rounded-xl border border-stone-200 bg-[#FAF8F5] px-2.5 text-xs font-semibold text-[#1C1917]"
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

      {/* Category Filter Chips */}
      <div
        role="tablist"
        aria-label="Filter pantry by category"
        className="no-scrollbar flex gap-2 overflow-x-auto py-0.5"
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
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat.id)}
              className={`min-h-[44px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition ${
                active
                  ? "bg-[#1C1917] text-white"
                  : "border border-[#EAE4DC] bg-white text-[#57534E] hover:bg-stone-50"
              }`}
            >
              {cat.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Pantry Items List */}
      <section aria-label="Your pantry items" className="space-y-2">
        {filteredPantry.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-stone-300 bg-white/80 p-6 text-center">
            <p className="text-sm font-semibold text-[#1C1917]">
              {pantry.length === 0
                ? "Your pantry is empty"
                : "No items in this category"}
            </p>
            <p className="mt-1 text-xs text-[#57534E]">
              Snap a fridge photo, scan a receipt, or quick-add ingredients
              above.
            </p>
            {pantry.length === 0 && isMockMode && onSeedSamplePantry && (
              <button
                type="button"
                onClick={onSeedSamplePantry}
                className="mt-3.5 inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-[#1B6B4A] px-4 text-xs font-semibold text-white"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Load Sample Pantry</span>
              </button>
            )}
          </div>
        ) : (
          filteredPantry.map((item) => {
            const cat = getItemCategory(item);
            const isEditing = editingId === item.id;
            const qty = item.quantity ?? 1;

            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-[#EAE4DC] bg-white px-3 py-2 shadow-2xs"
              >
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
                        className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[#1B6B4A] px-2.5 text-sm font-medium text-[#1C1917] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Save edited name"
                        onClick={async () => {
                          if (editingName.trim()) {
                            await onEditItem(item.id, editingName.trim(), qty);
                          }
                          setEditingId(null);
                        }}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1B6B4A] text-white"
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
                      <span className="truncate text-sm font-semibold capitalize text-[#1C1917]">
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
                    <div className="flex items-center rounded-xl border border-stone-200 bg-[#FAF8F5]">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.ingredient} quantity`}
                        onClick={() =>
                          qty <= 1
                            ? onRemoveItem(item.id)
                            : onEditItem(item.id, item.ingredient, qty - 1)
                        }
                        className="flex h-11 w-11 items-center justify-center text-[#1C1917]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold text-[#1C1917]">
                        {qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${item.ingredient} quantity`}
                        onClick={() =>
                          onEditItem(item.id, item.ingredient, qty + 1)
                        }
                        className="flex h-11 w-11 items-center justify-center text-[#1C1917]"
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
            );
          })
        )}
      </section>

      {pantry.length > 0 && (
        <button
          type="button"
          onClick={onGoToPicks}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#1C1917] px-4 text-sm font-semibold text-white shadow-sm transition active:scale-[0.99]"
        >
          <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
          <span>See Tonight&apos;s 3 Picks</span>
        </button>
      )}
    </div>
  );
}
