/**
 * ArchiPics AI Image Generation — Single-File Cloudflare Worker API Gateway
 * Zero external imports — ready to paste/deploy directly to Cloudflare Workers.
 *
 * Bindings required in Cloudflare Worker:
 *   - KV Namespace: FLOW_KV
 *   - Secrets / Env vars:
 *       SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 *       PLENXAPI_API_KEY, NANOPICS_V3_AUTH, HHTECH_API_KEY,
 *       OPENAI_API_KEY, TRAMSANGTAO_API_KEY, PLENXAI_API_KEY
 *       (optional) ALLOWED_ORIGINS, PROXY_ALLOWED_HOSTS
 *
 * Routes:
 *   POST /flow-create       (or POST /api { action: 'flow_media_create' })
 *   POST /flow-check        (or POST /api { action: 'flow_check' })
 *   POST /flow-upscale      (or POST /api { action: 'flow_upscale' })
 *   POST /api               ({ action: 'deduct_credits' | 'refund_credits' | 'persist_asset' })
 *   GET  /proxy-download    (?url=...)
 *
 * Cron Trigger:
 *   scheduled(event, env, ctx) — Queue load monitor & automatic failover override.
 */

// ============================================================================
// 0. CẤU HÌNH API KEYS & BIẾN MÔI TRƯỜNG (BACKEND / CLOUDFLARE WORKER)
// ============================================================================
// Ưu tiên đọc từ Cloudflare Worker Secrets / biến môi trường (.env): `env.<KEY>`.
// Bạn chỉ cần điền trực tiếp vào object bên dưới khi test nhanh nội bộ (không commit key thật lên Git).
const WORKER_API_KEYS_CONFIG = {
  // --- Supabase ---
  SUPABASE_URL: 'https://xdieimjfxbuoknntoonn.supabase.co',
  // Khóa bí mật bắt buộc cấu hình qua Cloudflare Worker -> Settings -> Variables & Secrets (hoặc file .env)
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkaWVpbWpmeGJ1b2tubnRvb25uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTExMzM0MDgsImV4cCI6MjEwNjcwOTQwOH0.4zt_UjAbLo2Bdw9T3eqCCkAbRPFSYtRLt9QS50b0ql4',
  SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhkaWVpbWpmeGJ1b2tubnRvb25uIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc5MTEzMzQwOCwiZXhwIjoyMTA2NzA5NDA4fQ.0y6GAoui4Qg7LaPTACGHit108rLGYO4SrZi4tVYtHts',

  // --- 6 Upstream AI Image Providers (cấu hình qua Cloudflare Worker Secrets / .env) ---
  PLENXAPI_API_KEY: 'plx_live_nmlJN4qh5q7UdbKCwA70dSpNezPQw4TM',     // Provider 1: PlenxAPI (https://api.plenxapi.com/v1/flow)
  NANOPICS_V3_AUTH: 'nano_eDG8qsPt3Jj9syxNDz72ysHfR1wl576GT2OxqrgCG48F5Svm3uvE8gNN8k8XDRds',     // Provider 2: Nanopics V3 (https://flow-api.nanoai.pics/api/v3)
  HHTECH_API_KEY: '',       // Provider 3: HHTech Sync Fast-Path (https://hhtechapi.com/v1/images)
  OPENAI_API_KEY: '',       // Provider 4: OpenAI Direct & Fallback GPT (https://api.openai.com/v1/images)
  TRAMSANGTAO_API_KEY: '',  // Provider 5: Trạm Sáng Tạo (https://api.tramsangtao.com/v1)
  PLENXAI_API_KEY: 'pk_8IQ9TCvjhbwBh3OJndNsgpjm6NCf6ofmr5c_TPYuZDxl3a9_',      // Provider 6: PlenxAI (chuỗi nhiều key cách nhau bằng dấu phẩy hoặc mảng key)

  // --- Security & CORS ---
  ALLOWED_ORIGINS:
    'https://archipics.pages.dev,https://ais-dev-wovpsqxdsrrfr7zj6vckuq-63494082391.asia-southeast1.run.app,https://ais-pre-wovpsqxdsrrfr7zj6vckuq-63494082391.asia-southeast1.run.app,http://localhost:3000,http://localhost:5173',
  PROXY_ALLOWED_HOSTS: '',  // Hostname bổ sung cho /proxy-download & persist_asset
  // --- SePay Webhook ---
  SEPAY_API_KEY: '', // Đặt trùng với API Key cấu hình trên SePay Webhook (Authorization: Apikey <key>)
  SEPAY_ACCOUNT_NUMBER: '', // (Tùy chọn) Số tài khoản nhận tiền MB Bank để lọc khớp chính xác
};

function resolveRuntimeEnv(rawEnv) {
  const source = rawEnv && typeof rawEnv === 'object' ? rawEnv : {};
  const merged = { ...source };
  for (const [key, fallbackVal] of Object.entries(WORKER_API_KEYS_CONFIG)) {
    const rawVal = source[key];
    const hasRaw =
      Array.isArray(rawVal)
        ? rawVal.length > 0
        : String(rawVal ?? '').trim().length > 0;
    if (!hasRaw) {
      merged[key] = fallbackVal;
    }
  }
  return merged;
}

// ============================================================================
// 1. CONSTANTS & PROVIDER WEIGHTS
// ============================================================================

const TTL_1H = 3600;
const TTL_24H = 86400;
const MAX_PROXY_BYTES = 30 * 1024 * 1024; // 30MB safety cap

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

// Chia riêng cấu hình provider cho Nano Banana 2 (nano2_*) và Nano Banana 3 (nano3_*) — giống Opzen:
//  - nano2_1k / nano2_2k / nano2_4k : PlenxAPI tạo 1K (BELUGA), 2K/4K upscale thêm.
//  - nano3_1k / nano3_2k / nano3_4k / nano3_8k : PlenxAPI tạo 1K/2K (BELUGA_THINKING_MED), 4K/8K upscale thêm.
//  - image : fallback chung nếu không khớp key cụ thể.
const PROVIDER_BALANCING = {
  nano2_1k: { hhtech: 0, plenxapi: 100, nanopics: 0, plenxai: 0, tramsangtao: 0 },
  nano2_2k: { hhtech: 0, plenxapi: 100, nanopics: 0, plenxai: 0, tramsangtao: 0 },
  nano2_4k: { hhtech: 0, plenxapi: 100, nanopics: 0, plenxai: 0, tramsangtao: 0 },

  nano3_1k: { hhtech: 0, plenxapi: 100, nanopics: 0, plenxai: 0, tramsangtao: 0 },
  nano3_2k: { hhtech: 0, plenxapi: 100, nanopics: 0, plenxai: 0, tramsangtao: 0 },
  nano3_4k: { hhtech: 0, plenxapi: 100, nanopics: 0, plenxai: 0, tramsangtao: 0 },
  nano3_8k: { hhtech: 0, plenxapi: 100, nanopics: 0, plenxai: 0, tramsangtao: 0 },

  image: {
    plenxapi: 100,
    nanopics: 0,
    hhtech: 0,
    plenxai: 0,
    tramsangtao: 0,
  },
  gpt_image: {
    plenxai: 100,
    hhtech: 0,
    openai: 0,
    tramsangtao: 0,
  },
};

const PLENXAPI_BASE = 'https://api.plenxapi.com/v1/flow';
const NANOPICS_BASE = 'https://flow-api.nanoai.pics/api/v3';
const HHTECH_BASE = 'https://hhtechapi.com/v1/images';
const OPENAI_IMAGES_BASE = 'https://api.openai.com/v1/images';
const TST_BASE = 'https://api.tramsangtao.com/v1';
const PLENXAI_BASE = 'https://plenxai.com/api/v1/developer';

const HHTECH_SIZE_MAP = {
  '1:1': '2048x2048',
  '16:9': '2048x1152',
  '9:16': '1152x2048',
  '4:3': '2048x1536',
  '3:4': '1536x2048',
};

// ============================================================================
// 2. CORS & HTTP RESPONSE HELPERS
// ============================================================================

function resolveAllowedOrigin(request, env) {
  const reqOrigin = request.headers.get('Origin') || '';
  const configuredRaw = String(env?.ALLOWED_ORIGINS || '').trim();

  if (configuredRaw) {
    const allowedList = configuredRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (reqOrigin && allowedList.includes(reqOrigin)) {
      return reqOrigin;
    }
    return allowedList[0] || '';
  }

  if (reqOrigin && /^https?:\/\/[^/\s]+$/i.test(reqOrigin)) {
    return reqOrigin;
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return '';
  }
}

function buildCorsHeaders(request, env, extraHeaders = {}) {
  const allowedOrigin = resolveAllowedOrigin(request, env);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Idempotency-Key, X-Requested-With',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    ...extraHeaders,
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Credentials'] = 'true';
  }
  return headers;
}

function handleCorsPreflight(request, env) {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request, env),
  });
}

function jsonResponse(request, env, payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: buildCorsHeaders(request, env, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    }),
  });
}

function errorResponse(request, env, message, status = 400, extra = {}) {
  return jsonResponse(
    request,
    env,
    {
      success: false,
      error: message,
      message,
      ...extra,
    },
    status
  );
}

// ============================================================================
// 3. SECURITY, SSRF PROTECTION & BINARY HELPERS
// ============================================================================

function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

