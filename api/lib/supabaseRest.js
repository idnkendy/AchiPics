/**
 * Supabase REST / Auth / RPC / Storage helper built purely on Web Fetch API
 * so it works identically on Cloudflare Workers and Node.js 22.
 */

import {
  base64ToUint8Array,
  isValidUuid,
  mimeTypeToExtension,
  parseDataUrlOrBase64,
  sleep,
} from './security.js';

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

/**
 * Verifies Supabase JWT from Authorization: Bearer <token> via /auth/v1/user
 */
export async function verifySupabaseJwt(request, env) {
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

/**
 * Deducts (cost > 0) or refunds (cost < 0) user credits via Supabase RPC
 * `deduct_credits` / `refund_credits`, returning { success, usageLogId, credits }.
 */
export async function deductUserCredit(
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

/**
 * Checks whether a job is owned by userId and has sufficient paid cost
 * (fallback authorization check for /flow-upscale skipDeduction).
 */
export async function isPaidJobOwnedBy(env, jobId, userId, minCost = 0) {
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
    if (!job) return false;
    return Boolean(job.usage_log_id) && Number(job.cost || 0) >= Number(minCost || 0);
  } catch {
    return false;
  }
}

export async function updateGenerationJob(env, jobId, patch) {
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

/**
 * Appends retry warnings to generation_jobs.error_message without marking status='failed'.
 */
export async function appendJobWarning(env, jobId, warningLine) {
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

export async function countProcessingJobs(env) {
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

// ─── Account Pool Rotation (`video_accounts`) ────────────────────────────────

export async function resetAllUsageCounts(env) {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey) return false;

  try {
    const res = await fetch(`${url}/rest/v1/rpc/reset_video_account_usage`, {
      method: 'POST',
      headers: serviceHeaders(env),
      body: JSON.stringify({}),
    });
    if (res.ok) return true;

    // Fallback direct PATCH if RPC not installed yet
    const patchRes = await fetch(
      `${url}/rest/v1/video_accounts?is_active=eq.true`,
      {
        method: 'PATCH',
        headers: serviceHeaders(env, { Prefer: 'return=minimal' }),
        body: JSON.stringify({ usage_count: 0, updated_at: new Date().toISOString() }),
      }
    );
    return patchRes.ok;
  } catch {
    return false;
  }
}

export async function incrementAccountUsage(env, accountId) {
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

export async function getAccountById(env, accountId) {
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

/**
 * Fetches active accounts from `video_accounts` with `usage_count < usage_limit`,
 * sorted ascending by usage_count with light random jitter.
 * Automatically calls resetAllUsageCounts() if entire pool reached quota.
 */
export async function getAllAccounts(env, ignoreQuota = false, accountType = 'image') {
  const { url, serviceKey } = getSupabaseEnv(env);
  if (!url || !serviceKey) return [];

  const fetchActive = async () => {
    const res = await fetch(
      `${url}/rest/v1/video_accounts?is_active=eq.true&select=*`,
      { headers: serviceHeaders(env) }
    );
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
    : allActive.filter(
        (acc) => Number(acc.usage_count || 0) < Number(acc.usage_limit || 50)
      );

  if (eligible.length === 0 && !ignoreQuota) {
    await resetAllUsageCounts(env);
    allActive = await fetchActive();
    eligible = allActive;
  }

  // Sort ascending by usage_count + slight random jitter to spread concurrent load
  return eligible
    .map((acc) => ({
      acc,
      score: Number(acc.usage_count || 0) + Math.random() * 2.5,
    }))
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.acc);
}

// ─── Storage Uploads (`assets` & `temp-cdn`) ─────────────────────────────────

export async function uploadBytesToSupabaseStorage(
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
      // Exponential backoff: 500ms * 2^(attempt - 1) -> 500ms, 1000ms
      await sleep(500 * Math.pow(2, attempt - 1));
    }
  }

  throw lastError || new Error('Upload lên Supabase Storage thất bại.');
}

export async function uploadBase64ToTempCdn(env, base64OrDataUrl, userId = 'anon', fallbackMime = 'image/jpeg') {
  const { base64, mimeType } = parseDataUrlOrBase64(base64OrDataUrl, fallbackMime);
  const bytes = base64ToUint8Array(base64);
  const ext = mimeTypeToExtension(mimeType);
  const rand = Math.random().toString(36).slice(2, 10);
  const safeUser = String(userId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '');
  const path = `${safeUser}/${Date.now()}_${rand}.${ext}`;
  return uploadBytesToSupabaseStorage(env, 'temp-cdn', path, bytes, mimeType, 3);
}
