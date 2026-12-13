/**
 * Provider 3: HHTech (Sync Fast-Path)
 * - Retry 3 times with 1500ms delay
 * - Size map (Nano Banana): 1:1->2048x2048, 16:9->2048x1152, 9:16->1152x2048, 4:3->2048x1536, 3:4->1536x2048
 * - Models: gemini-3-pro-image-2k / gemini-3-pro-image-4k or gpt-image-2 (quality: "low"|"medium")
 * - Uploads b64_json immediately to temp-cdn and returns status: 'completed' with taskId: "hht_..."
 */

import { saveOaiTask } from '../lib/kvStore.js';
import {
  base64ToUint8Array,
  parseDataUrlOrBase64,
  sleep,
  validateExternalImageUrl,
} from '../lib/security.js';
import { uploadBase64ToTempCdn } from '../lib/supabaseRest.js';

const HHTECH_BASE = 'https://hhtechapi.com/v1/images';

const HHTECH_SIZE_MAP = {
  '1:1': '2048x2048',
  '16:9': '2048x1152',
  '9:16': '1152x2048',
  '4:3': '2048x1536',
  '3:4': '1536x2048',
};

function resolveHhTechModel(params) {
  const modelType = String(params.modelType || 'image').toLowerCase();
  if (modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image') {
    return 'gpt-image-2';
  }
  const res = String(params.resolution || '2K').toUpperCase();
  if (res === '4K') return 'gemini-3-pro-image-4k';
  return 'gemini-3-pro-image-2k';
}

function resolveHhTechQuality(params) {
  const q = String(params.gptMode || params.quality || 'low').toLowerCase();
  if (q === 'medium' || q === 'high' || q === 'cao cấp') return 'medium';
  return 'low';
}

async function resolveImageBlob(env, img) {
  const raw = typeof img === 'string' ? img : img?.dataUrl || img?.base64 || img?.url;
  if (!raw) return null;

  if (/^https?:\/\//i.test(raw)) {
    const check = validateExternalImageUrl(raw, env);
    if (!check.valid) throw new Error(check.reason);
    const r = await fetch(check.url);
    if (!r.ok) throw new Error(`Không thể tải ảnh tham chiếu (${r.status})`);
    const blob = await r.blob();
    return blob;
  }

  const { base64, mimeType } = parseDataUrlOrBase64(raw, 'image/png');
  const bytes = base64ToUint8Array(base64);
  return new Blob([bytes], { type: mimeType });
}

export async function hhtechSyncGenerate(env, params) {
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
        // Fail fast on 400 safety/invalid argument
        if (res.status === 400) throw err;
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
