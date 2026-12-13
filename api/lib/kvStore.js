/**
 * KV Store Abstraction for Cloudflare Workers (env.FLOW_KV).
 * Manages all required keys and TTLs:
 * - idempotency:{userId}:{key} (TTL 3600s)
 * - auth_usage:{usageLogId} (TTL 3600s)
 * - free_upscale:{jobId} (TTL 86400s)
 * - flow_task:{taskId} (TTL 86400s)
 * - oai_task:{taskKey} (TTL 86400s)
 * - PROVIDER_BALANCING_OVERRIDE
 * - SYSTEM_FAILOVER_TO_PLENXAI
 */

const TTL_1H = 3600;
const TTL_24H = 86400;

function getKv(env) {
  return env?.FLOW_KV || env?.KV || null;
}

export async function kvGetJson(env, key) {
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

export async function kvPutJson(env, key, value, ttlSeconds) {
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

export async function kvGetText(env, key) {
  const kv = getKv(env);
  if (!kv) return null;
  try {
    return await kv.get(key);
  } catch {
    return null;
  }
}

export async function kvPutText(env, key, value, ttlSeconds) {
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

export async function kvDelete(env, key) {
  const kv = getKv(env);
  if (!kv) return false;
  try {
    await kv.delete(key);
    return true;
  } catch {
    return false;
  }
}

// ─── 1. Idempotency (TTL 3600s) ──────────────────────────────────────────────

export async function checkIdempotency(env, userId, idempotencyKey) {
  if (!userId || !idempotencyKey) return null;
  const key = `idempotency:${userId}:${idempotencyKey}`;
  return kvGetJson(env, key);
}

export async function saveIdempotency(env, userId, idempotencyKey, responsePayload) {
  if (!userId || !idempotencyKey) return false;
  const key = `idempotency:${userId}:${idempotencyKey}`;
  return kvPutJson(env, key, responsePayload, TTL_1H);
}

// ─── 2. Auth Usage Verification for skipDeduction (TTL 3600s) ────────────────

export async function saveAuthUsage(env, usageLogId, userId) {
  if (!usageLogId || !userId) return false;
  return kvPutText(env, `auth_usage:${usageLogId}`, userId, TTL_1H);
}

export async function verifyAuthUsage(env, usageLogId, userId) {
  if (!usageLogId || !userId) return false;
  const storedUserId = await kvGetText(env, `auth_usage:${usageLogId}`);
  return storedUserId === userId;
}

// ─── 3. Free Upscale Rate Limit per 2K/4K Job (TTL 86400s) ───────────────────

export async function checkAndIncrementFreeUpscale(env, jobId, maxFreeAttempts = 2) {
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

// ─── 4. Flow Task State & Auto-Refund Guard (TTL 86400s) ─────────────────────

export async function saveFlowTask(env, taskId, taskData) {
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

export async function getFlowTask(env, taskId) {
  if (!taskId) return null;
  return kvGetJson(env, `flow_task:${taskId}`);
}

export async function markFlowTaskRefunded(env, taskId, existingTaskData) {
  if (!taskId || !existingTaskData) return false;
  return saveFlowTask(env, taskId, {
    ...existingTaskData,
    refunded: true,
  });
}

// ─── 5. Sync Provider Result Cache (OpenAI / HHTech, TTL 86400s) ─────────────

export async function saveOaiTask(env, taskKey, resultData) {
  if (!taskKey) return false;
  return kvPutJson(env, `oai_task:${taskKey}`, resultData, TTL_24H);
}

export async function getOaiTask(env, taskKey) {
  if (!taskKey) return null;
  return kvGetJson(env, `oai_task:${taskKey}`);
}

// ─── 6. Dynamic Failover & Provider Balancing Override ───────────────────────

export async function getSystemFailoverFlag(env) {
  const val = await kvGetText(env, 'SYSTEM_FAILOVER_TO_PLENXAI');
  return val === 'true';
}

export async function getProviderBalancingOverride(env) {
  return kvGetJson(env, 'PROVIDER_BALANCING_OVERRIDE');
}

export async function setProviderBalancingOverride(env, overrideConfig, ttlSeconds = 900) {
  return kvPutJson(env, 'PROVIDER_BALANCING_OVERRIDE', overrideConfig, ttlSeconds);
}

export async function clearProviderBalancingOverride(env) {
  return kvDelete(env, 'PROVIDER_BALANCING_OVERRIDE');
}
