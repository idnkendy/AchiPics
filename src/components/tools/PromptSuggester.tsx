import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { OptionSelector, StudioOptionGroup } from './StudioWorkspace';

/**
 * Prompt Suggester — composes professional architectural prompts from a curated
 * vocabulary (no credits, no API call). A suggestion can be sent straight to the
 * Render tool via `pendingPrompt`.
 */

const GROUPS: StudioOptionGroup[] = [
  {
    key: 'space',
    label: 'Loại không gian',
    defaultValue: 'biệt thự hiện đại 3 tầng',
    options: [
      { value: 'biệt thự hiện đại 3 tầng', label: 'Biệt thự hiện đại' },
      { value: 'nhà phố mặt tiền 5m', label: 'Nhà phố / Shophouse' },
      { value: 'phòng khách căn hộ cao cấp', label: 'Phòng khách căn hộ' },
      { value: 'phòng ngủ master', label: 'Phòng ngủ master' },
      { value: 'khu bếp và phòng ăn liên thông', label: 'Bếp & phòng ăn' },
      { value: 'sân vườn biệt thự nghỉ dưỡng', label: 'Sân vườn / Cảnh quan' },
      { value: 'khu đô thị ven sông', label: 'Quy hoạch đô thị' },
    ],
  },
  {
    key: 'style',
    label: 'Phong cách',
    defaultValue: 'hiện đại tối giản',
    options: [
      { value: 'hiện đại tối giản', label: 'Hiện đại tối giản' },
      { value: 'nhiệt đới hiện đại (tropical modern)', label: 'Nhiệt đới hiện đại' },
      { value: 'Japandi', label: 'Japandi' },
      { value: 'Indochine đương đại', label: 'Indochine' },
      { value: 'tân cổ điển', label: 'Tân cổ điển' },
      { value: 'brutalism bê tông thô', label: 'Brutalism' },
    ],
  },
  {
    key: 'material',
    label: 'Vật liệu chủ đạo',
    defaultValue: 'gỗ sồi tự nhiên, đá travertine và kính low-E',
    options: [
      { value: 'gỗ sồi tự nhiên, đá travertine và kính low-E', label: 'Gỗ sồi + Travertine + Kính' },
      { value: 'bê tông mài, thép đen và kính tràn viền', label: 'Bê tông + Thép + Kính' },
      { value: 'gạch thông gió, gỗ teak và cây xanh rủ', label: 'Gạch gió + Gỗ teak' },
      { value: 'đá marble trắng, đồng thau và nhung', label: 'Marble + Đồng thau' },
    ],
  },
  {
    key: 'light',
    label: 'Ánh sáng',
    defaultValue: 'hoàng hôn vàng ấm, đèn nội thất 3000K',
    options: [
      { value: 'hoàng hôn vàng ấm, đèn nội thất 3000K', label: 'Hoàng hôn ấm' },
      { value: 'nắng sớm xiên dịu, sương mỏng', label: 'Nắng sớm' },
      { value: 'giờ xanh sau hoàng hôn, đèn hắt kiến trúc', label: 'Giờ xanh / Ban đêm' },
      { value: 'ánh sáng khuếch tán ngày nhiều mây', label: 'Khuếch tán dịu' },
    ],
  },
  {
    key: 'camera',
    label: 'Góc máy',
    defaultValue: 'góc phối cảnh 3/4 tầm mắt người, ống kính 24mm',
    options: [
      { value: 'góc phối cảnh 3/4 tầm mắt người, ống kính 24mm', label: 'Phối cảnh 3/4' },
      { value: 'góc chính diện cân đối, ống kính 35mm', label: 'Chính diện' },
      { value: 'flycam chếch 35 độ toàn cảnh', label: 'Flycam' },
      { value: 'góc nội thất rộng 16mm, đường thẳng đứng chuẩn', label: 'Nội thất góc rộng' },
    ],
  },
];

const QUALITY_TAILS = [
  'ảnh render kiến trúc chân thực 4K, chi tiết vật liệu sắc nét, bố cục chuẩn tạp chí ArchDaily',
  'photorealistic architectural visualization, V-Ray / Corona quality, global illumination, depth of field nhẹ',
  'phong cách nhiếp ảnh kiến trúc chuyên nghiệp, cân bằng trắng chuẩn, tương phản mềm, không méo phối cảnh',
];

