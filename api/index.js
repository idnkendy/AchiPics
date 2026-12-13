/**
 * ArchiPics AI Image Generation — Cloudflare Worker API Gateway
 *
 * Routes:
 *   POST /flow-create       (or POST /api { action: 'flow_media_create' })
 *   POST /flow-check        (or POST /api { action: 'flow_check' })
 *   POST /flow-upscale      (or POST /api { action: 'flow_upscale' })
 *   POST /api               ({ action: 'deduct_credits' | 'refund_credits' | 'persist_asset' })
 *   GET  /proxy-download    (?url=...)
 *
 * Cron:
 *   scheduled(event, env, ctx) — Queue load monitor & automatic failover override.
 */

import {
  calculateFlowCost,
  executeWithFailover,
  isRetryableUpstreamError,
  runQueueHealthCron,
  selectProvider,
} from './lib/balancer.js';
import {
  buildCorsHeaders,
  errorResponse,
  handleCorsPreflight,
  jsonResponse,
} from './lib/cors.js';
import {
  checkAndIncrementFreeUpscale,
  checkIdempotency,
  getFlowTask,
  getOaiTask,
  markFlowTaskRefunded,
  saveAuthUsage,
  saveFlowTask,
  saveIdempotency,
  verifyAuthUsage,
} from './lib/kvStore.js';
import {
  mimeTypeToExtension,
  safeFetchExternalImage,
} from './lib/security.js';
import {
  appendJobWarning,
  deductUserCredit,
  getAccountById,
  getAllAccounts,
  isPaidJobOwnedBy,
  updateGenerationJob,
  uploadBytesToSupabaseStorage,
  verifySupabaseJwt,
} from './lib/supabaseRest.js';
import { hhtechSyncGenerate } from './providers/hhtech.js';
import {
  nanopicsV3TaskCheck,
  triggerFlowMediaCreate,
  triggerFlowMediaUpscale,
} from './providers/nanopics.js';
import { openaiDirectGenerate } from './providers/openaiDirect.js';
import { plenxAiGenerateImage, plenxAiTaskCheck } from './providers/plenxai.js';
import {
  plenxApiFlowGenerate,
  plenxApiFlowUpscale,
  plenxApiTaskCheck,
} from './providers/plenxapi.js';
import { tstGenerateImage, tstTaskCheck } from './providers/tramsangtao.js';

const MAX_PROXY_BYTES = 30 * 1024 * 1024; // 30MB safety cap

function isCheckRetryableMessage(status, message) {
  const code = Number(status || 0);
  const upper = String(message || '').toUpperCase();
  if (
    upper.includes('SAFETY') ||
    upper.includes('INVALID_ARGUMENT') ||
    upper.includes('POLICY_VIOLATION') ||
    code === 400
  ) {
    return false;
  }
  if ([401, 403, 429, 502, 503].includes(code)) return true;

  const keywords = [
    '401',
    'TOKEN HẾT HẠN',
    'TOKEN EXPIRED',
    '429',
    'RATE LIMIT',
    'RESOURCE_EXHAUSTED',
    'TOO_MUCH_TRAFFIC',
    'QUOTA',
    'UNAUTHORIZED',
  ];
  return keywords.some((kw) => upper.includes(kw));
}

async function parseRequestBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// ─── Handler: POST /flow-create ──────────────────────────────────────────────

