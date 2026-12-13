/**
 * Provider 4: OpenAI Direct (Sync Fast-Path & GPT Fallback)
 * - POST https://api.openai.com/v1/images/edits (FormData) or /generations (JSON)
 * - Auto-strips `quality` and retries immediately if error mentions "quality" or "Unknown parameter"
 * - Uploads b64_json to Storage and caches in KV `oai_task:{taskId}`
 */

import { saveOaiTask } from '../lib/kvStore.js';
import {
  base64ToUint8Array,
  parseDataUrlOrBase64,
  validateExternalImageUrl,
} from '../lib/security.js';
import { uploadBase64ToTempCdn } from '../lib/supabaseRest.js';

const OPENAI_IMAGES_BASE = 'https://api.openai.com/v1/images';

function mapOpenAiSize(aspectRatio = '1:1') {
  if (aspectRatio === '16:9' || aspectRatio === '4:3') return '1536x1024';
  if (aspectRatio === '9:16' || aspectRatio === '3:4') return '1024x1536';
  return '1024x1024';
}

async function resolveImageBlob(env, img) {
  const raw = typeof img === 'string' ? img : img?.dataUrl || img?.base64 || img?.url;
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    const check = validateExternalImageUrl(raw, env);
    if (!check.valid) throw new Error(check.reason);
    const res = await fetch(check.url);
    if (!res.ok) throw new Error(`Không tải được ảnh tham chiếu (${res.status})`);
    return res.blob();
  }

  const { base64, mimeType } = parseDataUrlOrBase64(raw, 'image/png');
  return new Blob([base64ToUint8Array(base64)], { type: mimeType });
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

export async function openaiDirectGenerate(env, params) {
  const apiKey = String(env?.OPENAI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('MISSING_API_KEY: Chưa cấu hình OPENAI_API_KEY.');
    err.status = 500;
    throw err;
  }

  let response = await sendOpenAiRequest(env, apiKey, params, true);

  if (!response.ok) {
    const errMsg = String(
      response.data?.error?.message || response.data?.error || ''
    );
    if (errMsg.includes('quality') || errMsg.includes('Unknown parameter')) {
      // Strip quality field and retry immediately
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
