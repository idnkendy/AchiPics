/** Tỉ lệ khung hình hỗ trợ trong workspace (giống Opzen getClosestAspectRatio). */
export const SUPPORTED_ASPECT_RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16'] as const;

/** Đo kích thước ảnh và trả về tỉ lệ gần nhất trong danh sách hỗ trợ. */
export function detectClosestAspectRatio(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) return resolve(null);
      const ratio = img.naturalWidth / img.naturalHeight;
      let best: string = SUPPORTED_ASPECT_RATIOS[0];
      let bestDiff = Infinity;
      SUPPORTED_ASPECT_RATIOS.forEach((r) => {
        const [w, h] = r.split(':').map(Number);
        const diff = Math.abs(Math.log(ratio / (w / h)));
        if (diff < bestDiff) {
          bestDiff = diff;
          best = r;
        }
      });
      resolve(best);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