async function handleFlowCreate(request, env, user, body) {
  const prompt = String(body.prompt || body.promptText || '').trim();
  if (!prompt) {
    return errorResponse(request, env, 'Thiếu nội dung prompt để tạo ảnh.', 400);
  }

  const idempotencyKey =
    body.idempotencyKey || request.headers.get('X-Idempotency-Key') || null;
  if (idempotencyKey) {
    const cached = await checkIdempotency(env, user.id, idempotencyKey);
    if (cached) {
      return jsonResponse(request, env, { ...cached, idempotentReplay: true });
    }
  }

  const cost = calculateFlowCost({ ...body, numberOfImages: 1 });
  let usageLogId = body.usageLogId || null;

  // Verify or deduct credits
  if (body.skipDeduction === true) {
    const validAuth = await verifyAuthUsage(env, usageLogId, user.id);
    if (!validAuth) {
      return errorResponse(
        request,
        env,
        'Không thể xác minh giao dịch trừ xu (skipDeduction bị từ chối).',
        403,
        { code: 'INVALID_USAGE_AUTH' }
      );
    }
  } else {
    const deduction = await deductUserCredit(
      user.id,
      env,
      cost,
      `Tạo ảnh AI (${body.modelType || 'image'} - ${body.resolution || '1K'})`,
      body.toolId || 'render'
    );
    if (!deduction.success) {
      return errorResponse(
        request,
        env,
        deduction.error === 'INSUFFICIENT_CREDITS'
          ? 'Số dư Credits không đủ để tạo ảnh.'
          : deduction.error || 'Lỗi trừ Credits.',
        deduction.error === 'INSUFFICIENT_CREDITS' ? 402 : 400,
        { code: deduction.error, credits: deduction.credits }
      );
    }
    usageLogId = deduction.usageLogId;
    if (usageLogId) {
      await saveAuthUsage(env, usageLogId, user.id);
    }
  }

  const modelType = String(body.modelType || 'image').toLowerCase();
  const resolution = String(body.resolution || '1K').toUpperCase();
  const selectedProvider =
    body.forceProvider || (await selectProvider(modelType, env, resolution));

  const commonParams = {
    userId: user.id,
    prompt,
    modelType,
    resolution,
    gptMode: body.gptMode || body.quality || 'low',
    aspectRatio: body.aspectRatio || '16:9',
    imageModel: body.imageModel || 'GEM_PIX_2',
    seed: body.seed,
    referenceImages: Array.isArray(body.referenceImages) ? body.referenceImages : [],
    projectId: body.projectId || null,
    server: body.server || 'vip1',
  };

  let providerResult;
  try {
    if (selectedProvider === 'plenxapi') {
      const accounts = await getAllAccounts(env, false, 'image');
      providerResult = await executeWithFailover(
        env,
        accounts,
        'plenxApiFlowGenerate',
        (acc) => plenxApiFlowGenerate(env, acc, commonParams),
        {
          jobId: body.jobId || null,
          failedAccountIds: body.failedAccountIds || [],
          isPlenxApi: true,
        }
      );
    } else if (selectedProvider === 'nanopics') {
      const accounts = await getAllAccounts(env, false, 'image');
      providerResult = await executeWithFailover(
        env,
        accounts,
        'triggerFlowMediaCreate',
        (acc) => triggerFlowMediaCreate(env, acc, commonParams),
        {
          jobId: body.jobId || null,
          failedAccountIds: body.failedAccountIds || [],
          isPlenxApi: false,
        }
      );
    } else if (selectedProvider === 'hhtech') {
      providerResult = await hhtechSyncGenerate(env, commonParams);
    } else if (selectedProvider === 'openai') {
      providerResult = await openaiDirectGenerate(env, commonParams);
    } else if (selectedProvider === 'tramsangtao') {
      providerResult = await tstGenerateImage(env, commonParams);
    } else if (selectedProvider === 'plenxai') {
      try {
        providerResult = await plenxAiGenerateImage(env, commonParams);
      } catch (plxErr) {
        // Fallback to OpenAI Direct for GPT requests when configured & retryable
        const isGpt = modelType === 'gpt' || modelType === 'gpt-2' || modelType === 'gpt_image';
        if (isGpt && env?.OPENAI_API_KEY && isRetryableUpstreamError(plxErr, false)) {
          if (body.jobId) {
            await appendJobWarning(
              env,
              body.jobId,
              `[Fallback] PlenxAI lỗi (${plxErr.message}), chuyển sang OpenAI Direct.`
            );
          }
          providerResult = await openaiDirectGenerate(env, commonParams);
        } else {
          throw plxErr;
        }
      }
    } else {
      throw new Error(`Provider không được hỗ trợ: ${selectedProvider}`);
    }
  } catch (err) {
    // Immediate refund if we deducted on this request (skipDeduction !== true)
    let refundedNow = false;
    if (body.skipDeduction !== true && cost > 0) {
      const refRes = await deductUserCredit(
        user.id,
        env,
        -cost,
        `Hoàn xu tạo ảnh lỗi (${selectedProvider})`,
        body.toolId || 'render',
        usageLogId
      );
      refundedNow = Boolean(refRes.success);
    }

    const status = Number(err?.status || 502);
    const retryable = isRetryableUpstreamError(err, selectedProvider === 'plenxapi');
    return errorResponse(request, env, err?.message || 'Lỗi kết nối provider tạo ảnh.', status, {
      provider: selectedProvider,
      isRetryable: retryable,
      code: retryable ? 'retry_needed' : 'GENERATION_FAILED',
      refunded: refundedNow,
      usageLogId,
    });
  }

  // Persist task metadata in KV for `/flow-check` & auto-refund protection
  if (providerResult?.taskId) {
    await saveFlowTask(env, providerResult.taskId, {
      userId: user.id,
      cost,
      usageLogId,
      jobId: body.jobId || null,
      provider: providerResult.provider || selectedProvider,
      accountId: providerResult.accountId || null,
      projectId: providerResult.projectId || null,
      responseProjectId: providerResult.responseProjectId || providerResult.projectId || null,
      refunded: false,
    });
  }

  // Record account_id on generation_jobs if available
  if (body.jobId && providerResult?.accountId) {
    await updateGenerationJob(env, body.jobId, {
      account_id: providerResult.accountId,
    });
  }

  const responsePayload = {
    success: true,
    status: providerResult.status || 'pending',
    provider: providerResult.provider || selectedProvider,
    taskId: providerResult.taskId,
    imageUrl: providerResult.imageUrl || null,
    base64: providerResult.base64 || null,
    mediaId: providerResult.mediaId || null,
    accountId: providerResult.accountId || null,
    projectId: providerResult.responseProjectId || providerResult.projectId || null,
    responseProjectId: providerResult.responseProjectId || null,
    usageLogId,
    cost,
  };

  if (idempotencyKey) {
    await saveIdempotency(env, user.id, idempotencyKey, responsePayload);
  }

  return jsonResponse(request, env, responsePayload);
}