const CONTEXTS = [
  'cảnh quan nhiệt đới tối giản bao quanh, mặt nước phản chiếu',
  'bối cảnh đô thị sinh thái, cây xanh dày, lối đi lát đá',
  'tiểu cảnh xanh trong nhà, rèm voan đón nắng, decor tinh tế',
  'không gian mở thông tầng, giếng trời đón sáng tự nhiên',
];

function buildSuggestions(values: Record<string, string>, seed: number): string[] {
  const pick = <T,>(arr: T[], offset: number) => arr[(seed + offset) % arr.length];
  return [0, 1, 2, 3].map((i) =>
    [
      `${values.space[0].toUpperCase()}${values.space.slice(1)} phong cách ${values.style}`,
      `vật liệu ${values.material}`,
      pick(CONTEXTS, i),
      values.light,
      values.camera,
      pick(QUALITY_TAILS, i + 1),
    ].join(', ')
  );
}

export const PromptSuggester: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { setPendingPrompt, setActiveMainTool, setActiveExtendedTool, setActiveRoute } = useApp();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(GROUPS.map((g) => [g.key, g.defaultValue]))
  );
  const [seed, setSeed] = useState(0);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const suggestions = useMemo(() => buildSuggestions(values, seed), [values, seed]);

  const copy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const useForRender = (text: string) => {
    setPendingPrompt(text);
    setActiveExtendedTool(null);
    setActiveMainTool('render');
    setActiveRoute('/image');
  };

  return (
    <div className="max-w-[1200px] mx-auto w-full px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer bg-[#F4F5F7] dark:bg-[#1D2332] hover:bg-[#E6E9F0] dark:hover:bg-[#252C3D] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]"
        >
          <span className="material-symbols-outlined text-[15px]">arrow_back</span>
          <span>Quay lại</span>
        </button>
        <span className="text-[11px] font-semibold px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
          Miễn phí · Không trừ Credits
        </span>
      </div>

      <div className="text-center max-w-2xl mx-auto">
        <p className="text-xs font-bold uppercase tracking-[3px] text-[#7E6439] dark:text-[#DFCCA6] mb-2">
          AchiPics Prompt Studio
        </p>
        <h2 className="text-3xl font-extrabold text-[#1A2230] dark:text-[#E6E8EE] tracking-tight">
          Gợi Ý Prompt Chuyên Sâu
        </h2>
        <p className="text-sm text-[#556074] dark:text-[#94A0B4] mt-2">
          Chọn thông số, hệ thống ghép thành câu lệnh chuẩn từ vựng KTS. Bấm “Dùng để Render” để chuyển sang công cụ Render.
        </p>
      </div>

      <div className="rounded-2xl border bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {GROUPS.map((g) => (
            <OptionSelector
              key={g.key}
              label={g.label}
              value={values[g.key]}
              options={g.options}
              onChange={(v) => setValues((prev) => ({ ...prev, [g.key]: v }))}
            />
          ))}
        </div>
        <div className="flex justify-end mt-3">
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#242D3E] hover:bg-[#1B2230] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] text-[#F8F6F1] dark:text-[#141821] text-xs font-bold cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">shuffle</span>
            Tạo biến thể khác
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {suggestions.map((text, idx) => (
          <div
            key={idx}
            className="rounded-2xl border bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#7E6439] dark:text-[#DFCCA6]">
              <span className="w-6 h-6 rounded-lg bg-[#242D3E] dark:bg-[#273044] text-[#DFCCA6] flex items-center justify-center">
                {idx + 1}
              </span>
              Gợi ý #{idx + 1}
            </div>
            <p className="text-sm leading-relaxed text-[#1A2230] dark:text-[#E6E8EE] flex-1">{text}</p>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => copy(text, idx)}
                className="px-3 py-1.5 rounded-lg border border-[#D8DEE8] dark:border-[#293244] bg-[#F4F5F7] dark:bg-[#1D2332] text-xs font-semibold flex items-center gap-1.5 cursor-pointer text-[#1A2230] dark:text-[#E6E8EE]"
              >
                <span className="material-symbols-outlined text-[15px]">content_copy</span>
                {copiedIdx === idx ? 'Đã copy' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => useForRender(text)}
                className="px-3 py-1.5 rounded-lg bg-[#242D3E] hover:bg-[#1B2230] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] text-[#F8F6F1] dark:text-[#141821] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">auto_awesome</span>
                Dùng để Render
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
