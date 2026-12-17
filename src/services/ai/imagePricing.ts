/**
 * Nano Banana 2 / Nano Banana 3 settings & pricing (đồng bộ với Opzen `utils/imagePricing.ts`
 * và `calculateFlowCost` ở api/index.js).
 *
 *  - Nano Banana 2 : 1K / 2K / 4K        → 10 / 20 / 30 credits
 *  - Nano Banana 3 : 1K / 2K / 4K / 8K   → 10 / 20 / 40 / 80 credits
 *
 * Phiên bản & mức suy luận được lưu chung (localStorage) để mọi công cụ dùng cùng một cấu hình.
 */

export type NanoBananaVersion = 'nb2' | 'nb3';
export type NanoResolution = '1K' | '2K' | '4K' | '8K';
export type NanoThinkingLevel = 'low' | 'medium' | 'high';

export const NANO_BANANA_2_LABEL = 'Nano Banana 2';
export const NANO_BANANA_3_LABEL = 'Nano Banana 3';

export const NANO_BANANA_2_PRICE: Record<'1K' | '2K' | '4K', number> = {
  '1K': 10,
  '2K': 20,
  '4K': 30,
};

export const NANO_BANANA_3_PRICE: Record<NanoResolution, number> = {
  '1K': 10,
  '2K': 20,
  '4K': 40,
  '8K': 80,
};

/** Độ phân giải khả dụng cho từng phiên bản. */
export const NANO_RESOLUTIONS: Record<NanoBananaVersion, NanoResolution[]> = {
  nb2: ['1K', '2K', '4K'],
  nb3: ['1K', '2K', '4K', '8K'],
};

const VERSION_KEY = 'archipics_nb_version';
const THINKING_KEY = 'archipics_nb3_thinking';

const versionListeners = new Set<(v: NanoBananaVersion) => void>();
const thinkingListeners = new Set<(lv: NanoThinkingLevel) => void>();

export const getNanoBananaVersion = (): NanoBananaVersion => {
  try {
    const v = localStorage.getItem(VERSION_KEY);
    if (v === 'nb2' || v === 'nb3') return v;
  } catch {
    // ignore storage errors
  }
  return 'nb3';
};

export const setNanoBananaVersion = (v: NanoBananaVersion) => {
  try {
    localStorage.setItem(VERSION_KEY, v);
  } catch {
    // ignore storage errors
  }
  versionListeners.forEach((fn) => fn(v));
};

export const subscribeNanoBananaVersion = (fn: (v: NanoBananaVersion) => void) => {
  versionListeners.add(fn);
  return () => {
    versionListeners.delete(fn);
  };
};

export const getNanoThinkingLevel = (): NanoThinkingLevel => {
  try {
    const v = localStorage.getItem(THINKING_KEY);
    if (v === 'low' || v === 'medium' || v === 'high') return v;
  } catch {
    // ignore storage errors
  }
  return 'medium';
};

export const setNanoThinkingLevel = (lv: NanoThinkingLevel) => {
  try {
    localStorage.setItem(THINKING_KEY, lv);
  } catch {
    // ignore storage errors
  }
  thinkingListeners.forEach((fn) => fn(lv));
};

export const subscribeNanoThinkingLevel = (fn: (lv: NanoThinkingLevel) => void) => {
  thinkingListeners.add(fn);
  return () => {
    thinkingListeners.delete(fn);
  };
};

/** Chuẩn hoá về độ phân giải hợp lệ của phiên bản (NB2 không có 8K → hạ về 4K). */
export const clampResolutionForVersion = (
  resolution: string | null | undefined,
  version: NanoBananaVersion
): NanoResolution => {
  const r = String(resolution || '').toUpperCase();
  const normalized: NanoResolution = r.includes('8K')
    ? '8K'
    : r.includes('4K')
      ? '4K'
      : r.includes('2K')
        ? '2K'
        : '1K';
  if (version === 'nb2' && normalized === '8K') return '4K';
  return normalized;
};

export const getNanoBananaCost = (
  resolution?: string | null,
  version: NanoBananaVersion = getNanoBananaVersion()
): number => {
  const r = String(resolution || '').toUpperCase();
  if (version === 'nb2') {
    if (r.includes('4K') || r.includes('8K')) return NANO_BANANA_2_PRICE['4K'];
    if (r.includes('2K')) return NANO_BANANA_2_PRICE['2K'];
    return NANO_BANANA_2_PRICE['1K'];
  }
  if (r.includes('8K')) return NANO_BANANA_3_PRICE['8K'];
  if (r.includes('4K')) return NANO_BANANA_3_PRICE['4K'];
  if (r.includes('2K')) return NANO_BANANA_3_PRICE['2K'];
  return NANO_BANANA_3_PRICE['1K'];
};

/**
 * Có cần gọi bước upscale sau khi tạo ảnh gốc hay không (giống Opzen `generateImage`):
 *  - NB2: luôn tạo 1K → 2K và 4K đều upscale.
 *  - NB3 (PlenxAPI / Nanopics): 1K & 2K tạo thẳng; 4K (từ 1k) và 8K (từ 2k) mới upscale.
 */
export const needsUpscaleStep = (
  resolution: string,
  version: NanoBananaVersion,
  provider: string
): boolean => {
  const r = String(resolution || '').toUpperCase();
  if (r !== '2K' && r !== '4K' && r !== '8K') return false;
  const isDirectNb3 = version === 'nb3' && (provider === 'plenxapi' || provider === 'nanopics');
  if (r === '2K') return !isDirectNb3;
  return true;
};