// ─── Handler: POST /flow-check ───────────────────────────────────────────────

async function handleFlowCheck(request, env, user, body) {
  const taskId = String(body.taskId || '').trim();
  if (!taskId) {
    return errorResponse(request, env, 'Thiếu taskId để kiểm tra trạng thái.', 400);
  }

  const taskData = await getFlowTask(env, taskId);
  if (taskData?.userId && taskData.userId !== user.id) {
    return errorResponse(request, env, 'Không có quyền kiểm tra tác vụ này.', 403);
  }

  // Route strictly by taskId prefix
  let checkResult;
  if (taskId.startsWith('oai_') || taskId.startsWith('hht_')) {
    const cachedSync = await getOaiTask(env, taskId);
    if (cachedSync) {
      checkResult = {
        status: 'completed',
        imageUrl: cachedSync.imageUrl,
        provider: cachedSync.provider,
      };
    } else {
      checkResult = { status: 'failed', httpStatus: 404, message: 'Không tìm thấy kết quả cache.' };
    }
  } else if (taskId.startsWith('plxapi_img_') || taskId.startsWith('plxapi_upscale_')) {
    checkResult = await plenxApiTaskCheck(env, taskId);
  } else if (taskId.startsWith('nano_v3_')) {
    checkResult = await nanopicsV3TaskCheck(env, taskId);
  } else if (taskId.startsWith('tst_')) {
    checkResult = await tstTaskCheck(env, taskId);
  } else if (taskId.startsWith('plx_')) {
    checkResult = await plenxAiTaskCheck(env, taskId);
  } else {
    return errorResponse(request, env, `Prefix taskId không hợp lệ: ${taskId}`, 400);
  }

  const jobId = body.jobId || taskData?.jobId || null;
  const accountId = body.accountId || taskData?.accountId || null;
  const projectId =
    checkResult.projectId ||
    taskData?.responseProjectId ||
    taskData?.projectId ||
    body.projectId ||
    null;

  if (checkResult.status === 'completed') {
    return jsonResponse(request, env, {
      success: true,
      status: 'completed',
      taskId,
      provider: taskData?.provider || checkResult.provider || null,
      imageUrl: checkResult.imageUrl || null,
      base64: checkResult.base64 || null,
      mediaId: checkResult.mediaId || null,
      accountId,
      projectId,
    });
  }

  if (checkResult.status === 'processing' || checkResult.status === 'pending') {
    return jsonResponse(request, env, {
      success: true,
      status: 'processing',
      taskId,
      progress: checkResult.progress ?? null,
    });
  }

  // Failed status -> check whether retryable (account rotation) or terminal (auto-refund)
  const errMessage = checkResult.message || 'Tác vụ tạo ảnh thất bại.';
  const retryable = isCheckRetryableMessage(checkResult.httpStatus, errMessage);

  if (retryable) {
    if (jobId) {
      await appendJobWarning(
        env,
        jobId,
        `[Retry Warning] Check Acc ${accountId || 'unknown'}: ${errMessage}`
      );
    }
    return jsonResponse(request, env, {
      success: false,
      status: 'failed',
      code: 'retry_needed',
      isRetryable: true,
      failedAccountId: accountId,
      message: errMessage,
    });
  }

  // Terminal failure -> Backend Auto-Refund (guarded by KV flow_task.refunded)
  let refunded = false;
  if (taskData && !taskData.refunded && Number(taskData.cost || 0) > 0 && taskData.userId) {
    const refundRes = await deductUserCredit(
      taskData.userId,
      env,
      -Number(taskData.cost),
      `Tự động hoàn xu tác vụ thất bại (${taskId})`,
      'refund',
      taskData.usageLogId
    );
    if (refundRes.success) {
      refunded = true;
      await markFlowTaskRefunded(env, taskId, taskData);
    }
  }

  if (jobId) {
    await appendJobWarning(env, jobId, `[Failed] ${errMessage}`);
  }

  return jsonResponse(request, env, {
    success: false,
    status: 'failed',
    code: 'TASK_FAILED',
    isRetryable: false,
    refunded,
    message: errMessage,
  });
}

