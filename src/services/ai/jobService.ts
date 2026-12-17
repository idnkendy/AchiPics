/**
 * Credit Deduction/Refund, Generation Job Lifecycle, and Startup Stuck-Job Cleanup.
 */

import { getSupabaseClient } from '../../lib/supabase';
import { fetchJson } from './apiClient';
import { getNanoBananaCost, getNanoBananaVersion, NanoBananaVersion } from './imagePricing';
import { uploadToSupabase } from './storageService';

export type ModelKind = 'image' | 'gpt';
export type ImageResolution = '1K' | '2K' | '4K' | '8K';
export type GptMode = 'low' | 'medium';

export interface CostParams {
  modelType: ModelKind;
  resolution?: ImageResolution;
  gptMode?: GptMode;
  nanoBananaVersion?: NanoBananaVersion;
  numberOfImages?: number;
}

/**
 * Exact pricing formula synchronized with backend `calculateFlowCost` (và Opzen):
 * - GPT: low = 15, medium = 40
 * - Nano Banana 2: 1K = 10, 2K = 20, 4K = 30
 * - Nano Banana 3: 1K = 10, 2K = 20, 4K = 40, 8K = 80
 */
export function calculateUnitCost(params: Omit<CostParams, 'numberOfImages'>): number {
  if (params.modelType === 'gpt') {
    return params.gptMode === 'medium' ? 40 : 15;
  }
  return getNanoBananaCost(params.resolution, params.nanoBananaVersion || getNanoBananaVersion());
}

export function calculateBatchCost(params: CostParams): number {
  const count = Math.max(1, Number(params.numberOfImages || 1));
  return calculateUnitCost(params) * count;
}

export interface DeductResult {
  usageLogId: string | null;
  credits: number | null;
  deducted: number;
}

export async function deductCreditsForJob(params: {
  cost: number;
  toolId: string;
  reason: string;
  modelType: ModelKind;
  resolution?: ImageResolution;
  gptMode?: GptMode;
  nanoBananaVersion?: NanoBananaVersion;
}): Promise<DeductResult> {
  const res = await fetchJson<{
    success: boolean;
    usageLogId?: string | null;
    credits?: number | null;
    deducted?: number;
  }>('/api', {
    method: 'POST',
    body: {
      action: 'deduct_credits',
      cost: params.cost,
      toolId: params.toolId,
      reason: params.reason,
      modelType: params.modelType,
      resolution: params.resolution,
      gptMode: params.gptMode,
      nanoBananaVersion: params.modelType === 'gpt' ? undefined : params.nanoBananaVersion,
      numberOfImages: 1,
    },
  });

  return {
    usageLogId: res.usageLogId || null,
    credits: res.credits ?? null,
    deducted: res.deducted ?? params.cost,
  };
}

export async function refundCreditsForJob(params: {
  amount: number;
  usageLogId?: string | null;
  reason: string;
}): Promise<{ refunded: number; credits: number | null; alreadyRefunded?: boolean }> {
  if (!params.amount || params.amount <= 0) {
    return { refunded: 0, credits: null };
  }

  const res = await fetchJson<{
    success: boolean;
    refunded?: number;
    credits?: number | null;
    alreadyRefunded?: boolean;
  }>('/api', {
    method: 'POST',
    body: {
      action: 'refund_credits',
      amount: params.amount,
      usageLogId: params.usageLogId || null,
      reason: params.reason,
    },
  });

  return {
    refunded: res.alreadyRefunded ? 0 : res.refunded ?? params.amount,
    credits: res.credits ?? null,
    alreadyRefunded: res.alreadyRefunded,
  };
}

export interface CreateJobInput {
  userId: string;
  toolId: string;
  prompt: string;
  cost: number;
  usageLogId: string | null;
  aspectRatio?: string;
  originalImage?: string | null;
  status?: 'pending' | 'processing';
}

export async function createJob(input: CreateJobInput): Promise<string> {
  const supabase = getSupabaseClient();
  const jobId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (supabase && input.userId) {
    try {
      const { data, error } = await supabase
        .from('generation_jobs')
        .insert({
          id: jobId,
          user_id: input.userId,
          tool_id: input.toolId,
          tool: input.toolId,
          prompt: input.prompt,
          cost: input.cost,
          usage_log_id: input.usageLogId,
          status: input.status || 'processing',
          aspect_ratio: input.aspectRatio || '16:9',
          original_image: input.originalImage || null,
        })
        .select('id')
        .maybeSingle();

      if (!error && data?.id) {
        return data.id;
      }
    } catch {
      // Fall through cleanly
    }
  }

  return jobId;
}

