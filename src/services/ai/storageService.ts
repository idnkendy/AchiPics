/**
 * Asset Persistence Service (`storageService.ts`):
 * Full fallback chain to ensure generated images are permanently saved to
 * Supabase Storage bucket `assets`:
 *   1. `persistViaBackend` (Cloudflare Worker `POST /api` action `persist_asset`)
 *   2. Direct browser `fetch(imageSource)`
 *   3. Proxy download `fetch('/proxy-download?url=...')`
 *   4. `<img>` (`crossOrigin="anonymous"`) + Canvas `toBlob`
 *   5. Compress to WebP 0.95 (max 4096px) -> upload to Supabase Storage `assets`
 */

import { getSupabaseClient } from '../../lib/supabase';
import { fetchJson } from './apiClient';
import { getCachedUser } from './authCache';
import {
  compressBlobToWebP,
  getProxyDownloadUrl,
  loadHtmlImage,
} from './imageProcessing';

export interface PersistAssetOptions {
  userId?: string;
  folder?: string;
  jobId?: string;
}

/**
 * Tier 1: Server-to-server copy via Cloudflare Worker `persist_asset`.
 */
export async function persistViaBackend(
  remoteUrl: string,
  options: PersistAssetOptions = {}
): Promise<string | null> {
  if (!/^https?:\/\//i.test(remoteUrl)) return null;
  try {
    const res = await fetchJson<{ success: boolean; url?: string }>('/api', {
      method: 'POST',
      body: {
        action: 'persist_asset',
        url: remoteUrl,
        folder: options.folder || 'renders',
        jobId: options.jobId || null,
      },
      timeoutMs: 60_000,
    });
    if (res?.success && res.url) {
      return res.url;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchImageBlobWithFallbacks(imageSource: string): Promise<Blob | null> {
  // Tier 2: Direct browser fetch (works for blob:, data:, and CORS-enabled URLs)
  try {
    const res = await fetch(imageSource);
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 0) return blob;
    }
  } catch {
    // Continue to Tier 3
  }

  // Tier 3: Fetch via Cloudflare Worker /proxy-download
  if (/^https?:\/\//i.test(imageSource)) {
    try {
      const proxyRes = await fetch(getProxyDownloadUrl(imageSource));
      if (proxyRes.ok) {
        const blob = await proxyRes.blob();
        if (blob.size > 0) return blob;
      }
    } catch {
      // Continue to Tier 4
    }
  }

  // Tier 4: Load into <img> and extract via Canvas toBlob
  try {
    const src = /^https?:\/\//i.test(imageSource)
      ? getProxyDownloadUrl(imageSource)
      : imageSource;
    const img = await loadHtmlImage(src, 'anonymous');
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.95)
    );
  } catch {
    return null;
  }
}

/**
 * Full Persistence Fallback Chain (`uploadToSupabase`).
 */
export async function uploadToSupabase(
  imageSource: string,
  options: PersistAssetOptions = {}
): Promise<string> {
  const folder = (options.folder || 'renders').replace(/[^a-zA-Z0-9_-]/g, '') || 'renders';

  // Step 1: Prefer server-to-server Worker persistence for remote URLs
  if (/^https?:\/\//i.test(imageSource)) {
    const backendUrl = await persistViaBackend(imageSource, options);
    if (backendUrl) return backendUrl;
  }

  // Step 2-4: Retrieve Blob via browser fetch -> /proxy-download -> <img>+Canvas
  const rawBlob = await fetchImageBlobWithFallbacks(imageSource);
  if (!rawBlob) {
    return imageSource;
  }

  // Step 5: Compress to WebP 0.95 (max 4096px)
  const webpBlob = await compressBlobToWebP(rawBlob, 4096, 0.95);

  // Step 6: Upload to Supabase Storage `assets` bucket
  const supabase = getSupabaseClient();
  if (!supabase) {
    return imageSource;
  }

  const cachedUser = await getCachedUser();
  const userId = options.userId || cachedUser?.id;
  if (!userId) {
    return imageSource;
  }

  const rand = Math.random().toString(36).slice(2, 10);
  const objectPath = `${userId}/${folder}/${Date.now()}_${rand}.webp`;

  try {
    const { error } = await supabase.storage.from('assets').upload(objectPath, webpBlob, {
      contentType: 'image/webp',
      upsert: true,
    });
    if (error) {
      return imageSource;
    }

    const { data } = supabase.storage.from('assets').getPublicUrl(objectPath);
    return data?.publicUrl || imageSource;
  } catch {
    return imageSource;
  }
}
