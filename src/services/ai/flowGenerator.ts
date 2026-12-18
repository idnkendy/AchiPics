/**
 * Core AI Image Generation Pipeline (`generateFlowImage` & `generateImage`):
 * - Sanitizes prompt via `sanitizePromptText`
 * - Normalizes input/ref images via `resizeAndCropImage` (nocrop, 1280px Standard / 2048px Pro)
 * - Dispatches `POST /flow-create` (handles Fast-Path completed immediately)
 * - Polls `POST /flow-check` every 5s (max 120 attempts = 10 min)
 * - Grace Period 120s for transient network/503 errors
 * - Fail-Fast on 400 / INVALID_ARGUMENT / SAFETY / UPLOAD FAILED -> throws SAFETY_POLICY_VIOLATION
 * - Account Retry on `retry_needed` / 429 / 401 -> appends `failedAccountId` and re-calls
 *   `POST /flow-create` with `skipDeduction: true` (max 6x for PlenxAPI, 3x for others)
 * - Decodes base64 via 5KB chunk `base64ToBlobUrl` & crops `4:3`/`3:4` via `cropImageToRatio`
 * - Automatic 2K/4K Upscale via `POST /flow-upscale` (preserving accountId & projectId)
 *   polling every 6s (max 60 attempts); falls back safely to 1K image on upscale error.
 */

import { ApiRequestError, fetchJson } from './apiClient';
import {
  base64ToBlobUrl,
  cropImageToRatio,
  resizeAndCropImage,
} from './imageProcessing';
import {
  appendClientJobWarning,
  GptMode,
  ImageResolution,
  ModelKind,
} from './jobService';
import { sanitizePromptText } from './promptSanitizer';
import {
  clampResolutionForVersion,
  getNanoBananaCost,
  getNanoBananaVersion,
  getNanoThinkingLevel,
  NanoBananaVersion,
  NanoThinkingLevel,
  needsUpscaleStep,
} from './imagePricing';

export const SAFETY_POLICY_VIOLATION = 'SAFETY_POLICY_VIOLATION';

const POLL_INTERVAL_MS = 5000;
const MAX_POLL_ATTEMPTS = 120; // 10 minutes
const GRACE_PERIOD_MS = 120_000; // 120 seconds

const UPSCALE_POLL_INTERVAL_MS = 6000;
const MAX_UPSCALE_POLL_ATTEMPTS = 60; // 6 minutes

const NON_UPSCALE_PROVIDERS = new Set([
  'gpt',
  'hhtech',
  'openai',
  'tst',
  'tramsangtao',
  'plenxai',
]);

export interface GenerateFlowImageParams {
  prompt: string;
  modelType: ModelKind;
  resolution: ImageResolution;
  gptMode?: GptMode;
  aspectRatio: string;
  imageModel?: string;
  sourceImage?: string | null;
  referenceImages?: string[];
  jobId?: string;
  usageLogId?: string | null;
  skipDeduction?: boolean;
  idempotencyKey?: string;
  cost?: number;
  seed?: number;
  nanoBananaVersion?: NanoBananaVersion;
  thinkingLevel?: NanoThinkingLevel;
  signal?: AbortSignal;
  onStatusChange?: (stageText: string) => void;
  onUsageLogId?: (usageLogId: string) => void;
}

export interface GeneratedImageResult {
  imageUrl: string;
  provider: string;
  taskId: string;
  accountId?: string | null;
  projectId?: string | null;
  mediaId?: string | null;
  upscaled: boolean;
  upscaleWarning?: string | null;
}

interface FlowCreateResponse {
  success: boolean;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  provider: string;
  taskId: string;
  imageUrl?: string | null;
  base64?: string | null;
  mediaId?: string | null;
  accountId?: string | null;
  projectId?: string | null;
  responseProjectId?: string | null;
  usageLogId?: string | null;
  jobId?: string | null;
  debugTrace?: Record<string, any> | null;
  code?: string;
  isRetryable?: boolean;
  failedAccountId?: string | null;
  message?: string;
}

