import type { AppTab } from "../components/BottomNav.tsx";

export type SheetKind = "duel" | "basket" | "recipe" | "reward" | null;

export interface AndroidBackState {
  settingsOpen: boolean;
  plusSheetOpen?: boolean;
  hasOpenDialog: boolean;
  sheet: SheetKind;
  busy: boolean;
  activeTab: AppTab;
}

export type AndroidBackAction =
  | "ignore"
  | "close-plus-sheet"
  | "close-settings"
  | "close-dialog"
  | "close-sheet"
  | "go-home"
  | "exit-app";

/**
 * Pure priority resolver for Android hardware back-button presses:
 * 1. Never interrupt an active pantry/cook mutation (`busy`).
 * 2. Close Hearthline+ sheet if open (may be opened from Settings or a cloud badge).
 * 3. Close Settings & Privacy modal.
 * 4. Close any open native <dialog> (e.g., Focus Cook Mode).
 * 5. Close active full-screen sheets (Dinner Duel, Mystery Basket, Cook View, Reward).
 * 6. Return to the 1-tap 5 PM Pick home tab ("picks") from secondary tabs.
 * 7. Exit the app cleanly only from the home tab with no overlays open.
 */
export function resolveBackAction(state: AndroidBackState): AndroidBackAction {
  if (state.busy) return "ignore";
  if (state.plusSheetOpen) return "close-plus-sheet";
  if (state.settingsOpen) return "close-settings";
  if (state.hasOpenDialog) return "close-dialog";
  if (state.sheet !== null) return "close-sheet";
  if (state.activeTab !== "picks") return "go-home";
  return "exit-app";
}

interface CapacitorPluginHandle {
  remove?: () => Promise<void> | void;
}

interface CapacitorAppPlugin {
  addListener?: (
    eventName: "backButton",
    listenerFunc: (event?: { canGoBack?: boolean }) => void,
  ) => Promise<CapacitorPluginHandle> | CapacitorPluginHandle;
  exitApp?: () => Promise<void> | void;
}

interface CapacitorStatusBarPlugin {
  setStyle?: (options: { style: "DARK" | "LIGHT" }) => Promise<void> | void;
  setBackgroundColor?: (options: { color: string }) => Promise<void> | void;
}

interface CapacitorGlobal {
  Plugins?: {
    App?: CapacitorAppPlugin;
    StatusBar?: CapacitorStatusBarPlugin;
  };
}

function getCapacitor(): CapacitorGlobal | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor;
}

export interface AndroidBackHandlers {
  onClosePlusSheet?: () => void;
  onCloseSettings: () => void;
  onCloseDialog: () => void;
  onCloseSheet: () => void;
  onGoHome: () => void;
}

/**
 * Registers Android hardware back-button handling across Capacitor's native App
 * plugin (when packaged in Android) and standard WebView/Cordova `backbutton`
 * events, plus Escape-key dismissal for the Settings modal.
 */
export function registerAndroidBackHandler(
  getState: () => Omit<AndroidBackState, "hasOpenDialog">,
  handlers: AndroidBackHandlers,
): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  const execute = (allowNativeExit: boolean): boolean => {
    const openDialog = document.querySelector<HTMLDialogElement>("dialog[open]");
    const action = resolveBackAction({
      ...getState(),
      hasOpenDialog: Boolean(openDialog),
    });

    switch (action) {
      case "ignore":
        return true;
      case "close-plus-sheet":
        handlers.onClosePlusSheet?.();
        return true;
      case "close-settings":
        handlers.onCloseSettings();
        return true;
      case "close-dialog":
        openDialog?.close();
        handlers.onCloseDialog();
        return true;
      case "close-sheet":
        handlers.onCloseSheet();
        return true;
      case "go-home":
        handlers.onGoHome();
        return true;
      case "exit-app":
        if (allowNativeExit) {
          void getCapacitor()?.Plugins?.App?.exitApp?.();
        }
        return false;
    }
  };

  let capHandle: CapacitorPluginHandle | undefined;
  let disposed = false;

  const appPlugin = getCapacitor()?.Plugins?.App;
  if (appPlugin?.addListener) {
    const maybePromise = appPlugin.addListener("backButton", () => {
      execute(true);
    });
    if (maybePromise && typeof (maybePromise as Promise<CapacitorPluginHandle>).then === "function") {
      void (maybePromise as Promise<CapacitorPluginHandle>).then((handle) => {
        if (disposed) {
          void handle?.remove?.();
        } else {
          capHandle = handle;
        }
      });
    } else {
      capHandle = maybePromise as CapacitorPluginHandle;
    }
  }

  const onDomBackButton = (event: Event) => {
    const handled = execute(false);
    if (handled) {
      event.preventDefault();
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    const state = getState();
    if (state.plusSheetOpen) {
      event.preventDefault();
      handlers.onClosePlusSheet?.();
      return;
    }
    if (state.settingsOpen) {
      event.preventDefault();
      handlers.onCloseSettings();
    }
  };

  document.addEventListener("backbutton", onDomBackButton);
  window.addEventListener("keydown", onKeyDown);

  return () => {
    disposed = true;
    void capHandle?.remove?.();
    document.removeEventListener("backbutton", onDomBackButton);
    window.removeEventListener("keydown", onKeyDown);
  };
}

/**
 * Keeps Android system status-bar contrast and browser theme-color synchronized
 * with Hearthline's light (#FAF7F2) / dark (#161412) palette.
 */
export function syncNativeStatusBar(isDark: boolean): void {
  if (typeof document === "undefined") return;

  const color = isDark ? "#161412" : "#FAF7F2";
  let meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"][data-runtime-theme="true"]',
  );
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.dataset.runtimeTheme = "true";
    document.head.appendChild(meta);
  }
  meta.content = color;

  const statusBar = getCapacitor()?.Plugins?.StatusBar;
  if (!statusBar) return;

  try {
    // In @capacitor/status-bar: DARK = light icons on dark bg, LIGHT = dark icons on light bg.
    void statusBar.setStyle?.({ style: isDark ? "DARK" : "LIGHT" });
    void statusBar.setBackgroundColor?.({ color });
  } catch {
    // Never block rendering if native bridge is unavailable.
  }
}
