/**
 * RAM Session Cache for Supabase Auth (`authCache.ts`).
 * Subscribes to `onAuthStateChange` and automatically refreshes the JWT
 * when fewer than 60 seconds remain before expiry.
 */

import type { Session, User } from '@supabase/supabase-js';
import {
  fetchBackendConfigOnce,
  getSupabaseClient,
  onSupabaseAuthStateChange,
} from '../../lib/supabase';

const REFRESH_THRESHOLD_SECONDS = 60;

let cachedSession: Session | null = null;
let listenerInitialized = false;
let inflightRefresh: Promise<Session | null> | null = null;

function ensureAuthListener(): void {
  if (listenerInitialized || typeof window === 'undefined') return;
  listenerInitialized = true;
  onSupabaseAuthStateChange((session) => {
    cachedSession = session;
  });
}

function isExpiringSoon(session: Session | null): boolean {
  if (!session?.access_token) return true;
  const expiresAt = session.expires_at;
  if (!expiresAt) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  return expiresAt - nowSec < REFRESH_THRESHOLD_SECONDS;
}

async function resolveClient() {
  let client = getSupabaseClient();
  if (!client) {
    await fetchBackendConfigOnce();
    client = getSupabaseClient();
  }
  return client;
}

export async function refreshCachedSession(force = false): Promise<Session | null> {
  ensureAuthListener();

  if (!force && cachedSession && !isExpiringSoon(cachedSession)) {
    return cachedSession;
  }

  if (inflightRefresh) {
    return inflightRefresh;
  }

  inflightRefresh = (async () => {
    const client = await resolveClient();
    if (!client) {
      cachedSession = null;
      return null;
    }

    try {
      if (!force && !cachedSession) {
        const { data } = await client.auth.getSession();
        if (data?.session && !isExpiringSoon(data.session)) {
          cachedSession = data.session;
          return cachedSession;
        }
      }

      const { data: refreshed, error } = await client.auth.refreshSession();
      if (!error && refreshed?.session) {
        cachedSession = refreshed.session;
        return cachedSession;
      }

      const { data: fallback } = await client.auth.getSession();
      cachedSession = fallback?.session || null;
      return cachedSession;
    } catch {
      return cachedSession;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

export async function getAccessToken(): Promise<string | null> {
  const session = await refreshCachedSession(false);
  return session?.access_token || null;
}

export async function forceRefreshAccessToken(): Promise<string | null> {
  const session = await refreshCachedSession(true);
  return session?.access_token || null;
}

export async function getCachedUser(): Promise<User | null> {
  const session = await refreshCachedSession(false);
  return session?.user || null;
}

export function clearAuthCache(): void {
  cachedSession = null;
}

// Initialize listener immediately on module load
ensureAuthListener();