export async function updateJob(
  jobId: string,
  patch: {
    status?: 'pending' | 'processing' | 'completed' | 'failed';
    result_url?: string | null;
    result_image?: string | null;
    error_message?: string | null;
    account_id?: string | null;
  }
): Promise<void> {
  if (!jobId) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    await supabase
      .from('generation_jobs')
      .update({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId);
  } catch {
    // Non-blocking DB update
  }
}

export async function appendClientJobWarning(jobId: string, warning: string): Promise<void> {
  if (!jobId) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    const { data } = await supabase
      .from('generation_jobs')
      .select('error_message')
      .eq('id', jobId)
      .maybeSingle();

    const prev = data?.error_message || '';
    const next = prev ? `${prev}\n${warning}` : warning;
    await updateJob(jobId, { error_message: next.slice(-2000) });
  } catch {
    // Ignore warning write errors
  }
}

/**
 * Background persistence: copies completed image into Supabase Storage `assets`
 * and updates `generation_jobs.result_url`.
 */
export async function persistGenerationResult(
  jobId: string,
  imageUrl: string,
  options: { userId?: string; folder?: string } = {}
): Promise<string> {
  const permanentUrl = await uploadToSupabase(imageUrl, {
    userId: options.userId,
    folder: options.folder || 'renders',
    jobId,
  });

  await updateJob(jobId, {
    status: 'completed',
    result_url: permanentUrl,
    result_image: permanentUrl,
  });

  return permanentUrl;
}

export interface StuckJobsCleanupSummary {
  cleanedCount: number;
  totalRefunded: number;
  latestCredits: number | null;
}

/**
 * Startup Cleanup (`cleanupStuckJobs`):
 * Finds `generation_jobs` with `status === 'processing'` stuck > 15 min (image)
 * or > 25 min (upscale / 2K / 4K), marks them `failed`, and refunds credits.
 */
export async function cleanupStuckJobs(userId: string): Promise<StuckJobsCleanupSummary> {
  const empty: StuckJobsCleanupSummary = {
    cleanedCount: 0,
    totalRefunded: 0,
    latestCredits: null,
  };

  if (!userId) return empty;
  const supabase = getSupabaseClient();
  if (!supabase) return empty;

  try {
    const { data: stuckCandidates, error } = await supabase
      .from('generation_jobs')
      .select('id, tool_id, cost, usage_log_id, created_at, updated_at')
      .eq('user_id', userId)
      .eq('status', 'processing')
      .limit(30);

    if (error || !Array.isArray(stuckCandidates) || stuckCandidates.length === 0) {
      return empty;
    }

    const nowMs = Date.now();
    let cleanedCount = 0;
    let totalRefunded = 0;
    let latestCredits: number | null = null;

    for (const job of stuckCandidates) {
      const refTime = new Date(job.updated_at || job.created_at).getTime();
      if (!Number.isFinite(refTime)) continue;

      const toolLower = String(job.tool_id || '').toLowerCase();
      const isUpscaleJob =
        toolLower.includes('upscale') ||
        toolLower.includes('2k') ||
        toolLower.includes('4k');
      const thresholdMs = (isUpscaleJob ? 25 : 15) * 60 * 1000;

      if (nowMs - refTime < thresholdMs) {
        continue;
      }

      await updateJob(job.id, {
        status: 'failed',
        error_message: `[Auto-Cleanup] Tác vụ bị treo quá ${
          isUpscaleJob ? 25 : 15
        } phút — đã tự động hủy và hoàn xu.`,
      });

      const cost = Number(job.cost || 0);
      if (cost > 0) {
        try {
          const ref = await refundCreditsForJob({
            amount: cost,
            usageLogId: job.usage_log_id || null,
            reason: `Hoàn xu tự động cho tác vụ bị treo (${job.id.slice(0, 8)})`,
          });
          totalRefunded += ref.refunded;
          if (ref.credits !== null) {
            latestCredits = ref.credits;
          }
        } catch {
          // Continue cleaning remaining jobs
        }
      }

      cleanedCount += 1;
    }

    return { cleanedCount, totalRefunded, latestCredits };
  } catch {
    return empty;
  }
}