function isPrivateOrReservedHost(hostname) {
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

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

function validateExternalImageUrl(rawUrl, env) {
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

async function safeFetchExternalImage(rawUrl, env, maxRedirects = 3) {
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
        return {
          ok: false,
          status: 502,
          error: 'Upstream trả về redirect không hợp lệ.',
          response: null,
        };
      }
      currentUrl = new URL(location, check.url).toString();
      continue;
    }

    return { ok: res.ok, status: res.status, error: null, response: res };
  }

  return {
    ok: false,
    status: 502,
    error: 'Quá số lần chuyển hướng URL cho phép.',
    response: null,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseDataUrlOrBase64(input, defaultMime = 'image/jpeg') {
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

function base64ToUint8Array(base64Str) {
  const clean = String(base64Str || '').replace(/\s+/g, '');
  const binary = atob(clean);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function mimeTypeToExtension(mimeType) {
  const lower = String(mimeType || '').toLowerCase();
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  return 'png';
}

async function resolveImageBlob(env, img) {
  const raw = typeof img === 'string' ? img : img?.dataUrl || img?.base64 || img?.url;
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    const fetched = await safeFetchExternalImage(raw, env);
    if (!fetched.response) throw new Error(fetched.error || 'URL ảnh tham chiếu không hợp lệ.');
    if (!fetched.response.ok) {
      throw new Error(`Không tải được ảnh tham chiếu (${fetched.response.status})`);
    }
    return fetched.response.blob();
  }

  const { base64, mimeType } = parseDataUrlOrBase64(raw, 'image/png');
  return new Blob([base64ToUint8Array(base64)], { type: mimeType });
}

// ============================================================================
// 4. KV STORE ABSTRACTION (env.FLOW_KV)
// ============================================================================

function getKv(env) {
  return env?.FLOW_KV || env?.KV || null;
}

async function kvGetJson(env, key) {
  const kv = getKv(env);
  if (!kv) return null;
  try {
    const raw = await kv.get(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function kvPutJson(env, key, value, ttlSeconds) {
  const kv = getKv(env);
  if (!kv) return false;
  try {
    const opts = ttlSeconds ? { expirationTtl: ttlSeconds } : undefined;
    await kv.put(key, JSON.stringify(value), opts);
    return true;
  } catch {
    return false;
  }
}

async function kvGetText(env, key) {
  const kv = getKv(env);
  if (!kv) return null;
  try {
    return await kv.get(key);
  } catch {
    return null;
  }
}

async function kvPutText(env, key, value, ttlSeconds) {
  const kv = getKv(env);
  if (!kv) return false;
  try {
    const opts = ttlSeconds ? { expirationTtl: ttlSeconds } : undefined;
    await kv.put(key, String(value), opts);
    return true;
  } catch {
    return false;
  }
}

async function kvDelete(env, key) {
  const kv = getKv(env);
  if (!kv) return false;
  try {
    await kv.delete(key);
    return true;
  } catch {
    return false;
  }
}

async function checkIdempotency(env, userId, idempotencyKey) {
  if (!userId || !idempotencyKey) return null;
  return kvGetJson(env, `idempotency:${userId}:${idempotencyKey}`);
}

async function saveIdempotency(env, userId, idempotencyKey, responsePayload) {
  if (!userId || !idempotencyKey) return false;
  return kvPutJson(env, `idempotency:${userId}:${idempotencyKey}`, responsePayload, TTL_1H);
}

async function saveAuthUsage(env, usageLogId, userId) {
  if (!usageLogId || !userId) return false;
  return kvPutText(env, `auth_usage:${usageLogId}`, userId, TTL_1H);
}

async function verifyAuthUsageInSupabase(env, usageLogId, userId, minCost = 0) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey || !isValidUuid(usageLogId) || !isValidUuid(userId)) {
    return false;
  }

  try {
    const query = `id=eq.${encodeURIComponent(usageLogId)}&user_id=eq.${encodeURIComponent(
      userId
    )}&refunded=eq.false&select=id,cost,created_at`;
    const res = await fetch(`${url}/rest/v1/credit_logs?${query}`, {
      headers: serviceHeaders(env),
    });
    if (!res.ok) return false;
    const rows = await res.json();
    const log = Array.isArray(rows) ? rows[0] : null;
    if (!log) return false;

    const rawCost = Number(log.cost || 0);
    const deductedAmount = rawCost < 0 ? Math.abs(rawCost) : 0;
    if (deductedAmount <= 0 || deductedAmount < Number(minCost || 0)) {
      return false;
    }

    const createdMs = new Date(log.created_at).getTime();
    if (Number.isFinite(createdMs) && Date.now() - createdMs > TTL_24H * 1000) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

async function verifyAuthUsage(env, usageLogId, userId, minCost = 0) {
  if (!usageLogId || !userId) return false;
  const storedUserId = await kvGetText(env, `auth_usage:${usageLogId}`);
  if (storedUserId === userId) {
    return true;
  }

  // Strongly-consistent fallback via Supabase credit_logs (handles unbound FLOW_KV or KV eventual consistency)
  const validInDb = await verifyAuthUsageInSupabase(env, usageLogId, userId, minCost);
  if (validInDb) {
    await saveAuthUsage(env, usageLogId, userId);
    return true;
  }
  return false;
}

async function checkAndIncrementFreeUpscale(env, jobId, maxFreeAttempts = 2) {
  if (!jobId) return { allowed: false, count: 0 };
  const key = `free_upscale:${jobId}`;
  const raw = await kvGetText(env, key);
  const current = Number(raw || 0);
  if (current >= maxFreeAttempts) {
    return { allowed: false, count: current };
  }
  await kvPutText(env, key, String(current + 1), TTL_24H);
  return { allowed: true, count: current + 1 };
}

async function saveFlowTask(env, taskId, taskData) {
  if (!taskId) return false;
  const payload = {
    userId: taskData.userId || null,
    cost: Number(taskData.cost || 0),
    usageLogId: taskData.usageLogId || null,
    jobId: taskData.jobId || null,
    provider: taskData.provider || null,
    accountId: taskData.accountId || null,
    projectId: taskData.projectId || null,
    responseProjectId: taskData.responseProjectId || null,
    refunded: Boolean(taskData.refunded),
    createdAt: taskData.createdAt || new Date().toISOString(),
  };
  return kvPutJson(env, `flow_task:${taskId}`, payload, TTL_24H);
}

async function getFlowTask(env, taskId) {
  if (!taskId) return null;
  return kvGetJson(env, `flow_task:${taskId}`);
}

async function markFlowTaskRefunded(env, taskId, existingTaskData) {
  if (!taskId || !existingTaskData) return false;
  return saveFlowTask(env, taskId, {
    ...existingTaskData,
    refunded: true,
  });
}

async function saveOaiTask(env, taskKey, resultData) {
  if (!taskKey) return false;
  return kvPutJson(env, `oai_task:${taskKey}`, resultData, TTL_24H);
}

async function getOaiTask(env, taskKey) {
  if (!taskKey) return null;
  return kvGetJson(env, `oai_task:${taskKey}`);
}

async function getSystemFailoverFlag(env) {
  const val = await kvGetText(env, 'SYSTEM_FAILOVER_TO_PLENXAI');
  return val === 'true';
}

async function getProviderBalancingOverride(env) {
  return kvGetJson(env, 'PROVIDER_BALANCING_OVERRIDE');
}

async function setProviderBalancingOverride(env, overrideConfig, ttlSeconds = 900) {
  return kvPutJson(env, 'PROVIDER_BALANCING_OVERRIDE', overrideConfig, ttlSeconds);
}

async function clearProviderBalancingOverride(env) {
  return kvDelete(env, 'PROVIDER_BALANCING_OVERRIDE');
}

// ============================================================================
// 5. SUPABASE REST / AUTH / RPC / STORAGE HELPERS
// ============================================================================

function getSupabaseEnv(env) {
  const url = String(env?.SUPABASE_URL || env?.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const anonKey = String(env?.SUPABASE_ANON_KEY || env?.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceKey = String(env?.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceKey };
}

function serviceHeaders(env, extra = {}) {
  const { serviceKey, anonKey } = getSupabaseEnv(env);
  const key = serviceKey || anonKey;
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function verifySupabaseJwt(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { user: null, error: 'Thiếu token xác thực (Authorization Bearer).' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { user: null, error: 'Token xác thực không hợp lệ.' };
  }

  const { url, anonKey, serviceKey } = getSupabaseEnv(env);
  if (!url || (!anonKey && !serviceKey)) {
    return { user: null, error: 'Máy chủ chưa cấu hình kết nối Supabase.' };
  }

  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: anonKey || serviceKey,
        Authorization: `Bearer ${token}`,
      },
    });

    if (!res.ok) {
      return { user: null, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' };
    }

    const user = await res.json();
    if (!user?.id) {
      return { user: null, error: 'Không xác thực được danh tính người dùng.' };
    }

    return { user, token, error: null };
  } catch (err) {
    return {
      user: null,
      error: `Không thể xác thực phiên đăng nhập: ${err?.message || 'Network error'}`,
    };
  }
}

async function deductUserCredit(
  userId,
  env,
  cost,
  reason = 'AI Image Generation',
  toolId = 'render',
  usageLogId = null
) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey) {
    return { success: false, error: 'Chưa cấu hình SUPABASE_SERVICE_ROLE_KEY.' };
  }
  if (!isValidUuid(userId)) {
    return { success: false, error: 'userId không hợp lệ.' };
  }

  const numericCost = Math.round(Number(cost || 0));
  if (numericCost === 0) {
    return { success: true, usageLogId: usageLogId || null, credits: null };
  }

  const isRefund = numericCost < 0;
  const rpcName = isRefund ? 'refund_credits' : 'deduct_credits';
  const payload = isRefund
    ? {
        p_user_id: userId,
        p_amount: Math.abs(numericCost),
        p_usage_log_id: isValidUuid(usageLogId) ? usageLogId : null,
        p_reason: reason,
      }
    : {
        p_user_id: userId,
        p_amount: numericCost,
        p_reason: reason,
        p_tool_id: toolId,
      };

  const res = await fetch(`${url}/rest/v1/rpc/${rpcName}`, {
    method: 'POST',
    headers: serviceHeaders(env),
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    return {
      success: false,
      error: data?.error || data?.message || `RPC ${rpcName} thất bại (${res.status})`,
      credits: data?.credits,
    };
  }

  return {
    success: true,
    usageLogId: data?.usage_log_id || usageLogId || null,
    credits: data?.credits ?? null,
    alreadyRefunded: Boolean(data?.already_refunded),
  };
}

async function isPaidJobOwnedBy(env, jobId, userId, minCost = 0) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey || !isValidUuid(jobId) || !isValidUuid(userId)) {
    return false;
  }

  try {
    const query = `id=eq.${encodeURIComponent(jobId)}&user_id=eq.${encodeURIComponent(
      userId
    )}&select=id,user_id,cost,usage_log_id,status`;
    const res = await fetch(`${url}/rest/v1/generation_jobs?${query}`, {
      headers: serviceHeaders(env),
    });
    if (!res.ok) return false;
    const rows = await res.json();
    const job = Array.isArray(rows) ? rows[0] : null;
    if (!job || !job.usage_log_id) return false;
    if (Number(job.cost || 0) < Number(minCost || 0)) return false;
    return verifyAuthUsageInSupabase(env, job.usage_log_id, userId, minCost);
  } catch {
    return false;
  }
}

async function updateGenerationJob(env, jobId, patch) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey || !jobId) return false;

  try {
    const body = {
      ...patch,
      updated_at: new Date().toISOString(),
    };
    const res = await fetch(
      `${url}/rest/v1/generation_jobs?id=eq.${encodeURIComponent(jobId)}`,
      {
        method: 'PATCH',
        headers: serviceHeaders(env, { Prefer: 'return=minimal' }),
        body: JSON.stringify(body),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function appendJobWarning(env, jobId, warningLine) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey || !jobId) return false;

  try {
    const getRes = await fetch(
      `${url}/rest/v1/generation_jobs?id=eq.${encodeURIComponent(jobId)}&select=error_message`,
      { headers: serviceHeaders(env) }
    );
    let existing = '';
    if (getRes.ok) {
      const rows = await getRes.json();
      existing = rows?.[0]?.error_message || '';
    }
    const nextMsg = existing ? `${existing}\n${warningLine}` : warningLine;
    return updateGenerationJob(env, jobId, {
      error_message: nextMsg.slice(-2000),
    });
  } catch {
    return false;
  }
}

async function countProcessingJobs(env) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey) return 0;

  try {
    const res = await fetch(
      `${url}/rest/v1/generation_jobs?status=eq.processing&select=id`,
      {
        method: 'HEAD',
        headers: serviceHeaders(env, { Prefer: 'count=exact' }),
      }
    );
    const contentRange = res.headers.get('content-range') || '';
    const match = contentRange.match(/\/(\d+)$/);
    return match ? Number(match[1]) : 0;
  } catch {
    return 0;
  }
}

async function resetAllUsageCounts(env) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey) return false;

  try {
    const res = await fetch(`${url}/rest/v1/rpc/reset_video_account_usage`, {
      method: 'POST',
      headers: serviceHeaders(env),
      body: JSON.stringify({}),
    });
    if (res.ok) return true;

    const patchRes = await fetch(`${url}/rest/v1/video_accounts?is_active=eq.true`, {
      method: 'PATCH',
      headers: serviceHeaders(env, { Prefer: 'return=minimal' }),
      body: JSON.stringify({ usage_count: 0, updated_at: new Date().toISOString() }),
    });
    return patchRes.ok;
  } catch {
    return false;
  }
}

