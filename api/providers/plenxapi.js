/**
 * Provider 1: PlenxAPI Flow Gateway
 * Base URL: https://api.plenxapi.com/v1/flow
 */

import { parseDataUrlOrBase64 } from '../lib/security.js';
import { uploadBase64ToTempCdn } from '../lib/supabaseRest.js';

const PLENXAPI_BASE = 'https://api.plenxapi.com/v1/flow';

export function mapPlenxApiModel(imageModel = '') {
  const upper = String(imageModel || '').toUpperCase();
  if (upper.includes('HARBOR_SEAL')) return 'HARBOR_SEAL';
  if (upper.includes('NARWHAL') || upper.includes('BELUGA') || upper.includes('BANANA 2')) {
    return 'BELUGA';
  }
  return 'GEM_PIX_2';
}

export function mapPlenxApiAspectRatio(aspectRatio = '16:9') {
  const ratio = String(aspectRatio || '16:9').trim();
  if (ratio === '1:1' || ratio.toUpperCase() === 'SQUARE') {
    return 'IMAGE_ASPECT_RATIO_SQUARE';
  }
  if (ratio === '9:16' || ratio === '3:4' || ratio.toUpperCase() === 'PORTRAIT') {
    return 'IMAGE_ASPECT_RATIO_PORTRAIT';
  }
  return 'IMAGE_ASPECT_RATIO_LANDSCAPE';
}

/**
 * Prepares reference images by uploading to Supabase `temp-cdn` (3 retries with
 * exponential backoff 500ms * 2^(attempt-1)). Falls back to `{ base64, mimeType }`
 * if all 3 upload attempts fail.
 */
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
      // All 3 upload attempts failed -> fallback inline base64 + mimeType
      prepared.push({ base64, mimeType });
    }
  }

  return prepared.length > 0 ? prepared : undefined;
}

export async function plenxApiFlowGenerate(env, account, params) {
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

  const payload = {
    projectId,
    accessToken,
    promptText: params.prompt,
    imageModel: mapPlenxApiModel(params.imageModel),
    aspectRatio: mapPlenxApiAspectRatio(params.aspectRatio),
    ...(params.seed !== undefined && params.seed !== null ? { seed: Number(params.seed) } : {}),
    ...(referenceImages ? { referenceImages } : {}),
  };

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

  const rawTaskId =
    data?.taskId || data?.data?.taskId || data?.id || data?.data?.id || '';
  const responseProjectId =
    data?.projectId || data?.data?.projectId || projectId || null;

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

export async function plenxApiFlowUpscale(env, account, params) {
  const apiKey = String(env?.PLENXAPI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình PLENXAPI_API_KEY.');
    err.status = 500;
    throw err;
  }

  const targetRes =
    String(params.targetResolution || '2K').toUpperCase().includes('4K')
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

export async function plenxApiTaskCheck(env, taskId) {
  const apiKey = String(env?.PLENXAPI_API_KEY || '').trim();
  if (!apiKey) {
    return { status: 'failed', message: 'MISSING_API_KEY: Chưa cấu hình PLENXAPI_API_KEY.' };
  }

  const cleanTaskId = String(taskId || '')
    .replace(/^plxapi_img_/, '')
    .replace(/^plxapi_upscale_/, '');

  const res = await fetch(
    `${PLENXAPI_BASE}/task?taskId=${encodeURIComponent(cleanTaskId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    }
  );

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
      media?.url ||
      media?.imageUrl ||
      media?.fifeUrl ||
      inner?.url ||
      inner?.imageUrl ||
      null;
    const base64 =
      media?.encodedImage ||
      media?.rawBytes ||
      inner?.encodedImage ||
      inner?.rawBytes ||
      null;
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
