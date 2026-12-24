import type { Playbox, Update } from "../domain/hearth";
import {
  Activity,
  AlertTriangle,
  Camera,
  Database,
  ExternalLink,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import type { DataMode, LocalPreferenceLearning } from "../contracts/types.ts";
import { useRuntimeHealth } from "../monitors/runtimeGuard.ts";

interface SettingsModalProps {
  box: Playbox;
  update: Update;
  open: boolean;
  dataMode: DataMode;
  endpointLabel: string;
  fallbackReason?: string;
  privacyPolicyUrl: string;
  dataDeletionUrl: string;
  localLearning: LocalPreferenceLearning;
  telemetryCount: number;
  authConfigured?: boolean;
  authEmail?: string | null;
  onSignIn?: (email: string, password: string) => Promise<void>;
  onSignUp?: (email: string, password: string) => Promise<void>;
  onSignOut?: () => Promise<void>;
  onClose: () => void;
  onResetLearning: () => void;
  onDeleteAllData: () => Promise<void>;
}

export function SettingsModal({
  open,
  box,
  update,
  dataMode,
  endpointLabel,
  fallbackReason,
  privacyPolicyUrl,
  dataDeletionUrl,
  localLearning,
  telemetryCount,
  authConfigured = false,
  authEmail = null,
  onSignIn,
  onSignUp,
  onSignOut,
  onClose,
  onResetLearning,
  onDeleteAllData,
}: SettingsModalProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const health = useRuntimeHealth();

  if (!open) return null;

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDeleteAllData();
      setConfirmingDelete(false);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-privacy-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="max-h-[90dvh] w-full max-w-[430px] overflow-y-auto rounded-t-3xl bg-paper p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="settings-privacy-title"
            className="text-lg font-bold text-ink"
          >
            Settings &amp; Privacy
          </h2>
          <button
            type="button"
            onClick={() => {
              setConfirmingDelete(false);
              onClose();
            }}
            aria-label="Close settings and privacy"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-surface text-ink ring-1 ring-stone-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5">
          <section className="panel">
            <strong>Appearance</strong>
            <div className="choices">
              {(["light", "dark", "system"] as const).map((theme) => (
                <button
                  key={theme}
                  aria-pressed={theme === box.theme}
                  onClick={() => update({ theme })}
                >
                  {theme}
                </button>
              ))}
            </div>
            <button
              className="line"
              aria-pressed={box.reduced}
              onClick={() => update({ reduced: !box.reduced })}
            >
              Reduce motion · {box.reduced ? "On" : "Follow device"}
            </button>
            <button
              className="line"
              aria-pressed={box.quiet}
              onClick={() => update({ quiet: !box.quiet })}
            >
              Quiet mode · {box.quiet ? "On" : "Off · Sounds enabled"}
            </button>
          </section>
          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-herb" aria-hidden="true" />
                <span className="text-sm font-bold text-ink">Data Mode</span>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  dataMode === "live"
                    ? "bg-emerald-100 text-emerald-900"
                    : "bg-stone-100 text-ink"
                }`}
              >
                {dataMode === "live" ? "Live Supabase" : "Offline Prototype"}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted">{endpointLabel}</p>
            {fallbackReason && (
              <p className="mt-1.5 rounded-xl bg-amber-50 p-2 text-xs font-medium text-amber-900">
                {fallbackReason}
              </p>
            )}
            <p className="mt-2 text-xs leading-relaxed text-muted">
              Switch between offline mock data and live Supabase Edge Functions
              via{" "}
              <code className="rounded bg-stone-100 px-1">
                VITE_WFD_DATA_MODE
              </code>
              . Only public Supabase URL &amp; publishable keys are ever allowed
              in client builds.
            </p>
            {authConfigured && (
              <div className="mt-3 border-t border-line pt-3">
                {authEmail ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-ink">
                        Signed in for Live Sync
                      </p>
                      <p className="truncate text-xs text-muted">{authEmail}</p>
                    </div>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={async () => {
                        setAuthBusy(true);
                        setAuthError(null);
                        try {
                          await onSignOut?.();
                        } finally {
                          setAuthBusy(false);
                        }
                      }}
                      className="min-h-[44px] shrink-0 rounded-xl border border-stone-200 bg-paper px-3 text-xs font-semibold text-ink"
                    >
                      Sign Out
                    </button>
                  </div>
                ) : (
                  <form
                    className="space-y-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setAuthBusy(true);
                      setAuthError(null);
                      try {
                        if (authMode === "signin") {
                          await onSignIn?.(emailInput, passwordInput);
                        } else {
                          await onSignUp?.(emailInput, passwordInput);
                        }
                        setPasswordInput("");
                      } catch (err) {
                        setAuthError(
                          err instanceof Error
                            ? err.message
                            : "Authentication failed",
                        );
                      } finally {
                        setAuthBusy(false);
                      }
                    }}
                  >
                    <p className="text-xs font-bold text-ink">
                      {authMode === "signin"
                        ? "Sign in to activate Live Supabase"
                        : "Create Live Supabase account"}
                    </p>
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="you@example.com"
                      aria-label="Account email"
                      className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-paper px-3 text-sm text-ink"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Password (8+ characters)"
                      aria-label="Account password"
                      className="min-h-[44px] w-full rounded-xl border border-stone-300 bg-paper px-3 text-sm text-ink"
                    />
                    {authError && (
                      <p role="alert" className="text-xs font-semibold text-red-800">
                        {authError}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="min-h-[44px] flex-1 rounded-xl bg-primary px-3 text-xs font-semibold text-white"
                      >
                        {authBusy
                          ? "Connecting..."
                          : authMode === "signin"
                            ? "Sign In"
                            : "Create Account"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAuthMode((m) => (m === "signin" ? "signup" : "signin"))
                        }
                        className="min-h-[44px] rounded-xl border border-stone-200 bg-paper px-3 text-xs font-semibold text-ink"
                      >
                        {authMode === "signin" ? "Sign Up" : "Have Account"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>

          {/* Privacy Policy & Camera Explanation */}
          <section className="rounded-2xl border border-line bg-surface p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-herb" aria-hidden="true" />
              <h3 className="text-sm font-bold text-ink">
                Privacy &amp; Data Safety
              </h3>
            </div>
            <ul className="space-y-2 text-xs leading-relaxed text-muted">
              <li className="flex items-start gap-2">
                <Camera
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-herb"
                  aria-hidden="true"
                />
                <span>
                  <strong className="text-ink">Camera &amp; Photos:</strong>{" "}
                  Requested only when you tap Snap Fridge or Scan Receipt. Used
                  strictly to suggest pantry ingredients; raw images are never
                  stored on device or logged.
                </span>
              </li>
              <li>
                <strong className="text-ink">
                  Dietary &amp; Allergen Privacy:
                </strong>{" "}
                Allergy flags, diets, and scan photos never enter analytics or
                telemetry logs ({telemetryCount} anonymous local UI events
                stored).
              </li>
              <li>
                <strong className="text-ink">Sharing:</strong> Exporting a
                shopping list shares plain-text grocery items only—never your
                profile or dietary preferences.
              </li>
            </ul>

            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href={privacyPolicyUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-stone-200 bg-paper px-3 text-xs font-semibold text-ink"
              >
                <span>Privacy Policy</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href={dataDeletionUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-stone-200 bg-paper px-3 text-xs font-semibold text-ink"
              >
                <span>Web Deletion Request</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </section>

          {/* System Health & Safeguards Monitor (Privacy-Safe, Zero PII) */}
          <details className="rounded-2xl border border-line bg-surface p-3.5">
            <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 text-sm font-bold text-ink">
              <span className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-herb" aria-hidden="true" />
                <span>System Health &amp; Safeguards</span>
              </span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-900">
                {health.online ? "Healthy" : "Offline"}
              </span>
            </summary>
            <dl className="mt-2.5 grid grid-cols-2 gap-2 border-t border-line pt-2.5 text-xs">
              <div className="rounded-xl bg-paper p-2">
                <dt className="text-muted">3D Renderer</dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {health.rendererMode} ({health.qualityTier})
                </dd>
              </div>
              <div className="rounded-xl bg-paper p-2">
                <dt className="text-muted">Frame Pacing</dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {health.fps > 0
                    ? `${health.fps} fps · p95 ${health.p95FrameMs} ms`
                    : "Static / SVG"}
                </dd>
              </div>
              <div className="rounded-xl bg-paper p-2">
                <dt className="text-muted">Allergen Gate</dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {health.allergenChecks} checks · {health.allergenBlocks} blocked
                </dd>
              </div>
              <div className="rounded-xl bg-paper p-2">
                <dt className="text-muted">Storage &amp; Guards</dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {health.storageWriteErrors === 0 &&
                  health.boundaryRecoveries === 0
                    ? "Nominal"
                    : `${health.storageWriteErrors} write / ${health.boundaryRecoveries} fault`}
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Diagnostics are anonymous on-device counters only. No ingredients,
              allergies, or photos are ever recorded.
            </p>
          </details>

          {/* Local Preference Weights */}
          <section className="rounded-2xl border border-line bg-surface p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Local Taste Learning
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  {localLearning.feedbackCount} swaps/passes stored on device
                  only. Never overrides allergen exclusions.
                </p>
              </div>
              <button
                type="button"
                disabled={localLearning.feedbackCount === 0}
                onClick={onResetLearning}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-stone-200 bg-paper px-3 text-xs font-semibold text-ink disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          </section>

          {/* Delete All My Data */}
          <section className="rounded-2xl border border-red-200 bg-red-50/70 p-3.5">
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-900"
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-bold text-red-950">
                  Delete All My Data
                </h3>
                <p className="mt-0.5 text-xs leading-relaxed text-red-900">
                  Permanently wipes your pantry inventory, taste profile,
                  allergens, pick feedback weights, shopping list, Passport,
                  Fridge Board, Flavor Cards, Plating Studio preferences,
                  cosmetics, sound settings and local telemetry.
                </p>
              </div>
            </div>

            {!confirmingDelete ? (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#B91C1C] px-4 text-sm font-semibold text-white"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Delete All My Data</span>
              </button>
            ) : (
              <div className="mt-3 space-y-2 rounded-2xl bg-surface p-3 ring-1 ring-red-200">
                <p className="text-xs font-bold text-red-950">
                  Confirm permanent wipe? This cannot be undone.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="min-h-[44px] flex-1 rounded-xl border border-stone-300 bg-surface text-xs font-semibold text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleConfirmDelete}
                    className="min-h-[44px] flex-[1.5] rounded-xl bg-[#B91C1C] px-3 text-xs font-bold text-white disabled:opacity-60"
                  >
                    {deleting ? "Deleting..." : "Yes, Delete Everything"}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
