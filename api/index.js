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
    'https://achipics.pages.dev,https://ais-dev-wovpsqxdsrrfr7zj6vckuq-63494082391.asia-southeast1.run.app,https://ais-pre-wovpsqxdsrrfr7zj6vckuq-63494082391.asia-southeast1.run.app,http://localhost:3000,http://localhost:5173',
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
    tableProjectId: taskData.tableProjectId || null,
    nanoBananaVersion: taskData.nanoBananaVersion || null,
    resolution: taskData.resolution || null,
    isUpscale: Boolean(taskData.isUpscale),
    skipDeduction: Boolean(taskData.skipDeduction),
    mediaId: taskData.mediaId || null,
    targetResolution: taskData.targetResolution || null,
    debugTrace: taskData.debugTrace && typeof taskData.debugTrace === 'object' ? taskData.debugTrace : null,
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
  const actualResponseProjectId =
    data?.projectId || data?.project_id || data?.data?.projectId || data?.data?.project_id || null;
  const responseProjectId = actualResponseProjectId || projectId || null;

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
        responseProjectId: actualResponseProjectId,
        tableProjectId: projectId || null,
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
    responseProjectId: actualResponseProjectId,
    tableProjectId: projectId || null,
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
    .replace(/^plxapi_upscale_/, '')
    .replace(/^plxapi_img_/, '')
    .replace(/^plxapi_req_/, 'req_')
    .replace(/^plxapi_/, '');

  let res;
  let data;
  try {
    res = await fetch(`${PLENXAPI_BASE}/task?taskId=${encodeURIComponent(cleanTaskId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    data = await res.json().catch(() => ({}));
  } catch (err) {
    // Lỗi mạng tạm thời: coi là đang xử lý (giống Opzen "PlenxAPI check retry")
    return { status: 'processing', message: `PlenxAPI check retry: ${err?.message || 'network'}` };
  }

  if (!res.ok) {
    const msg = data?.error || data?.message || `PlenxAPI Task Check Error (${res.status})`;
    // 429 / 5xx: tạm thời -> tiếp tục polling; 4xx khác (401/403/404...) -> báo lỗi để phân loại retry
    if (res.status === 429 || res.status >= 500) {
      return { status: 'processing', message: `PlenxAPI check retry: ${msg}` };
    }
    return { status: 'failed', httpStatus: res.status, message: `PlenxAPI Task Check Error (${res.status}): ${msg}` };
  }

  const imgData = data?.data && typeof data.data === 'object' ? data.data : {};
  const rawCheckMsg =
    data?.message || data?.error || imgData?.message || imgData?.error || '';
  const lowerMsg = String(rawCheckMsg).toLowerCase();
  const isStillProcessingText =
    lowerMsg.includes('đang xử lý') ||
    lowerMsg.includes('processing') ||
    lowerMsg.includes('pending') ||
    lowerMsg.includes('running') ||
    lowerMsg.includes('queued') ||
    lowerMsg.includes('in_progress') ||
    lowerMsg.includes('waiting') ||
    lowerMsg.includes('creating');

  const resolvedMediaUrl =
    imgData.fifeUrl ||
    imgData.mediaUrl ||
    imgData.url ||
    data?.url ||
    data?.mediaUrl ||
    data?.result?.url ||
    data?.result?.media_url ||
    imgData?.media?.[0]?.fifeUrl ||
    imgData?.media?.[0]?.url ||
    null;
  const encodedImage =
    imgData.encodedImage || imgData.rawBytes || data?.encodedImage || data?.rawBytes || null;
  const rawStatus = String(imgData.status || data?.status || '').toLowerCase();

  const isSuccess =
    !isStillProcessingText &&
    (Boolean(resolvedMediaUrl) ||
      Boolean(encodedImage) ||
      (data?.success !== false &&
        (data?.code === 'success' ||
          ['completed', 'succeeded', 'success', 'done'].includes(rawStatus))));
  const isFailed =
    !isStillProcessingText &&
    !isSuccess &&
    ((data?.success === false && data?.code !== 'processing' && data?.status !== 'processing') ||
      data?.code === 'failed' ||
      data?.code === 'error' ||
      ['failed', 'error', 'cancelled'].includes(rawStatus));

  if (isSuccess) {
    const explicitMediaId =
      imgData.mediaId || imgData.media_id || data?.mediaId || imgData?.media?.[0]?.mediaId || null;
    return {
      status: 'completed',
      imageUrl: resolvedMediaUrl,
      base64: encodedImage,
      // Opzen: không có mediaId thật thì dùng rawTaskId (kèm cờ fallback để debug upscale 400)
      mediaId: explicitMediaId || cleanTaskId,
      mediaIdFromFallback: !explicitMediaId,
      projectId:
        imgData.projectId ||
        imgData.project_id ||
        data?.projectId ||
        data?.project_id ||
        data?.result?.projectId ||
        imgData?.media?.projectId ||
        null,
      aspectRatio: imgData.aspectRatio,
      dimensions: imgData.dimensions,
      message: data?.message || '',
    };
  }

  if (isFailed) {
    return {
      status: 'failed',
      httpStatus: Number(imgData?.code || data?.code) || 500,
      message: rawCheckMsg || 'PlenxAPI Task Failed',
    };
  }

  return {
    status: 'processing',
    progress: imgData?.progress ?? data?.progress ?? null,
    message: data?.message || 'Đang xử lý...',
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
    .replace(/^nano_v3_upscale_/, '')
    .replace(/^nano_v3_img_/, '')
    .replace(/^nano_v3_/, '');

  let res;
  let payload;
  try {
    res = await fetch(`${NANOPICS_BASE}/task?taskId=${encodeURIComponent(cleanTaskId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${auth}` },
    });
    payload = await res.json().catch(() => ({}));
  } catch (err) {
    return { status: 'processing', message: `Nanopics V3 check retry: ${err?.message || 'network'}` };
  }

  if (!res.ok) {
    const msg = payload?.error || payload?.message || `Nanopics V3 Task Check Error (${res.status})`;
    if (res.status === 429 || res.status >= 500) {
      return { status: 'processing', message: `Nanopics V3 check retry: ${msg}` };
    }
    return { status: 'failed', httpStatus: res.status, message: msg };
  }

  // Hỗ trợ 2 format (giống Opzen):
  //  Format 1 (create): { success, code:'success', data:{ fifeUrl, mediaId, projectId } }
  //  Format 2 (upscale): { success, message:'successfully', result:{ media:{ name, projectId }, encodedImage } }
  const resData = payload?.data && typeof payload.data === 'object' ? payload.data : {};
  const resResult = payload?.result && typeof payload.result === 'object' ? payload.result : {};
  const rawMedia = Array.isArray(resResult.media) ? resResult.media[0] : resResult.media;
  const resMedia = rawMedia && typeof rawMedia === 'object' ? rawMedia : {};
  const resImage = resMedia.image?.generatedImage || {};

  const finalUrl =
    resData.fifeUrl || resImage.fifeUrl || resData.url || resResult.url || payload?.url || null;
  const encodedImage =
    resData.encodedImage || resResult.encodedImage || payload?.encodedImage || null;
  const hasMediaName = Boolean(resMedia.name);
  const rawStatus = String(resData.status || resResult.status || payload?.status || '').toLowerCase();

  const isSuccess =
    Boolean(finalUrl) ||
    Boolean(encodedImage) ||
    hasMediaName ||
    (payload?.success !== false &&
      (payload?.code === 'success' ||
        payload?.message === 'successfully' ||
        ['completed', 'succeeded', 'success', 'done'].includes(rawStatus)));
  const isFailed =
    !isSuccess &&
    ((payload?.success === false && payload?.code !== 'processing') ||
      payload?.code === 'failed' ||
      payload?.code === 'error' ||
      ['failed', 'error', 'cancelled'].includes(rawStatus));

  if (isSuccess) {
    return {
      status: 'completed',
      imageUrl: finalUrl,
      base64: encodedImage,
      mediaId: resData.mediaId || resMedia.name || cleanTaskId,
      projectId: resData.projectId || resMedia.projectId || resResult.projectId || null,
      aspectRatio: resData.aspectRatio || resImage.aspectRatio || resMedia.aspectRatio,
      message: payload?.message || 'Nanopics V3 Task Success',
    };
  }

  if (isFailed) {
    return {
      status: 'failed',
      httpStatus: Number(resData?.code || payload?.code) || 500,
      message: payload?.message || payload?.error || 'Nanopics V3 Task Failed',
    };
  }

  return {
    status: 'processing',
    progress: resData?.progress ?? payload?.progress ?? null,
    message: payload?.message || 'Đang xử lý...',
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

// ─── Flow response helpers (JSON giống Opzen: taskId + task_id, code, result.media[], images[]) ───

// ─── Google Flow fifeUrl kiểu mới (lh3.googleusercontent.com/asb/...) — port từ Opzen ───
// Link không còn chữ ký: tải trực tiếp đều 403/302. Bắt buộc kèm "Authorization: Bearer <access_token của CHÍNH
// account đã tạo ảnh>" và thêm hậu tố "=s0" để lấy ảnh gốc. Backend tải ảnh bằng token (token KHÔNG gửi xuống
// frontend), đẩy lên Supabase Storage rồi trả URL công khai cho client.
const FIFE_MIRROR_MAX_DEFERS = 3; // số lần flow_check trả "processing" để thử tải lại trước khi bỏ cuộc
const FIFE_FETCH_TIMEOUT_MS = 30000;
const FIFE_FAIL_MEMORY = new Map();

function cleanAccessToken(token) {
  return String(token || '').replace(/^Bearer\s+/i, '').trim();
}

function isUnsignedGoogleFifeUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    if (!/(^|\.)googleusercontent\.com$/i.test(u.hostname)) return false;
    // Link kiểu cũ có chữ ký trong query vẫn tải thẳng được -> không cần xử lý
    if (u.search && /(signature|expires|sig=|token=|key=)/i.test(u.search)) return false;
    return true;
  } catch {
    return false;
  }
}

// Thay/gắn hậu tố tuỳ chọn FIFE ở cuối path (vd "=w512-h286" -> "=s0")
function buildGoogleFifeVariantUrl(url, suffix) {
  const str = String(url);
  const cut = str.search(/[?#]/);
  const base = cut === -1 ? str : str.slice(0, cut);
  const tail = cut === -1 ? '' : str.slice(cut);
  const lastSlash = base.lastIndexOf('/');
  const head = base.slice(0, lastSlash + 1);
  const last = base.slice(lastSlash + 1).replace(/=[a-z][a-z0-9-]*$/i, '');
  return `${head}${last}=${suffix}${tail}`;
}

function sniffImageContentType(bytes, fallback = 'image/jpeg') {
  if (!bytes || bytes.length < 12) return fallback;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return fallback;
}

// Tải ảnh gốc từ fifeUrl kiểu mới bằng access_token rồi mirror lên Supabase (bucket assets). Trả URL hoặc null.
async function mirrorGoogleFifeImage(env, fifeUrl, accessToken, userId, folder = 'flow_images') {
  if (!isUnsignedGoogleFifeUrl(fifeUrl)) return null;
  const token = cleanAccessToken(accessToken);
  const attempts = [];
  if (token) {
    attempts.push({ url: buildGoogleFifeVariantUrl(fifeUrl, 's0'), auth: true });
    attempts.push({ url: buildGoogleFifeVariantUrl(fifeUrl, 'd'), auth: true });
  }
  // Phòng trường hợp link vẫn công khai (không cần token)
  attempts.push({ url: buildGoogleFifeVariantUrl(fifeUrl, 's0'), auth: false });

  for (const attempt of attempts) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FIFE_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(attempt.url, {
        method: 'GET',
        headers: attempt.auth ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
      if (!res.ok) {
        console.warn(`[FifeMirror] GET ${attempt.auth ? '(bearer)' : '(public)'} ${attempt.url.slice(0, 80)}... -> ${res.status}`);
        continue;
      }
      const headerType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (headerType && !headerType.startsWith('image/') && headerType !== 'application/octet-stream') {
        console.warn(`[FifeMirror] Unexpected content-type: ${headerType}`);
        continue;
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!bytes.length) continue;
      const contentType = headerType.startsWith('image/') ? headerType : sniffImageContentType(bytes);
      const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
      const safeUser = String(userId || 'anonymous').replace(/[^a-zA-Z0-9_-]/g, '');
      const objectPath = `${safeUser}/${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      try {
        return await uploadBytesToSupabaseStorage(env, 'assets', objectPath, bytes, contentType, 3);
      } catch (upErr) {
        console.warn('[FifeMirror] Upload Supabase thất bại:', upErr?.message || upErr);
      }
    } catch (e) {
      console.warn('[FifeMirror] Fetch error:', e?.message || e);
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Dùng trong flow_check: đổi fifeUrl kiểu mới thành URL Supabase tải được.
 * Trả { url, deferred }: deferred = true nghĩa là nên trả "processing" để client poll lại (thử tải lần sau).
 */
async function resolveFlowImageUrlForClient(env, { url, taskKey, accountId, projectId, userId }) {
  if (!isUnsignedGoogleFifeUrl(url)) return { url, deferred: false };

  const cacheKey = taskKey ? `fife_mirror:${taskKey}` : null;
  if (cacheKey) {
    const cached = await kvGetText(env, cacheKey);
    if (cached) return { url: cached, deferred: false };
  }

  let accessToken = null;
  try {
    let acc = accountId ? await getAccountById(env, accountId) : null;
    if (!acc && projectId) {
      const pool = await getAllAccounts(env, true, 'image');
      acc = pool.find((a) => a.project_id === projectId) || null;
    }
    accessToken = acc?.access_token || null;
    if (!acc) {
      console.warn(`[FifeMirror] Không tìm thấy account tạo ảnh (acc=${accountId || 'null'}, proj=${projectId || 'null'})`);
    }
  } catch (e) {
    console.warn('[FifeMirror] Load accounts error:', e?.message || e);
  }

  const mirrored = await mirrorGoogleFifeImage(env, url, accessToken, userId);
  if (mirrored) {
    if (cacheKey) await kvPutText(env, cacheKey, mirrored, TTL_24H);
    return { url: mirrored, deferred: false };
  }

  // Tải thất bại: cho client poll lại vài lần trước khi trả link gốc (KV nếu có, không thì đếm trong bộ nhớ isolate)
  if (taskKey) {
    const failKey = `fife_mirror_fail:${taskKey}`;
    const hasKv = Boolean(getKv(env));
    const fails = hasKv
      ? Number((await kvGetText(env, failKey)) || 0) || 0
      : FIFE_FAIL_MEMORY.get(failKey) || 0;
    if (fails < FIFE_MIRROR_MAX_DEFERS) {
      if (hasKv) await kvPutText(env, failKey, String(fails + 1), TTL_1H);
      else FIFE_FAIL_MEMORY.set(failKey, fails + 1);
      return { url, deferred: true };
    }
  }
  console.error(`[FifeMirror] Bỏ cuộc mirror sau ${FIFE_MIRROR_MAX_DEFERS} lần, trả link gốc: ${String(url).slice(0, 80)}...`);
  return { url, deferred: false };
}

function normalizeAccountKey(value) {
  return value === undefined || value === null ? null : String(value);
}

/**
 * Payload "hoàn tất" theo đúng khuôn Opzen:
 *  { success, task_id, taskId, status:'completed', code:'completed', provider, projectId,
 *    account_id, accountId, mediaId, debugTrace, url, result:{ url, media_url, encodedImage, media:[...] },
 *    images:[{ url, media_url }], message }
 * Có thêm `imageUrl` / `base64` phẳng để frontend Archipics đọc trực tiếp.
 */
function buildFlowCompletedPayload(params) {
  const {
    taskId,
    provider,
    imageUrl = null,
    base64 = null,
    mediaId = null,
    accountId = null,
    projectId = null,
    aspectRatio,
    dimensions,
    debugTrace = null,
    message = 'Hoàn thành',
    extra = {},
  } = params;
  const url = imageUrl || null;
  const fallbackEncoded = url ? null : base64 || null;
  return {
    success: true,
    task_id: taskId,
    taskId,
    status: 'completed',
    code: 'completed',
    provider,
    projectId,
    account_id: accountId,
    accountId,
    mediaId,
    ...(debugTrace ? { debugTrace } : {}),
    url,
    imageUrl: url,
    base64: fallbackEncoded,
    result: {
      url,
      media_url: url,
      encodedImage: fallbackEncoded,
      projectId,
      account_id: accountId,
      accountId,
      ...(debugTrace ? { debugTrace } : {}),
      media: [
        {
          url,
          fifeUrl: url,
          name: mediaId || taskId,
          mediaId,
          projectId,
          aspectRatio,
          dimensions,
        },
      ],
    },
    images: [{ url, media_url: url }],
    message,
    ...extra,
  };
}

/** Payload "đang chạy" theo khuôn Opzen. */
function buildFlowPendingPayload(params) {
  const {
    taskId,
    provider,
    projectId = null,
    responseProjectId = null,
    accountId = null,
    debugTrace = null,
    mediaId = null,
    extra = {},
  } = params;
  return {
    success: true,
    status: 'pending',
    code: 'processing',
    provider,
    taskId,
    task_id: taskId,
    projectId,
    responseProjectId,
    account_id: accountId,
    accountId,
    mediaId,
    imageUrl: null,
    base64: null,
    ...(debugTrace ? { debugTrace } : {}),
    ...extra,
  };
}

/** Lưu base64 thành file trên Supabase Storage để không trả JSON khổng lồ (giống Opzen uploadBase64ToSupabaseStorage). */
async function persistBase64Result(env, userId, base64, mimeType = 'image/jpeg') {
  if (!base64) return null;
  try {
    return await uploadBase64ToTempCdn(env, base64, userId, mimeType);
  } catch (err) {
    console.warn('[FlowResult] Upload base64 thất bại, trả base64 trực tiếp:', err?.message);
    return null;
  }
}

/** Ghi cảnh báo retry vào generation_jobs mà KHÔNG đổi status (giống recordJobRetryWarning của Opzen). */
async function recordJobRetryWarning(env, jobId, warningMessage) {
  if (!jobId || !warningMessage) return false;
  return appendJobWarning(env, jobId, warningMessage);
}

/** Đánh dấu job thất bại cuối cùng (giữ lại các cảnh báo retry trước đó). */
async function markJobFailed(env, jobId, message) {
  if (!jobId) return false;
  if (message) await appendJobWarning(env, jobId, `[Final] ${message}`);
  return updateGenerationJob(env, jobId, { status: 'failed' });
}

async function createGenerationJobRecord(env, userId, params) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey || !isValidUuid(userId)) return null;
  try {
    const res = await fetch(`${url}/rest/v1/generation_jobs`, {
      method: 'POST',
      headers: serviceHeaders(env, { Prefer: 'return=representation' }),
      body: JSON.stringify({
        user_id: userId,
        tool_id: params.toolId || 'render',
        prompt: params.prompt || '',
        cost: Number(params.cost || 0),
        usage_log_id: isValidUuid(params.usageLogId) ? params.usageLogId : null,
        status: params.status || 'processing',
      }),
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] || null : null;
  } catch {
    return null;
  }
}

/** Số xu thực tế đã trừ cho usageLogId (dùng cho PRICE_MISMATCH giống Opzen). */
async function getPaidAmountForUsageLog(env, usageLogId, userId) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey || !isValidUuid(usageLogId) || !isValidUuid(userId)) return null;
  try {
    const res = await fetch(
      `${url}/rest/v1/credit_logs?id=eq.${encodeURIComponent(usageLogId)}&user_id=eq.${encodeURIComponent(
        userId
      )}&select=cost&limit=1`,
      { headers: serviceHeaders(env) }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    const rawCost = Number(rows?.[0]?.cost);
    if (!Number.isFinite(rawCost) || rawCost >= 0) return null;
    return Math.abs(rawCost);
  } catch {
    return null;
  }
}

/** Phân loại lỗi PlenxAPI task (khớp Opzen flow_check). */
function classifyPlenxApiFailure(rawMsg) {
  const errMsg = String(rawMsg || '').toLowerCase();
  const isInvalidArg400 =
    errMsg.includes('invalid_argument') ||
    errMsg.includes('http 400') ||
    errMsg.includes('"code": 400') ||
    errMsg.includes('"code":400') ||
    errMsg.includes('request không hợp lệ');
  const isAuthExpired =
    !isInvalidArg400 &&
    (errMsg.includes('token xác thực hết hạn') ||
      (errMsg.includes('token') && errMsg.includes('không hợp lệ')) ||
      (errMsg.includes('token') && errMsg.includes('hết hạn')) ||
      errMsg.includes('401') ||
      errMsg.includes('unauthorized') ||
      errMsg.includes('unauthenticated'));
  const isRateLimited =
    errMsg.includes('public_error_unusual_activity_too_much_traffic') ||
    errMsg.includes('quá nhiều request') ||
    errMsg.includes('too_much_traffic') ||
    errMsg.includes('chờ 20s') ||
    errMsg.includes('429') ||
    errMsg.includes('rate limit') ||
    errMsg.includes('resource_exhausted') ||
    errMsg.includes('quota');
  const isServiceUnavailable =
    errMsg.includes('503') ||
    errMsg.includes('service unavailable') ||
    errMsg.includes('502') ||
    errMsg.includes('500') ||
    errMsg.includes('econnreset');
  const isPlenxApiFailure =
    errMsg.includes('gen video error') ||
    errMsg.includes('generation error') ||
    errMsg.includes('failed to generate') ||
    errMsg.includes('plenxapi video failed');
  return {
    isInvalidArg400,
    retryable: isAuthExpired || isRateLimited || isServiceUnavailable || isPlenxApiFailure,
  };
}

/** Phân loại lỗi Nanopics V3 (khớp Opzen). */
function isNanopicsRetryableMessage(rawMsg) {
  const errMsg = String(rawMsg || '').toLowerCase();
  return (
    errMsg.includes('token') ||
    errMsg.includes('401') ||
    errMsg.includes('unauthorized') ||
    errMsg.includes('429') ||
    errMsg.includes('rate limit') ||
    errMsg.includes('resource_exhausted') ||
    errMsg.includes('quota') ||
    errMsg.includes('too_much_traffic')
  );
}

/**
 * Chọn danh sách ứng viên tài khoản như Opzen:
 *  - Bỏ các acc đã lỗi (failedAccountIds); nếu loại hết thì dùng lại toàn bộ pool.
 *  - PlenxAPI: xoay vòng các acc hợp lệ cho đủ 6 lần thử.
 */
function buildAccountCandidates(accounts, failedAccountIds, isPlenxApi) {
  const all = Array.isArray(accounts) ? accounts.filter(Boolean) : [];
  const failed = new Set((failedAccountIds || []).map(String));
  const fresh = all.filter((acc) => !failed.has(String(acc.id)));
  const pool = fresh.length > 0 ? fresh : all;
  const valid = pool.filter((acc) => acc.project_id);
  if (!isPlenxApi) return valid.length > 0 ? valid : pool;
  if (valid.length === 0) return pool;
  return Array.from({ length: 6 }, (_, i) => valid[i % valid.length]);
}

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
  let jobId = body.jobId || null;
  const skipDeduction = body.skipDeduction === true;

  if (skipDeduction) {
    let validAuth = await verifyAuthUsage(env, usageLogId, user.id, cost);
    if (!validAuth && jobId) {
      validAuth = await isPaidJobOwnedBy(env, jobId, user.id, cost);
    }
    if (!validAuth) {
      // PRICE GUARD (giống Opzen): đã trừ xu nhưng thấp hơn giá hiện tại -> 409 PRICE_MISMATCH
      const paid = await getPaidAmountForUsageLog(env, usageLogId, user.id);
      if (paid !== null && paid > 0 && paid < cost) {
        return jsonResponse(
          request,
          env,
          {
            success: false,
            status: 'failed',
            code: 'PRICE_MISMATCH',
            error: 'PRICE_MISMATCH',
            message: `Giá hiển thị (${paid} credits) không khớp giá hiện tại (${cost} credits). Vui lòng tải lại trang để cập nhật bảng giá mới.`,
          },
          409
        );
      }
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

  // Job: tạo mới nếu chưa có (giống Opzen), hoặc chuyển về 'processing' khi frontend retry
  if (!jobId) {
    const created = await createGenerationJobRecord(env, user.id, {
      toolId: body.toolId || 'render',
      prompt,
      cost,
      usageLogId,
      status: 'processing',
    });
    if (created?.id) jobId = created.id;
  } else {
    await updateGenerationJob(env, jobId, { status: 'processing' });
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
    imageModel:
      nanoBananaVersion === 'nb2' ? NANO_BANANA_2_PLENXAPI_MODEL : body.imageModel || 'GEM_PIX_2',
    nanoBananaVersion,
    thinkingLevel: nanoBananaVersion === 'nb2' ? null : body.thinkingLevel || null,
    seed: body.seed,
    referenceImages: Array.isArray(body.referenceImages) ? body.referenceImages : [],
    projectId: body.projectId || null,
    server: body.server || 'vip1',
  };

  const failedAccountIds = Array.isArray(body.failedAccountIds)
    ? body.failedAccountIds.map(String)
    : [];
  let accountPool = [];
  let providerResult;

  try {
    if (selectedProvider === 'plenxapi' || selectedProvider === 'nanopics') {
      accountPool = await getAllAccounts(env, false, 'image');
      const isPlenxApi = selectedProvider === 'plenxapi';

      if (accountPool.length === 0 && !body.forceProvider && getPlenxAiKeyPool(env).length > 0) {
        activeProvider = 'plenxai';
        fallbackReason = 'NO_VIDEO_ACCOUNTS';
        if (jobId) {
          await appendJobWarning(
            env,
            jobId,
            `[Fallback] Không có tài khoản video_accounts khả dụng cho ${
              isPlenxApi ? 'PlenxAPI' : 'Nanopics'
            }, tự động chuyển sang PlenxAI.`
          );
        }
        providerResult = await plenxAiGenerateImage(env, commonParams);
      } else {
        const candidates = buildAccountCandidates(accountPool, failedAccountIds, isPlenxApi);
        providerResult = await executeWithFailover(
          env,
          candidates,
          isPlenxApi ? 'plenxApiFlowGenerate' : 'triggerFlowMediaCreate',
          (acc) =>
            isPlenxApi
              ? plenxApiFlowGenerate(env, acc, commonParams)
              : triggerFlowMediaCreate(env, acc, commonParams),
          { jobId, failedAccountIds: [], isPlenxApi }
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
          if (jobId) {
            await appendJobWarning(
              env,
              jobId,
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
    if (!skipDeduction && cost > 0) {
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

    // Opzen: lỗi khởi tạo ghi vào generation_jobs và đánh dấu failed (retry của frontend sẽ đặt lại processing)
    if (jobId) {
      await markJobFailed(env, jobId, err?.message || 'Lỗi khởi tạo tạo ảnh');
    }

    return errorResponse(request, env, err?.message || 'Lỗi kết nối provider tạo ảnh.', httpStatus, {
      status: 'failed',
      provider: activeProvider,
      ...(activeProvider !== selectedProvider
        ? { requestedProvider: selectedProvider, fallbackReason }
        : {}),
      upstreamStatus,
      isRetryable: retryable,
      code: retryable ? 'retry_needed' : 'GENERATION_FAILED',
      failedAccountId: err?.accountId || null,
      refunded: refundedNow,
      usageLogId,
      jobId,
    });
  }

  const finalProvider = providerResult.provider || activeProvider;
  const usedAccountId = normalizeAccountKey(providerResult.accountId || providerResult.account_id);
  const usedAccountObj = accountPool.find((acc) => String(acc.id) === usedAccountId) || null;
  const responseProjectId = providerResult.responseProjectId || null;
  const returnProjectId =
    responseProjectId || providerResult.projectId || usedAccountObj?.project_id || null;
  const tableProjectId = usedAccountObj?.project_id || providerResult.tableProjectId || null;
  const debugTrace = {
    createAccountId: usedAccountId,
    createTableProjectId: tableProjectId,
    createResponseProjectId: responseProjectId,
    createFinalProjectId: returnProjectId,
  };

  const baseExtra = {
    usageLogId,
    jobId,
    cost,
    nanoBananaVersion,
    resolution,
    ...(finalProvider !== selectedProvider
      ? { requestedProvider: selectedProvider, fallbackReason }
      : {}),
  };

  let responsePayload;

  // Provider đồng bộ (HHTech / OpenAI...) hoặc PlenxAPI trả ngay kết quả
  const immediateUrl = providerResult.imageUrl || null;
  const immediateBase64 = providerResult.base64 || null;
  if (providerResult.status === 'completed' && (immediateUrl || immediateBase64)) {
    let resolvedImmediate = immediateUrl;
    if (resolvedImmediate && isUnsignedGoogleFifeUrl(resolvedImmediate)) {
      const mirrored = await mirrorGoogleFifeImage(
        env,
        resolvedImmediate,
        usedAccountObj?.access_token,
        user.id
      );
      if (mirrored) resolvedImmediate = mirrored;
      else if (immediateBase64) resolvedImmediate = null;
    }
    const finalUrl = resolvedImmediate || (await persistBase64Result(env, user.id, immediateBase64));
    if (jobId && finalUrl) {
      await updateGenerationJob(env, jobId, { status: 'completed', result_url: finalUrl });
    }
    responsePayload = buildFlowCompletedPayload({
      taskId: providerResult.taskId,
      provider: finalProvider,
      imageUrl: finalUrl,
      base64: finalUrl ? null : immediateBase64,
      mediaId: providerResult.mediaId || null,
      accountId: usedAccountId,
      projectId: returnProjectId,
      debugTrace,
      extra: baseExtra,
    });
  } else {
    responsePayload = buildFlowPendingPayload({
      taskId: providerResult.taskId,
      provider: finalProvider,
      projectId: returnProjectId,
      responseProjectId,
      accountId: usedAccountId,
      debugTrace,
      mediaId: providerResult.mediaId || null,
      extra: baseExtra,
    });
  }

  if (providerResult?.taskId) {
    await saveFlowTask(env, providerResult.taskId, {
      userId: user.id,
      cost,
      usageLogId,
      jobId,
      provider: finalProvider,
      nanoBananaVersion,
      resolution,
      accountId: usedAccountId,
      projectId: returnProjectId,
      responseProjectId,
      tableProjectId,
      debugTrace,
      refunded: false,
    });
  }

  if (jobId && usedAccountId) {
    await updateGenerationJob(env, jobId, { account_id: usedAccountId });
  }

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

  const isUpscaleTask = Boolean(taskData?.isUpscale) || taskId.startsWith('plxapi_upscale_');
  let providerName = taskData?.provider || body.provider || null;

  let checkResult;
  if (taskId.startsWith('oai_') || taskId.startsWith('hht_') || taskId.startsWith('openai_')) {
    const cachedSync = await getOaiTask(env, taskId);
    providerName = cachedSync?.provider || providerName || 'hhtech';
    checkResult = cachedSync
      ? { status: 'completed', imageUrl: cachedSync.imageUrl }
      : { status: 'failed', httpStatus: 404, message: 'Không tìm thấy kết quả cache.' };
  } else if (taskId.startsWith('plxapi_')) {
    providerName = 'plenxapi';
    checkResult = await plenxApiTaskCheck(env, taskId);
  } else if (taskId.startsWith('nano_v3_')) {
    providerName = 'nanopics';
    checkResult = await nanopicsV3TaskCheck(env, taskId);
  } else if (taskId.startsWith('tst_')) {
    providerName = 'tramsangtao';
    checkResult = await tstTaskCheck(env, taskId);
  } else if (taskId.startsWith('plx_')) {
    providerName = 'plenxai';
    checkResult = await plenxAiTaskCheck(env, taskId);
  } else {
    return errorResponse(request, env, `Prefix taskId không hợp lệ: ${taskId}`, 400);
  }

  const jobId = body.jobId || taskData?.jobId || null;
  const activeAccountId = normalizeAccountKey(
    taskData?.accountId || body.accountId || body.account_id
  );
  const checkResponseProjectId = checkResult.projectId || null;
  const responseProjectId = checkResponseProjectId || taskData?.responseProjectId || null;
  const returnProjectId =
    responseProjectId ||
    taskData?.projectId ||
    body.projectId ||
    taskData?.tableProjectId ||
    null;

  if (checkResult.status === 'completed') {
    let finalUrl = checkResult.imageUrl || null;
    let encoded = checkResult.base64 || null;

    // fifeUrl kiểu mới (không chữ ký) -> backend tải "=s0" bằng Bearer token của account tạo ảnh rồi mirror lên Supabase
    let fifeDeferred = false;
    if (finalUrl && isUnsignedGoogleFifeUrl(finalUrl)) {
      const mirrorRes = await resolveFlowImageUrlForClient(env, {
        url: finalUrl,
        taskKey: taskId,
        accountId: activeAccountId,
        projectId: returnProjectId,
        userId: user.id || taskData?.userId,
      });
      if (mirrorRes.url !== finalUrl) {
        finalUrl = mirrorRes.url;
      } else if (encoded) {
        finalUrl = null; // dùng base64 thay cho link bị 403
      } else if (mirrorRes.deferred) {
        fifeDeferred = true;
      }
    }

    if (fifeDeferred) {
      return jsonResponse(request, env, {
        success: true,
        task_id: taskId,
        taskId,
        status: 'processing',
        code: 'processing',
        provider: providerName,
        projectId: returnProjectId,
        account_id: activeAccountId,
        accountId: activeAccountId,
        message: 'Đang tải ảnh gốc...',
      });
    }
    // Chỉ có base64 (VD ảnh upscale 2K/4K/8K): upload lên Storage để không trả JSON quá lớn (giống Opzen)
    if (!finalUrl && encoded) {
      const uploaded = await persistBase64Result(env, user.id || taskData?.userId, encoded);
      if (uploaded) {
        finalUrl = uploaded;
        encoded = null;
      }
    }

    const debugTrace = {
      ...(taskData?.debugTrace && typeof taskData.debugTrace === 'object' ? taskData.debugTrace : {}),
      createAccountId: taskData?.debugTrace?.createAccountId ?? taskData?.accountId ?? null,
      createTableProjectId: taskData?.tableProjectId ?? null,
      createResponseProjectId: taskData?.responseProjectId ?? null,
      checkAccountId: activeAccountId,
      checkResponseProjectId,
      checkFinalProjectId: returnProjectId,
      checkMediaId: checkResult.mediaId || null,
      checkMediaIdFromFallback: Boolean(checkResult.mediaIdFromFallback),
    };

    if (jobId && finalUrl) {
      await updateGenerationJob(env, jobId, { status: 'completed', result_url: finalUrl });
    }

    return jsonResponse(
      request,
      env,
      buildFlowCompletedPayload({
        taskId,
        provider: providerName,
        imageUrl: finalUrl,
        base64: encoded,
        mediaId: checkResult.mediaId || null,
        accountId: activeAccountId,
        projectId: returnProjectId,
        aspectRatio: checkResult.aspectRatio,
        dimensions: checkResult.dimensions,
        debugTrace,
        message:
          providerName === 'plenxapi'
            ? 'PlenxAPI Task Success'
            : providerName === 'nanopics'
              ? 'Nanopics V3 Task Success'
              : 'Hoàn thành',
      })
    );
  }

  if (checkResult.status === 'processing' || checkResult.status === 'pending') {
    return jsonResponse(request, env, {
      success: true,
      task_id: taskId,
      taskId,
      status: 'processing',
      code: 'processing',
      provider: providerName,
      progress: checkResult.progress ?? null,
      message: checkResult.message || 'Đang xử lý...',
    });
  }

  // ── Thất bại ──
  const errMessage = checkResult.message || 'Tác vụ tạo ảnh thất bại.';
  let isInvalidArg400 = false;
  let retryable;
  if (providerName === 'plenxapi') {
    const cls = classifyPlenxApiFailure(errMessage);
    isInvalidArg400 = cls.isInvalidArg400;
    retryable = cls.retryable;
  } else if (providerName === 'nanopics') {
    retryable = isNanopicsRetryableMessage(errMessage);
  } else {
    retryable = isCheckRetryableMessage(checkResult.httpStatus, errMessage);
  }

  const failedAccId = activeAccountId || 'unknown';

  if (retryable) {
    // Frontend dừng polling và gọi lại /flow-create với failedAccountIds (giống Opzen)
    if (jobId) {
      await recordJobRetryWarning(env, jobId, `Acc ${failedAccId}: ${errMessage}`);
    }
    return jsonResponse(request, env, {
      success: false,
      status: 'failed',
      code: 'retry_needed',
      isRetryable: true,
      taskId,
      task_id: taskId,
      provider: providerName,
      failedAccountId: failedAccId,
      account_id: failedAccId,
      jobId,
      message: errMessage,
    });
  }

  let refunded = false;
  if (
    taskData &&
    !taskData.refunded &&
    !taskData.skipDeduction &&
    Number(taskData.cost || 0) > 0 &&
    taskData.userId
  ) {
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
    if (isUpscaleTask) {
      // Upscale lỗi: chỉ ghi cảnh báo, KHÔNG ép failed để ảnh gốc vẫn hoàn thành (giống Opzen)
      await recordJobRetryWarning(env, jobId, `[Upscale Failed] ${errMessage}`);
    } else {
      await markJobFailed(env, jobId, errMessage);
    }
  }

  return jsonResponse(request, env, {
    success: false,
    task_id: taskId,
    taskId,
    status: 'failed',
    code: isInvalidArg400 ? 'invalid_argument_400' : 'failed',
    isRetryable: false,
    provider: providerName,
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
  const skipDeduction = body.skipDeduction === true;

  if (skipDeduction) {
    let authorized = await verifyAuthUsage(env, usageLogId, user.id, upscaleCost);
    if (!authorized && jobId) {
      const ownsPaidJob = await isPaidJobOwnedBy(env, jobId, user.id, upscaleCost);
      if (ownsPaidJob) {
        const freeLimit = await checkAndIncrementFreeUpscale(env, jobId, 24);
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

  const refundIfCharged = async (reason) => {
    if (!skipDeduction && upscaleCost > 0) {
      await deductUserCredit(user.id, env, -upscaleCost, reason, 'upscale', usageLogId);
    }
  };

  const prevTrace =
    body.debugTrace && typeof body.debugTrace === 'object' ? body.debugTrace : {};
  const formatTrace = (usedAcc, usedProj) =>
    `[UpscaleTrace] mediaId=${mediaId} (fallback=${prevTrace.checkMediaIdFromFallback ? 'YES' : 'NO'}) | create(acc=${
      prevTrace.createAccountId ?? 'null'
    }, tableProj=${prevTrace.createTableProjectId ?? 'null'}, respProj=${
      prevTrace.createResponseProjectId ?? 'null'
    }) | check(acc=${prevTrace.checkAccountId ?? 'null'}, respProj=${
      prevTrace.checkResponseProjectId ?? 'null'
    }, finalProj=${prevTrace.checkFinalProjectId ?? 'null'}) | upscale(reqAcc=${
      body.accountId || body.account_id || 'null'
    }, usedAcc=${usedAcc?.id ?? 'null'}, reqProj=${body.projectId || 'null'}, usedProj=${
      usedProj || 'null'
    }, accTableProj=${usedAcc?.project_id || 'null'})`;

  // Media thuộc đúng tài khoản/project đã tạo ảnh -> KHÔNG fallback sang acc đầu bảng (giống Opzen)
  const requestedAccountId = body.accountId || body.account_id || null;
  let targetAccount = null;
  if (requestedAccountId) {
    targetAccount = await getAccountById(env, requestedAccountId);
  }
  if (!targetAccount && body.projectId) {
    const pool = await getAllAccounts(env, true, 'image');
    targetAccount = pool.find((acc) => acc.project_id === body.projectId) || null;
  }

  if (!targetAccount || !targetAccount.access_token) {
    const missingMsg = `[Upscale 400] Không tìm thấy đúng accountId=${
      requestedAccountId || 'null'
    } có access_token (không fallback sang acc đầu bảng). ${formatTrace(null, body.projectId || null)}`;
    if (jobId) await recordJobRetryWarning(env, jobId, missingMsg);
    await refundIfCharged('Hoàn xu: không tìm thấy tài khoản upscale');
    return jsonResponse(
      request,
      env,
      {
        success: false,
        status: 'failed',
        code: 'failed',
        provider,
        message: missingMsg,
        usageLogId,
        jobId,
      },
      400
    );
  }

  const resolvedProjectId = body.projectId || targetAccount.project_id || null;
  const mergedTrace = {
    ...prevTrace,
    mediaId,
    upscaleReqAccountId: requestedAccountId,
    upscaleUsedAccountId: targetAccount.id,
    upscaleReqProjectId: body.projectId || null,
    upscaleUsedProjectId: resolvedProjectId,
    upscaleAccTableProjectId: targetAccount.project_id || null,
  };

  try {
    const isPlenxApi = provider !== 'nanopics';
    // Giữ cố định đúng 1 tài khoản, thử lại tối đa 6 lần (PlenxAPI) / 3 lần (Nanopics) như Opzen
    const candidates = Array.from({ length: isPlenxApi ? 6 : 3 }, () => targetAccount);
    let result;
    try {
      result = await executeWithFailover(
        env,
        candidates,
        isPlenxApi ? 'plenxApiFlowUpscale' : 'triggerFlowMediaUpscale',
        (acc) =>
          isPlenxApi
            ? plenxApiFlowUpscale(env, acc, { mediaId, projectId: resolvedProjectId, targetResolution })
            : triggerFlowMediaUpscale(env, acc, { mediaId, projectId: resolvedProjectId, targetResolution }),
        { jobId, failedAccountIds: [], isPlenxApi }
      );
    } catch (upErr) {
      const errStr = String(upErr?.message || '');
      if (
        errStr.includes('400') ||
        errStr.includes('INVALID_ARGUMENT') ||
        errStr.toLowerCase().includes('không hợp lệ')
      ) {
        const traceLine = `${errStr} | ${formatTrace(targetAccount, resolvedProjectId)}`;
        if (jobId) await recordJobRetryWarning(env, jobId, traceLine);
        upErr.message = traceLine;
      }
      throw upErr;
    }

    const resultProvider = result.provider || provider;
    const resultProject = result.projectId || resolvedProjectId;

    // Kết quả trả ngay: upload base64 lên Storage rồi trả URL (giống Opzen)
    if (result.status === 'completed' && (result.imageUrl || result.base64)) {
      let resolvedUrl = result.imageUrl || null;
      // fifeUrl kiểu mới -> mirror bằng token của đúng account (giống Opzen)
      if (resolvedUrl && isUnsignedGoogleFifeUrl(resolvedUrl)) {
        const mirrored = await mirrorGoogleFifeImage(
          env,
          resolvedUrl,
          targetAccount.access_token,
          user.id,
          'upscaled'
        );
        if (mirrored) resolvedUrl = mirrored;
        else if (result.base64) resolvedUrl = null;
      }
      const finalUrl = resolvedUrl || (await persistBase64Result(env, user.id, result.base64));
      if (jobId && finalUrl) {
        await updateGenerationJob(env, jobId, { status: 'completed', result_url: finalUrl });
      }
      return jsonResponse(
        request,
        env,
        buildFlowCompletedPayload({
          taskId: result.taskId,
          provider: resultProvider,
          imageUrl: finalUrl,
          base64: finalUrl ? null : result.base64,
          mediaId: result.mediaId || mediaId,
          accountId: targetAccount.id,
          projectId: resultProject,
          debugTrace: mergedTrace,
          extra: { usageLogId, jobId },
        })
      );
    }

    if (result?.taskId) {
      await saveFlowTask(env, result.taskId, {
        userId: user.id,
        cost: skipDeduction ? 0 : upscaleCost,
        skipDeduction,
        usageLogId,
        jobId,
        provider: resultProvider,
        isUpscale: true,
        accountId: targetAccount.id,
        projectId: resultProject,
        responseProjectId: result.projectId || null,
        mediaId,
        targetResolution,
        debugTrace: mergedTrace,
        refunded: false,
      });
    }

    return jsonResponse(
      request,
      env,
      buildFlowPendingPayload({
        taskId: result.taskId,
        provider: resultProvider,
        projectId: resultProject,
        accountId: targetAccount.id,
        debugTrace: mergedTrace,
        mediaId,
        extra: { usageLogId, jobId },
      })
    );
  } catch (err) {
    if (jobId) {
      await recordJobRetryWarning(env, jobId, `[Upscale Warning] ${err?.message || 'Upscale lỗi'}`);
    }
    await refundIfCharged('Hoàn xu: lỗi khởi tạo upscale');
    const upstreamStatus = Number(err?.status || 502);
    const httpStatus = upstreamStatus === 401 || upstreamStatus === 403 ? 502 : upstreamStatus;
    return errorResponse(
      request,
      env,
      err?.message || 'Upscale ảnh thất bại.',
      httpStatus,
      { upstreamStatus, status: 'failed', provider, usageLogId, jobId }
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
