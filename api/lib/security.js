/**
 * Security, SSRF validation, UUID checking, and binary/base64 helpers
 * for Cloudflare Workers runtime.
 */

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const DEFAULT_ALLOWED_HOST_SUFFIXES = [
  '.supabase.co',
  '.supabase.in',
  '.googleapis.com',
  '.googleusercontent.com',
  '.storage.googleapis.com',
  '.plenxapi.com',
  '.plenxai.com',
  '.nanoai.pics',
  '.hhtechapi.com',
  '.oaiusercontent.com',
  '.openai.com',
  '.tramsangtao.com',
  '.cloudfront.net',
  '.r2.dev',
  '.cloudflarestorage.com',
  '.unsplash.com',
];

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function isPrivateOrReservedHost(hostname) {
  const host = String(hostname || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '');

  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // IPv6 private / link-local / unique-local
  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:192.168.') ||
      host.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
  }

  // IPv4 private / loopback / metadata
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (AWS/GCP metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  }

  return false;
}

/**
 * Validates external URLs before server-side fetch (/proxy-download & persist_asset).
 * Blocks loopback, RFC1918, metadata IPs, non-HTTP(S) schemes, and unapproved hosts.
 */
export function validateExternalImageUrl(rawUrl, env) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, reason: 'URL trống hoặc không hợp lệ.' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'URL sai định dạng.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Chỉ hỗ trợ giao thức http/https.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Không cho phép URL chứa thông tin xác thực.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrReservedHost(host)) {
    return { valid: false, reason: 'Địa chỉ đích thuộc mạng nội bộ không được phép.' };
  }

  // Build allowlist from defaults + configured Supabase host + PROXY_ALLOWED_HOSTS
  const allowedSuffixes = [...DEFAULT_ALLOWED_HOST_SUFFIXES];
  const exactAllowedHosts = new Set();

  if (env?.SUPABASE_URL) {
    try {
      exactAllowedHosts.add(new URL(env.SUPABASE_URL).hostname.toLowerCase());
    } catch {
      // Ignore malformed env URL
    }
  }

  if (env?.PROXY_ALLOWED_HOSTS) {
    String(env.PROXY_ALLOWED_HOSTS)
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .forEach((item) => {
        if (item.startsWith('.')) {
          allowedSuffixes.push(item);
        } else {
          exactAllowedHosts.add(item);
        }
      });
  }

  const isAllowed =
    exactAllowedHosts.has(host) ||
    allowedSuffixes.some((suffix) => {
      const bare = suffix.startsWith('.') ? suffix.slice(1) : suffix;
      return host === bare || host.endsWith(suffix);
    });

  if (!isAllowed) {
    return {
      valid: false,
      reason: `Tên miền '${host}' không nằm trong danh sách CDN ảnh được phép.`,
    };
  }

  return { valid: true, url: parsed.toString() };
}

/**
 * Fetches an external image URL while validating every redirect hop
 * against SSRF / allowlist rules (max 3 redirects).
 */
export async function safeFetchExternalImage(rawUrl, env, maxRedirects = 3) {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = validateExternalImageUrl(currentUrl, env);
    if (!check.valid) {
      return { ok: false, status: 400, error: check.reason, response: null };
    }

    const res = await fetch(check.url, { redirect: 'manual' });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { ok: false, status: 502, error: 'Upstream trả về redirect không hợp lệ.', response: null };
      }
      currentUrl = new URL(location, check.url).toString();
      continue;
    }

    return { ok: res.ok, status: res.status, error: null, response: res };
  }

  return { ok: false, status: 502, error: 'Quá số lần chuyển hướng URL cho phép.', response: null };
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseDataUrlOrBase64(input, defaultMime = 'image/jpeg') {
  if (typeof input !== 'string') {
    return { base64: '', mimeType: defaultMime };
  }
  const trimmed = input.trim();
  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/i);
  if (match) {
    return {
      mimeType: match[1] || defaultMime,
      base64: match[2],
    };
  }
  return {
    mimeType: defaultMime,
    base64: trimmed,
  };
}

export function base64ToUint8Array(base64Str) {
  const clean = String(base64Str || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function mimeTypeToExtension(mimeType) {
  const lower = String(mimeType || '').toLowerCase();
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  return 'png';
}
