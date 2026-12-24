import { useSyncExternalStore } from "react";
import type { DataMode } from "../contracts/types.ts";

export type RendererMode = "initializing" | "webgl2" | "svg-fallback" | "reduced-motion";
export type QualityTier = "full" | "half" | "flat";

/**
 * Privacy-safe runtime health & safeguard telemetry snapshot.
 * Strictly numeric/enum diagnostics only — NEVER stores PII, allergen strings,
 * diet labels, ingredient names, or camera data.
 */
export interface RuntimeHealthSnapshot {
  online: boolean;
  dataMode: DataMode;
  rendererMode: RendererMode;
  qualityTier: QualityTier;
  fps: number;
  p95FrameMs: number;
  warmupMs: number;
  drawCalls: number;
  contextLossCount: number;
  allergenChecks: number;
  allergenBlocks: number;
  contractRejections: number;
  storageWriteErrors: number;
  storageRecoveries: number;
  adapterRequests: number;
  adapterErrors: number;
  adapterTimeouts: number;
  lastAdapterLatencyMs: number;
  boundaryRecoveries: number;
}

function initialOnline(): boolean {
  if (typeof navigator !== "undefined" && typeof navigator.onLine === "boolean") {
    return navigator.onLine;
  }
  return true;
}

function createInitialSnapshot(): RuntimeHealthSnapshot {
  return {
    online: initialOnline(),
    dataMode: "mock",
    rendererMode: "initializing",
    qualityTier: "full",
    fps: 0,
    p95FrameMs: 0,
    warmupMs: 0,
    drawCalls: 0,
    contextLossCount: 0,
    allergenChecks: 0,
    allergenBlocks: 0,
    contractRejections: 0,
    storageWriteErrors: 0,
    storageRecoveries: 0,
    adapterRequests: 0,
    adapterErrors: 0,
    adapterTimeouts: 0,
    lastAdapterLatencyMs: 0,
    boundaryRecoveries: 0,
  };
}

let state: RuntimeHealthSnapshot = createInitialSnapshot();
const listeners = new Set<() => void>();
let networkWired = false;
let lastRendererEmit = 0;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function wireNetworkListeners() {
  if (networkWired || typeof window === "undefined") return;
  networkWired = true;
  window.addEventListener("online", () => {
    if (!state.online) {
      state = { ...state, online: true };
      emit();
    }
  });
  window.addEventListener("offline", () => {
    if (state.online) {
      state = { ...state, online: false };
      emit();
    }
  });
}

export function getRuntimeHealth(): RuntimeHealthSnapshot {
  wireNetworkListeners();
  return state;
}

export function subscribeRuntimeHealth(listener: () => void): () => void {
  wireNetworkListeners();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRuntimeHealth(): RuntimeHealthSnapshot {
  return useSyncExternalStore(
    subscribeRuntimeHealth,
    getRuntimeHealth,
    getRuntimeHealth,
  );
}

export function reportDataMode(dataMode: DataMode): void {
  if (state.dataMode === dataMode) return;
  state = { ...state, dataMode };
  emit();
}

export function reportRendererState(
  patch: Partial<
    Pick<
      RuntimeHealthSnapshot,
      "rendererMode" | "qualityTier" | "fps" | "p95FrameMs" | "warmupMs" | "drawCalls"
    >
  >,
  throttleMs = 0,
): void {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (throttleMs > 0 && now - lastRendererEmit < throttleMs) {
    // Update backing snapshot silently so polls stay fresh without spamming React renders.
    state = { ...state, ...patch };
    return;
  }
  lastRendererEmit = now;
  state = { ...state, ...patch };
  emit();
}

export function recordContextLoss(): void {
  state = {
    ...state,
    contextLossCount: state.contextLossCount + 1,
    rendererMode: "svg-fallback",
    qualityTier: "flat",
  };
  emit();
}

export function recordAllergenGate(blocked: boolean): void {
  state = {
    ...state,
    allergenChecks: state.allergenChecks + 1,
    allergenBlocks: state.allergenBlocks + (blocked ? 1 : 0),
  };
  // High-frequency domain checks: update snapshot without triggering cascading re-renders mid-render.
}

export function recordContractRejection(): void {
  state = {
    ...state,
    contractRejections: state.contractRejections + 1,
  };
  emit();
}

export function recordStorageWriteError(): void {
  state = {
    ...state,
    storageWriteErrors: state.storageWriteErrors + 1,
  };
  emit();
}

export function recordStorageRecovery(): void {
  state = {
    ...state,
    storageRecoveries: state.storageRecoveries + 1,
  };
}

export function recordAdapterCall(
  latencyMs: number,
  outcome: "ok" | "error" | "timeout",
): void {
  state = {
    ...state,
    adapterRequests: state.adapterRequests + 1,
    adapterErrors: state.adapterErrors + (outcome === "error" ? 1 : 0),
    adapterTimeouts: state.adapterTimeouts + (outcome === "timeout" ? 1 : 0),
    lastAdapterLatencyMs: Math.max(0, Math.round(latencyMs)),
  };
  emit();
}

export function recordBoundaryRecovery(): void {
  state = {
    ...state,
    boundaryRecoveries: state.boundaryRecoveries + 1,
  };
  emit();
}

export function resetRuntimeHealth(): void {
  const currentOnline = initialOnline();
  const currentMode = state.dataMode;
  state = {
    ...createInitialSnapshot(),
    online: currentOnline,
    dataMode: currentMode,
  };
  lastRendererEmit = 0;
  emit();
}