async function incrementAccountUsage(env, accountId) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey || !accountId) return false;

  try {
    const res = await fetch(`${url}/rest/v1/rpc/increment_video_account_usage`, {
      method: 'POST',
      headers: serviceHeaders(env),
      body: JSON.stringify({ p_account_id: accountId }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function getAccountById(env, accountId) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey || !accountId) return null;

  try {
    const res = await fetch(
      `${url}/rest/v1/video_accounts?id=eq.${encodeURIComponent(accountId)}&select=*`,
      { headers: serviceHeaders(env) }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] || null : null;
  } catch {
    return null;
  }
}

async function getAllAccounts(env, ignoreQuota = false, accountType = 'image') {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey) return [];

  const fetchActive = async () => {
    const res = await fetch(`${url}/rest/v1/video_accounts?is_active=eq.true&select=*`, {
      headers: serviceHeaders(env),
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows.filter((acc) => {
      if (!acc.account_type || acc.account_type === 'all') return true;
      return acc.account_type === accountType;
    });
  };

  let allActive = await fetchActive();
  if (allActive.length === 0) return [];

  let eligible = ignoreQuota
    ? allActive
    : allActive.filter((acc) => Number(acc.usage_count || 0) < Number(acc.usage_limit || 50));

  if (eligible.length === 0 && !ignoreQuota) {
    await resetAllUsageCounts(env);
    allActive = await fetchActive();
    eligible = allActive;
  }

  return eligible
    .map((acc) => ({
      acc,
      score: Number(acc.usage_count || 0) + Math.random() * 2.5,
    }))
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.acc);
}

async function uploadBytesToSupabaseStorage(
  env,
  bucket,
  objectPath,
  bytes,
  contentType = 'image/png',
  maxRetries = 3
) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey) {
    throw new Error('Supabase Storage chưa được cấu hình (SUPABASE_URL / SERVICE_ROLE_KEY).');
  }

  const encodedPath = objectPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const uploadUrl = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;

  let lastError = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': contentType,
          'x-upsert': 'true',
        },
        body: bytes,
      });

      if (res.ok) {
        return `${url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;
      }

      const errText = await res.text().catch(() => '');
      lastError = new Error(`Storage upload failed (${res.status}): ${errText.slice(0, 200)}`);
    } catch (err) {
      lastError = err;
    }

    if (attempt < maxRetries) {
      await sleep(500 * Math.pow(2, attempt - 1));
    }
  }

  throw lastError || new Error('Upload lên Supabase Storage thất bại.');
}

async function uploadBase64ToTempCdn(
  env,
  base64OrDataUrl,
  userId = 'anon',
  fallbackMime = 'image/jpeg'
) {
  const { base64, mimeType } = parseDataUrlOrBase64(base64OrDataUrl, fallbackMime);
  const bytes = base64ToUint8Array(base64);
  const ext = mimeTypeToExtension(mimeType);
  const rand = Math.random().toString(36).slice(2, 10);
  const safeUser = String(userId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `${safeUser}/${Date.now()}_${rand}.${ext}`;
  return uploadBytesToSupabaseStorage(env, 'temp-cdn', path, bytes, mimeType, 3);
}

// ============================================================================
// 6. COST CALCULATION, PROVIDER BALANCING, FAILOVER & CRON
// ============================================================================

// Bảng giá khớp 100% với src/services/ai/imagePricing.ts (và Opzen calculateFlowCost)
//  - Nano Banana 2: 1K = 10, 2K = 20, 4K = 30 (8K bị hạ về 4K)
//  - Nano Banana 3: 1K = 10, 2K = 20, 4K = 40, 8K = 80
function calculateFlowCost(body = {}) {
  const count = Math.max(1, Math.min(8, Number(body.numberOfImages || 1)));
  const modelType = String(body.modelType || 'image').toLowerCase();

  if (modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image') {
    const gptMode = String(body.gptMode || body.quality || 'low').toLowerCase();
    const unitCost = gptMode === 'medium' || gptMode === 'high' || gptMode === 'cao cấp' ? 40 : 15;
    return unitCost * count;
  }

  const res = String(
    body.costResolution || body.resolution || body.imageResolution || body.targetResolution || '1K'
  ).toUpperCase();
  const isNb2 = isNanoBanana2Request(body.nanoBananaVersion, body.imageModelName || body.imageModel);

  let unitCost = 10;
  if (isNb2) {
    if (res.includes('4K') || res.includes('8K')) unitCost = 30;
    else if (res.includes('2K')) unitCost = 20;
    else unitCost = 10;
  } else if (res.includes('8K')) {
    unitCost = 80;
  } else if (res.includes('4K')) {
    unitCost = 40;
  } else if (res.includes('2K')) {
    unitCost = 20;
  } else if (res.includes('1K')) {
    unitCost = 10;
  } else if (res === 'STANDARD' || res === 'STD') {
    unitCost = 5;
  }

  return unitCost * count;
}

function pickWeighted(weightsObj) {
  const entries = Object.entries(weightsObj || {}).filter(([, w]) => Number(w) > 0);
  if (entries.length === 0) return null;

  const total = entries.reduce((sum, [, w]) => sum + Number(w), 0);
  let r = Math.random() * total;
  for (const [provider, weight] of entries) {
    r -= Number(weight);
    if (r <= 0) return provider;
  }
  return entries[entries.length - 1][0];
}

// resolveImageProviderType: (resolution, nanoBananaVersion) => key routing cụ thể
// VD: ('2K','nb2') => 'nano2_2k', ('4K','nb3') => 'nano3_4k', ('8K','nb3') => 'nano3_8k'
function resolveImageProviderType(resolution, nanoBananaVersion = 'nb3') {
  const isNb2 = String(nanoBananaVersion || '').toLowerCase().trim() === 'nb2';
  const prefix = isNb2 ? 'nano2' : 'nano3';
  if (!resolution) return `${prefix}_1k`;
  const r = String(resolution).toLowerCase().trim();
  if (r.includes('8k')) return isNb2 ? 'nano2_4k' : 'nano3_8k';
  if (r.includes('4k')) return `${prefix}_4k`;
  if (r.includes('2k')) return `${prefix}_2k`;
  if (r.includes('1k')) return `${prefix}_1k`;
  if (r === 'standard' || r === 'sd' || r === 'default') return `${prefix}_1k`;
  return 'image';
}

async function selectProvider(type, env, resolution = '1K', nanoBananaVersion = null) {
  const normalizedType = String(type || 'image').toLowerCase();

  const isGpt =
    normalizedType === 'gpt' ||
    normalizedType === 'gpt_image' ||
    normalizedType === 'gpt-2';

  const emergencyFailover = await getSystemFailoverFlag(env);
  if (emergencyFailover) {
    return 'plenxai';
  }

  const isNb2 = String(nanoBananaVersion || '').toLowerCase().trim() === 'nb2';
  const familyKey = isGpt ? null : isNb2 ? 'nano2' : 'nano3';

  let bucket = 'image';
  if (isGpt) {
    bucket = 'gpt_image';
  } else {
    const resType = resolveImageProviderType(resolution, nanoBananaVersion || 'nb3');
    if (PROVIDER_BALANCING[resType]) bucket = resType;
  }

  // Override KV: effectiveType (nano3_4k) -> family (nano3) -> image/all
  const kvOverride = await getProviderBalancingOverride(env);
  if (kvOverride && typeof kvOverride === 'object') {
    const overrideWeights =
      kvOverride[bucket] || (familyKey && kvOverride[familyKey]) || kvOverride.image || kvOverride.all || null;
    const pickedOverride = pickWeighted(overrideWeights);
    if (pickedOverride) return pickedOverride;
  }

  const picked = pickWeighted(PROVIDER_BALANCING[bucket]);
  return picked || (isGpt ? 'plenxai' : 'plenxapi');
}

function isRetryableUpstreamError(err, isPlenxApi = false) {
  const status = Number(err?.status || err?.statusCode || 0);
  const msg = String(err?.message || err || '').toUpperCase();

  if (
    msg.includes('SAFETY') ||
    msg.includes('INVALID_ARGUMENT') ||
    msg.includes('POLICY_VIOLATION') ||
    status === 400
  ) {
    return false;
  }

  if ([401, 403, 429, 500, 502, 503, 504].includes(status)) {
    return true;
  }

  const retryKeywords = [
    'RESOURCE_EXHAUSTED',
    'UNAUTHORIZED',
    'TOKEN HẾT HẠN',
    'TOKEN EXPIRED',
    'RATE LIMIT',
    'TOO_MUCH_TRAFFIC',
    'QUOTA',
    '401',
    '403',
    '429',
    '500',
    '502',
    '503',
  ];

  if (retryKeywords.some((kw) => msg.includes(kw))) {
    return true;
  }

  if (isPlenxApi && !msg.includes('MISSING_API_KEY')) {
    return true;
  }

  return false;
}

async function executeWithFailover(env, accounts, operationName, callback, options = {}) {
  const { jobId = null, failedAccountIds = [], isPlenxApi = false } = options;
  const excludeSet = new Set(Array.isArray(failedAccountIds) ? failedAccountIds : []);

  const candidates = (accounts || []).filter((acc) => acc && !excludeSet.has(acc.id));
  if (candidates.length === 0) {
    const err = new Error(
      `Không còn tài khoản khả dụng trong pool cho ${operationName} (đã thử ${excludeSet.size} tài khoản).`
    );
    err.status = 503;
    throw err;
  }

  let lastError = null;

  for (let i = 0; i < candidates.length; i++) {
    const account = candidates[i];
    await incrementAccountUsage(env, account.id);

    try {
      const result = await callback(account);
      return {
        ...result,
        accountId: account.id,
        projectId: result?.projectId || account.project_id || null,
      };
    } catch (err) {
      lastError = err;
      const reason = String(err?.message || 'Unknown upstream error').slice(0, 260);
      const retryable = isRetryableUpstreamError(err, isPlenxApi);

      if (retryable) {
        if (jobId) {
          await appendJobWarning(env, jobId, `[Retry Warning] Acc ${account.id}: ${reason}`);
        }
        if (isPlenxApi && i < candidates.length - 1) {
          await sleep(1200);
        }
        continue;
      }

      throw err;
    }
  }

  throw lastError || new Error(`Tất cả tài khoản đều thất bại cho ${operationName}.`);
}

async function runQueueHealthCron(env) {
  const processingCount = await countProcessingJobs(env);
  const existingOverride = await getProviderBalancingOverride(env);

  if (processingCount > 50) {
    const backupOverride = {
      image: { plenxai: 100, plenxapi: 0, nanopics: 0 },
      nano2: { plenxai: 100, plenxapi: 0, nanopics: 0 },
      nano3: { plenxai: 100, plenxapi: 0, nanopics: 0 },
      gpt_image: { hhtech: 100, plenxai: 0, openai: 0 },
      _meta: {
        autoFailover: true,
        processingCount,
        updatedAt: new Date().toISOString(),
      },
    };
    await setProviderBalancingOverride(env, backupOverride, 900);
    return { action: 'failover_enabled', processingCount };
  }

  if (existingOverride?._meta?.autoFailover && processingCount <= 25) {
    await clearProviderBalancingOverride(env);
    return { action: 'failover_cleared', processingCount };
  }

  return { action: 'healthy', processingCount };
}

// ============================================================================
// 7. UPSTREAM PROVIDER 1 — PLENXAPI (Flow Gateway)
// ============================================================================

// --- NANO BANANA 2 / 3 (giống Opzen) ---
// NB2: imageModel "BELUGA" tạo 1K (không truyền thinkingLevel/imageResolution); 2K & 4K upscale sau.
// NB3: imageModel "BELUGA_THINKING_MED" + thinkingLevel; 1K/2K tạo thẳng,
//      4K = tạo 1k rồi upscale; 8K = tạo 2k rồi upscale (8K chỉ upscale được từ ảnh 2k).
const NANO_BANANA_2_PLENXAPI_MODEL = 'BELUGA';
const NANO_BANANA_3_PLENXAPI_MODEL = 'BELUGA_THINKING_MED';
const NANO_BANANA_3_THINKING_LEVEL = 'medium';
const PLENXAI_NB2_IMAGE_MODEL = 'nano-banana-2';
const PLENXAI_NB3_IMAGE_MODEL = 'nano-banana-3';

function isNanoBanana2Request(nanoBananaVersion, modelName) {
  if (String(nanoBananaVersion || '').toLowerCase().trim() === 'nb2') return true;
  return String(modelName || '').trim().toUpperCase() === NANO_BANANA_2_PLENXAPI_MODEL;
}

function normalizeNanoThinkingLevel(level) {
  const l = String(level || '').toLowerCase().trim();
  if (l === 'low' || l === 'basic') return 'low';
  if (l === 'high') return 'high';
  if (l === 'medium' || l === 'med') return 'medium';
  return NANO_BANANA_3_THINKING_LEVEL;
}

function getNanoBanana3GenerateOptions(resolution, thinkingLevel) {
  const r = String(resolution || '').toLowerCase();
  const nb3 = {
    imageModel: NANO_BANANA_3_PLENXAPI_MODEL,
    thinkingLevel: normalizeNanoThinkingLevel(thinkingLevel),
  };
  if (r.includes('2k') || r.includes('8k')) return { ...nb3, imageResolution: '2k' };
  if (r.includes('1k') || r.includes('4k')) return { ...nb3, imageResolution: '1k' };
  return null;
}

function mapPlenxApiModel(imageModel = '') {
  const upper = String(imageModel || '').toUpperCase();
  if (upper.includes('HARBOR_SEAL')) return 'HARBOR_SEAL';
  if (upper.includes('NARWHAL') || upper.includes('BELUGA') || upper.includes('BANANA 2')) {
    return 'BELUGA';
  }
  return 'GEM_PIX_2';
}

function mapPlenxApiAspectRatio(aspectRatio = '16:9') {
  const ratio = String(aspectRatio || '16:9').trim();
  if (ratio === '1:1' || ratio.toUpperCase() === 'SQUARE') {
    return 'IMAGE_ASPECT_RATIO_SQUARE';
  }
  if (ratio === '9:16' || ratio === '3:4' || ratio.toUpperCase() === 'PORTRAIT') {
    return 'IMAGE_ASPECT_RATIO_PORTRAIT';
  }
  return 'IMAGE_ASPECT_RATIO_LANDSCAPE';
}

async function preparePlenxReferenceImages(env, referenceImages, userId) {
  if (!Array.isArray(referenceImages) || referenceImages.length === 0) {
    return undefined;
  }

  const prepared = [];
  for (const img of referenceImages) {
    if (!img) continue;
    if (typeof img === 'string' && /^https?:\/\//i.test(img.trim())) {
      prepared.push({ url: img.trim() });
      continue;
    }

    const rawData = typeof img === 'string' ? img : img.base64 || img.dataUrl || img.url;
    if (!rawData) continue;

    if (/^https?:\/\//i.test(rawData)) {
      prepared.push({ url: rawData });
      continue;
    }

    const { base64, mimeType } = parseDataUrlOrBase64(
      rawData,
      (typeof img === 'object' && img.mimeType) || 'image/jpeg'
    );

    try {
      const publicUrl = await uploadBase64ToTempCdn(env, rawData, userId, mimeType);
      prepared.push({ url: publicUrl });
    } catch {
      prepared.push({ base64, mimeType });
    }
  }

  return prepared.length > 0 ? prepared : undefined;
}

async function plenxApiFlowGenerate(env, account, params) {
  const apiKey = String(env?.PLENXAPI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình PLENXAPI_API_KEY.');
    err.status = 500;
    throw err;
  }

  const projectId = params.projectId || account?.project_id || '';
  const accessToken = account?.access_token || '';
  const referenceImages = await preparePlenxReferenceImages(
    env,
    params.referenceImages,
    params.userId
  );

  const isNb2 = isNanoBanana2Request(params.nanoBananaVersion, params.imageModel);

  const payload = {
    projectId,
    accessToken,
    promptText: params.prompt,
    imageModel: isNb2 ? NANO_BANANA_2_PLENXAPI_MODEL : mapPlenxApiModel(params.imageModel),
    aspectRatio: mapPlenxApiAspectRatio(params.aspectRatio),
    ...(params.seed !== undefined && params.seed !== null ? { seed: Number(params.seed) } : {}),
    ...(referenceImages ? { referenceImages } : {}),
  };

  // NB2 giữ payload 1K mặc định; NB3 ghi đè model BELUGA_THINKING_MED + thinkingLevel + imageResolution
  if (!isNb2) {
    const nb3Options = getNanoBanana3GenerateOptions(params.resolution, params.thinkingLevel);
    if (nb3Options) Object.assign(payload, nb3Options);
  }

  const res = await fetch(`${PLENXAPI_BASE}/images/generate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    const err = new Error(
      data?.error || data?.message || `PlenxAPI generate failed (${res.status})`
    );
    err.status = res.status;
    throw err;
  }

  const rawTaskId = data?.taskId || data?.data?.taskId || data?.id || data?.data?.id || '';
  const responseProjectId = data?.projectId || data?.data?.projectId || projectId || null;

  if (!rawTaskId) {
    const immediateUrl =
      data?.url || data?.imageUrl || data?.data?.url || data?.data?.imageUrl || null;
    const immediateBase64 =
      data?.encodedImage || data?.rawBytes || data?.data?.encodedImage || null;
    if (immediateUrl || immediateBase64) {
      return {
        status: 'completed',
        provider: 'plenxapi',
        taskId: `plxapi_img_sync_${Date.now()}`,
        imageUrl: immediateUrl,
        base64: immediateBase64,
        mediaId: data?.mediaId || data?.data?.mediaId || null,
        projectId: responseProjectId,
        responseProjectId,
      };
    }
    const err = new Error('PlenxAPI không trả về taskId hợp lệ.');
    err.status = 502;
    throw err;
  }

  return {
    status: 'pending',
    provider: 'plenxapi',
    taskId: `plxapi_img_${rawTaskId}`,
    rawTaskId,
    projectId: responseProjectId,
    responseProjectId,
  };
}

