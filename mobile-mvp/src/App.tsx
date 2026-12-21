import { Settings, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MobileError,
  createMockAdapter,
  resolveDataAdapter,
  type MobileDataAdapter,
} from "./adapters/index.ts";
import { BottomNav, type AppTab } from "./components/BottomNav.tsx";
import { SettingsModal } from "./components/SettingsModal.tsx";
import type {
  CookTimeFilter,
  DetectedIngredient,
  DinnerPick,
  GenerateDinnerPicksResponse,
  Ingredient,
  LocalPreferenceLearning,
  PantryCategory,
  ScanPantryRequest,
  ShoppingItem,
  ShoppingList,
  TasteProfile,
  TasteProfileInput,
} from "./contracts/types.ts";
import {
  applyPickFeedback,
  createEmptyPreferenceLearning,
  inferPantryCategory,
  mergeShoppingItems,
} from "./domain/recipes.ts";
import { CookViewScreen } from "./screens/CookViewScreen.tsx";
import { PantryScreen } from "./screens/PantryScreen.tsx";
import { ShoppingListScreen } from "./screens/ShoppingListScreen.tsx";
import { TonightPicksScreen } from "./screens/TonightPicksScreen.tsx";
import {
  loadLocalTelemetry,
  loadPantryCategories,
  loadPreferenceLearning,
  recordLocalTelemetry,
  savePantryCategories,
  savePreferenceLearning,
  wipeAllLocalData,
} from "./storage/localStore.ts";

interface ToastState {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export function App() {
  const envResolution = useMemo(
    () =>
      resolveDataAdapter({
        VITE_WFD_DATA_MODE: import.meta.env.VITE_WFD_DATA_MODE,
        VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY:
          import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        VITE_PRIVACY_POLICY_URL: import.meta.env.VITE_PRIVACY_POLICY_URL,
        VITE_DATA_DELETION_URL: import.meta.env.VITE_DATA_DELETION_URL,
      }),
    [],
  );

  const [adapter, setAdapter] = useState<MobileDataAdapter>(
    () => envResolution.adapter,
  );
  const [activeTab, setActiveTab] = useState<AppTab>("pantry");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [pantry, setPantry] = useState<Ingredient[]>([]);
  const [pantryCategories, setPantryCategories] = useState<
    Record<number, PantryCategory>
  >(() => loadPantryCategories());
  const [profile, setProfile] = useState<TasteProfile | null>(null);
  const [shoppingList, setShoppingList] = useState<ShoppingList | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);

