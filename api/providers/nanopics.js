/**
 * Provider 2: Nanopics V3 Flow Gateway
 * Base URL: https://flow-api.nanoai.pics/api/v3
 */

import { uploadBase64ToTempCdn } from '../lib/supabaseRest.js';

const NANOPICS_BASE = 'https://flow-api.nanoai.pics/api/v3';

async function prepareNanopicsImageUrls(env, referenceImages, userId) {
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

export async function triggerFlowMediaCreate(env, account, params) {
  const auth = String(env?.NANOPICS_V3_AUTH || '').trim();
  if (!auth) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình NANOPICS_V3_AUTH.');
    err.status = 500;
    throw err;
  }

  const imageUrls = await prepareNanopicsImageUrls(env, params.referenceImages, params.userId);

  const payload = {
    accessToken: account?.access_token || '',
    promptText: params.prompt,
    ratio: params.aspectRatio || '16:9',
    imageModel: params.imageModel || 'GEM_PIX_2',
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

export async function triggerFlowMediaUpscale(env, account, params) {
  const auth = String(env?.NANOPICS_V3_AUTH || '').trim();
  if (!auth) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình NANOPICS_V3_AUTH.');
    err.status = 500;
    throw err;
  }

  const targetResolution = String(params.targetResolution || '2K')
    .toUpperCase()
    .includes('4K')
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

/**
 * Checks Nanopics V3 task status, supporting both `data.*` and `result.media.*` schemas.
 */
export async function nanopicsV3TaskCheck(env, taskId) {
  const auth = String(env?.NANOPICS_V3_AUTH || '').trim();
  if (!auth) {
    return { status: 'failed', message: 'MISSING_API_KEY: Chưa cấu hình NANOPICS_V3_AUTH.' };
  }

  const cleanTaskId = String(taskId || '')
    .replace(/^nano_v3_img_/, '')
    .replace(/^nano_v3_/, '');

  const res = await fetch(
    `${NANOPICS_BASE}/task?taskId=${encodeURIComponent(cleanTaskId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${auth}`,
      },
    }
  );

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