async function plenxApiFlowUpscale(env, account, params) {
  const apiKey = String(env?.PLENXAPI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình PLENXAPI_API_KEY.');
    err.status = 500;
    throw err;
  }

  const upperTarget = String(params.targetResolution || '2K').toUpperCase();
  const targetRes = upperTarget.includes('8K')
    ? 'UPSAMPLE_IMAGE_RESOLUTION_8K'
    : upperTarget.includes('4K')
      ? 'UPSAMPLE_IMAGE_RESOLUTION_4K'
      : 'UPSAMPLE_IMAGE_RESOLUTION_2K';

  const payload = {
    projectId: params.projectId || account?.project_id || '',
    accessToken: account?.access_token || '',
    mediaId: params.mediaId,
    targetResolution: targetRes,
  };

  const res = await fetch(`${PLENXAPI_BASE}/images/upscale`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    const err = new Error(
      data?.error || data?.message || `PlenxAPI upscale failed (${res.status})`
    );
    err.status = res.status;
    throw err;
  }

  const immediateBase64 =
    data?.encodedImage ||
    data?.rawBytes ||
    data?.data?.encodedImage ||
    data?.data?.rawBytes ||
    null;
  const immediateUrl = data?.url || data?.imageUrl || data?.data?.url || null;

  if (immediateBase64 || immediateUrl) {
    return {
      status: 'completed',
      provider: 'plenxapi',
      taskId: `plxapi_upscale_sync_${Date.now()}`,
      imageUrl: immediateUrl,
      base64: immediateBase64,
      mediaId: params.mediaId,
      projectId: payload.projectId,
    };
  }

  const rawTaskId = data?.taskId || data?.data?.taskId || data?.id || '';
  if (!rawTaskId) {
    const err = new Error('PlenxAPI upscale không trả về taskId hoặc dữ liệu ảnh.');
    err.status = 502;
    throw err;
  }

  return {
    status: 'pending',
    provider: 'plenxapi',
    taskId: `plxapi_upscale_${rawTaskId}`,
    rawTaskId,
    projectId: payload.projectId,
  };
}

