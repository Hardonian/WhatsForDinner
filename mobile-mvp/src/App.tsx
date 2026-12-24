import {
  tableProfile,
  weekNeeds,
  syncWeek,
  award,
  fridgeBoosts,
  initial,
  kitchen,
  permits,
  rankPicksWithFridge,
  readPlaybox,
  rescue,
  savePlaybox,
  usedRows,
  type FridgeExpiryBucket,
  type FridgeItem,
  type Update,
} from "./domain/hearth";
import { Duel, Basket, Passport, Reveal } from "./screens/Play";
import { HearthEffects, useHearthEffects } from "./components/hearthEffects";
import { Fridge, PinMeal } from "./components/Fridge";
import { enableSound, sound } from "./audio/sound";
import { Settings, Volume2, VolumeX } from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  MobileError,
  createMockAdapter,
  resolveDataAdapter,
  type MobileDataAdapter,
} from "./adapters/index.ts";
import {
  createSupabaseAuth,
  type AuthSession,
} from "./auth/supabaseAuth.ts";
import { BottomNav, type AppTab } from "./components/BottomNav.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { SettingsModal } from "./components/SettingsModal.tsx";
import { reportDataMode } from "./monitors/runtimeGuard.ts";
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

const Studio = lazy(() =>
  import("./screens/PlatingStudio").catch(() => ({
    default: () => <p>Plating Studio couldn’t load. Your stamps are saved.</p>,
  })),
);
interface ToastState {
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export function App() {
  const supabaseAuth = useMemo(
    () =>
      createSupabaseAuth({
        url: import.meta.env.VITE_SUPABASE_URL,
        publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      }),
    [],
  );
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    supabaseAuth.getSession(),
  );

  const envResolution = useMemo(
    () =>
      resolveDataAdapter(
        {
          VITE_WFD_DATA_MODE: import.meta.env.VITE_WFD_DATA_MODE,
          VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
          VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env
            .VITE_SUPABASE_PUBLISHABLE_KEY,
          VITE_PRIVACY_POLICY_URL: import.meta.env.VITE_PRIVACY_POLICY_URL,
          VITE_DATA_DELETION_URL: import.meta.env.VITE_DATA_DELETION_URL,
        },
        authSession
          ? { accessToken: () => supabaseAuth.getAccessToken() }
          : undefined,
      ),
    [authSession, supabaseAuth],
  );

