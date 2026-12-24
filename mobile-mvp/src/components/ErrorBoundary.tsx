import { Component, type ReactNode } from "react";
import { recordBoundaryRecovery } from "../monitors/runtimeGuard.ts";
import { wipeAllLocalData } from "../storage/localStore.ts";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  scope?: "app" | "widget";
  onError?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Fault-isolation React ErrorBoundary.
 * - `scope="widget"` degrades gracefully to the provided fallback (e.g., SVG scene or message).
 * - `scope="app"` provides accessible recovery actions without exposing stack traces or user data.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    recordBoundaryRecovery();
    this.props.onError?.();
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.scope === "widget") {
      return this.props.fallback ?? null;
    }

    return (
      <div
        role="alert"
        className="mx-auto flex min-h-[100dvh] max-w-[430px] flex-col items-center justify-center bg-paper p-6 text-center text-ink"
      >
        <div className="w-full rounded-3xl border border-line bg-surface p-6 shadow-md">
          <h1 className="text-xl font-bold text-ink">
            Something paused in the kitchen
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Hearthline caught an unexpected rendering error to protect your
            pantry and allergen settings. You can reload safely or reset local
            app storage if needed.
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false });
              }}
              className="min-h-[46px] w-full rounded-2xl bg-primary px-4 text-sm font-semibold text-white"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[46px] w-full rounded-2xl border border-stone-300 bg-paper px-4 text-sm font-semibold text-ink"
            >
              Reload App
            </button>
            <button
              type="button"
              onClick={() => {
                wipeAllLocalData();
                window.location.reload();
              }}
              className="min-h-[46px] w-full rounded-2xl border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-900"
            >
              Reset Local Cache &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