// ─── Handler: POST /flow-upscale ─────────────────────────────────────────────

async function handleFlowUpscale(request, env, user, body) {
  const mediaId = String(body.mediaId || '').trim();
  if (!mediaId) {
    return errorResponse(request, env, 'Thiếu mediaId để upscale ảnh.', 400);
  }

  const targetResolution = String(body.targetResolution || '2K').toUpperCase();
  const provider = String(body.provider || 'plenxapi').toLowerCase();
  const jobId = body.jobId || null;
  let usageLogId = body.usageLogId || null;
  const upscaleCost = Number(body.cost || (targetResolution.includes('4K') ? 30 : 20));

  // Verify skipDeduction via KV auth_usage OR paid job ownership + free_upscale limit
  if (body.skipDeduction === true) {
    let authorized = await verifyAuthUsage(env, usageLogId, user.id);
    if (!authorized && jobId) {
      const ownsPaidJob = await isPaidJobOwnedBy(env, jobId, user.id, upscaleCost);
      if (ownsPaidJob) {
        const freeLimit = await checkAndIncrementFreeUpscale(env, jobId, 2);
        if (!freeLimit.allowed) {
          return errorResponse(
            request,
            env,
            'Đã vượt quá giới hạn số lần upscale miễn phí cho job này.',
            429,
            { code: 'FREE_UPSCALE_LIMIT_EXCEEDED' }
          );
        }
        authorized = true;
      }
    }
    if (!authorized) {
      return errorResponse(
        request,
        env,
        'Không xác minh được quyền upscale miễn phí cho tác vụ này.',
        403,
        { code: 'INVALID_UPSCALE_AUTH' }
      );
    }
  } else {
    const deduction = await deductUserCredit(
      user.id,
      env,
      upscaleCost,
      `Upscale ảnh ${targetResolution}`,
      'upscale'
    );
    if (!deduction.success) {
      return errorResponse(request, env, deduction.error || 'Không đủ Credits để upscale.', 402);
    }
    usageLogId = deduction.usageLogId;
    if (usageLogId) {
      await saveAuthUsage(env, usageLogId, user.id);
    }
  }

  // Keep the EXACT same accountId & projectId used during generation
  let account = null;
  if (body.accountId) {
    account = await getAccountById(env, body.accountId);
  }
  if (!account) {
    const pool = await getAllAccounts(env, true, 'image');
    account = pool[0] || null;
  }
  if (!account) {
    return errorResponse(request, env, 'Không tìm thấy tài khoản Flow để thực hiện upscale.', 503);
  }

  try {
    let result;
    if (provider === 'nanopics') {
      result = await triggerFlowMediaUpscale(env, account, {
        mediaId,
        projectId: body.projectId || account.project_id,
        targetResolution,
      });
    } else {
      result = await plenxApiFlowUpscale(env, account, {
        mediaId,
        projectId: body.projectId || account.project_id,
        targetResolution,
      });
    }

    if (result?.taskId) {
      await saveFlowTask(env, result.taskId, {
        userId: user.id,
        cost: body.skipDeduction === true ? 0 : upscaleCost,
        usageLogId,
        jobId,
        provider: result.provider || provider,
        accountId: account.id,
        projectId: result.projectId || body.projectId || account.project_id || null,
        responseProjectId: result.projectId || null,
        refunded: false,
      });
    }

    return jsonResponse(request, env, {
      success: true,
      status: result.status || 'pending',
      provider: result.provider || provider,
      taskId: result.taskId,
      imageUrl: result.imageUrl || null,
      base64: result.base64 || null,
      accountId: account.id,
      projectId: result.projectId || body.projectId || account.project_id || null,
    });
  } catch (err) {
    if (jobId) {
      await appendJobWarning(env, jobId, `[Upscale Warning] ${err?.message || 'Upscale lỗi'}`);
    }
    return errorResponse(
      request,
      env,
      err?.message || 'Upscale ảnh thất bại.',
      Number(err?.status || 502)
    );
  }
}

