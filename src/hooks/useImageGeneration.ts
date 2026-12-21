/**
 * Batch AI Image Generation Orchestrator Hook (`useImageGeneration`):
 * - Runs `cleanupStuckJobs(userId)` once on startup for logged-in users
 * - Parallel `Promise.allSettled` credit deduction + `createJob('processing')` per image slot
 * - 3 escalation timers:
 *     150s -> soft wait warning
 *     300s -> high load warning
 *     450s -> auto-timeout, marks remaining jobs `failed` & refunds all remaining credits
 * - Parallel `Promise.allSettled` running `generateImage`:
 *     - Displays each image immediately as it completes (`progressiveUrls`)
 *     - Runs `persistGenerationResult` in background for permanent Supabase Storage
 *     - Refunds individual failed images (`perImageCost` for exact `usageLogId`) & shows refund summary
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  ApiRequestError,
  calculateUnitCost,
  cleanupStuckJobs,
  clampResolutionForVersion,
  createJob,
  deductCreditsForJob,
  generateImage,
  getNanoBananaVersion,
  getNanoThinkingLevel,
  GptMode,
  ImageResolution,
  ModelKind,
  NanoBananaVersion,
  NanoThinkingLevel,
  persistGenerationResult,
  refundCreditsForJob,
  SAFETY_POLICY_VIOLATION,
  updateJob,
} from '../services/ai';

export interface GenerationBatchInput {
  toolId: string;
  toolName: string;
  prompt: string;
  modelType: ModelKind;
  resolution: ImageResolution;
  gptMode: GptMode;
  nanoBananaVersion?: NanoBananaVersion;
  thinkingLevel?: NanoThinkingLevel;
  aspectRatio: string;
  numberOfImages: number;
  imageModel?: string;
  sourceImage?: string | null;
  referenceImages?: string[];
  styleLabel?: string;
}

export interface SlotStatus {
  index: number;
  jobId: string | null;
  usageLogId: string | null;
  status: 'idle' | 'processing' | 'completed' | 'failed';
  stageText: string;
  imageUrl: string | null;
  persistedUrl: string | null;
  provider?: string;
  error?: string | null;
  upscaleWarning?: string | null;
  refundedAmount: number;
}

export interface GenerationNotice {
  level: 'info' | 'warning' | 'error' | 'success';
  message: string;
}

interface PreparedSlot {
  index: number;
  jobId: string;
  usageLogId: string | null;
  cost: number;
  settled: boolean;
  refunded: boolean;
}

const SOFT_WARN_MS = 150_000;
const BUSY_WARN_MS = 300_000;
const HARD_TIMEOUT_MS = 450_000;

export function useImageGeneration() {
  const { user, setUser, setActiveRoute, addHistoryItem } = useApp();

  const [isGenerating, setIsGenerating] = useState(false);
  const [slots, setSlots] = useState<SlotStatus[]>([]);
  const [progressiveUrls, setProgressiveUrls] = useState<string[]>([]);
  const [timerNotice, setTimerNotice] = useState<GenerationNotice | null>(null);
  const [refundSummary, setRefundSummary] = useState<string | null>(null);
  const [errorBanner, setErrorBannerState] = useState<string | null>(null);
  /** true khi lỗi hiện tại là do không đủ xu -> UI mới hiện nút Nạp xu */
  const [errorIsCredits, setErrorIsCredits] = useState(false);

  const setErrorBanner = useCallback((msg: string | null) => {
    setErrorBannerState(msg);
    setErrorIsCredits(false);
  }, []);

  // Mỗi batch có 1 id: kết quả/timer của batch cũ (đã hủy) không được ghi đè batch mới
  const batchSeqRef = useRef(0);
  const cancelledRef = useRef(false);
  const isGeneratingRef = useRef(false);
  const setGenerating = useCallback((v: boolean) => {
    isGeneratingRef.current = v;
    setIsGenerating(v);
  }, []);

  const timersRef = useRef<number[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);
  const cleanupDoneForUserRef = useRef<string | null>(null);

  const clearBatchTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  // Run `cleanupStuckJobs(userId)` once when user session is active
  useEffect(() => {
    if (!user.isLoggedIn || !user.id) return;
    if (cleanupDoneForUserRef.current === user.id) return;
    cleanupDoneForUserRef.current = user.id;

    cleanupStuckJobs(user.id)
      .then((summary) => {
        if (summary.cleanedCount > 0) {
          if (summary.latestCredits !== null) {
            setUser((prev) => ({ ...prev, credits: summary.latestCredits! }));
          } else if (summary.totalRefunded > 0) {
            setUser((prev) => ({ ...prev, credits: prev.credits + summary.totalRefunded }));
          }
          setRefundSummary(
            `Hệ thống đã tự động dọn ${summary.cleanedCount} tác vụ treo trước đó và hoàn lại +${summary.totalRefunded} Credits.`
          );
        }
      })
      .catch(() => {
        // Silent startup check
      });
  }, [user.id, user.isLoggedIn, setUser]);

  // Cleanup timers & abort controller on unmount
  useEffect(() => {
    return () => {
      clearBatchTimers();
      abortControllerRef.current?.abort();
    };
  }, [clearBatchTimers]);

  const startGeneration = useCallback(
    async (input: GenerationBatchInput) => {
      if (isGeneratingRef.current) return;
      if (!user.isLoggedIn || !user.id) {
        setErrorBanner('Vui lòng đăng nhập để sử dụng tính năng tạo ảnh AI.');
        setActiveRoute('/auth');
        return;
      }

      const trimmedPrompt = input.prompt.trim();
      if (!trimmedPrompt) {
        setErrorBanner('Vui lòng nhập mô tả Prompt trước khi bắt đầu.');
        return;
      }

      const count = Math.max(1, Math.min(4, input.numberOfImages));
      // Phiên bản Nano Banana & độ phân giải thực tế (NB2 không có 8K -> hạ về 4K)
      const nbVersion: NanoBananaVersion =
        input.modelType === 'gpt' ? 'nb3' : input.nanoBananaVersion || getNanoBananaVersion();
      const effectiveResolution = clampResolutionForVersion(input.resolution, nbVersion);
      const thinkingLevel: NanoThinkingLevel = input.thinkingLevel || getNanoThinkingLevel();
      const perImageCost = calculateUnitCost({
        modelType: input.modelType,
        resolution: effectiveResolution,
        gptMode: input.gptMode,
        nanoBananaVersion: nbVersion,
      });
      const totalEstimatedCost = perImageCost * count;

      if (user.credits < totalEstimatedCost) {
        setErrorBannerState(
          `Số dư hiện tại (${user.credits} xu) không đủ cho ${count} ảnh (cần ${totalEstimatedCost} xu).`
        );
        setErrorIsCredits(true);
        return;
      }

      const batchId = ++batchSeqRef.current;
      const live = () => batchSeqRef.current === batchId;
      const setSlotsLive: typeof setSlots = (v) => {
        if (live()) setSlots(v);
      };
      const setProgressiveUrlsLive: typeof setProgressiveUrls = (v) => {
        if (live()) setProgressiveUrls(v);
      };
      cancelledRef.current = false;

      clearBatchTimers();
      abortControllerRef.current?.abort();
      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      setGenerating(true);
      setErrorBanner(null);
      setRefundSummary(null);
      setTimerNotice(null);
      setProgressiveUrls([]);

      const initialSlots: SlotStatus[] = Array.from({ length: count }, (_, idx) => ({
        index: idx,
        jobId: null,
        usageLogId: null,
        status: 'processing',
        stageText: 'Đang khởi tạo giao dịch...',
        imageUrl: null,
        persistedUrl: null,
        refundedAmount: 0,
      }));
      setSlotsLive(initialSlots);

      const toolSlug =
        input.modelType === 'gpt'
          ? `${input.toolId}_gpt_${input.gptMode}`
          : `${input.toolId}_${nbVersion}_${effectiveResolution.toLowerCase()}`;

      // Step 1: Parallel `Promise.allSettled` to deduct credits & createJob('processing') per image
      const prepResults = await Promise.allSettled(
        Array.from({ length: count }, async (_, idx): Promise<PreparedSlot> => {
          const deduction = await deductCreditsForJob({
            cost: perImageCost,
            toolId: toolSlug,
            reason: `${input.toolName} (${
              input.modelType === 'gpt'
                ? `GPT ${input.gptMode}`
                : `${nbVersion === 'nb2' ? 'NB2' : 'NB3'} ${effectiveResolution}`
            }) #${idx + 1}`,
            modelType: input.modelType,
            resolution: effectiveResolution,
            gptMode: input.gptMode,
            nanoBananaVersion: nbVersion,
          });

          if (deduction.credits !== null) {
            setUser((prev) => ({ ...prev, credits: deduction.credits! }));
          } else {
            setUser((prev) => ({ ...prev, credits: Math.max(0, prev.credits - perImageCost) }));
          }

          const jobId = await createJob({
            userId: user.id,
            toolId: toolSlug,
            prompt: trimmedPrompt,
            cost: perImageCost,
            usageLogId: deduction.usageLogId,
            aspectRatio: input.aspectRatio,
            originalImage: input.sourceImage || null,
            status: 'processing',
          });

          setSlotsLive((prev) =>
            prev.map((s) =>
              s.index === idx
                ? {
                    ...s,
                    jobId,
                    usageLogId: deduction.usageLogId,
                    stageText: 'Đang kết nối máy chủ AI...',
                  }
                : s
            )
          );

          return {
            index: idx,
            jobId,
            usageLogId: deduction.usageLogId,
            cost: perImageCost,
            settled: false,
            refunded: false,
          };
        })
      );

      const preparedSlots: PreparedSlot[] = [];
      let prepFailureReason: string | null = null;

      prepResults.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          preparedSlots.push(res.value);
        } else {
          const msg = res.reason?.message || 'Không thể trừ xu cho ảnh này.';
          prepFailureReason = msg;
          setSlotsLive((prev) =>
            prev.map((s) =>
              s.index === idx
                ? { ...s, status: 'failed', stageText: 'Khởi tạo thất bại', error: msg }
                : s
            )
          );
        }
      });

      if (preparedSlots.length === 0) {
        setErrorBanner(prepFailureReason || 'Không thể khởi tạo tác vụ tạo ảnh.');
        if (live()) setGenerating(false);
        return;
      }

      let totalRefundedCredits = 0;
      let refundedJobCount = 0;

      const safeRefundSlot = async (slot: PreparedSlot, reason: string, alreadyRefundedByBackend = false) => {
        if (slot.refunded) return;
        slot.refunded = true;

        if (alreadyRefundedByBackend) {
          totalRefundedCredits += slot.cost;
          refundedJobCount += 1;
          setUser((prev) => ({ ...prev, credits: prev.credits + slot.cost }));
          setSlotsLive((prev) =>
            prev.map((s) =>
              s.index === slot.index ? { ...s, refundedAmount: slot.cost } : s
            )
          );
          return;
        }

        try {
          const ref = await refundCreditsForJob({
            amount: slot.cost,
            usageLogId: slot.usageLogId,
            reason,
          });
          const creditedBack = ref.refunded > 0 ? ref.refunded : 0;
          if (creditedBack > 0) {
            totalRefundedCredits += creditedBack;
            refundedJobCount += 1;
          }
          if (ref.credits !== null) {
            setUser((prev) => ({ ...prev, credits: ref.credits! }));
          } else if (creditedBack > 0) {
            setUser((prev) => ({ ...prev, credits: prev.credits + creditedBack }));
          }
          setSlotsLive((prev) =>
            prev.map((s) =>
              s.index === slot.index ? { ...s, refundedAmount: creditedBack } : s
            )
          );
        } catch {
          // Best-effort refund; stuck job cleanup also acts as a backstop
        }
      };

      // Step 2: Configure 3 escalation timers (150s, 300s, 450s)
      const softTimer = window.setTimeout(() => {
        setTimerNotice({
          level: 'info',
          message: 'Ảnh đang được kết xuất chi tiết cao (đã qua 150s), vui lòng giữ trang mở...',
        });
      }, SOFT_WARN_MS);

      const busyTimer = window.setTimeout(() => {
        setTimerNotice({
          level: 'warning',
          message:
            'Hệ thống đang có lưu lượng lớn (đã qua 300s). Tác vụ vẫn tiếp tục chạy và sẽ tự động hoàn xu nếu vượt giới hạn.',
        });
      }, BUSY_WARN_MS);

      const hardTimeoutTimer = window.setTimeout(async () => {
        abortController.abort();
        const remaining = preparedSlots.filter((s) => !s.settled);
        await Promise.allSettled(
          remaining.map(async (slot) => {
            slot.settled = true;
            await updateJob(slot.jobId, {
              status: 'failed',
              error_message: '[Timeout 450s] Quá thời gian xử lý tối đa — tự động hoàn xu.',
            });
            await safeRefundSlot(slot, `Hoàn xu timeout 450s (${slot.jobId.slice(0, 8)})`);
            setSlotsLive((prev) =>
              prev.map((s) =>
                s.index === slot.index
                  ? {
                      ...s,
                      status: 'failed',
                      stageText: 'Quá thời gian (450s)',
                      error: 'Tác vụ quá 450 giây, đã tự động hủy và hoàn xu.',
                    }
                  : s
              )
            );
          })
        );

        setTimerNotice({
          level: 'error',
          message: 'Đã đạt giới hạn 450s. Các ảnh chưa xong đã được đóng và hoàn lại Credits.',
        });
        if (totalRefundedCredits > 0) {
          setRefundSummary(
            `Đã hoàn lại +${totalRefundedCredits} Credits cho ${refundedJobCount} ảnh chưa hoàn tất.`
          );
        }
        if (live()) setGenerating(false);
      }, HARD_TIMEOUT_MS);

      timersRef.current = [softTimer, busyTimer, hardTimeoutTimer];

      // Step 3: Parallel `Promise.allSettled` running `generateImage` for every prepared slot
      const batchIdBase = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      await Promise.allSettled(
        preparedSlots.map(async (slot) => {
          let retryDirectDeducted = false;
          let preRefundedForDirectRetry = false;
          try {
            const baseGenParams = {
              prompt: trimmedPrompt,
              modelType: input.modelType,
              resolution: effectiveResolution,
              gptMode: input.gptMode,
              nanoBananaVersion: nbVersion,
              thinkingLevel,
              aspectRatio: input.aspectRatio,
              imageModel: input.imageModel,
              sourceImage: input.sourceImage,
              referenceImages: input.referenceImages,
              jobId: slot.jobId,
              cost: slot.cost,
              signal: abortController.signal,
              onStatusChange: (stageText: string) => {
                setSlotsLive((prev) =>
                  prev.map((s) => (s.index === slot.index ? { ...s, stageText } : s))
                );
              },
            };

            let genResult;
            try {
              genResult = await generateImage({
                ...baseGenParams,
                usageLogId: slot.usageLogId,
                skipDeduction: true,
                idempotencyKey: `${batchIdBase}_${slot.index}`,
              });
            } catch (firstErr: any) {
              const isUsageAuthMismatch =
                firstErr instanceof ApiRequestError &&
                firstErr.status === 403 &&
                (firstErr.code === 'INVALID_USAGE_AUTH' ||
                  String(firstErr.message || '').includes('skipDeduction'));

              if (!isUsageAuthMismatch) {
                throw firstErr;
              }

              // Fallback for remote Worker missing FLOW_KV binding: refund pre-deducted slot,
              // then let /flow-create handle atomic deduction directly.
              const refundRes = await refundCreditsForJob({
                amount: slot.cost,
                usageLogId: slot.usageLogId,
                reason: `Đồng bộ phiên trừ xu (${slot.jobId.slice(0, 8)})`,
              });
              if (refundRes.credits !== null) {
                setUser((prev) => ({ ...prev, credits: refundRes.credits! }));
              } else if (refundRes.refunded > 0) {
                setUser((prev) => ({ ...prev, credits: prev.credits + refundRes.refunded }));
              }
              preRefundedForDirectRetry = true;
              slot.usageLogId = null;

              genResult = await generateImage({
                ...baseGenParams,
                usageLogId: null,
                skipDeduction: false,
                idempotencyKey: `${batchIdBase}_${slot.index}_direct`,
                onUsageLogId: (newUsageLogId) => {
                  slot.usageLogId = newUsageLogId;
                  if (!retryDirectDeducted) {
                    retryDirectDeducted = true;
                    setUser((prev) => ({
                      ...prev,
                      credits: Math.max(0, prev.credits - slot.cost),
                    }));
                    setSlotsLive((prev) =>
                      prev.map((s) =>
                        s.index === slot.index ? { ...s, usageLogId: newUsageLogId } : s
                      )
                    );
                  }
                },
              });
            }

            if (slot.settled) return;
            slot.settled = true;

            // Display immediately as soon as this slot finishes (`progressiveUrls`)
            setProgressiveUrlsLive((prev) => [...prev, genResult.imageUrl]);
            setSlotsLive((prev) =>
              prev.map((s) =>
                s.index === slot.index
                  ? {
                      ...s,
                      status: 'completed',
                      stageText: genResult.upscaled
                        ? `Hoàn tất (${effectiveResolution})`
                        : 'Hoàn tất',
                      imageUrl: genResult.imageUrl,
                      provider: genResult.provider,
                      upscaleWarning: genResult.upscaleWarning || null,
                    }
                  : s
              )
            );

            // Background persistence to Supabase Storage `assets` + DB + History
            persistGenerationResult(slot.jobId, genResult.imageUrl, {
              userId: user.id,
              folder: input.toolId || 'renders',
            })
              .then((permanentUrl) => {
                setSlotsLive((prev) =>
                  prev.map((s) =>
                    s.index === slot.index ? { ...s, persistedUrl: permanentUrl } : s
                  )
                );
                addHistoryItem({
                  id: `${input.toolId}-${slot.jobId}`,
                  jobId: slot.jobId,
                  tool: input.toolId,
                  toolName: input.toolName,
                  prompt: trimmedPrompt,
                  resultImage: permanentUrl,
                  originalImage: input.sourceImage || undefined,
                  createdAt: new Date().toISOString(),
                  isFavorite: false,
                  aspectRatio: input.aspectRatio,
                  style: input.styleLabel,
                  cost: slot.cost,
                });
              })
              .catch(() => {
                // Keep live display URL even if background upload fails
              });
          } catch (err: any) {
            if (slot.settled) return;
            slot.settled = true;

            const isSafety =
              err?.message === SAFETY_POLICY_VIOLATION ||
              err?.code === SAFETY_POLICY_VIOLATION;
            const friendlyMessage = isSafety
              ? 'Nội dung mô tả hoặc ảnh đầu vào không vượt qua bộ lọc an toàn của hệ thống AI.'
              : err?.message === 'ABORTED'
                ? cancelledRef.current
                  ? 'Đã hủy theo yêu cầu — đã hoàn xu.'
                  : 'Tác vụ đã bị hủy do quá thời gian chờ.'
                : err?.message || 'Tạo ảnh thất bại.';

            await updateJob(slot.jobId, {
              status: 'failed',
              error_message: friendlyMessage,
            });

            if (preRefundedForDirectRetry && !retryDirectDeducted) {
              // Direct retry failed before UI deducted again; backend already refunded or never deducted.
              slot.refunded = true;
              totalRefundedCredits += slot.cost;
              refundedJobCount += 1;
              setSlotsLive((prev) =>
                prev.map((s) =>
                  s.index === slot.index ? { ...s, refundedAmount: slot.cost } : s
                )
              );
            } else {
              await safeRefundSlot(
                slot,
                `Hoàn xu ảnh #${slot.index + 1} lỗi (${slot.jobId.slice(0, 8)})`,
                Boolean(err?.backendRefunded)
              );
            }

            setSlotsLive((prev) =>
              prev.map((s) =>
                s.index === slot.index
                  ? {
                      ...s,
                      status: 'failed',
                      stageText: 'Thất bại — đã hoàn xu',
                      error: friendlyMessage,
                    }
                  : s
              )
            );
          }
        })
      );

      if (!live()) return;
      clearBatchTimers();
      setGenerating(false);
      if (cancelledRef.current) {
        setTimerNotice({ level: 'info', message: 'Đã hủy tác vụ. Các ảnh chưa xong đã được hoàn xu.' });
      }

      if (totalRefundedCredits > 0) {
        setRefundSummary(
          `Đã hoàn lại +${totalRefundedCredits} Credits cho ${refundedJobCount}/${count} ảnh gặp sự cố.`
        );
      }
    },
    [
      user.credits,
      user.id,
      user.isLoggedIn,
      setUser,
      setActiveRoute,
      addHistoryItem,
      clearBatchTimers,
      setErrorBanner,
      setGenerating,
    ]
  );

  /**
   * Hủy batch đang chạy: abort các request, batch tự kết thúc + hoàn xu.
   * Nút Render vẫn bị khóa cho tới khi batch cũ dừng hẳn (tránh ghi đè batch mới).
   */
  const cancelGeneration = useCallback(() => {
    if (!isGeneratingRef.current) return;
    cancelledRef.current = true;
    abortControllerRef.current?.abort();
    setTimerNotice({ level: 'info', message: 'Đang hủy tác vụ và hoàn xu...' });
  }, []);

  /** Xóa kết quả cũ (khi đổi ảnh gốc / đổi chế độ) để không so sánh nhầm ảnh. */
  const resetResults = useCallback(() => {
    if (isGeneratingRef.current) return;
    batchSeqRef.current += 1;
    setSlots([]);
    setProgressiveUrls([]);
    setRefundSummary(null);
    setTimerNotice(null);
    setErrorBanner(null);
  }, [setErrorBanner]);

  return {
    isGenerating,
    slots,
    progressiveUrls,
    timerNotice,
    refundSummary,
    errorBanner,
    errorIsCredits,
    setErrorBanner,
    startGeneration,
    cancelGeneration,
    resetResults,
  };
}