  const [cookTimeFilter, setCookTimeFilter] = useState<CookTimeFilter>(30);
  const [localLearning, setLocalLearning] = useState<LocalPreferenceLearning>(
    () => loadPreferenceLearning(),
  );
  const [picksResponse, setPicksResponse] =
    useState<GenerateDinnerPicksResponse>({
      status: "insufficient_matches",
      picks: [],
    });
  const [picksLoading, setPicksLoading] = useState(true);
  const [selectedPick, setSelectedPick] = useState<DinnerPick | null>(null);
  const [telemetryCount, setTelemetryCount] = useState(
    () => loadLocalTelemetry().length,
  );

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4000);
  }, []);

  const trackEvent = useCallback(
    (event: Parameters<typeof recordLocalTelemetry>[0]) => {
      recordLocalTelemetry(event);
      setTelemetryCount(loadLocalTelemetry().length);
    },
    [],
  );

  const refreshPicks = useCallback(
    async (
      currentAdapter: MobileDataAdapter,
      timeFilter: CookTimeFilter,
      learning: LocalPreferenceLearning,
    ) => {
      setPicksLoading(true);
      try {
        const excludeIds = Array.from(
          new Set([...learning.swappedPickIds, ...learning.dismissedPickIds]),
        );
        const res = await currentAdapter.picks(
          {
            cook_time_minutes: timeFilter === null ? 120 : timeFilter,
            exclude_pick_ids: excludeIds,
          },
          learning,
        );
        setPicksResponse(res);
      } finally {
        setPicksLoading(false);
      }
    },
    [],
  );

  const hydrateFromAdapter = useCallback(
    async (
      currentAdapter: MobileDataAdapter,
      timeFilter: CookTimeFilter,
      learning: LocalPreferenceLearning,
    ) => {
      const [pantryRows, tasteRows, listRows] = await Promise.all([
        currentAdapter.pantry(),
        currentAdapter.taste(),
        currentAdapter.lists(),
      ]);
      setPantry(pantryRows);
      setProfile(tasteRows[0] ?? null);
      setShoppingList(listRows[0] ?? null);
      setConflictNotice(null);
      await refreshPicks(currentAdapter, timeFilter, learning);
    },
    [refreshPicks],
  );

  useEffect(() => {
    void hydrateFromAdapter(adapter, cookTimeFilter, localLearning);
    // Initial hydration when adapter instance changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // --- Screen 1: Pantry & Tastes ---

  const handleAddManual = async (
    ingredient: string,
    quantity: number,
    category: PantryCategory,
  ) => {
    const inserted = await adapter.add([{ ingredient, quantity }]);
    const nextCats = { ...pantryCategories };
    inserted.forEach((row) => {
      nextCats[row.id] = category;
    });
    setPantryCategories(nextCats);
    savePantryCategories(nextCats);

    const updatedPantry = await adapter.pantry();
    setPantry(updatedPantry);
    trackEvent("pantry_item_added");
    await refreshPicks(adapter, cookTimeFilter, localLearning);
    showToast({ message: `Added ${ingredient} to pantry` });
  };

  const handleEditPantryItem = async (
    id: number,
    ingredient: string,
    quantity: number,
    category?: PantryCategory,
  ) => {
    await adapter.edit(id, { ingredient, quantity });
    if (category) {
      const nextCats = { ...pantryCategories, [id]: category };
      setPantryCategories(nextCats);
      savePantryCategories(nextCats);
    }
    const updatedPantry = await adapter.pantry();
    setPantry(updatedPantry);
    await refreshPicks(adapter, cookTimeFilter, localLearning);
  };

  const handleRemovePantryItem = async (id: number) => {
    await adapter.remove(id);
    const nextCats = { ...pantryCategories };
    delete nextCats[id];
    setPantryCategories(nextCats);
    savePantryCategories(nextCats);
    const updatedPantry = await adapter.pantry();
    setPantry(updatedPantry);
    await refreshPicks(adapter, cookTimeFilter, localLearning);
  };

  const handleScanImage = async (
    request: ScanPantryRequest,
  ): Promise<DetectedIngredient[]> => {
    trackEvent("scan_started");
    const response = await adapter.scan(request);
    return response.detectedItems;
  };

  const handleConfirmScan = async (items: DetectedIngredient[]) => {
    const saved = await adapter.confirmScan(items);
    const nextCats = { ...pantryCategories };
    saved.forEach((row, idx) => {
      const source = items[idx];
      nextCats[row.id] =
        (source?.category as PantryCategory) ||
        inferPantryCategory(row.ingredient);
    });
    setPantryCategories(nextCats);
    savePantryCategories(nextCats);

    const updatedPantry = await adapter.pantry();
    setPantry(updatedPantry);
    trackEvent("scan_confirmed");
    await refreshPicks(adapter, cookTimeFilter, localLearning);
    showToast({ message: `Saved ${saved.length} scanned items to pantry` });
  };

  const handleSaveTaste = async (input: TasteProfileInput) => {
    const saved = await adapter.saveTaste(input);
    setProfile(saved[0] ?? null);
    await refreshPicks(adapter, cookTimeFilter, localLearning);
  };

  const handleSeedSamplePantry = async () => {
    wipeAllLocalData();
    const freshSeeded = createMockAdapter({
      seedDemoData: true,
      persist: true,
    });
    const freshLearning = createEmptyPreferenceLearning();
    setLocalLearning(freshLearning);
    setPantryCategories({});
    setSelectedPick(null);
    setAdapter(freshSeeded);
    showToast({ message: "Loaded sample pantry" });
  };

  // --- Screen 2: Tonight's 3 Picks ---

  const handleChangeCookTime = async (filter: CookTimeFilter) => {
    setCookTimeFilter(filter);
    await refreshPicks(adapter, filter, localLearning);
  };

  const handleSelectPick = (pick: DinnerPick) => {
    setSelectedPick(pick);
    trackEvent("cook_started");
    setActiveTab("cook");
  };

  const handlePickFeedback = async (
    pick: DinnerPick,
    action: "swap" | "not_tonight",
  ) => {
    const previous = localLearning;
    const updated = applyPickFeedback(previous, pick.id, action);
    setLocalLearning(updated);
    savePreferenceLearning(updated);
    trackEvent(action === "swap" ? "pick_swapped" : "pick_dismissed");
    await refreshPicks(adapter, cookTimeFilter, updated);

    showToast({
      message:
        action === "swap"
          ? `Swapped out ${pick.title}`
          : `Not tonight: ${pick.title} (tastes updated)`,
      undoLabel: "Undo",
      onUndo: () => {
        setLocalLearning(previous);
        savePreferenceLearning(previous);
        void refreshPicks(adapter, cookTimeFilter, previous);
      },
    });
  };

  const handleResetFeedback = async () => {
    const cleared = createEmptyPreferenceLearning();
    setLocalLearning(cleared);
    savePreferenceLearning(cleared);
    await refreshPicks(adapter, cookTimeFilter, cleared);
    showToast({ message: "Reset swap and taste learning weights" });
  };

  // --- Screen 3 & 4: Shopping List ---

  const persistShoppingItems = async (nextItems: ShoppingItem[]) => {
    try {
      if (!shoppingList) {
        const created = await adapter.createList({
          name: "Tonight's Run",
          items: nextItems,
        });
        setShoppingList(created);
        setConflictNotice(null);
        return created;
      }
      const updated = await adapter.updateList(shoppingList.id, {
        name: shoppingList.name,
        items: nextItems,
        updated_at: shoppingList.updated_at,
      });
      setShoppingList(updated);
      setConflictNotice(null);
      return updated;
    } catch (error) {
      if (error instanceof MobileError && error.status === 409) {
        setConflictNotice(
          "This shopping list was updated elsewhere. Reload the latest version before retrying.",
        );
        return null;
      }
      throw error;
    }
  };

  const handleAddMissingToList = async (missing: ShoppingItem[]) => {
    const merged = mergeShoppingItems(shoppingList?.items ?? [], missing);
    await persistShoppingItems(merged);
    trackEvent("missing_added_to_list");
    showToast({
      message: `Added ${missing.length} missing item${missing.length === 1 ? "" : "s"} to list`,
    });
  };

  const handleToggleShoppingItem = async (index: number) => {
    const current = shoppingList?.items ?? [];
    const target = current[index];
    if (!target) return;
    const previousItems = current.map((i) => ({ ...i }));
    const nextItems = current.map((item, idx) =>
      idx === index ? { ...item, checked: !item.checked } : item,
    );
    await persistShoppingItems(nextItems);
    if (!target.checked) {
      showToast({
        message: `Checked off ${target.title}`,
        undoLabel: "Undo",
        onUndo: () => {
          void persistShoppingItems(previousItems);
        },
      });
    }
  };

  const handleChangeShoppingQty = async (index: number, qty: number) => {
    const current = shoppingList?.items ?? [];
    const nextItems = current.map((item, idx) =>
      idx === index ? { ...item, qty: Math.max(1, qty) } : item,
    );
    await persistShoppingItems(nextItems);
  };

  const handleRemoveShoppingItem = async (index: number) => {
    const current = shoppingList?.items ?? [];
    const removed = current[index];
    const previousItems = current.map((i) => ({ ...i }));
    const nextItems = current.filter((_, idx) => idx !== index);
    await persistShoppingItems(nextItems);
    if (removed) {
      showToast({
        message: `Removed ${removed.title}`,
        undoLabel: "Undo",
        onUndo: () => {
          void persistShoppingItems(previousItems);
        },
      });
    }
  };

  const handleClearChecked = async () => {
    const current = shoppingList?.items ?? [];
    const remaining = current.filter((item) => !item.checked);
    await persistShoppingItems(remaining);
    showToast({ message: "Cleared checked shopping items" });
  };

  const handleAddManualShoppingItem = async (item: ShoppingItem) => {
    const merged = mergeShoppingItems(shoppingList?.items ?? [], [item]);
    await persistShoppingItems(merged);
  };

  const handleExportList = async (): Promise<string> => {
    if (!shoppingList) return "";
    const text = await adapter.exportList(shoppingList.id);
    trackEvent("list_exported");
    return text;
  };

  const handleReloadConflict = async () => {
    const latest = await adapter.lists();
    setShoppingList(latest[0] ?? null);
    setConflictNotice(null);
    showToast({ message: "Reloaded latest shopping list" });
  };

  // --- Full Data Deletion ---

  const handleDeleteAllData = async () => {
    await adapter.deleteAccount();
    wipeAllLocalData();

    const cleanLearning = createEmptyPreferenceLearning();
    setPantry([]);
    setPantryCategories({});
    setProfile(null);
    setShoppingList(null);
    setSelectedPick(null);
    setLocalLearning(cleanLearning);
    setTelemetryCount(0);
    setPicksResponse({ status: "insufficient_matches", picks: [] });
    setActiveTab("pantry");

    // In offline prototype mode, create a fresh empty local session so the user
    // can immediately start clean without hitting 401 on the deleted instance.
    if (adapter.mode === "mock") {
      const blankAdapter = createMockAdapter({
        seedDemoData: false,
        persist: true,
      });
      setAdapter(blankAdapter);
    }

    showToast({
      message: "All local data deleted cleanly.",
    });
  };

  const remainingListCount = (shoppingList?.items ?? []).filter(
    (i) => !i.checked,
  ).length;

  return (
    <div className="min-h-[100dvh] w-full bg-[#EFEAE2] sm:py-4">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col overflow-x-clip bg-[#FAF8F5] shadow-[0_0_0_1px_rgba(28,25,23,0.06),0_20px_50px_rgba(28,25,23,0.08)] sm:min-h-[calc(100dvh-2rem)] sm:rounded-[32px]">
        {/* Sticky Top App Bar */}
        <header className="safe-top sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[#EAE4DC] bg-[#FAF8F5]/95 px-4 pb-3 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#1B6B4A] text-white shadow-xs">
              <UtensilsCrossed className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold tracking-tight text-[#1C1917]">
                What&apos;s For Dinner
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#57534E]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    adapter.mode === "live" ? "bg-emerald-600" : "bg-amber-600"
                  }`}
                />
                {adapter.mode === "live"
                  ? "Live Supabase"
                  : "Offline Prototype"}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings and privacy"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#EAE4DC] bg-white text-[#1C1917] shadow-2xs transition hover:bg-stone-50"
          >
            <Settings className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        {/* Active Screen Content */}
        <main className="flex-1 px-4 pt-4">
          {activeTab === "pantry" && (
            <PantryScreen
              pantry={pantry}
              pantryCategories={pantryCategories}
              profile={profile}
              isMockMode={adapter.mode === "mock"}
              onAddManual={handleAddManual}
              onEditItem={handleEditPantryItem}
              onRemoveItem={handleRemovePantryItem}
              onScanImage={handleScanImage}
              onConfirmScan={handleConfirmScan}
              onSaveTaste={handleSaveTaste}
              onSeedSamplePantry={handleSeedSamplePantry}
              onGoToPicks={() => setActiveTab("picks")}
            />
          )}

          {activeTab === "picks" && (
            <TonightPicksScreen
              picksResponse={picksResponse}
              loading={picksLoading}
              cookTimeFilter={cookTimeFilter}
              profile={profile}
              localLearning={localLearning}
              onChangeCookTime={handleChangeCookTime}
              onSelectPick={handleSelectPick}
              onSwapPick={(pick) => void handlePickFeedback(pick, "swap")}
              onDismissPick={(pick) =>
                void handlePickFeedback(pick, "not_tonight")
              }
              onResetFeedback={() => void handleResetFeedback()}
              onEditPantry={() => setActiveTab("pantry")}
            />
          )}

          {activeTab === "cook" && (
            <CookViewScreen
              key={
                (
                  selectedPick ??
                  (picksResponse.status === "ok"
                    ? picksResponse.picks[0]
                    : null)
                )?.id ?? "no-pick"
              }
              pick={
                selectedPick ??
                (picksResponse.status === "ok" ? picksResponse.picks[0] : null)
              }
              onBackToPicks={() => setActiveTab("picks")}
              onAddMissingToList={handleAddMissingToList}
              onGoToShoppingList={() => setActiveTab("list")}
            />
          )}

          {activeTab === "list" && (
            <ShoppingListScreen
              list={shoppingList}
              conflictNotice={conflictNotice}
              onToggleItem={handleToggleShoppingItem}
              onChangeQty={handleChangeShoppingQty}
              onRemoveItem={handleRemoveShoppingItem}
              onClearChecked={handleClearChecked}
              onAddManualItem={handleAddManualShoppingItem}
              onExportList={handleExportList}
              onReloadConflict={handleReloadConflict}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}
        </main>

        {/* Floating Undo / Status Toast */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="sticky bottom-[76px] z-40 mx-4 mb-2 flex items-center justify-between gap-2 rounded-2xl bg-[#1C1917] px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg"
          >
            <span className="truncate">{toast.message}</span>
            {toast.undoLabel && toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  toast.onUndo?.();
                  setToast(null);
                }}
                className="min-h-[44px] shrink-0 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-stone-950"
              >
                {toast.undoLabel}
              </button>
            )}
          </div>
        )}

        {/* Sticky Bottom Navigation */}
        <BottomNav
          activeTab={activeTab}
          pantryCount={pantry.length}
          remainingListCount={remainingListCount}
          hasActiveRecipe={selectedPick !== null}
          onSelectTab={setActiveTab}
        />

        {/* Settings / Privacy Modal */}
        <SettingsModal
          open={settingsOpen}
          dataMode={adapter.mode}
          endpointLabel={adapter.endpointLabel}
          fallbackReason={envResolution.fallbackReason}
          privacyPolicyUrl={envResolution.privacyPolicyUrl}
          dataDeletionUrl={envResolution.dataDeletionUrl}
          localLearning={localLearning}
          telemetryCount={telemetryCount}
          onClose={() => setSettingsOpen(false)}
          onResetLearning={() => void handleResetFeedback()}
          onDeleteAllData={handleDeleteAllData}
        />
      </div>
    </div>
  );
}
export default App;
