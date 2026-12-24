import { sanitizeExternalUrl } from "../adapters/index.ts";
import {
  getDefaultStorage,
  STORAGE_PREFIX,
  type StorageLike,
} from "../storage/localStore.ts";

export const AUTH_SESSION_KEY = `${STORAGE_PREFIX}auth_session`;

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms
  userId: string;
  email: string;
}

export interface SupabaseAuthClient {
  readonly configured: boolean;
  getSession(): AuthSession | null;
  getAccessToken(): Promise<string>;
  signInWithPassword(email: string, password: string): Promise<AuthSession>;
  signUp(email: string, password: string): Promise<AuthSession | null>;
  signOut(): Promise<void>;
  clearLocalSession(): void;
}

export interface CreateSupabaseAuthOptions {
  url?: string;
  publishableKey?: string;
  storage?: StorageLike;
  fetchImpl?: typeof fetch;
}

function isValidSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== "object") return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.accessToken === "string" &&
    s.accessToken.length > 0 &&
    typeof s.refreshToken === "string" &&
    typeof s.expiresAt === "number" &&
    Number.isFinite(s.expiresAt) &&
    typeof s.userId === "string" &&
    typeof s.email === "string"
  );
}

function parseTokenPayload(payload: Record<string, unknown>): AuthSession | null {
  const accessToken =
    typeof payload.access_token === "string" ? payload.access_token.trim() : "";
  const refreshToken =
    typeof payload.refresh_token === "string" ? payload.refresh_token.trim() : "";
  const expiresIn =
    typeof payload.expires_in === "number" && Number.isFinite(payload.expires_in)
      ? payload.expires_in
      : 3600;
  const user =
    payload.user && typeof payload.user === "object"
      ? (payload.user as Record<string, unknown>)
      : null;
  const userId = typeof user?.id === "string" ? user.id : "";
  const email = typeof user?.email === "string" ? user.email : "";
  if (!accessToken) return null;
  return {
    accessToken,
    refreshToken,
    expiresAt: Date.now() + Math.max(60, expiresIn) * 1000,
    userId,
    email,
  };
}

/**
 * Lightweight, zero-SDK-bloat Supabase GoTrue REST session manager.
 * - Validates HTTPS origin via sanitizeExternalUrl()
 * - Persists under wfd_mvp_v1:auth_session so Delete All My Data wipes it cleanly
 * - Auto-refreshes expiring JWTs 60s before expiry
 * - Never logs credentials or JWTs
 */
export function createSupabaseAuth(
  options: CreateSupabaseAuthOptions,
): SupabaseAuthClient {
  const origin = sanitizeExternalUrl(options.url, "");
  const publishableKey = options.publishableKey?.trim() ?? "";
  const configured =
    Boolean(origin) &&
    Boolean(publishableKey) &&
    !origin.includes("your-project-ref") &&
    !publishableKey.includes("replace_with");
  const storage = options.storage ?? getDefaultStorage();
  const fetcher = options.fetchImpl ?? fetch;

  let cached: AuthSession | null = (() => {
    try {
      const raw = storage.getItem(AUTH_SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return isValidSession(parsed) ? parsed : null;
    } catch {
      return null;
    }
  })();

  function persist(next: AuthSession | null) {
    cached = next;
    try {
      if (next) storage.setItem(AUTH_SESSION_KEY, JSON.stringify(next));
      else storage.removeItem(AUTH_SESSION_KEY);
    } catch {
      /* Storage unavailable; keep session in memory only. */
    }
  }

  async function refreshSession(refreshToken: string): Promise<AuthSession> {
    const res = await fetcher(
      `${origin}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: {
          apikey: publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      },
    );
    if (!res.ok) {
      persist(null);
      throw new Error(`Session refresh failed (HTTP ${res.status})`);
    }
    const json = (await res.json()) as Record<string, unknown>;
    const next = parseTokenPayload(json);
    if (!next) {
      persist(null);
      throw new Error("Malformed auth refresh response");
    }
    persist(next);
    return next;
  }

  return {
    configured,

    getSession: () => cached,

    async getAccessToken(): Promise<string> {
      if (!configured || !cached) return "";
      if (Date.now() + 60_000 < cached.expiresAt) {
        return cached.accessToken;
      }
      if (!cached.refreshToken) {
        persist(null);
        return "";
      }
      const refreshed = await refreshSession(cached.refreshToken);
      return refreshed.accessToken;
    },

    async signInWithPassword(
      email: string,
      password: string,
    ): Promise<AuthSession> {
      if (!configured) {
        throw new Error("Live Supabase auth is not configured");
      }
      const cleanEmail = email.trim();
      if (!cleanEmail || !password) {
        throw new Error("Email and password are required");
      }
      const res = await fetcher(`${origin}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: {
          apikey: publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      if (!res.ok) {
        throw new Error("Invalid email or password");
      }
      const json = (await res.json()) as Record<string, unknown>;
      const session = parseTokenPayload(json);
      if (!session) {
        throw new Error("Sign-in succeeded without a usable session token");
      }
      persist(session);
      return session;
    },

    async signUp(email: string, password: string): Promise<AuthSession | null> {
      if (!configured) {
        throw new Error("Live Supabase auth is not configured");
      }
      const cleanEmail = email.trim();
      if (!cleanEmail || password.length < 8) {
        throw new Error("Use a valid email and at least 8 characters");
      }
      const res = await fetcher(`${origin}/auth/v1/signup`, {
        method: "POST",
        headers: {
          apikey: publishableKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      if (!res.ok) {
        throw new Error("Could not create account right now");
      }
      const json = (await res.json()) as Record<string, unknown>;
      const session = parseTokenPayload(json);
      if (session) persist(session);
      return session;
    },

    async signOut(): Promise<void> {
      const token = cached?.accessToken;
      persist(null);
      if (!configured || !token) return;
      try {
        await fetcher(`${origin}/auth/v1/logout`, {
          method: "POST",
          headers: {
            apikey: publishableKey,
            Authorization: `Bearer ${token}`,
          },
        });
      } catch {
        /* Best-effort remote revoke; local session is already cleared. */
      }
    },

    clearLocalSession() {
      persist(null);
    },
  };
}
