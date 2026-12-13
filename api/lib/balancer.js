/**
 * Cost Calculator, Weighted Provider Balancing, Account Pool Failover,
 * and Cron Queue Load Monitor.
 */

import {
  clearProviderBalancingOverride,
  getProviderBalancingOverride,
  getSystemFailoverFlag,
  setProviderBalancingOverride,
} from './kvStore.js';
import {
  appendJobWarning,
  countProcessingJobs,
  incrementAccountUsage,
} from './supabaseRest.js';
import { sleep } from './security.js';

export const PROVIDER_BALANCING = {
  image: {
    plenxapi: 100,
    nanopics: 0,
    hhtech: 0,
    plenxai: 0,
    tramsangtao: 0,
  },
  image_2k: {
    nanopics: 100,
    plenxapi: 0,
    hhtech: 0,
    plenxai: 0,
    tramsangtao: 0,
  },
  image_4k: {
    nanopics: 100,
    plenxapi: 0,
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

/**
 * Calculates credit cost strictly on server side:
 * - GPT (`modelType === 'gpt'`): gptMode === 'medium' ? 40 : 15 (x numberOfImages)
 * - Standard image: Standard=5, 1K=10, 2K=20, 4K=30 (x numberOfImages)
 */
export function calculateFlowCost(body = {}) {
  const count = Math.max(1, Math.min(8, Number(body.numberOfImages || 1)));
  const modelType = String(body.modelType || 'image').toLowerCase();

  if (modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image') {
    const gptMode = String(body.gptMode || body.quality || 'low').toLowerCase();
    const unitCost = gptMode === 'medium' || gptMode === 'high' || gptMode === 'cao cấp' ? 40 : 15;
    return unitCost * count;
  }

  const res = String(body.resolution || '1K').toUpperCase();
  let unitCost = 10;
  if (res === 'STANDARD' || res === 'STD') unitCost = 5;
  else if (res === '1K') unitCost = 10;
  else if (res === '2K') unitCost = 20;
  else if (res === '4K') unitCost = 30;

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

/**
 * Resolves upstream provider using KV failover flags, KV weight overrides,
 * and default PROVIDER_BALANCING table.
 */
export async function selectProvider(type, env, resolution = '1K') {
  const normalizedType = String(type || 'image').toLowerCase();
  const normalizedRes = String(resolution || '1K').toUpperCase();

  const isGpt =
    normalizedType === 'gpt' ||
    normalizedType === 'gpt_image' ||
    normalizedType === 'gpt-2';

  // 1. Global emergency failover switch in KV
  const emergencyFailover = await getSystemFailoverFlag(env);
  if (emergencyFailover) {
    return 'plenxai';
  }

  // Determine balancing bucket
  let bucket = 'image';
  if (isGpt) {
    bucket = 'gpt_image';
  } else if (normalizedRes === '4K') {
    bucket = 'image_4k';
  } else if (normalizedRes === '2K') {
    bucket = 'image_2k';
  }

  // 2. Check dynamic KV override first
  const kvOverride = await getProviderBalancingOverride(env);
  if (kvOverride && typeof kvOverride === 'object') {
    const overrideWeights = kvOverride[bucket] || kvOverride.all || null;
    const pickedOverride = pickWeighted(overrideWeights);
    if (pickedOverride) return pickedOverride;
  }

  // 3. Default configured weights
  const picked = pickWeighted(PROVIDER_BALANCING[bucket]);
  return picked || (isGpt ? 'plenxai' : 'plenxapi');
}

export function isRetryableUpstreamError(err, isPlenxApi = false) {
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

/**
 * Iterates through active accounts, excluding failedAccountIds.
 * Increments usage_count prior to invocation; logs retry warnings to DB without
 * failing the job; delays 1200ms between PlenxAPI retries.
 */
export async function executeWithFailover(
  env,
  accounts,
  operationName,
  callback,
  options = {}
) {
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
    // Increment usage count prior to calling upstream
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

      // Non-retryable (e.g. 400 / SAFETY) -> stop immediately
      throw err;
    }
  }

  throw lastError || new Error(`Tất cả tài khoản đều thất bại cho ${operationName}.`);
}

/**
 * Scheduled Cron handler: checks active queue load in generation_jobs.
 * If processingCount > 50, writes PROVIDER_BALANCING_OVERRIDE to shift 100% traffic
 * to backup providers; restores normal weights once queue drops <= 25.
 */
export async function runQueueHealthCron(env) {
  const processingCount = await countProcessingJobs(env);
  const existingOverride = await getProviderBalancingOverride(env);

  if (processingCount > 50) {
    const backupOverride = {
      image: { plenxai: 100, plenxapi: 0, nanopics: 0 },
      image_2k: { plenxai: 100, nanopics: 0, plenxapi: 0 },
      image_4k: { plenxai: 100, nanopics: 0, plenxapi: 0 },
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
