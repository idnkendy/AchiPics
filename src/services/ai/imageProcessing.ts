/**
 * Client-side Canvas Image Processing Utilities:
 * - `resizeAndCropImage`: fitMode 'nocrop', max 1280px (Standard) or 2048px (Pro)
 * - `base64ToBlobUrl`: 5KB chunk slicing to avoid call-stack overflow on 4K images
 * - `cropImageToRatio`: exact pixel crop for 4:3 and 3:4 (fetches via /proxy-download if remote)
 * - `compressImageToWebP`: compresses to WebP quality 0.95 with max dimension 4096px
 */

const DEFAULT_GATEWAY_URL = 'https://icy-paper-e9f5.idnkendy.workers.dev';
const GATEWAY_BASE = (import.meta.env.VITE_API_GATEWAY_URL || DEFAULT_GATEWAY_URL).replace(/\/+$/, '');

export function getProxyDownloadUrl(remoteUrl: string): string {
  return `${GATEWAY_BASE}/proxy-download?url=${encodeURIComponent(remoteUrl)}`;
}

export function isSafeDisplayUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/')
  );
}

/**
 * Decodes base64 string to a Blob URL using 5KB (5120 char) chunks
 * to prevent Maximum Call Stack Size Exceeded on large 2K/4K payloads.
 */
export function base64ToBlobUrl(base64Input: string, defaultMime = 'image/png'): string {
  let cleanBase64 = base64Input.trim();
  let mimeType = defaultMime;

  const dataUrlMatch = cleanBase64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1] || defaultMime;
    cleanBase64 = dataUrlMatch[2];
  }

  const CHUNK_SIZE = 5120; // 5KB aligned (multiple of 4)
  const byteArrays: BlobPart[] = [];

  for (let offset = 0; offset < cleanBase64.length; offset += CHUNK_SIZE) {
    const slice = cleanBase64.slice(offset, offset + CHUNK_SIZE);
    const binaryStr = atob(slice);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    byteArrays.push(bytes);
  }

  const blob = new Blob(byteArrays, { type: mimeType });
  return URL.createObjectURL(blob);
}

export function loadHtmlImage(src: string, crossOrigin?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể tải dữ liệu ảnh vào Canvas.'));
    img.src = src;
  });
}

export interface ResizeImageOptions {
  fitMode?: 'nocrop' | 'cover';
  maxDim?: number; // 1280 for Standard, 2048 for Pro
  quality?: number;
  mimeType?: 'image/jpeg' | 'image/webp' | 'image/png';
}

/**
 * Normalizes input images on Canvas before uploading/sending to AI providers.
 * Default: fitMode = 'nocrop', maxDim = 1280 (Standard) / 2048 (Pro).
 */
export async function resizeAndCropImage(
  imageInput: string,
  options: ResizeImageOptions = {}
): Promise<string> {
  const {
    fitMode = 'nocrop',
    maxDim = 2048,
    quality = 0.92,
    mimeType = 'image/jpeg',
  } = options;

  if (!imageInput) return imageInput;

  const src =
    /^https?:\/\//i.test(imageInput) && !imageInput.startsWith(window.location.origin)
      ? getProxyDownloadUrl(imageInput)
      : imageInput;

  try {
    const img = await loadHtmlImage(src, 'anonymous');
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) return imageInput;

    let targetW = origW;
    let targetH = origH;

    if (fitMode === 'nocrop') {
      const longest = Math.max(origW, origH);
      if (longest > maxDim) {
        const scale = maxDim / longest;
        targetW = Math.max(1, Math.round(origW * scale));
        targetH = Math.max(1, Math.round(origH * scale));
      }
    } else {
      targetW = Math.min(origW, maxDim);
      targetH = Math.min(origH, maxDim);
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return imageInput;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return canvas.toDataURL(mimeType, quality);
  } catch {
    return imageInput;
  }
}

/**
 * Crops generated image to exact pixel ratio when aspectRatio is '4:3' or '3:4'.
 * Remote URLs are loaded safely through `/proxy-download` to avoid CORS tainting.
 */
export async function cropImageToRatio(
  imageUrl: string,
  aspectRatio: string
): Promise<string> {
  if (aspectRatio !== '4:3' && aspectRatio !== '3:4') {
    return imageUrl;
  }

  const targetRatio = aspectRatio === '4:3' ? 4 / 3 : 3 / 4;
  let loadSrc = imageUrl;
  let tempBlobUrl: string | null = null;

  try {
    if (/^https?:\/\//i.test(imageUrl)) {
      const proxyRes = await fetch(getProxyDownloadUrl(imageUrl));
      if (!proxyRes.ok) {
        return imageUrl;
      }
      const blob = await proxyRes.blob();
      tempBlobUrl = URL.createObjectURL(blob);
      loadSrc = tempBlobUrl;
    }

    const img = await loadHtmlImage(loadSrc, 'anonymous');
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return imageUrl;

    const currentRatio = srcW / srcH;
    if (Math.abs(currentRatio - targetRatio) < 0.015) {
      return imageUrl;
    }

    let cropW = srcW;
    let cropH = srcH;
    let offsetX = 0;
    let offsetY = 0;

    if (currentRatio > targetRatio) {
      cropW = Math.round(srcH * targetRatio);
      offsetX = Math.round((srcW - cropW) / 2);
    } else {
      cropH = Math.round(srcW / targetRatio);
      offsetY = Math.round((srcH - cropH) / 2);
    }

    const canvas = document.createElement('canvas');
    canvas.width = cropW;
    canvas.height = cropH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return imageUrl;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, offsetX, offsetY, cropW, cropH, 0, 0, cropW, cropH);

    const croppedBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.96)
    );
    if (!croppedBlob) return imageUrl;

    return URL.createObjectURL(croppedBlob);
  } catch {
    return imageUrl;
  } finally {
    if (tempBlobUrl) {
      URL.revokeObjectURL(tempBlobUrl);
    }
  }
}

/**
 * Compresses any image Blob into WebP (quality 0.95, max 4096px) for Supabase `assets` storage.
 */
export async function compressBlobToWebP(
  blob: Blob,
  maxDim = 4096,
  quality = 0.95
): Promise<Blob> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadHtmlImage(objectUrl);
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) return blob;

    let targetW = origW;
    let targetH = origH;
    const longest = Math.max(origW, origH);
    if (longest > maxDim) {
      const scale = maxDim / longest;
      targetW = Math.max(1, Math.round(origW * scale));
      targetH = Math.max(1, Math.round(origH * scale));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', quality)
    );
    return webpBlob || blob;
  } catch {
    return blob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
