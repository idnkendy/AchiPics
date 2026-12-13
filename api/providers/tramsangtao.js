/**
 * Provider 5: Trạm Sáng Tạo (TST)
 * Base URL: https://api.tramsangtao.com/v1
 */

import { uploadBase64ToTempCdn } from '../lib/supabaseRest.js';

const TST_BASE = 'https://api.tramsangtao.com/v1';

function mapTstResolution(resolution = '1K') {
  const upper = String(resolution || '1K').toUpperCase();
  if (upper === '4K') return '4k';
  if (upper === '2K') return '2k';
  return '1k';
}

export async function tstGenerateImage(env, params) {
  const apiKey = String(env?.TRAMSANGTAO_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình TRAMSANGTAO_API_KEY.');
    err.status = 500;
    throw err;
  }

  const modelType = String(params.modelType || 'image').toLowerCase();
  const isGpt = modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image';
  const model = isGpt ? 'image-gpt-2' : 'nano-banana-pro';

  const uploadedUrls = [];
  if (Array.isArray(params.referenceImages)) {
    for (const img of params.referenceImages) {
      if (!img) continue;
      const raw = typeof img === 'string' ? img : img.url || img.dataUrl || img.base64;
      if (!raw) continue;
      if (/^https?:\/\//i.test(raw)) {
        uploadedUrls.push(raw.trim());
      } else {
        const publicUrl = await uploadBase64ToTempCdn(env, raw, params.userId, 'image/jpeg');
        uploadedUrls.push(publicUrl);
      }
    }
  }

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

export async function tstTaskCheck(env, taskId) {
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
