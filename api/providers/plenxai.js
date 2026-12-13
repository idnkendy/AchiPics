/**
 * Provider 6: PlenxAI Developer API
 * Base URL: https://plenxai.com/api/v1/developer
 * Supports rotating comma-separated API keys on 401/404.
 */

import { uploadBase64ToTempCdn } from '../lib/supabaseRest.js';

const PLENXAI_BASE = 'https://plenxai.com/api/v1/developer';

function getPlenxAiKeyPool(env) {
  const raw = String(env?.PLENXAI_API_KEY || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

export async function plenxAiGenerateImage(env, params) {
  const keys = getPlenxAiKeyPool(env);
  if (keys.length === 0) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình PLENXAI_API_KEY.');
    err.status = 500;
    throw err;
  }

  const modelType = String(params.modelType || 'image').toLowerCase();
  const isGpt = modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image';
  const model = isGpt ? 'gpt-image-2' : 'nano-banana-pro';

  const referencesUrls = [];
  if (Array.isArray(params.referenceImages)) {
    for (const img of params.referenceImages) {
      if (!img) continue;
      const raw = typeof img === 'string' ? img : img.url || img.dataUrl || img.base64;
      if (!raw) continue;
      if (/^https?:\/\//i.test(raw)) {
        referencesUrls.push(raw.trim());
      } else {
        const publicUrl = await uploadBase64ToTempCdn(env, raw, params.userId, 'image/jpeg');
        referencesUrls.push(publicUrl);
      }
    }
  }

  const payload = {
    prompt: params.prompt,
    model,
    resolution: String(params.resolution || '1K').toLowerCase(),
    aspect_ratio: params.aspectRatio || '16:9',
    references_urls: referencesUrls,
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
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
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
      data?.error || data?.message || `PlenxAI generate HTTP ${res.status}`
    );
    lastError.status = res.status;

    if (res.status === 401 || res.status === 404 || res.status === 429) {
      continue;
    }
    break;
  }

  throw lastError || new Error('PlenxAI generate failed.');
}

/**
 * Checks PlenxAI task status across the configured API key pool,
 * automatically rotating on 401 or 404 responses.
 */
export async function plenxAiTaskCheck(env, taskId) {
  const keys = getPlenxAiKeyPool(env);
  if (keys.length === 0) {
    return { status: 'failed', message: 'MISSING_API_KEY: Chưa cấu hình PLENXAI_API_KEY.' };
  }

  const cleanTaskId = String(taskId || '').replace(/^plx_/, '');
  let lastStatus = 500;
  let lastMessage = 'PlenxAI check failed';

  for (let i = 0; i < keys.length; i++) {
    const apiKey = keys[i];
    const res = await fetch(
      `${PLENXAI_BASE}/status/${encodeURIComponent(cleanTaskId)}`,
      {
        method: 'GET',
        headers: {
          'X-API-Key': apiKey,
        },
      }
    );

    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 404) {
      lastStatus = res.status;
      lastMessage = data?.error || data?.message || `PlenxAI HTTP ${res.status}`;
      continue;
    }

    if (!res.ok) {
      return {
        status: 'failed',
        httpStatus: res.status,
        message: data?.error || data?.message || `PlenxAI check HTTP ${res.status}`,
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