  const [adapter, setAdapter] = useState<MobileDataAdapter>(
    () => envResolution.adapter,
  );
  useEffect(() => {
    setAdapter(envResolution.adapter);
  }, [envResolution.adapter]);
  const [activeTab, setActiveTab] = useState<AppTab>("picks");
  const [session, resetSession] = useState(0);
  const [sheet, open] = useState<
    "duel" | "basket" | "recipe" | "reward" | null
  >(null);
  const [box, setBox] = useState(() => readPlaybox());
  useEffect(() => {
    enableSound(!box.quiet);
  }, [box.quiet]);
  useEffect(() => () => enableSound(false), []);
  const [won, setWon] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reward, setReward] = useState({
    title: "",
    detail: "",
    swept: [] as string[],
    names: [] as string[],
    stamps: [] as string[],
  });
  const update: Update = (change) => {
    setBox((current) => {
      const next = { ...current, ...change };
      savePlaybox(next);
      return next;
    });
  };
  useEffect(() => {
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.system = scheme.matches
        ? "dark"
        : "light";
    };
    apply();
    scheme.addEventListener("change", apply);
    document.documentElement.dataset.theme = box.theme;
    document.documentElement.dataset.motion = box.reduced ? "reduce" : "auto";
    return () => scheme.removeEventListener("change", apply);
  }, [box.theme, box.reduced]);
  const generation = useRef(0);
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

  const fridgeItemsRef = useRef(box.fridgeItems);
  fridgeItemsRef.current = box.fridgeItems;

  const refreshPicks = useCallback(
    async (
      currentAdapter: MobileDataAdapter,
      timeFilter: CookTimeFilter,
      learning: LocalPreferenceLearning,
      fridgeOverride?: FridgeItem[],
    ) => {
      const request = ++generation.current;
      setPicksLoading(true);
      try {
        const excludeIds = Array.from(
          new Set([...learning.swappedPickIds, ...learning.dismissedPickIds]),
        );
        const boosts = fridgeBoosts(fridgeOverride ?? fridgeItemsRef.current);
        const res = await currentAdapter.picks(
          {
            cook_time_minutes: timeFilter === null ? 120 : timeFilter,
            exclude_pick_ids: excludeIds,
          },
          boosts.length ? { ...learning, expiringBoosts: boosts } : learning,
        );
        if (request === generation.current) setPicksResponse(res);
      } finally {
        if (request === generation.current) setPicksLoading(false);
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
    reportDataMode(adapter.mode);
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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab, sheet]);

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
    const expiry = { ...box.expiry };
    delete expiry[id];
    update({ expiry });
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
    const expiry = { ...box.expiry };
    saved.forEach((row, i) => {
      if (items[i]?.estimatedExpiryDate)
        expiry[row.id] = items[i].estimatedExpiryDate;
    });
    update({ expiry });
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
    setProfile(null);
    const saved = await adapter.saveTaste(input);
    setProfile(saved[0] ?? null);
    await refreshPicks(adapter, cookTimeFilter, localLearning);
  };

  const handleSeedSamplePantry = async () => {
    wipeAllLocalData();
    update({ expiry: {} });
    const freshSeeded = createMockAdapter({
      seedDemoData: true,
      persist: true,
    });
    if (profile)
      await freshSeeded.saveTaste({
        diet: profile.diet,
        cuisines: profile.cuisines,
        allergies: profile.allergies,
        cook_time_minutes: profile.cook_time_minutes,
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
    setToast(null);
    setSelectedPick(pick);
    trackEvent("cook_started");
    setWon(sheet === "duel");
    open("recipe");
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
      sound("clink");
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
    supabaseAuth.clearLocalSession();
    setAuthSession(null);
    wipeAllLocalData();

    generation.current++;
    resetSession((n) => n + 1);
    enableSound(false);
    setBox(initial);
    open(null);
    setWon(false);
    setReward({ title: "", detail: "", swept: [], names: [], stamps: [] });
    setCookTimeFilter(30);
    setConflictNotice(null);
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

  const squad = useMemo(
    () => box.cards.slice(0, box.players),
    [box.cards, box.players],
  );
  const table = tableProfile(profile, squad);
  const { deck, gallery, basket } = useMemo(
    () =>
      kitchen(
        pantry,
        profile,
        localLearning,
        cookTimeFilter,
        box.expiry,
        squad,
      ),
    [pantry, profile, localLearning, cookTimeFilter, box.expiry, squad],
  );
  const pins = Object.fromEntries(
    Object.entries(box.pins).filter(([, pick]) => permits(pick, profile)),
  );
  const pin = (pick: DinnerPick) => (
    <PinMeal pick={pick} pins={pins} update={update} />
  );
  const sync = async () => {
    const needs = weekNeeds(pins, pantry, profile, box.expiry);
    if (!needs.length) return "Everything is in your pantry.";
    const result = await persistShoppingItems(
      syncWeek(shoppingList?.items ?? [], needs),
    );
    return result
      ? "Week synced to Shop."
      : "Reload the latest list in Shop before syncing.";
  };
  const handleAddFridgeItem = (name: string, expiry: FridgeExpiryBucket) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const previous = box.fridgeItems;
    const item: FridgeItem = {
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `fridge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      expiry,
      addedAt: new Date().toISOString(),
    };
    const nextItems = [
      item,
      ...previous.filter(
        (existing) => existing.name.toLowerCase() !== trimmed.toLowerCase(),
      ),
    ];
    update({ fridgeItems: nextItems });
    void refreshPicks(adapter, cookTimeFilter, localLearning, nextItems);
    showToast({
      message: `Added ${trimmed} to Fridge Board`,
      undoLabel: "Undo",
      onUndo: () => {
        update({ fridgeItems: previous });
        void refreshPicks(adapter, cookTimeFilter, localLearning, previous);
      },
    });
  };

  const handleRemoveFridgeItem = (target: FridgeItem) => {
    const previous = box.fridgeItems;
    const nextItems = previous.filter((item) => item.id !== target.id);
    update({ fridgeItems: nextItems });
    void refreshPicks(adapter, cookTimeFilter, localLearning, nextItems);
    showToast({
      message: `Removed ${target.name} from Fridge Board`,
      undoLabel: "Undo",
      onUndo: () => {
        update({ fridgeItems: previous });
        void refreshPicks(adapter, cookTimeFilter, localLearning, previous);
      },
    });
  };

  const handleCycleFridgeExpiry = (target: FridgeItem) => {
    const order: FridgeExpiryBucket[] = ["today", "2days", "week"];
    const nextExpiry = order[(order.indexOf(target.expiry) + 1) % order.length];
    const nextItems = box.fridgeItems.map((item) =>
      item.id === target.id ? { ...item, expiry: nextExpiry } : item,
    );
    update({ fridgeItems: nextItems });
    void refreshPicks(adapter, cookTimeFilter, localLearning, nextItems);
  };

  const safePicks: GenerateDinnerPicksResponse = rankPicksWithFridge(
    picksResponse,
    box.fridgeItems,
    profile,
  );
  const finish = async (pick: DinnerPick | null) => {
    if (
      busy ||
      (pick ? !permits(pick, won ? table : profile) : basket.length !== 3)
    )
      return;
    setBusy(true);
    const rows = pick
      ? usedRows(pantry, pick.matched_ingredients, box.expiry)
      : basket;
    const expiry = { ...box.expiry },
      cats = { ...pantryCategories };
    try {
      for (const row of rows) {
        const qty = row.quantity ?? 0;
        if (qty > 1)
          await adapter.edit(row.id, {
            ingredient: row.ingredient,
            quantity: qty - 1,
          });
        else {
          await adapter.remove(row.id);
          delete expiry[row.id];
          delete cats[row.id];
        }
      }
      const next = award(
        box,
        pick,
        rows.some((r) => rescue(box.expiry[r.id])),
        !!pick && won,
      );
      const stamps = next.stamps.filter((s) => !box.stamps.includes(s));
      update({ ...next, expiry });
      if (stamps.length) sound("chord");
      setPantryCategories(cats);
      savePantryCategories(cats);
      setReward({
        title: pick ? "Dinner served!" : "Basket cleared!",
        detail: stamps.length
          ? "New in your passport"
          : "A little kitchen magic",
        stamps,
        swept: pick ? rows.map((r) => r.ingredient) : [],
        names: pick ? [] : rows.map((r) => r.ingredient),
      });
      open("reward");
    } catch {
      open(null);
      showToast({ message: "Some items may have changed. Check your pantry." });
    } finally {
      setBusy(false);
    }
    try {
      setPantry(await adapter.pantry());
      await refreshPicks(adapter, cookTimeFilter, localLearning);
    } catch {
      showToast({ message: "Saved progress. Refresh pantry when back online." });
    }
  };
  const effects = useHearthEffects(
    box,
    settingsOpen,
    pantry.filter(
      (row) => (row.quantity ?? 0) > 0 && rescue(box.expiry[row.id]),
    ).length,
  );
  const back = () => open(null);
  const remainingListCount = (shoppingList?.items ?? []).filter(
    (i) => !i.checked,
  ).length;

  return (
    <div className="shell">
      <div className="phone">
        {!sheet && (
          <header className="safe-top sticky top-0 z-30 flex items-center justify-between px-5 pb-3">
            <div className="flex items-center gap-2.5">
              <img src="/icon.svg" width="40" height="40" alt="" />
              <div>
                <h1>Hearthline</h1>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      adapter.mode === "live"
                        ? "bg-emerald-600"
                        : "bg-amber-600"
                    }`}
                  />
                  {adapter.mode === "live"
                    ? "Live Supabase"
                    : "Offline prototype"}
                </span>
              </div>
            </div>

            <button
              className="sound-button"
              aria-label="Kitchen sound"
              aria-pressed={!box.quiet}
              onClick={() => {
                enableSound(box.quiet);
                if (box.quiet) sound("clink");
                update({ quiet: !box.quiet });
              }}
            >
              {box.quiet ? <VolumeX size={19} /> : <Volume2 size={19} />}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings and privacy"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-line bg-surface text-ink shadow-2xs transition hover:bg-stone-50"
            >
              <Settings className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>
        )}

        {/* Active Screen Content */}
        <HearthEffects.Provider value={effects}>
          <main className="flex-1 px-4 pt-3">
            {!sheet && activeTab === "pantry" && (
              <PantryScreen
                key={session}
                box={box}
                update={update}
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

            {!sheet && activeTab === "picks" && (
              <TonightPicksScreen
                picksResponse={safePicks}
                pin={pin}
                fridgeItems={box.fridgeItems}
                fridge={
                  <Fridge
                    pins={pins}
                    fridgeItems={box.fridgeItems}
                    pantry={pantry}
                    update={update}
                    sync={sync}
                    onAddFridgeItem={handleAddFridgeItem}
                    onRemoveFridgeItem={handleRemoveFridgeItem}
                    onCycleFridgeExpiry={handleCycleFridgeExpiry}
                  />
                }
                duelReady={!!profile}
                basketReady={basket.length === 3}
                launch={(game) => {
                  setToast(null);
                  if (game === "basket") sound("lid");
                  open(game);
                }}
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

            {!sheet && activeTab === "passport" && (
              <Passport
                box={box}
                update={update}
                gallery={gallery}
                favorites={box.favorites.filter((p) => permits(p, profile))}
                pin={pin}
                select={handleSelectPick}
              />
            )}
            {sheet && (
              <fieldset disabled={busy} className="sheet">
                {sheet === "duel" && (
                  <Duel
                    deck={deck}
                    pin={pin}
                    box={box}
                    update={update}
                    household={profile?.allergies ?? []}
                    back={back}
                    select={handleSelectPick}
                    outfit={box.outfit}
                  />
                )}
                {sheet === "basket" && (
                  <Basket
                    items={basket}
                    back={back}
                    outfit={box.outfit}
                    finish={() => finish(null)}
                  />
                )}
                {sheet === "recipe" &&
                  selectedPick &&
                  permits(selectedPick, won ? table : profile) && (
                    <CookViewScreen
                      pick={selectedPick}
                      profile={won ? table : profile}
                      finish={() => finish(selectedPick)}
                      onBackToPicks={back}
                      onAddMissingToList={handleAddMissingToList}
                      onGoToShoppingList={() => {
                        back();
                        setActiveTab("list");
                      }}
                    />
                  )}
                {sheet === "reward" && (
                  <Reveal
                    title={reward.title}
                    detail={reward.detail}
                    stamps={reward.stamps}
                  >
                    {reward.swept.length > 0 && (
                      <div className="sweep">
                        {reward.swept.map((n) => (
                          <span key={n}>{n} −1</span>
                        ))}
                      </div>
                    )}
                    <ErrorBoundary
                      scope="widget"
                      fallback={
                        <p>
                          Plating Studio couldn’t load. Your stamps are saved.
                        </p>
                      }
                    >
                      <Suspense fallback={<p>Setting the table…</p>}>
                        <Studio
                          title={
                            reward.names.length
                              ? "Mystery Basket"
                              : selectedPick!.title
                          }
                          ingredients={
                            reward.names.length
                              ? reward.names
                              : selectedPick!.ingredients
                          }
                          settings={box.plating}
                          update={update}
                        />
                      </Suspense>
                    </ErrorBoundary>
                    <button
                      className="secondary"
                      onClick={() => {
                        back();
                        setActiveTab("passport");
                      }}
                    >
                      View Passport
                    </button>
                    <button
                      className="secondary"
                      onClick={() => {
                        back();
                        setActiveTab("picks");
                      }}
                    >
                      Back to Tonight
                    </button>
                  </Reveal>
                )}
              </fieldset>
            )}
            {!sheet && activeTab === "list" && (
              <ShoppingListScreen
                outfit={box.outfit}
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
        </HearthEffects.Provider>

        {/* Floating Undo / Status Toast */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="toast fixed z-40 mx-4 mb-2 flex items-center justify-between gap-2 rounded-2xl bg-espresso px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg"
          >
            <span>{toast.message}</span>
            {toast.undoLabel && toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  toast.onUndo?.();
                  setToast(null);
                }}
                className="min-h-[44px] shrink-0 rounded-xl bg-amber-100 px-3.5 text-xs font-bold text-stone-950"
              >
                {toast.undoLabel}
              </button>
            )}
          </div>
        )}

        {/* Sticky Bottom Navigation */}
        {!sheet && (
          <BottomNav
            activeTab={activeTab}
            pantryCount={pantry.length}
            remainingListCount={remainingListCount}
            onSelectTab={setActiveTab}
          />
        )}

        {/* Settings / Privacy Modal */}
        <SettingsModal
          box={box}
          update={update}
          open={settingsOpen}
          dataMode={adapter.mode}
          endpointLabel={adapter.endpointLabel}
          fallbackReason={envResolution.fallbackReason}
          privacyPolicyUrl={envResolution.privacyPolicyUrl}
          dataDeletionUrl={envResolution.dataDeletionUrl}
          localLearning={localLearning}
          telemetryCount={telemetryCount}
          authConfigured={
            envResolution.requestedMode === "live" && supabaseAuth.configured
          }
          authEmail={authSession?.email ?? null}
          onSignIn={async (email, password) => {
            const next = await supabaseAuth.signInWithPassword(email, password);
            setAuthSession(next);
            showToast({ message: "Signed in to Live Supabase" });
          }}
          onSignUp={async (email, password) => {
            const next = await supabaseAuth.signUp(email, password);
            if (next) {
              setAuthSession(next);
              showToast({ message: "Account created and signed in" });
            } else {
              showToast({ message: "Check your email to confirm your account" });
            }
          }}
          onSignOut={async () => {
            await supabaseAuth.signOut();
            setAuthSession(null);
            showToast({ message: "Signed out cleanly" });
          }}
          onClose={() => setSettingsOpen(false)}
          onResetLearning={() => void handleResetFeedback()}
          onDeleteAllData={handleDeleteAllData}
        />
      </div>
    </div>
  );
}
export default App;