// ─── Handler: POST /api (deduct_credits | refund_credits | persist_asset) ────

async function handleApiAction(request, env, user, body) {
  const action = String(body?.action || '').trim();

  if (action === 'flow_media_create') {
    return handleFlowCreate(request, env, user, body);
  }
  if (action === 'flow_check') {
    return handleFlowCheck(request, env, user, body);
  }
  if (action === 'flow_upscale') {
    return handleFlowUpscale(request, env, user, body);
  }

  if (action === 'deduct_credits') {
    const cost =
      body.cost !== undefined && Number(body.cost) > 0
        ? Math.min(500, Math.round(Number(body.cost)))
        : calculateFlowCost(body);

    const res = await deductUserCredit(
      user.id,
      env,
      cost,
      body.reason || `Tạo ảnh AI (${body.toolId || 'render'})`,
      body.toolId || 'render'
    );

    if (!res.success) {
      return errorResponse(
        request,
        env,
        res.error === 'INSUFFICIENT_CREDITS'
          ? 'Số dư Credits không đủ.'
          : res.error || 'Trừ Credits thất bại.',
        res.error === 'INSUFFICIENT_CREDITS' ? 402 : 400,
        { code: res.error, credits: res.credits }
      );
    }

    if (res.usageLogId) {
      await saveAuthUsage(env, res.usageLogId, user.id);
    }

    return jsonResponse(request, env, {
      success: true,
      usageLogId: res.usageLogId,
      credits: res.credits,
      deducted: cost,
    });
  }

  if (action === 'refund_credits') {
    const amount = Math.round(Number(body.amount || body.cost || 0));
    if (amount <= 0 || amount > 500) {
      return errorResponse(request, env, 'Số lượng Credits hoàn không hợp lệ.', 400);
    }

    const res = await deductUserCredit(
      user.id,
      env,
      -amount,
      body.reason || 'Hoàn xu tác vụ tạo ảnh thất bại',
      'refund',
      body.usageLogId || null
    );

    if (!res.success) {
      return errorResponse(request, env, res.error || 'Hoàn Credits thất bại.', 400);
    }

    return jsonResponse(request, env, {
      success: true,
      usageLogId: res.usageLogId,
      credits: res.credits,
      refunded: amount,
      alreadyRefunded: res.alreadyRefunded,
    });
  }

  if (action === 'persist_asset') {
    const sourceUrl = String(body.url || body.imageUrl || '').trim();
    const folder = String(body.folder || 'renders')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 40) || 'renders';

    try {
      const fetched = await safeFetchExternalImage(sourceUrl, env);
      if (!fetched.response) {
        return errorResponse(request, env, fetched.error || 'URL ảnh không hợp lệ.', fetched.status);
      }
      const upstreamRes = fetched.response;
      if (!upstreamRes.ok) {
        return errorResponse(
          request,
          env,
          `Không thể tải ảnh từ nguồn (${upstreamRes.status}).`,
          502
        );
      }

      const contentType = upstreamRes.headers.get('content-type') || 'image/png';
      if (
        !contentType.toLowerCase().startsWith('image/') &&
        !contentType.toLowerCase().includes('octet-stream')
      ) {
        return errorResponse(request, env, 'Tệp tải về không phải định dạng ảnh hợp lệ.', 400);
      }

      const arrayBuf = await upstreamRes.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_PROXY_BYTES) {
        return errorResponse(request, env, 'Kích thước ảnh vượt giới hạn cho phép (tối đa 30MB).', 413);
      }

      const bytes = new Uint8Array(arrayBuf);
      const ext = mimeTypeToExtension(contentType);
      const rand = Math.random().toString(36).slice(2, 10);
      const objectPath = `${user.id}/${folder}/${Date.now()}_${rand}.${ext}`;

      const publicUrl = await uploadBytesToSupabaseStorage(
        env,
        'assets',
        objectPath,
        bytes,
        contentType.startsWith('image/') ? contentType : 'image/png',
        3
      );

      if (body.jobId) {
        await updateGenerationJob(env, body.jobId, {
          result_url: publicUrl,
          result_image: publicUrl,
          status: 'completed',
        });
      }

      return jsonResponse(request, env, {
        success: true,
        url: publicUrl,
        path: objectPath,
      });
    } catch (err) {
      return errorResponse(
        request,
        env,
        err?.message || 'Lỗi lưu ảnh lâu dài lên Supabase Storage.',
        502
      );
    }
  }

  return errorResponse(request, env, `Action không được hỗ trợ: ${action}`, 400);
}

