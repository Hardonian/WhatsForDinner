import type { DataMode } from "../contracts/types.ts";
import { createLiveAdapter } from "./liveAdapter.ts";
import {
  createMockAdapter,
  type CreateMockAdapterOptions,
} from "./mockAdapter.ts";
import type { MobileDataAdapter } from "./types.ts";

export { createLiveAdapter } from "./liveAdapter.ts";
export { createMockAdapter } from "./mockAdapter.ts";
export { MobileError, reviewedItems } from "./types.ts";
export type { AdapterConfig, MobileDataAdapter } from "./types.ts";

export interface RuntimeEnv {
  VITE_WFD_DATA_MODE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PRIVACY_POLICY_URL?: string;
  VITE_DATA_DELETION_URL?: string;
}

export interface AdapterResolution {
  adapter: MobileDataAdapter;
  requestedMode: DataMode;
  effectiveMode: DataMode;
  fallbackReason?: string;
  privacyPolicyUrl: string;
  dataDeletionUrl: string;
}

const DEFAULT_PRIVACY_URL = "https://whatsfordinner.example.com/privacy";
const DEFAULT_DELETION_URL = "https://whatsfordinner.example.com/delete-account";

/**
 * Rejects dangerous URL schemes (javascript:, data:, vbscript:, insecure remote http:)
 * before rendering external links or targeting Supabase endpoints.
 */
export function sanitizeExternalUrl(
  raw: string | undefined,
  fallback: string,
): string {
  const candidate = raw?.trim();
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (parsed.protocol === "https:" || isLocalHttp) {
      return parsed.toString().replace(/\/+$/, "");
    }
    return fallback;
  } catch {
    return fallback;
  }
}

/**
 * Single env toggle factory:
 * - Default: offline prototype mode (`mock`)
 * - Set `VITE_WFD_DATA_MODE=live` with `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`
 *   and an auth `accessToken` provider to switch to live Supabase Edge Functions & PostgREST.
 */
export function resolveDataAdapter(
  env: RuntimeEnv,
  options?: {
    accessToken?: () => Promise<string>;
    mockOptions?: CreateMockAdapterOptions;
  },
): AdapterResolution {
  const requestedMode: DataMode =
    env.VITE_WFD_DATA_MODE?.trim().toLowerCase() === "live" ? "live" : "mock";

  const privacyPolicyUrl = sanitizeExternalUrl(
    env.VITE_PRIVACY_POLICY_URL,
    DEFAULT_PRIVACY_URL,
  );
  const dataDeletionUrl = sanitizeExternalUrl(
    env.VITE_DATA_DELETION_URL,
    DEFAULT_DELETION_URL,
  );

  if (requestedMode === "live") {
    const rawUrl = env.VITE_SUPABASE_URL?.trim() ?? "";
    const url = sanitizeExternalUrl(rawUrl, "");
    const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
    const hasPlaceholder =
      !url ||
      !publishableKey ||
      url.includes("your-project-ref") ||
      publishableKey.includes("replace_with");

    if (!hasPlaceholder && options?.accessToken) {
      return {
        adapter: createLiveAdapter({
          url,
          publishableKey,
          accessToken: options.accessToken,
        }),
        requestedMode,
        effectiveMode: "live",
        privacyPolicyUrl,
        dataDeletionUrl,
      };
    }

    return {
      adapter: createMockAdapter(options?.mockOptions),
      requestedMode,
      effectiveMode: "mock",
      fallbackReason:
        "Live mode requested, but Supabase URL, publishable key, or active session token is missing. Running safely in Offline Prototype mode.",
      privacyPolicyUrl,
      dataDeletionUrl,
    };
  }

  return {
    adapter: createMockAdapter(options?.mockOptions),
    requestedMode,
    effectiveMode: "mock",
    privacyPolicyUrl,
    dataDeletionUrl,
  };
}