interface FlowCheckResponse {
  success: boolean;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  provider?: string;
  imageUrl?: string | null;
  base64?: string | null;
  mediaId?: string | null;
  accountId?: string | null;
  projectId?: string | null;
  taskId?: string;
  debugTrace?: Record<string, any> | null;
  code?: string;
  isRetryable?: boolean;
  failedAccountId?: string | null;
  refunded?: boolean;
  message?: string;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('ABORTED'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new Error('ABORTED'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isFailFastSafetyError(_status: number | undefined, message: string): boolean {
  const upper = String(message || '').toUpperCase();
  return (
    upper.includes('INVALID_ARGUMENT') ||
    upper.includes('SAFETY') ||
    upper.includes('UPLOAD FAILED') ||
    upper.includes('POLICY_VIOLATION') ||
    upper.includes('PROHIBITED')
  );
}

function isRetryableAccountError(
  status: number | undefined,
  code: string | undefined,
  message: string
): boolean {
  if (code === 'retry_needed') return true;
  if (status === 429 || status === 401) return true;
  const upper = String(message || '').toUpperCase();
  return (
    upper.includes('RETRY_NEEDED') ||
    upper.includes('429') ||
    upper.includes('401') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('RATE LIMIT') ||
    upper.includes('TOKEN HẾT HẠN')
  );
}

function isTransientNetworkOr503(err: any): boolean {
  if (err instanceof ApiRequestError) {
    return err.status === 503 || err.status === 502 || err.status === 504 || err.status === 0;
  }
  const msg = String(err?.message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('503')
  );
}

async function resolveResultImageUrl(
  imageUrl: string | null | undefined,
  base64: string | null | undefined,
  aspectRatio: string
): Promise<string> {
  let resolved = imageUrl || '';
  if (!resolved && base64) {
    resolved = base64ToBlobUrl(base64, 'image/png');
  }
  if (!resolved) {
    throw new Error('Provider hoàn tất nhưng không trả về URL hoặc dữ liệu ảnh.');
  }

  // Exact pixel ratio crop for 4:3 and 3:4
  if (aspectRatio === '4:3' || aspectRatio === '3:4') {
    resolved = await cropImageToRatio(resolved, aspectRatio);
  }
  return resolved;
}

async function runFlowUpscaleStep(params: {
  mediaId: string;
  targetResolution: '2K' | '4K' | '8K';
  provider: string;
  accountId: string | null;
  projectId: string | null;
  jobId?: string;
  usageLogId?: string | null;
  cost?: number;
  aspectRatio: string;
  nanoBananaVersion: NanoBananaVersion;
  debugTrace?: Record<string, any> | null;
  signal?: AbortSignal;
  onStatusChange?: (stageText: string) => void;
}): Promise<string> {
  params.onStatusChange?.(`Đang nâng cấp độ phân giải ${params.targetResolution}...`);

  const upscaleInit = await fetchJson<FlowCreateResponse>('/flow-upscale', {
    method: 'POST',
    signal: params.signal,
    body: {
      action: 'flow_upscale',
      mediaId: params.mediaId,
      targetResolution: params.targetResolution,
      provider: params.provider,
      accountId: params.accountId,
      projectId: params.projectId,
      jobId: params.jobId || null,
      usageLogId: params.usageLogId || null,
      nanoBananaVersion: params.nanoBananaVersion,
      imageModelName: params.nanoBananaVersion === 'nb2' ? 'BELUGA' : undefined,
      debugTrace: params.debugTrace || undefined,
      skipDeduction: true,
      cost:
        params.cost || getNanoBananaCost(params.targetResolution, params.nanoBananaVersion),
    },
  });

  if (upscaleInit.status === 'completed' && (upscaleInit.imageUrl || upscaleInit.base64)) {
    return resolveResultImageUrl(upscaleInit.imageUrl, upscaleInit.base64, params.aspectRatio);
  }

  if (!upscaleInit.taskId) {
    throw new Error('Upscale không trả về taskId hợp lệ.');
  }

  const startedAt = Date.now();
  for (let attempt = 1; attempt <= MAX_UPSCALE_POLL_ATTEMPTS; attempt++) {
    await wait(UPSCALE_POLL_INTERVAL_MS, params.signal);

    let check: FlowCheckResponse;
    try {
      check = await fetchJson<FlowCheckResponse>('/flow-check', {
        method: 'POST',
        signal: params.signal,
        body: {
          action: 'flow_check',
          taskId: upscaleInit.taskId,
          jobId: params.jobId || null,
          accountId: params.accountId,
          projectId: upscaleInit.projectId || params.projectId,
        },
      });
    } catch (err) {
      if (Date.now() - startedAt < GRACE_PERIOD_MS && isTransientNetworkOr503(err)) {
        continue;
      }
      throw err;
    }

    if (check.status === 'completed') {
      return resolveResultImageUrl(check.imageUrl, check.base64, params.aspectRatio);
    }

    if (check.status === 'failed') {
      throw new Error(check.message || 'Upscale thất bại từ máy chủ upstream.');
    }
  }

  throw new Error('Upscale vượt quá thời gian chờ tối đa.');
}

/**
 * Generates a single image through the Cloudflare Worker resilient pipeline.
 */
export async function generateFlowImage(
  params: GenerateFlowImageParams
): Promise<GeneratedImageResult> {
  const cleanPrompt = sanitizePromptText(params.prompt);
  if (!cleanPrompt) {
    throw new Error('Vui lòng nhập mô tả Prompt trước khi tạo ảnh.');
  }

  // Normalize input images on Canvas: 2048px for all Nano Banana / GPT requests
  const maxDim = 2048;
  const nanoVersion: NanoBananaVersion =
    params.modelType === 'gpt' ? 'nb3' : params.nanoBananaVersion || getNanoBananaVersion();
  const effectiveResolution = clampResolutionForVersion(params.resolution, nanoVersion);
  const thinkingLevel: NanoThinkingLevel =
    params.thinkingLevel || getNanoThinkingLevel();
  const rawInputs: string[] = [];
  if (params.sourceImage) rawInputs.push(params.sourceImage);
  if (Array.isArray(params.referenceImages)) {
    rawInputs.push(...params.referenceImages.filter(Boolean));
  }

  const normalizedReferences = await Promise.all(
    rawInputs.map((img) =>
      resizeAndCropImage(img, {
        fitMode: 'nocrop',
        maxDim,
      })
    )
  );

  const failedAccountIds: string[] = [];
  let currentUsageLogId = params.usageLogId || null;
  let attemptCount = 0;
  let maxAccountRetries = 3;

  while (attemptCount <= maxAccountRetries) {
    if (params.signal?.aborted) {
      throw new Error('ABORTED');
    }

    attemptCount += 1;
    const isRetryAttempt = attemptCount > 1;
    params.onStatusChange?.(
      isRetryAttempt
        ? `Đang chuyển luồng xử lý dự phòng (lần ${attemptCount})...`
        : 'Đang gửi yêu cầu tới máy chủ render...'
    );

    let createRes: FlowCreateResponse;
    try {
      createRes = await fetchJson<FlowCreateResponse>('/flow-create', {
        method: 'POST',
        signal: params.signal,
        body: {
          action: 'flow_media_create',
          prompt: cleanPrompt,
          modelType: params.modelType,
          resolution: effectiveResolution,
          gptMode: params.gptMode || 'low',
          aspectRatio: params.aspectRatio,
          imageModel:
            params.modelType !== 'gpt' && nanoVersion === 'nb2'
              ? 'BELUGA'
              : params.imageModel || 'GEM_PIX_2',
          nanoBananaVersion: params.modelType === 'gpt' ? undefined : nanoVersion,
          thinkingLevel:
            params.modelType === 'gpt' || nanoVersion === 'nb2' ? undefined : thinkingLevel,
          numberOfImages: 1,
          referenceImages: normalizedReferences,
          jobId: params.jobId || null,
          usageLogId: currentUsageLogId,
          skipDeduction: isRetryAttempt ? true : Boolean(params.skipDeduction),
          idempotencyKey: isRetryAttempt ? undefined : params.idempotencyKey,
          failedAccountIds,
          seed: params.seed,
        },
      });
    } catch (err: any) {
      const status = err instanceof ApiRequestError ? err.status : undefined;
      const code = err instanceof ApiRequestError ? err.code : undefined;
      const msg = err?.message || 'Lỗi tạo tác vụ render.';

      if (isFailFastSafetyError(status, msg)) {
        const safetyErr = new Error(SAFETY_POLICY_VIOLATION);
        (safetyErr as any).code = SAFETY_POLICY_VIOLATION;
        (safetyErr as any).detail = msg;
        throw safetyErr;
      }

      const providerFromErr = err?.payload?.provider || '';
      if (providerFromErr === 'plenxapi') {
        maxAccountRetries = 6;
      }

      if (
        isRetryableAccountError(status, code, msg) &&
        attemptCount <= maxAccountRetries &&
        currentUsageLogId
      ) {
        if (err?.payload?.failedAccountId) {
          failedAccountIds.push(err.payload.failedAccountId);
        }
        await wait(1200, params.signal);
        continue;
      }

      if (err?.payload?.refunded !== undefined) {
        (err as any).backendRefunded = Boolean(err.payload.refunded);
      }
      if (err?.payload?.usageLogId) {
        (err as any).usageLogId = err.payload.usageLogId;
      }

      throw err;
    }

    if (createRes.usageLogId) {
      currentUsageLogId = createRes.usageLogId;
      params.onUsageLogId?.(createRes.usageLogId);
    }

    const provider = String(createRes.provider || 'plenxapi').toLowerCase();
    if (provider === 'plenxapi') {
      maxAccountRetries = 6;
    }

    let finalImageUrl: string | null = null;
    let mediaId: string | null = createRes.mediaId || null;
    let accountId: string | null = createRes.accountId || null;
    let projectId: string | null =
      createRes.responseProjectId || createRes.projectId || null;
    let debugTrace: Record<string, any> = { ...(createRes.debugTrace || {}) };
    if (createRes.jobId && !params.jobId) {
      params.jobId = createRes.jobId;
    }
    let pollTaskId = createRes.taskId;

    // Fast-Path (HHTech / OpenAI Direct / Immediate response)
    if (createRes.status === 'completed' && (createRes.imageUrl || createRes.base64)) {
      finalImageUrl = await resolveResultImageUrl(
        createRes.imageUrl,
        createRes.base64,
        params.aspectRatio
      );
    } else {
      // Async Polling Loop: every 5s, max 120 attempts (10 minutes)
      params.onStatusChange?.('AI đang kết xuất phối cảnh...');
      const pollStartedAt = Date.now();
      let needAccountRetry = false;

      for (let pollAttempt = 1; pollAttempt <= MAX_POLL_ATTEMPTS; pollAttempt++) {
        await wait(POLL_INTERVAL_MS, params.signal);

        let checkRes: FlowCheckResponse;
        try {
          checkRes = await fetchJson<FlowCheckResponse>('/flow-check', {
            method: 'POST',
            signal: params.signal,
            body: {
              action: 'flow_check',
              taskId: pollTaskId,
              jobId: params.jobId || null,
              accountId,
              projectId,
            },
          });
        } catch (pollErr: any) {
          const status = pollErr instanceof ApiRequestError ? pollErr.status : undefined;
          const msg = pollErr?.message || '';

          // Fail-Fast on 400 / SAFETY / INVALID_ARGUMENT
          if (isFailFastSafetyError(status, msg)) {
            const safetyErr = new Error(SAFETY_POLICY_VIOLATION);
            (safetyErr as any).code = SAFETY_POLICY_VIOLATION;
            (safetyErr as any).detail = msg;
            throw safetyErr;
          }

          // Grace Period 120s: ignore transient network or 503 errors
          if (Date.now() - pollStartedAt < GRACE_PERIOD_MS && isTransientNetworkOr503(pollErr)) {
            continue;
          }

          if (isRetryableAccountError(status, pollErr?.code, msg)) {
            if (accountId && !failedAccountIds.includes(accountId)) {
              failedAccountIds.push(accountId);
            }
            needAccountRetry = true;
            break;
          }

          throw pollErr;
        }

        // Backend có thể chuyển sang task mới (giống Opzen: đổi taskId khi auto-retry)
        if (checkRes.taskId && checkRes.taskId !== pollTaskId && checkRes.status !== 'failed') {
          pollTaskId = checkRes.taskId;
        }

        if (checkRes.status === 'completed') {
          mediaId = checkRes.mediaId || mediaId;
          accountId = checkRes.accountId || accountId;
          projectId = checkRes.projectId || projectId;
          if (checkRes.debugTrace && typeof checkRes.debugTrace === 'object') {
            debugTrace = { ...debugTrace, ...checkRes.debugTrace };
          }
          finalImageUrl = await resolveResultImageUrl(
            checkRes.imageUrl,
            checkRes.base64,
            params.aspectRatio
          );
          break;
        }

        if (checkRes.status === 'failed') {
          const errMsg = checkRes.message || 'Tác vụ tạo ảnh thất bại.';

          if (isFailFastSafetyError(undefined, errMsg)) {
            const safetyErr = new Error(SAFETY_POLICY_VIOLATION);
            (safetyErr as any).code = SAFETY_POLICY_VIOLATION;
            (safetyErr as any).detail = errMsg;
            throw safetyErr;
          }

          if (
            checkRes.code === 'retry_needed' ||
            checkRes.isRetryable ||
            isRetryableAccountError(undefined, checkRes.code, errMsg)
          ) {
            const badAcc = checkRes.failedAccountId || accountId;
            if (badAcc && !failedAccountIds.includes(badAcc)) {
              failedAccountIds.push(badAcc);
            }
            needAccountRetry = true;
            break;
          }

          const terminalErr = new Error(errMsg);
          (terminalErr as any).backendRefunded = Boolean(checkRes.refunded);
          throw terminalErr;
        }
      }

      if (needAccountRetry) {
        if (attemptCount <= maxAccountRetries && currentUsageLogId) {
          continue;
        }
        throw new Error('Hệ thống đang quá tải sau nhiều lần chuyển tài khoản. Vui lòng thử lại.');
      }

      if (!finalImageUrl) {
        throw new Error('Quá thời gian chờ phản hồi từ máy chủ tạo ảnh (10 phút).');
      }
    }

    // Upscale theo phân luồng Opzen:
    //  - NB2: tạo 1K → 2K & 4K đều upscale
    //  - NB3: 1K/2K tạo thẳng; 4K (từ 1k) & 8K (từ 2k) mới upscale
    let upscaled = false;
    let upscaleWarning: string | null = null;
    const isFlowUpscaleEligible =
      params.modelType !== 'gpt' &&
      needsUpscaleStep(effectiveResolution, nanoVersion, provider) &&
      !NON_UPSCALE_PROVIDERS.has(provider) &&
      Boolean(mediaId);

    if (isFlowUpscaleEligible && mediaId) {
      try {
        const upscaledUrl = await runFlowUpscaleStep({
          mediaId,
          targetResolution: effectiveResolution as '2K' | '4K' | '8K',
          provider,
          accountId,
          projectId,
          jobId: params.jobId,
          usageLogId: currentUsageLogId,
          cost: params.cost,
          aspectRatio: params.aspectRatio,
          nanoBananaVersion: nanoVersion,
          debugTrace,
          signal: params.signal,
          onStatusChange: params.onStatusChange,
        });
        finalImageUrl = upscaledUrl;
        upscaled = true;
      } catch (upErr: any) {
        // Fallback: keep original base image and log warning to DB (never fail job!)
        const baseLabel = nanoVersion === 'nb3' && effectiveResolution === '8K' ? '2K' : '1K';
        upscaleWarning = `Không thể upscale lên ${effectiveResolution} (${
          upErr?.message || 'lỗi tạm thời'
        }), giữ nguyên ảnh ${baseLabel} gốc.`;
        if (params.jobId) {
          await appendClientJobWarning(params.jobId, `[Upscale Fallback] ${upscaleWarning}`);
        }
      }
    }

    return {
      imageUrl: finalImageUrl,
      provider,
      taskId: createRes.taskId,
      accountId,
      projectId,
      mediaId,
      upscaled,
      upscaleWarning,
    };
  }

  throw new Error('Không thể hoàn tất tạo ảnh sau các lần thử lại.');
}

/**
 * High-level alias for UI orchestrator (`generateImage`).
 */
export async function generateImage(
  params: GenerateFlowImageParams
): Promise<GeneratedImageResult> {
  return generateFlowImage(params);
}