async function plenxApiTaskCheck(env, taskId) {
  const apiKey = String(env?.PLENXAPI_API_KEY || '').trim();
  if (!apiKey) {
    return { status: 'failed', message: 'MISSING_API_KEY: Chưa cấu hình PLENXAPI_API_KEY.' };
  }

  const cleanTaskId = String(taskId || '')
    .replace(/^plxapi_img_/, '')
    .replace(/^plxapi_upscale_/, '');

  const res = await fetch(`${PLENXAPI_BASE}/task?taskId=${encodeURIComponent(cleanTaskId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      status: 'failed',
      httpStatus: res.status,
      message: data?.error || data?.message || `PlenxAPI check HTTP ${res.status}`,
    };
  }

  const inner = data?.data || data?.result || data;
  const rawStatus = String(inner?.status || data?.status || '').toLowerCase();

  if (
    rawStatus === 'completed' ||
    rawStatus === 'succeeded' ||
    rawStatus === 'success' ||
    rawStatus === 'done'
  ) {
    const media = inner?.media?.[0] || inner?.images?.[0] || inner;
    const imageUrl =
      media?.url || media?.imageUrl || media?.fifeUrl || inner?.url || inner?.imageUrl || null;
    const base64 =
      media?.encodedImage || media?.rawBytes || inner?.encodedImage || inner?.rawBytes || null;
    const mediaId =
      media?.mediaId ||
      media?.mediaGenerationId ||
      inner?.mediaId ||
      inner?.mediaGenerationId ||
      null;

    return {
      status: 'completed',
      imageUrl,
      base64,
      mediaId,
      projectId: inner?.projectId || data?.projectId || null,
    };
  }

  if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled') {
    return {
      status: 'failed',
      httpStatus: Number(inner?.code || data?.code || 500),
      message: inner?.error || inner?.message || data?.error || 'PlenxAPI task failed',
    };
  }

  return {
    status: 'processing',
    progress: inner?.progress ?? null,
  };
}

// ============================================================================
// 8. UPSTREAM PROVIDER 2 — NANOPICS V3
// ============================================================================

async function uploadReferenceImagesToUrls(env, referenceImages, userId) {
  if (!Array.isArray(referenceImages) || referenceImages.length === 0) return [];
  const urls = [];
  for (const img of referenceImages) {
    if (!img) continue;
    const raw = typeof img === 'string' ? img : img.url || img.dataUrl || img.base64;
    if (!raw) continue;
    if (/^https?:\/\//i.test(raw)) {
      urls.push(raw.trim());
    } else {
      const uploaded = await uploadBase64ToTempCdn(env, raw, userId, 'image/jpeg');
      urls.push(uploaded);
    }
  }
  return urls;
}

async function triggerFlowMediaCreate(env, account, params) {
  const auth = String(env?.NANOPICS_V3_AUTH || '').trim();
  if (!auth) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình NANOPICS_V3_AUTH.');
    err.status = 500;
    throw err;
  }

  const imageUrls = await uploadReferenceImagesToUrls(env, params.referenceImages, params.userId);

  const isNb2Nano = isNanoBanana2Request(params.nanoBananaVersion, params.imageModel);
  const nanoRatioMap = {
    '4:3': 'IMAGE_ASPECT_RATIO_LANDSCAPE_FOUR_THREE',
    '3:4': 'IMAGE_ASPECT_RATIO_PORTRAIT_THREE_FOUR',
    '1:1': 'IMAGE_ASPECT_RATIO_SQUARE',
    '16:9': 'IMAGE_ASPECT_RATIO_LANDSCAPE',
    '9:16': 'IMAGE_ASPECT_RATIO_PORTRAIT',
  };
  const nanoRatio = nanoRatioMap[params.aspectRatio] || params.aspectRatio || 'IMAGE_ASPECT_RATIO_LANDSCAPE';

  const payload = {
    accessToken: account?.access_token || '',
    promptText: params.prompt,
    ratio: nanoRatio,
    imageModel: isNb2Nano ? NANO_BANANA_2_PLENXAPI_MODEL : mapPlenxApiModel(params.imageModel),
    imageUrls,
  };

  const res = await fetch(`${NANOPICS_BASE}/images/create`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    const err = new Error(
      data?.error || data?.message || `Nanopics V3 create failed (${res.status})`
    );
    err.status = res.status;
    throw err;
  }

  const rawTaskId = data?.taskId || data?.data?.taskId || data?.id || '';
  if (!rawTaskId) {
    const err = new Error('Nanopics V3 không trả về taskId.');
    err.status = 502;
    throw err;
  }

  return {
    status: 'pending',
    provider: 'nanopics',
    taskId: `nano_v3_img_${rawTaskId}`,
    rawTaskId,
    projectId: data?.projectId || data?.data?.projectId || account?.project_id || null,
  };
}

async function triggerFlowMediaUpscale(env, account, params) {
  const auth = String(env?.NANOPICS_V3_AUTH || '').trim();
  if (!auth) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình NANOPICS_V3_AUTH.');
    err.status = 500;
    throw err;
  }

  const upperNanoTarget = String(params.targetResolution || '2K').toUpperCase();
  const targetResolution = upperNanoTarget.includes('8K')
    ? 'RESOLUTION_8K'
    : upperNanoTarget.includes('4K')
      ? 'RESOLUTION_4K'
      : 'RESOLUTION_2K';

  const payload = {
    accessToken: account?.access_token || '',
    mediaId: params.mediaId,
    projectId: params.projectId || account?.project_id || '',
    targetResolution,
  };

  const res = await fetch(`${NANOPICS_BASE}/images/upscale`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    const err = new Error(
      data?.error || data?.message || `Nanopics V3 upscale failed (${res.status})`
    );
    err.status = res.status;
    throw err;
  }

  const rawTaskId = data?.taskId || data?.data?.taskId || data?.id || '';
  if (!rawTaskId) {
    const err = new Error('Nanopics V3 upscale không trả về taskId.');
    err.status = 502;
    throw err;
  }

  return {
    status: 'pending',
    provider: 'nanopics',
    taskId: `nano_v3_img_${rawTaskId}`,
    rawTaskId,
    projectId: payload.projectId,
  };
}

async function nanopicsV3TaskCheck(env, taskId) {
  const auth = String(env?.NANOPICS_V3_AUTH || '').trim();
  if (!auth) {
    return { status: 'failed', message: 'MISSING_API_KEY: Chưa cấu hình NANOPICS_V3_AUTH.' };
  }

  const cleanTaskId = String(taskId || '')
    .replace(/^nano_v3_img_/, '')
    .replace(/^nano_v3_/, '');

  const res = await fetch(`${NANOPICS_BASE}/task?taskId=${encodeURIComponent(cleanTaskId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${auth}`,
    },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      status: 'failed',
      httpStatus: res.status,
      message: payload?.error || payload?.message || `Nanopics V3 check HTTP ${res.status}`,
    };
  }

  const dataNode = payload?.data || {};
  const resultNode = payload?.result || dataNode?.result || {};
  const mediaList = Array.isArray(resultNode?.media)
    ? resultNode.media
    : Array.isArray(dataNode?.media)
      ? dataNode.media
      : [];
  const firstMedia = mediaList[0] || resultNode?.media || {};

  const rawStatus = String(
    dataNode?.status || resultNode?.status || payload?.status || ''
  ).toLowerCase();

  if (
    rawStatus === 'completed' ||
    rawStatus === 'succeeded' ||
    rawStatus === 'success' ||
    rawStatus === 'done'
  ) {
    const imageUrl =
      firstMedia?.url ||
      firstMedia?.imageUrl ||
      firstMedia?.fifeUrl ||
      dataNode?.url ||
      dataNode?.imageUrl ||
      resultNode?.url ||
      payload?.url ||
      null;
    const base64 =
      firstMedia?.encodedImage ||
      firstMedia?.rawBytes ||
      dataNode?.encodedImage ||
      dataNode?.rawBytes ||
      null;
    const mediaId =
      firstMedia?.mediaId ||
      firstMedia?.mediaGenerationId ||
      dataNode?.mediaId ||
      resultNode?.mediaId ||
      null;
    const projectId =
      firstMedia?.projectId || dataNode?.projectId || resultNode?.projectId || null;

    return {
      status: 'completed',
      imageUrl,
      base64,
      mediaId,
      projectId,
    };
  }

  if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled') {
    return {
      status: 'failed',
      httpStatus: Number(dataNode?.code || payload?.code || 500),
      message:
        dataNode?.error ||
        dataNode?.message ||
        resultNode?.error ||
        payload?.error ||
        'Nanopics V3 task failed',
    };
  }

  return {
    status: 'processing',
    progress: dataNode?.progress ?? payload?.progress ?? null,
  };
}

// ============================================================================
// 9. UPSTREAM PROVIDER 3 — HHTECH (Sync Fast-Path)
// ============================================================================

function resolveHhTechModel(params) {
  const modelType = String(params.modelType || 'image').toLowerCase();
  if (modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image') {
    return 'gpt-image-2';
  }
  const res = String(params.resolution || '2K').toUpperCase();
  if (res.includes('8K')) return 'gemini-3-pro-image-8k';
  if (res.includes('4K')) return 'gemini-3-pro-image-4k';
  return 'gemini-3-pro-image-2k';
}

function resolveHhTechQuality(params) {
  const q = String(params.gptMode || params.quality || 'low').toLowerCase();
  if (q === 'medium' || q === 'high' || q === 'cao cấp') return 'medium';
  return 'low';
}

async function hhtechSyncGenerate(env, params) {
  const apiKey = String(env?.HHTECH_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình HHTECH_API_KEY.');
    err.status = 500;
    throw err;
  }

  const model = resolveHhTechModel(params);
  const size = HHTECH_SIZE_MAP[params.aspectRatio] || '2048x1152';
  const quality = resolveHhTechQuality(params);
  const refImages = Array.isArray(params.referenceImages)
    ? params.referenceImages.filter(Boolean)
    : [];

  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      let res;
      if (refImages.length > 0) {
        const formData = new FormData();
        for (let idx = 0; idx < refImages.length; idx++) {
          const blob = await resolveImageBlob(env, refImages[idx]);
          if (blob) {
            formData.append('image', blob, `ref_${idx}.png`);
          }
        }
        formData.append('model', model);
        formData.append('prompt', params.prompt);
        formData.append('size', size);
        formData.append('quality', quality);
        formData.append('response_format', 'b64_json');

        res = await fetch(`${HHTECH_BASE}/edits`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
          body: formData,
        });
      } else {
        res = await fetch(`${HHTECH_BASE}/generations`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            prompt: params.prompt,
            size,
            quality,
            response_format: 'b64_json',
          }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(
          data?.error?.message || data?.error || data?.message || `HHTech HTTP ${res.status}`
        );
        err.status = res.status;
        throw err;
      }

      const first = data?.data?.[0] || {};
      let imageUrl = first?.url || null;
      const b64 = first?.b64_json || null;

      if (b64) {
        imageUrl = await uploadBase64ToTempCdn(env, b64, params.userId, 'image/png');
      }

      if (!imageUrl) {
        throw new Error('HHTech không trả về ảnh hợp lệ.');
      }

      const taskId = `hht_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const resultPayload = {
        status: 'completed',
        provider: 'hhtech',
        taskId,
        imageUrl,
        model,
        size,
      };

      await saveOaiTask(env, taskId, resultPayload);
      return resultPayload;
    } catch (err) {
      lastError = err;
      if (err?.status === 400) break;
      if (attempt < 3) {
        await sleep(1500);
      }
    }
  }

  throw lastError || new Error('HHTech generation failed sau 3 lần thử.');
}

// ============================================================================
// 10. UPSTREAM PROVIDER 4 — OPENAI DIRECT (Sync Fast-Path & GPT Fallback)
// ============================================================================

function mapOpenAiSize(aspectRatio = '1:1') {
  if (aspectRatio === '16:9' || aspectRatio === '4:3') return '1536x1024';
  if (aspectRatio === '9:16' || aspectRatio === '3:4') return '1024x1536';
  return '1024x1024';
}

async function sendOpenAiRequest(env, apiKey, params, includeQuality) {
  const model = params.openaiModel || 'gpt-image-1';
  const size = mapOpenAiSize(params.aspectRatio);
  const quality =
    String(params.gptMode || params.quality || 'low').toLowerCase() === 'medium'
      ? 'medium'
      : 'low';
  const refImages = Array.isArray(params.referenceImages)
    ? params.referenceImages.filter(Boolean)
    : [];

  if (refImages.length > 0) {
    const formData = new FormData();
    for (let i = 0; i < refImages.length; i++) {
      const blob = await resolveImageBlob(env, refImages[i]);
      if (blob) formData.append('image[]', blob, `input_${i}.png`);
    }
    formData.append('model', model);
    formData.append('prompt', params.prompt);
    formData.append('size', size);
    if (includeQuality) {
      formData.append('quality', quality);
    }

    const res = await fetch(`${OPENAI_IMAGES_BASE}/edits`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  }

  const body = {
    model,
    prompt: params.prompt,
    size,
    ...(includeQuality ? { quality } : {}),
  };

  const res = await fetch(`${OPENAI_IMAGES_BASE}/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function openaiDirectGenerate(env, params) {
  const apiKey = String(env?.OPENAI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình OPENAI_API_KEY.');
    err.status = 500;
    throw err;
  }

  let response = await sendOpenAiRequest(env, apiKey, params, true);

  if (!response.ok) {
    const errMsg = String(response.data?.error?.message || response.data?.error || '');
    if (errMsg.includes('quality') || errMsg.includes('Unknown parameter')) {
      response = await sendOpenAiRequest(env, apiKey, params, false);
    }
  }

  if (!response.ok) {
    const err = new Error(
      response.data?.error?.message ||
        response.data?.error ||
        `OpenAI Images HTTP ${response.status}`
    );
    err.status = response.status;
    throw err;
  }

  const first = response.data?.data?.[0] || {};
  let imageUrl = first?.url || null;
  if (first?.b64_json) {
    imageUrl = await uploadBase64ToTempCdn(env, first.b64_json, params.userId, 'image/png');
  }

  if (!imageUrl) {
    throw new Error('OpenAI Direct không trả về ảnh hợp lệ.');
  }

  const taskId = `oai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const resultPayload = {
    status: 'completed',
    provider: 'openai',
    taskId,
    imageUrl,
  };

  await saveOaiTask(env, taskId, resultPayload);
  return resultPayload;
}

// ============================================================================
// 11. UPSTREAM PROVIDER 5 — TRẠM SÁNG TẠO (TST)
// ============================================================================

function mapTstResolution(resolution = '1K') {
  const upper = String(resolution || '1K').toUpperCase();
  if (upper.includes('8K')) return '8k';
  if (upper.includes('4K')) return '4k';
  if (upper.includes('2K')) return '2k';
  return '1k';
}

async function tstGenerateImage(env, params) {
  const apiKey = String(env?.TRAMSANGTAO_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình TRAMSANGTAO_API_KEY.');
    err.status = 500;
    throw err;
  }

  const modelType = String(params.modelType || 'image').toLowerCase();
  const isGpt = modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image';
  const model = isGpt ? 'image-gpt-2' : 'nano-banana-pro';
  const uploadedUrls = await uploadReferenceImagesToUrls(env, params.referenceImages, params.userId);

  const payload = {
    prompt: params.prompt,
    model,
    resolution: mapTstResolution(params.resolution),
    aspect_ratio: params.aspectRatio || '16:9',
    speed: 'fast',
    quality: String(params.gptMode || 'low').toLowerCase() === 'medium' ? 'medium' : 'low',
    server_id: 'vip1',
    ...(uploadedUrls.length > 0 ? { img_url: uploadedUrls.join(',') } : {}),
  };

  const res = await fetch(`${TST_BASE}/image/generate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    const err = new Error(data?.error || data?.message || `TST generate HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const jobId = data?.job_id || data?.data?.job_id || data?.id || '';
  if (!jobId) {
    const err = new Error('Trạm Sáng Tạo không trả về job_id.');
    err.status = 502;
    throw err;
  }

  return {
    status: 'pending',
    provider: 'tramsangtao',
    taskId: `tst_${jobId}`,
    rawTaskId: jobId,
  };
}

async function tstTaskCheck(env, taskId) {
  const apiKey = String(env?.TRAMSANGTAO_API_KEY || '').trim();
  if (!apiKey) {
    return { status: 'failed', message: 'MISSING_API_KEY: Chưa cấu hình TRAMSANGTAO_API_KEY.' };
  }

  const jobId = String(taskId || '').replace(/^tst_/, '');
  const res = await fetch(`${TST_BASE}/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      status: 'failed',
      httpStatus: res.status,
      message: data?.error || data?.message || `TST check HTTP ${res.status}`,
    };
  }

  const inner = data?.data || data;
  const rawStatus = String(inner?.status || '').toLowerCase();

  if (
    rawStatus === 'completed' ||
    rawStatus === 'succeeded' ||
    rawStatus === 'success' ||
    rawStatus === 'done'
  ) {
    const imageUrl =
      inner?.image_url ||
      inner?.result_url ||
      inner?.url ||
      (Array.isArray(inner?.images) ? inner.images[0] : null) ||
      null;

    return {
      status: 'completed',
      imageUrl,
    };
  }

  if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled') {
    return {
      status: 'failed',
      httpStatus: Number(inner?.code || 500),
      message: inner?.error || inner?.message || 'TST job failed',
    };
  }

  return {
    status: 'processing',
    progress: inner?.progress ?? null,
  };
}

// ============================================================================
// 12. UPSTREAM PROVIDER 6 — PLENXAI DEVELOPER API
// ============================================================================

function getPlenxAiKeyPool(env) {
  const rawVal = env?.PLENXAI_API_KEY;
  if (Array.isArray(rawVal)) {
    return rawVal.map((k) => String(k || '').trim()).filter(Boolean);
  }
  const raw = String(rawVal || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

function extractUpstreamErrorMessage(data, rawText, fallback) {
  if (data && typeof data === 'object') {
    const candidates = [
      typeof data.error === 'string'
        ? data.error
        : data.error?.message || data.error?.detail || data.error?.msg,
      typeof data.message === 'string' ? data.message : null,
      typeof data.detail === 'string'
        ? data.detail
        : Array.isArray(data.detail)
          ? data.detail.map((d) => d?.msg || d?.message || JSON.stringify(d)).join('; ')
          : null,
      typeof data.msg === 'string' ? data.msg : null,
      Array.isArray(data.errors)
        ? data.errors
            .map((e) => (typeof e === 'string' ? e : e?.message || JSON.stringify(e)))
            .join('; ')
        : null,
    ].filter((v) => typeof v === 'string' && v.trim().length > 0);
    if (candidates.length > 0) {
      return candidates[0].trim();
    }
  }
  const cleanText = String(rawText || '').trim();
  if (cleanText && !cleanText.startsWith('<!DOCTYPE') && !cleanText.startsWith('<html')) {
    return `${fallback}: ${cleanText.slice(0, 300)}`;
  }
  return fallback;
}

async function plenxAiGenerateImage(env, params) {
  const keys = getPlenxAiKeyPool(env);
  if (keys.length === 0) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình PLENXAI_API_KEY.');
    err.status = 500;
    throw err;
  }

  const modelType = String(params.modelType || 'image').toLowerCase();
  const isGpt = modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image';
  const isNb2Plenx = isNanoBanana2Request(params.nanoBananaVersion, params.imageModel);
  const model = isGpt
    ? 'gpt-image-2'
    : isNb2Plenx
      ? PLENXAI_NB2_IMAGE_MODEL
      : PLENXAI_NB3_IMAGE_MODEL;
  const referencesUrls = await uploadReferenceImagesToUrls(
    env,
    params.referenceImages,
    params.userId
  );

  // GPT: low/medium; Nano Banana 2: 1k/2k/4k; Nano Banana 3: 1k/2k/4k/8k
  const rawRes = String(params.resolution || '1K').toLowerCase();
  let normalizedResolution;
  if (isGpt) {
    normalizedResolution = String(params.gptMode || 'low').toLowerCase() === 'medium' ? 'medium' : 'low';
  } else if (rawRes.includes('8k')) {
    normalizedResolution = isNb2Plenx ? '4k' : '8k';
  } else if (rawRes.includes('4k')) {
    normalizedResolution = '4k';
  } else if (rawRes.includes('2k')) {
    normalizedResolution = '2k';
  } else {
    normalizedResolution = '1k';
  }

  const payload = {
    prompt: params.prompt,
    model,
    resolution: normalizedResolution,
    aspect_ratio: params.aspectRatio || '16:9',
    ...(referencesUrls.length > 0 ? { references_urls: referencesUrls } : {}),
    server: params.server || 'vip1',
  };

  let lastError = null;
  for (let i = 0; i < keys.length; i++) {
    const apiKey = keys[i];
    const res = await fetch(`${PLENXAI_BASE}/generate/image`, {
      method: 'POST',
      headers: {
        'X-API-Key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const rawText = await res.text().catch(() => '');
    let data = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = {};
    }

    if (res.ok && data?.success !== false) {
      const taskId = data?.task_id || data?.data?.task_id || data?.id || '';
      if (!taskId) {
        const err = new Error('PlenxAI không trả về task_id.');
        err.status = 502;
        throw err;
      }
      return {
        status: 'pending',
        provider: 'plenxai',
        taskId: `plx_${taskId}`,
        rawTaskId: taskId,
      };
    }

    lastError = new Error(
      extractUpstreamErrorMessage(data, rawText, `PlenxAI generate HTTP ${res.status}`)
    );
    lastError.status = res.status;

    if (res.status === 401 || res.status === 404 || res.status === 429) {
      continue;
    }
    break;
  }

  throw lastError || new Error('PlenxAI generate failed.');
}

async function plenxAiTaskCheck(env, taskId) {
  const keys = getPlenxAiKeyPool(env);
  if (keys.length === 0) {
    return { status: 'failed', message: 'MISSING_API_KEY: Chưa cấu hình PLENXAI_API_KEY.' };
  }

  const cleanTaskId = String(taskId || '').replace(/^plx_/, '');
  let lastStatus = 500;
  let lastMessage = 'PlenxAI check failed';

  for (let i = 0; i < keys.length; i++) {
    const apiKey = keys[i];
    const res = await fetch(`${PLENXAI_BASE}/status/${encodeURIComponent(cleanTaskId)}`, {
      method: 'GET',
      headers: {
        'X-API-Key': apiKey,
        Accept: 'application/json',
      },
    });

    const rawText = await res.text().catch(() => '');
    let data = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = {};
    }

    if (res.status === 401 || res.status === 404) {
      lastStatus = res.status;
      lastMessage = extractUpstreamErrorMessage(data, rawText, `PlenxAI HTTP ${res.status}`);
      continue;
    }

    if (!res.ok) {
      return {
        status: 'failed',
        httpStatus: res.status,
        message: extractUpstreamErrorMessage(data, rawText, `PlenxAI check HTTP ${res.status}`),
      };
    }

    const inner = data?.data || data;
    const rawStatus = String(inner?.status || '').toLowerCase();

    if (
      rawStatus === 'completed' ||
      rawStatus === 'succeeded' ||
      rawStatus === 'success' ||
      rawStatus === 'done'
    ) {
      const imageUrl =
        inner?.image_url ||
        inner?.result_url ||
        inner?.url ||
        (Array.isArray(inner?.images) ? inner.images[0] : null) ||
        null;

      return {
        status: 'completed',
        imageUrl,
      };
    }

    if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled') {
      return {
        status: 'failed',
        httpStatus: Number(inner?.code || 500),
        message: inner?.error || inner?.message || 'PlenxAI task failed',
      };
    }

    return {
      status: 'processing',
      progress: inner?.progress ?? null,
    };
  }

  return {
    status: 'failed',
    httpStatus: lastStatus,
    message: lastMessage,
  };
}

// ============================================================================
// 13. ROUTE HANDLERS
// ============================================================================

function isCheckRetryableMessage(status, message) {
  const code = Number(status || 0);
  const upper = String(message || '').toUpperCase();
  if (
    upper.includes('SAFETY') ||
    upper.includes('INVALID_ARGUMENT') ||
    upper.includes('POLICY_VIOLATION') ||
    code === 400
  ) {
    return false;
  }
  if ([401, 403, 429, 502, 503].includes(code)) return true;

  const keywords = [
    '401',
    'TOKEN HẾT HẠN',
    'TOKEN EXPIRED',
    '429',
    'RATE LIMIT',
    'RESOURCE_EXHAUSTED',
    'TOO_MUCH_TRAFFIC',
    'QUOTA',
    'UNAUTHORIZED',
  ];
  return keywords.some((kw) => upper.includes(kw));
}

async function parseRequestBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// ─── Handler: POST /flow-create ──────────────────────────────────────────────

async function handleFlowCreate(request, env, user, body) {
  const prompt = String(body.prompt || body.promptText || '').trim();
  if (!prompt) {
    return errorResponse(request, env, 'Thiếu nội dung prompt để tạo ảnh.', 400);
  }

  const idempotencyKey =
    body.idempotencyKey || request.headers.get('X-Idempotency-Key') || null;
  if (idempotencyKey) {
    const cached = await checkIdempotency(env, user.id, idempotencyKey);
    if (cached) {
      return jsonResponse(request, env, { ...cached, idempotentReplay: true });
    }
  }

  const cost = calculateFlowCost({ ...body, numberOfImages: 1 });
  let usageLogId = body.usageLogId || null;

  if (body.skipDeduction === true) {
    let validAuth = await verifyAuthUsage(env, usageLogId, user.id, cost);
    if (!validAuth && body.jobId) {
      validAuth = await isPaidJobOwnedBy(env, body.jobId, user.id, cost);
    }
    if (!validAuth) {
      return errorResponse(
        request,
        env,
        'Không thể xác minh giao dịch trừ xu (skipDeduction bị từ chối).',
        403,
        { code: 'INVALID_USAGE_AUTH' }
      );
    }
  } else {
    const deduction = await deductUserCredit(
      user.id,
      env,
      cost,
      `Tạo ảnh AI (${body.modelType || 'image'} - ${body.resolution || '1K'})`,
      body.toolId || 'render'
    );
    if (!deduction.success) {
      return errorResponse(
        request,
        env,
        deduction.error === 'INSUFFICIENT_CREDITS'
          ? 'Số dư Credits không đủ để tạo ảnh.'
          : deduction.error || 'Lỗi trừ Credits.',
        deduction.error === 'INSUFFICIENT_CREDITS' ? 402 : 400,
        { code: deduction.error, credits: deduction.credits }
      );
    }
    usageLogId = deduction.usageLogId;
    if (usageLogId) {
      await saveAuthUsage(env, usageLogId, user.id);
    }
  }

  const modelType = String(body.modelType || 'image').toLowerCase();
  const resolution = String(body.resolution || '1K').toUpperCase();
  const nanoBananaVersion =
    modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image'
      ? null
      : isNanoBanana2Request(body.nanoBananaVersion, body.imageModel)
        ? 'nb2'
        : 'nb3';
  const selectedProvider =
    body.forceProvider || (await selectProvider(modelType, env, resolution, nanoBananaVersion));
  let activeProvider = selectedProvider;
  let fallbackReason = null;

  const commonParams = {
    userId: user.id,
    prompt,
    modelType,
    resolution,
    gptMode: body.gptMode || body.quality || 'low',
    aspectRatio: body.aspectRatio || '16:9',
    imageModel: nanoBananaVersion === 'nb2' ? NANO_BANANA_2_PLENXAPI_MODEL : body.imageModel || 'GEM_PIX_2',
    nanoBananaVersion,
    thinkingLevel: nanoBananaVersion === 'nb2' ? null : body.thinkingLevel || null,
    seed: body.seed,
    referenceImages: Array.isArray(body.referenceImages) ? body.referenceImages : [],
    projectId: body.projectId || null,
    server: body.server || 'vip1',
  };

  let providerResult;
  try {
    if (selectedProvider === 'plenxapi') {
      const accounts = await getAllAccounts(env, false, 'image');
      if (accounts.length === 0 && !body.forceProvider && getPlenxAiKeyPool(env).length > 0) {
        activeProvider = 'plenxai';
        fallbackReason = 'NO_VIDEO_ACCOUNTS';
        if (body.jobId) {
          await appendJobWarning(
            env,
            body.jobId,
            '[Fallback] Không có tài khoản video_accounts khả dụng cho PlenxAPI, tự động chuyển sang PlenxAI.'
          );
        }
        providerResult = await plenxAiGenerateImage(env, commonParams);
      } else {
        providerResult = await executeWithFailover(
          env,
          accounts,
          'plenxApiFlowGenerate',
          (acc) => plenxApiFlowGenerate(env, acc, commonParams),
          {
            jobId: body.jobId || null,
            failedAccountIds: body.failedAccountIds || [],
            isPlenxApi: true,
          }
        );
      }
    } else if (selectedProvider === 'nanopics') {
      const accounts = await getAllAccounts(env, false, 'image');
      if (accounts.length === 0 && !body.forceProvider && getPlenxAiKeyPool(env).length > 0) {
        activeProvider = 'plenxai';
        fallbackReason = 'NO_VIDEO_ACCOUNTS';
        if (body.jobId) {
          await appendJobWarning(
            env,
            body.jobId,
            '[Fallback] Không có tài khoản video_accounts khả dụng cho Nanopics, tự động chuyển sang PlenxAI.'
          );
        }
        providerResult = await plenxAiGenerateImage(env, commonParams);
      } else {
        providerResult = await executeWithFailover(
          env,
          accounts,
          'triggerFlowMediaCreate',
          (acc) => triggerFlowMediaCreate(env, acc, commonParams),
          {
            jobId: body.jobId || null,
            failedAccountIds: body.failedAccountIds || [],
            isPlenxApi: false,
          }
        );
      }
    } else if (selectedProvider === 'hhtech') {
      providerResult = await hhtechSyncGenerate(env, commonParams);
    } else if (selectedProvider === 'openai') {
      providerResult = await openaiDirectGenerate(env, commonParams);
    } else if (selectedProvider === 'tramsangtao') {
      providerResult = await tstGenerateImage(env, commonParams);
    } else if (selectedProvider === 'plenxai') {
      try {
        providerResult = await plenxAiGenerateImage(env, commonParams);
      } catch (plxErr) {
        const isGpt = modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image';
        if (isGpt && env?.OPENAI_API_KEY && isRetryableUpstreamError(plxErr, false)) {
          activeProvider = 'openai';
          fallbackReason = 'PLENXAI_FALLBACK';
          if (body.jobId) {
            await appendJobWarning(
              env,
              body.jobId,
              `[Fallback] PlenxAI lỗi (${plxErr.message}), chuyển sang OpenAI Direct.`
            );
          }
          providerResult = await openaiDirectGenerate(env, commonParams);
        } else {
          throw plxErr;
        }
      }
    } else {
      throw new Error(`Provider không được hỗ trợ: ${selectedProvider}`);
    }
  } catch (err) {
    let refundedNow = false;
    if (body.skipDeduction !== true && cost > 0) {
      const refRes = await deductUserCredit(
        user.id,
        env,
        -cost,
        `Hoàn xu tạo ảnh lỗi (${activeProvider})`,
        body.toolId || 'render',
        usageLogId
      );
      refundedNow = Boolean(refRes.success);
    }

    const upstreamStatus = Number(err?.status || 502);
    const httpStatus = upstreamStatus === 401 || upstreamStatus === 403 ? 502 : upstreamStatus;
    const retryable = isRetryableUpstreamError(err, activeProvider === 'plenxapi');
    return errorResponse(request, env, err?.message || 'Lỗi kết nối provider tạo ảnh.', httpStatus, {
      provider: activeProvider,
      ...(activeProvider !== selectedProvider
        ? { requestedProvider: selectedProvider, fallbackReason }
        : {}),
      upstreamStatus,
      isRetryable: retryable,
      code: retryable ? 'retry_needed' : 'GENERATION_FAILED',
      refunded: refundedNow,
      usageLogId,
    });
  }

  const finalProvider = providerResult.provider || activeProvider;

  if (providerResult?.taskId) {
    await saveFlowTask(env, providerResult.taskId, {
      userId: user.id,
      cost,
      usageLogId,
      jobId: body.jobId || null,
      provider: finalProvider,
      nanoBananaVersion,
      resolution,
      accountId: providerResult.accountId || null,
      projectId: providerResult.projectId || null,
      responseProjectId: providerResult.responseProjectId || providerResult.projectId || null,
      refunded: false,
    });
  }

  if (body.jobId && providerResult?.accountId) {
    await updateGenerationJob(env, body.jobId, {
      account_id: providerResult.accountId,
    });
  }

  const responsePayload = {
    success: true,
    status: providerResult.status || 'pending',
    provider: finalProvider,
    ...(finalProvider !== selectedProvider
      ? { requestedProvider: selectedProvider, fallbackReason }
      : {}),
    taskId: providerResult.taskId,
    imageUrl: providerResult.imageUrl || null,
    base64: providerResult.base64 || null,
    mediaId: providerResult.mediaId || null,
    accountId: providerResult.accountId || null,
    projectId: providerResult.responseProjectId || providerResult.projectId || null,
    responseProjectId: providerResult.responseProjectId || null,
    usageLogId,
    cost,
    nanoBananaVersion,
    resolution,
  };

  if (idempotencyKey) {
    await saveIdempotency(env, user.id, idempotencyKey, responsePayload);
  }

  return jsonResponse(request, env, responsePayload);
}

// ─── Handler: POST /flow-check ───────────────────────────────────────────────

async function handleFlowCheck(request, env, user, body) {
  const taskId = String(body.taskId || '').trim();
  if (!taskId) {
    return errorResponse(request, env, 'Thiếu taskId để kiểm tra trạng thái.', 400);
  }

  const taskData = await getFlowTask(env, taskId);
  if (taskData?.userId && taskData.userId !== user.id) {
    return errorResponse(request, env, 'Không có quyền kiểm tra tác vụ này.', 403);
  }

  let checkResult;
  if (taskId.startsWith('oai_') || taskId.startsWith('hht_')) {
    const cachedSync = await getOaiTask(env, taskId);
    if (cachedSync) {
      checkResult = {
        status: 'completed',
        imageUrl: cachedSync.imageUrl,
        provider: cachedSync.provider,
      };
    } else {
      checkResult = { status: 'failed', httpStatus: 404, message: 'Không tìm thấy kết quả cache.' };
    }
  } else if (taskId.startsWith('plxapi_img_') || taskId.startsWith('plxapi_upscale_')) {
    checkResult = await plenxApiTaskCheck(env, taskId);
  } else if (taskId.startsWith('nano_v3_')) {
    checkResult = await nanopicsV3TaskCheck(env, taskId);
  } else if (taskId.startsWith('tst_')) {
    checkResult = await tstTaskCheck(env, taskId);
  } else if (taskId.startsWith('plx_')) {
    checkResult = await plenxAiTaskCheck(env, taskId);
  } else {
    return errorResponse(request, env, `Prefix taskId không hợp lệ: ${taskId}`, 400);
  }

  const jobId = body.jobId || taskData?.jobId || null;
  const accountId = body.accountId || taskData?.accountId || null;
  const projectId =
    checkResult.projectId ||
    taskData?.responseProjectId ||
    taskData?.projectId ||
    body.projectId ||
    null;

  if (checkResult.status === 'completed') {
    return jsonResponse(request, env, {
      success: true,
      status: 'completed',
      taskId,
      provider: taskData?.provider || checkResult.provider || null,
      imageUrl: checkResult.imageUrl || null,
      base64: checkResult.base64 || null,
      mediaId: checkResult.mediaId || null,
      accountId,
      projectId,
    });
  }

  if (checkResult.status === 'processing' || checkResult.status === 'pending') {
    return jsonResponse(request, env, {
      success: true,
      status: 'processing',
      taskId,
      progress: checkResult.progress ?? null,
    });
  }

  const errMessage = checkResult.message || 'Tác vụ tạo ảnh thất bại.';
  const retryable = isCheckRetryableMessage(checkResult.httpStatus, errMessage);

  if (retryable) {
    if (jobId) {
      await appendJobWarning(
        env,
        jobId,
        `[Retry Warning] Check Acc ${accountId || 'unknown'}: ${errMessage}`
      );
    }
    return jsonResponse(request, env, {
      success: false,
      status: 'failed',
      code: 'retry_needed',
      isRetryable: true,
      failedAccountId: accountId,
      message: errMessage,
    });
  }

  let refunded = false;
  if (taskData && !taskData.refunded && Number(taskData.cost || 0) > 0 && taskData.userId) {
    const refundRes = await deductUserCredit(
      taskData.userId,
      env,
      -Number(taskData.cost),
      `Tự động hoàn xu tác vụ thất bại (${taskId})`,
      'refund',
      taskData.usageLogId
    );
    if (refundRes.success) {
      refunded = true;
      await markFlowTaskRefunded(env, taskId, taskData);
    }
  }

  if (jobId) {
    await appendJobWarning(env, jobId, `[Failed] ${errMessage}`);
  }

  return jsonResponse(request, env, {
    success: false,
    status: 'failed',
    code: 'TASK_FAILED',
    isRetryable: false,
    refunded,
    message: errMessage,
  });
}

// ─── Handler: POST /flow-upscale ─────────────────────────────────────────────

async function handleFlowUpscale(request, env, user, body) {
  const mediaId = String(body.mediaId || '').trim();
  if (!mediaId) {
    return errorResponse(request, env, 'Thiếu mediaId để upscale ảnh.', 400);
  }

  const targetResolution = String(body.targetResolution || '2K').toUpperCase();
  const provider = String(body.provider || 'plenxapi').toLowerCase();
  const jobId = body.jobId || null;
  let usageLogId = body.usageLogId || null;
  const upscaleCost = Number(
    body.cost ||
      calculateFlowCost({
        modelType: 'image',
        nanoBananaVersion: body.nanoBananaVersion,
        imageModelName: body.imageModelName,
        resolution: targetResolution,
        numberOfImages: 1,
      })
  );

  if (body.skipDeduction === true) {
    let authorized = await verifyAuthUsage(env, usageLogId, user.id, upscaleCost);
    if (!authorized && jobId) {
      const ownsPaidJob = await isPaidJobOwnedBy(env, jobId, user.id, upscaleCost);
      if (ownsPaidJob) {
        const freeLimit = await checkAndIncrementFreeUpscale(env, jobId, 2);
        if (!freeLimit.allowed) {
          return errorResponse(
            request,
            env,
            'Đã vượt quá giới hạn số lần upscale miễn phí cho job này.',
            429,
            { code: 'FREE_UPSCALE_LIMIT_EXCEEDED' }
          );
        }
        authorized = true;
      }
    }
    if (!authorized) {
      return errorResponse(
        request,
        env,
        'Không xác minh được quyền upscale miễn phí cho tác vụ này.',
        403,
        { code: 'INVALID_UPSCALE_AUTH' }
      );
    }
  } else {
    const deduction = await deductUserCredit(
      user.id,
      env,
      upscaleCost,
      `Upscale ảnh ${targetResolution}`,
      'upscale'
    );
    if (!deduction.success) {
      return errorResponse(request, env, deduction.error || 'Không đủ Credits để upscale.', 402);
    }
    usageLogId = deduction.usageLogId;
    if (usageLogId) {
      await saveAuthUsage(env, usageLogId, user.id);
    }
  }

  let account = null;
  if (body.accountId) {
    account = await getAccountById(env, body.accountId);
  }
  if (!account) {
    const pool = await getAllAccounts(env, true, 'image');
    account = pool[0] || null;
  }
  if (!account) {
    return errorResponse(request, env, 'Không tìm thấy tài khoản Flow để thực hiện upscale.', 503);
  }

  try {
    let result;
    if (provider === 'nanopics') {
      result = await triggerFlowMediaUpscale(env, account, {
        mediaId,
        projectId: body.projectId || account.project_id,
        targetResolution,
      });
    } else {
      result = await plenxApiFlowUpscale(env, account, {
        mediaId,
        projectId: body.projectId || account.project_id,
        targetResolution,
      });
    }

    if (result?.taskId) {
      await saveFlowTask(env, result.taskId, {
        userId: user.id,
        cost: body.skipDeduction === true ? 0 : upscaleCost,
        usageLogId,
        jobId,
        provider: result.provider || provider,
        accountId: account.id,
        projectId: result.projectId || body.projectId || account.project_id || null,
        responseProjectId: result.projectId || null,
        refunded: false,
      });
    }

    return jsonResponse(request, env, {
      success: true,
      status: result.status || 'pending',
      provider: result.provider || provider,
      taskId: result.taskId,
      imageUrl: result.imageUrl || null,
      base64: result.base64 || null,
      accountId: account.id,
      projectId: result.projectId || body.projectId || account.project_id || null,
    });
  } catch (err) {
    if (jobId) {
      await appendJobWarning(env, jobId, `[Upscale Warning] ${err?.message || 'Upscale lỗi'}`);
    }
    const upstreamStatus = Number(err?.status || 502);
    const httpStatus = upstreamStatus === 401 || upstreamStatus === 403 ? 502 : upstreamStatus;
    return errorResponse(
      request,
      env,
      err?.message || 'Upscale ảnh thất bại.',
      httpStatus,
      { upstreamStatus }
    );
  }
}

// ─── Handler: POST /api (deduct_credits | refund_credits | persist_asset) ────

async function handleApiAction(request, env, user, body) {
  const action = String(body?.action || '').trim();

  if (action === 'flow_media_create') {
    return handleFlowCreate(request, env, user, body);
  }
  if (action === 'flow_check') {
    return handleFlowCheck(request, env, user, body);
  }
  if (action === 'flow_upscale') {
    return handleFlowUpscale(request, env, user, body);
  }

  if (action === 'deduct_credits') {
    const cost =
      body.cost !== undefined && Number(body.cost) > 0
        ? Math.min(500, Math.round(Number(body.cost)))
        : calculateFlowCost(body);

    const res = await deductUserCredit(
      user.id,
      env,
      cost,
      body.reason || `Tạo ảnh AI (${body.toolId || 'render'})`,
      body.toolId || 'render'
    );

    if (!res.success) {
      return errorResponse(
        request,
        env,
        res.error === 'INSUFFICIENT_CREDITS'
          ? 'Số dư Credits không đủ.'
          : res.error || 'Trừ Credits thất bại.',
        res.error === 'INSUFFICIENT_CREDITS' ? 402 : 400,
        { code: res.error, credits: res.credits }
      );
    }

    if (res.usageLogId) {
      await saveAuthUsage(env, res.usageLogId, user.id);
    }

    return jsonResponse(request, env, {
      success: true,
      usageLogId: res.usageLogId,
      credits: res.credits,
      deducted: cost,
    });
  }

  if (action === 'refund_credits') {
    const amount = Math.round(Number(body.amount || body.cost || 0));
    if (amount <= 0 || amount > 500) {
      return errorResponse(request, env, 'Số lượng Credits hoàn không hợp lệ.', 400);
    }

    const res = await deductUserCredit(
      user.id,
      env,
      -amount,
      body.reason || 'Hoàn xu tác vụ tạo ảnh thất bại',
      'refund',
      body.usageLogId || null
    );

    if (!res.success) {
      return errorResponse(request, env, res.error || 'Hoàn Credits thất bại.', 400);
    }

    return jsonResponse(request, env, {
      success: true,
      usageLogId: res.usageLogId,
      credits: res.credits,
      refunded: amount,
      alreadyRefunded: res.alreadyRefunded,
    });
  }

  if (action === 'persist_asset') {
    const sourceUrl = String(body.url || body.imageUrl || '').trim();
    const folder =
      String(body.folder || 'renders')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 40) || 'renders';

    try {
      const fetched = await safeFetchExternalImage(sourceUrl, env);
      if (!fetched.response) {
        return errorResponse(request, env, fetched.error || 'URL ảnh không hợp lệ.', fetched.status);
      }
      const upstreamRes = fetched.response;
      if (!upstreamRes.ok) {
        return errorResponse(
          request,
          env,
          `Không thể tải ảnh từ nguồn (${upstreamRes.status}).`,
          502
        );
      }

      const contentType = upstreamRes.headers.get('content-type') || 'image/png';
      if (
        !contentType.toLowerCase().startsWith('image/') &&
        !contentType.toLowerCase().includes('octet-stream')
      ) {
        return errorResponse(request, env, 'Tệp tải về không phải định dạng ảnh hợp lệ.', 400);
      }

      const arrayBuf = await upstreamRes.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_PROXY_BYTES) {
        return errorResponse(
          request,
          env,
          'Kích thước ảnh vượt giới hạn cho phép (tối đa 30MB).',
          413
        );
      }

      const bytes = new Uint8Array(arrayBuf);
      const ext = mimeTypeToExtension(contentType);
      const rand = Math.random().toString(36).slice(2, 10);
      const objectPath = `${user.id}/${folder}/${Date.now()}_${rand}.${ext}`;

      const publicUrl = await uploadBytesToSupabaseStorage(
        env,
        'assets',
        objectPath,
        bytes,
        contentType.startsWith('image/') ? contentType : 'image/png',
        3
      );

      if (body.jobId) {
        await updateGenerationJob(env, body.jobId, {
          result_url: publicUrl,
          result_image: publicUrl,
          status: 'completed',
        });
      }

      return jsonResponse(request, env, {
        success: true,
        url: publicUrl,
        path: objectPath,
      });
    } catch (err) {
      return errorResponse(
        request,
        env,
        err?.message || 'Lỗi lưu ảnh lâu dài lên Supabase Storage.',
        502
      );
    }
  }

  return errorResponse(request, env, `Action không được hỗ trợ: ${action}`, 400);
}

// ─── Handler: GET /proxy-download?url=... ────────────────────────────────────

async function handleProxyDownload(request, env, urlObj) {
  const targetRaw = urlObj.searchParams.get('url') || '';

  try {
    const fetched = await safeFetchExternalImage(targetRaw, env);
    if (!fetched.response) {
      return errorResponse(request, env, fetched.error || 'URL proxy không hợp lệ.', fetched.status);
    }
    const upstreamRes = fetched.response;
    if (!upstreamRes.ok) {
      return errorResponse(request, env, `Upstream image error (${upstreamRes.status}).`, 502);
    }

    const contentType = upstreamRes.headers.get('content-type') || 'image/png';
    if (
      !contentType.toLowerCase().startsWith('image/') &&
      !contentType.toLowerCase().includes('octet-stream')
    ) {
      return errorResponse(request, env, 'Nội dung proxy không phải định dạng ảnh.', 400);
    }

    const buf = await upstreamRes.arrayBuffer();
    if (buf.byteLength > MAX_PROXY_BYTES) {
      return errorResponse(request, env, 'Ảnh vượt quá kích thước tối đa 30MB.', 413);
    }

    const ext = mimeTypeToExtension(contentType);
    return new Response(buf, {
      status: 200,
      headers: buildCorsHeaders(request, env, {
        'Content-Type': contentType.startsWith('image/') ? contentType : 'image/png',
        'Cache-Control': 'public, max-age=3600',
        'Content-Disposition': `inline; filename="archipics_${Date.now()}.${ext}"`,
        'X-Content-Type-Options': 'nosniff',
      }),
    });
  } catch (err) {
    return errorResponse(
      request,
      env,
      `Lỗi proxy tải ảnh: ${err?.message || 'Network failure'}`,
      502
    );
  }
}

// ============================================================================
// 13B. SEPAY WEBHOOK HANDLER (Tự động đối soát & cộng Credits)
// ============================================================================

const SEPAY_PLAN_CATALOG = {
  starter: { price: 299000, credits: 3000, planLabel: 'Starter', durationDays: 30 },
  pro: { price: 599000, credits: 7000, planLabel: 'Pro', durationDays: 90 },
  ultra: { price: 1999000, credits: 25000, planLabel: 'Ultra', durationDays: 180 },
};

async function handleSePayWebhook(request, env) {
  const expectedSecret = String(env?.SEPAY_API_KEY || '').trim();
  if (!expectedSecret) {
    return errorResponse(
      request,
      env,
      'SEPAY_API_KEY chưa được cấu hình trên Cloudflare Worker Secrets.',
      503
    );
  }

  const authHeader = String(request.headers.get('Authorization') || '').trim();
  const providedSecret = authHeader ? authHeader.replace(/^(?:Bearer|Apikey)\s+/i, '').trim() : '';

  if (!providedSecret || providedSecret !== expectedSecret) {
    return errorResponse(request, env, 'Unauthorized SePay webhook API key', 401);
  }

  const body = await parseRequestBody(request);
  if (!body || typeof body !== 'object') {
    return errorResponse(request, env, 'Payload JSON không hợp lệ.', 400);
  }

  const expectedAcc = String(env?.SEPAY_ACCOUNT_NUMBER || '').replace(/\D/g, '');
  if (expectedAcc && body.accountNumber !== undefined && body.accountNumber !== null) {
    const incomingAcc = String(body.accountNumber).replace(/\D/g, '');
    if (incomingAcc && incomingAcc !== expectedAcc) {
      return jsonResponse(request, env, {
        success: true,
        ignored: true,
        reason: 'account_mismatch',
      });
    }
  }

  if (
    body.transferType !== undefined &&
    body.transferType !== null &&
    String(body.transferType).trim() !== '' &&
    String(body.transferType).trim().toLowerCase() !== 'in'
  ) {
    return jsonResponse(request, env, {
      success: true,
      ignored: true,
      reason: 'not_incoming_transfer',
    });
  }

  const rawText = [
    body.content,
    body.description,
    body.text,
    body.body,
    body.message,
  ]
    .filter((v) => typeof v === 'string' && v.trim())
    .join(' ');

  let transferCode = null;
  const directCode =
    typeof body.code === 'string'
      ? body.code
      : typeof body.transferCode === 'string'
        ? body.transferCode
        : '';
  if (directCode.trim()) {
    const directMatch = directCode.trim().match(/ARCHIPICS[- ]?([A-Z0-9]{6,24})/i);
    transferCode = directMatch
      ? `ARCHIPICS${directMatch[1].toUpperCase()}`
      : directCode.trim().toUpperCase();
  }
  if (!transferCode && rawText) {
    const exactMatch = rawText.match(/(ARCHIPICS[A-Z0-9]{6,24})/i);
    if (exactMatch) {
      transferCode = exactMatch[1].toUpperCase();
    } else {
      const spacedMatch = rawText.match(/ARCHIPICS[- ]?([A-Z0-9]{6,24})/i);
      if (spacedMatch) {
        transferCode = `ARCHIPICS${spacedMatch[1].toUpperCase()}`;
      }
    }
  }

  if (!transferCode) {
    return jsonResponse(request, env, {
      success: true,
      ignored: true,
      reason: 'no_transfer_code_found',
    });
  }

  const transferAmount = Math.round(Number(body.transferAmount ?? body.amount ?? 0));
  const { url: sbUrl, serviceKey } = getSupabaseEnv(env);
  if (!sbUrl || !serviceKey) {
    return errorResponse(
      request,
      env,
      'Supabase service role chưa được cấu hình trên Worker.',
      500
    );
  }

  const headers = serviceHeaders(env);
  const orderRes = await fetch(
    `${sbUrl}/rest/v1/payments?transfer_code=eq.${encodeURIComponent(
      transferCode
    )}&select=*&limit=1`,
    { headers }
  );
  if (!orderRes.ok) {
    return errorResponse(
      request,
      env,
      `Lỗi truy vấn đơn hàng (${orderRes.status}).`,
      502
    );
  }

  const orders = await orderRes.json();
  const order = Array.isArray(orders) ? orders[0] : null;
  if (!order) {
    return jsonResponse(request, env, {
      success: true,
      matched: false,
      reason: 'order_not_found',
      transferCode,
    });
  }

  if (order.status === 'completed') {
    return jsonResponse(request, env, {
      success: true,
      matched: true,
      alreadyCompleted: true,
      orderId: order.id,
      transferCode,
      creditsAdded: 0,
    });
  }

  if (order.status !== 'pending') {
    return jsonResponse(request, env, {
      success: true,
      matched: false,
      reason: `order_status_${order.status}`,
      orderId: order.id,
    });
  }

  const planMeta = SEPAY_PLAN_CATALOG[order.plan_id] || null;
  const expectedAmount = Math.max(Number(order.amount) || 0, planMeta?.price || 0);
  if (!Number.isFinite(transferAmount) || transferAmount < expectedAmount) {
    return jsonResponse(request, env, {
      success: true,
      matched: false,
      reason: 'insufficient_amount',
      expected: expectedAmount,
      received: Number.isFinite(transferAmount) ? transferAmount : 0,
    });
  }

  // Atomically claim the pending row so concurrent/retried webhooks never double-credit
  const claimRes = await fetch(
    `${sbUrl}/rest/v1/payments?id=eq.${encodeURIComponent(order.id)}&status=eq.pending`,
    {
      method: 'PATCH',
      headers: serviceHeaders(env, { Prefer: 'return=representation' }),
      body: JSON.stringify({ status: 'completed' }),
    }
  );
  if (!claimRes.ok) {
    return errorResponse(
      request,
      env,
      `Không thể cập nhật đơn hàng (${claimRes.status}).`,
      502
    );
  }

  const claimedRows = await claimRes.json();
  if (!Array.isArray(claimedRows) || claimedRows.length === 0) {
    return jsonResponse(request, env, {
      success: true,
      matched: true,
      alreadyCompleted: true,
      orderId: order.id,
      transferCode,
      creditsAdded: 0,
    });
  }

  const profileRes = await fetch(
    `${sbUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(
      order.user_id
    )}&select=id,credits,plan,expiry_date&limit=1`,
    { headers }
  );
  const profiles = profileRes.ok ? await profileRes.json() : [];
  const currentProfile = Array.isArray(profiles) ? profiles[0] : null;

  const creditsToAdd = planMeta ? planMeta.credits : Number(order.credits) || 0;
  const newCredits = (Number(currentProfile?.credits) || 0) + creditsToAdd;
  const planLabel = planMeta
    ? planMeta.planLabel
    : order.plan_id === 'starter'
      ? 'Starter'
      : order.plan_id === 'ultra'
        ? 'Ultra'
        : 'Pro';
  const durationDays = planMeta ? planMeta.durationDays : 30;
  const now = new Date();
  const subEndDate = new Date(now.getTime() + durationDays * 86400 * 1000);
  const formattedExpiry = subEndDate.toLocaleDateString('vi-VN');

  const profilePatchRes = await fetch(
    `${sbUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(order.user_id)}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        credits: newCredits,
        plan: planLabel,
        expiry_date: formattedExpiry,
        subscription_end: subEndDate.toISOString(),
        updated_at: now.toISOString(),
      }),
    }
  );
  if (!profilePatchRes.ok) {
    return errorResponse(
      request,
      env,
      `Không thể cộng Credits cho tài khoản (${profilePatchRes.status}).`,
      502
    );
  }

  await fetch(`${sbUrl}/rest/v1/credit_logs`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      user_id: order.user_id,
      tool_id: 'payment',
      action: `SePay: Kích hoạt ${order.plan_name} (+${creditsToAdd} cr) [${transferCode}]`,
      cost: creditsToAdd,
    }),
  });

  return jsonResponse(request, env, {
    success: true,
    matched: true,
    alreadyCompleted: false,
    orderId: order.id,
    transferCode,
    creditsAdded: creditsToAdd,
    newCredits,
  });
}