// ─── Handler: GET /proxy-download?url=... ────────────────────────────────────

async function handleProxyDownload(request, env, urlObj) {
  const targetRaw = urlObj.searchParams.get('url') || '';

  try {
    const fetched = await safeFetchExternalImage(targetRaw, env);
    if (!fetched.response) {
      return errorResponse(request, env, fetched.error || 'URL proxy không hợp lệ.', fetched.status);
    }
    const upstreamRes = fetched.response;
    if (!upstreamRes.ok) {
      return errorResponse(
        request,
        env,
        `Upstream image error (${upstreamRes.status}).`,
        502
      );
    }

    const contentType = upstreamRes.headers.get('content-type') || 'image/png';
    if (
      !contentType.toLowerCase().startsWith('image/') &&
      !contentType.toLowerCase().includes('octet-stream')
    ) {
      return errorResponse(request, env, 'Nội dung proxy không phải định dạng ảnh.', 400);
    }

    const buf = await upstreamRes.arrayBuffer();
    if (buf.byteLength > MAX_PROXY_BYTES) {
      return errorResponse(request, env, 'Ảnh vượt quá kích thước tối đa 30MB.', 413);
    }

    const ext = mimeTypeToExtension(contentType);
    return new Response(buf, {
      status: 200,
      headers: buildCorsHeaders(request, env, {
        'Content-Type': contentType.startsWith('image/') ? contentType : 'image/png',
        'Cache-Control': 'public, max-age=3600',
        'Content-Disposition': `inline; filename="archipics_${Date.now()}.${ext}"`,
        'X-Content-Type-Options': 'nosniff',
      }),
    });
  } catch (err) {
    return errorResponse(
      request,
      env,
      `Lỗi proxy tải ảnh: ${err?.message || 'Network failure'}`,
      502
    );
  }
}

// ─── Cloudflare Worker Export ────────────────────────────────────────────────

export default {
  async fetch(request, env, _ctx) {
    if (request.method === 'OPTIONS') {
      return handleCorsPreflight(request, env);
    }

    const urlObj = new URL(request.url);
    const pathname = urlObj.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET' && pathname === '/proxy-download') {
      return handleProxyDownload(request, env, urlObj);
    }

    if (request.method !== 'POST') {
      return errorResponse(request, env, 'Method Not Allowed', 405);
    }

    // All POST endpoints require valid Supabase JWT
    const { user, error: authError } = await verifySupabaseJwt(request, env);
    if (!user) {
      return errorResponse(request, env, authError || 'Unauthorized', 401, {
        code: 'UNAUTHORIZED',
      });
    }

    const body = await parseRequestBody(request);
    if (!body || typeof body !== 'object') {
      return errorResponse(request, env, 'Payload JSON không hợp lệ.', 400);
    }

    if (pathname === '/flow-create') {
      return handleFlowCreate(request, env, user, body);
    }

    if (pathname === '/flow-check') {
      return handleFlowCheck(request, env, user, body);
    }

    if (pathname === '/flow-upscale') {
      return handleFlowUpscale(request, env, user, body);
    }

    if (pathname === '/api') {
      return handleApiAction(request, env, user, body);
    }

    return errorResponse(request, env, `Route không tồn tại: ${pathname}`, 404);
  },

  async scheduled(_event, env, ctx) {
    const task = runQueueHealthCron(env).catch((err) => {
      console.error('[Cron] runQueueHealthCron failed:', err);
    });
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },
};