// ============================================================================
// 14. CLOUDFLARE WORKER EXPORT
// ============================================================================

export default {
  async fetch(request, rawEnv, _ctx) {
    const env = resolveRuntimeEnv(rawEnv);

    if (request.method === 'OPTIONS') {
      return handleCorsPreflight(request, env);
    }

    const urlObj = new URL(request.url);
    const pathname = urlObj.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET' && pathname === '/proxy-download') {
      return handleProxyDownload(request, env, urlObj);
    }

    if (
      request.method === 'GET' &&
      (pathname === '/sepay-webhook' || pathname === '/api/payments/sepay-webhook')
    ) {
      return jsonResponse(request, env, {
        ok: true,
        service: 'sepay-webhook',
        configured: Boolean(String(env?.SEPAY_API_KEY || '').trim()),
      });
    }

    if (
      request.method === 'POST' &&
      (pathname === '/sepay-webhook' || pathname === '/api/payments/sepay-webhook')
    ) {
      return handleSePayWebhook(request, env);
    }

    if (request.method !== 'POST') {
      return errorResponse(request, env, 'Method Not Allowed', 405);
    }

    const { user, error: authError } = await verifySupabaseJwt(request, env);
    if (!user) {
      return errorResponse(request, env, authError || 'Unauthorized', 401, {
        code: 'UNAUTHORIZED',
      });
    }

    const body = await parseRequestBody(request);
    if (!body || typeof body !== 'object') {
      return errorResponse(request, env, 'Payload JSON không hợp lệ.', 400);
    }

    if (pathname === '/flow-create') {
      return handleFlowCreate(request, env, user, body);
    }

    if (pathname === '/flow-check') {
      return handleFlowCheck(request, env, user, body);
    }

    if (pathname === '/flow-upscale') {
      return handleFlowUpscale(request, env, user, body);
    }

    if (pathname === '/api') {
      return handleApiAction(request, env, user, body);
    }

    return errorResponse(request, env, `Route không tồn tại: ${pathname}`, 404);
  },

  async scheduled(_event, rawEnv, ctx) {
    const env = resolveRuntimeEnv(rawEnv);
    const task = runQueueHealthCron(env).catch((err) => {
      console.error('[Cron] runQueueHealthCron failed:', err);
    });
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },
};
