import React, { useEffect, useState } from 'react';
import {
  getNanoBananaVersion,
  getNanoThinkingLevel,
  GptMode,
  ImageResolution,
  ModelKind,
  NANO_BANANA_2_LABEL,
  NANO_BANANA_2_PRICE,
  NANO_BANANA_3_LABEL,
  NANO_BANANA_3_PRICE,
  NanoBananaVersion,
  NanoThinkingLevel,
  setNanoBananaVersion,
  setNanoThinkingLevel,
  subscribeNanoBananaVersion,
  subscribeNanoThinkingLevel,
} from '../../services/ai';

interface NanoModelPickerProps {
  modelType: ModelKind;
  onModelTypeChange: (next: ModelKind) => void;
  resolution: ImageResolution;
  onResolutionChange: (next: ImageResolution) => void;
  gptMode: GptMode;
  onGptModeChange: (next: GptMode) => void;
}

/** Theo dõi phiên bản Nano Banana đang chọn (dùng chung giữa mọi công cụ). */
export function useNanoBananaVersion(): NanoBananaVersion {
  const [version, setVersion] = useState<NanoBananaVersion>(getNanoBananaVersion);
  useEffect(() => subscribeNanoBananaVersion(setVersion), []);
  return version;
}

const GPT_MODES: { key: GptMode; badge: string; name: string; desc: string; cost: number }[] = [
  { key: 'low', badge: 'Nhanh', name: 'Low (Cơ bản)', desc: 'Kết xuất ổn định, tiết kiệm xu', cost: 15 },
  { key: 'medium', badge: 'Studio', name: 'Medium (Cao cấp)', desc: 'Chi tiết vật liệu & ánh sáng sâu', cost: 40 },
];

const THINKING_OPTIONS: { key: NanoThinkingLevel; label: string }[] = [
  { key: 'low', label: 'Cơ bản' },
  { key: 'medium', label: 'Trung bình' },
  { key: 'high', label: 'Cao' },
];

const segmentActive =
  'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40';
const segmentIdle =
  'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]';
const cardActive =
  'bg-[#FBF8F1] dark:bg-[#202737] border-[#B89D6C] dark:border-[#C2AC84]/55 shadow-2xs';
const cardIdle =
  'bg-[#FFFFFF] dark:bg-[#12161F] border-[#D8DEE8] dark:border-[#293244] hover:border-[#C2AC84]/50';

const CostChip: React.FC<{ cost: number }> = ({ cost }) => (
  <div className="inline-flex items-center gap-1 self-start px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-[#181D29] border border-[#E5E9F0] dark:border-[#293244] text-[11px] font-bold text-[#7E6439] dark:text-[#DFCCA6] tabular-nums">
    <span className="material-symbols-outlined text-[13px] text-[#9A7B46] dark:text-[#DFCCA6]">
      monetization_on
    </span>
    <span>{cost}</span>
  </div>
);

/**
 * Bộ chọn Model & Độ phân giải (bố cục như Opzen, giao diện theo template Archipics):
 *  1. Nano Banana | GPT 2
 *  2. Nano Banana: Tiêu chuẩn (Nano Banana 2: 1K/2K/4K) | Cao cấp (Nano Banana 3: 1K/2K/4K/8K) + mức suy luận
 *  3. GPT 2: Low | Medium
 */
export const NanoModelPicker: React.FC<NanoModelPickerProps> = ({
  modelType,
  onModelTypeChange,
  resolution,
  onResolutionChange,
  gptMode,
  onGptModeChange,
}) => {
  const [version, setVersion] = useState<NanoBananaVersion>(getNanoBananaVersion);
  const [thinking, setThinking] = useState<NanoThinkingLevel>(getNanoThinkingLevel);

  useEffect(() => subscribeNanoBananaVersion(setVersion), []);
  useEffect(() => subscribeNanoThinkingLevel(setThinking), []);

  // Nano Banana 2 không có 8K → tự hạ về 4K
  useEffect(() => {
    if (version === 'nb2' && resolution === '8K') {
      onResolutionChange('4K');
    }
  }, [version, resolution, onResolutionChange]);

  const handleVersionSelect = (next: NanoBananaVersion) => {
    setNanoBananaVersion(next);
    setVersion(next);
    if (next === 'nb2' && resolution === '8K') onResolutionChange('4K');
  };

  const qualityTiers: { id: NanoBananaVersion; title: string; subtitle: string; badge: string }[] = [
    { id: 'nb2', title: 'Tiêu chuẩn', subtitle: NANO_BANANA_2_LABEL, badge: 'Tiết kiệm' },
    { id: 'nb3', title: 'Cao cấp', subtitle: NANO_BANANA_3_LABEL, badge: 'Siêu thực' },
  ];

  const resolutionOptions: { value: ImageResolution; sub: string; cost: number }[] =
    version === 'nb2'
      ? [
          { value: '1K', sub: 'HD', cost: NANO_BANANA_2_PRICE['1K'] },
          { value: '2K', sub: 'QHD', cost: NANO_BANANA_2_PRICE['2K'] },
          { value: '4K', sub: 'UHD', cost: NANO_BANANA_2_PRICE['4K'] },
        ]
      : [
          { value: '1K', sub: 'HD', cost: NANO_BANANA_3_PRICE['1K'] },
          { value: '2K', sub: 'QHD', cost: NANO_BANANA_3_PRICE['2K'] },
          { value: '4K', sub: 'UHD', cost: NANO_BANANA_3_PRICE['4K'] },
          { value: '8K', sub: 'Đỉnh cao', cost: NANO_BANANA_3_PRICE['8K'] },
        ];

  return (
    <div>
      <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
        Chọn Model & Độ phân giải
      </label>

      <div className="rounded-xl p-1 bg-[#ECEEF2] dark:bg-[#12161F] border border-[#D8DEE8] dark:border-[#293244] grid grid-cols-2 gap-1 mb-2.5">
        <button
          type="button"
          onClick={() => onModelTypeChange('image')}
          className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer border ${
            modelType === 'image' ? segmentActive : segmentIdle
          }`}
        >
          Nano Banana
        </button>
        <button
          type="button"
          onClick={() => onModelTypeChange('gpt')}
          className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer border ${
            modelType === 'gpt' ? segmentActive : segmentIdle
          }`}
        >
          GPT 2
        </button>
      </div>

      {modelType === 'gpt' ? (
        <div className="grid grid-cols-2 gap-2.5">
          {GPT_MODES.map((tier) => {
            const isActive = gptMode === tier.key;
            return (
              <button
                key={tier.key}
                type="button"
                onClick={() => onGptModeChange(tier.key)}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                  isActive ? cardActive : cardIdle
                }`}
              >
                <div className="w-full">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE]">{tier.name}</span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        isActive
                          ? 'bg-[#ECE4D3] text-[#6E552C] dark:bg-[#313B52] dark:text-[#DFCCA6]'
                          : 'bg-[#ECEEF2] dark:bg-[#1D2332] text-[#556074] dark:text-[#94A0B4]'
                      }`}
                    >
                      {tier.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#556074] dark:text-[#94A0B4] mt-1 line-clamp-1">{tier.desc}</p>
                </div>
                <CostChip cost={tier.cost} />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Hàng 1: Chất lượng (Nano Banana 2 vs Nano Banana 3) */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            {qualityTiers.map((tier) => {
              const isSelected = version === tier.id;
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => handleVersionSelect(tier.id)}
                  className={`relative flex flex-col items-center justify-center py-2 px-2.5 rounded-xl border transition-all cursor-pointer ${
                    isSelected ? cardActive : cardIdle
                  }`}
                >
                  <span
                    className={`absolute -top-2 right-2 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                      isSelected
                        ? 'bg-[#C2AC84] text-[#1A2230]'
                        : 'bg-[#ECEEF2] dark:bg-[#1D2332] text-[#556074] dark:text-[#94A0B4]'
                    }`}
                  >
                    {tier.badge}
                  </span>
                  <span
                    className={`text-xs font-bold leading-tight ${
                      isSelected ? 'text-[#7E6439] dark:text-[#DFCCA6]' : 'text-[#1A2230] dark:text-[#E6E8EE]'
                    }`}
                  >
                    {tier.title}
                  </span>
                  <span className="text-[10px] text-[#556074] dark:text-[#94A0B4] mt-0.5">{tier.subtitle}</span>
                </button>
              );
            })}
          </div>

          {/* Hàng 2: Độ phân giải & giá xu (3 ô cho NB2, 4 ô cho NB3) */}
          <div className={`grid gap-1.5 sm:gap-2 ${resolutionOptions.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {resolutionOptions.map((opt) => {
              const isActive = resolution === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onResolutionChange(opt.value)}
                  className={`flex flex-col items-center justify-center py-2 px-1.5 rounded-xl border transition-all cursor-pointer ${
                    isActive ? cardActive : cardIdle
                  }`}
                >
                  <span className="text-xs sm:text-sm font-extrabold leading-tight text-[#1A2230] dark:text-[#E6E8EE]">
                    {opt.value}
                  </span>
                  <span className="text-[10px] text-[#556074] dark:text-[#94A0B4] mt-0.5 truncate max-w-full">
                    {opt.sub}
                  </span>
                  <div className="mt-1.5 flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#F4F5F7] dark:bg-[#181D29] border border-[#E5E9F0] dark:border-[#293244]">
                    <span className="material-symbols-outlined text-[12px] text-[#9A7B46] dark:text-[#DFCCA6]">
                      monetization_on
                    </span>
                    <span className="text-[10px] sm:text-xs font-bold text-[#7E6439] dark:text-[#DFCCA6] tabular-nums leading-none">
                      {opt.cost}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mức độ suy luận (chỉ Nano Banana 3) */}
          {version === 'nb3' && (
            <div className="pt-1">
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-1.5">
                Mức độ suy luận
              </label>
              <div className="grid grid-cols-3 gap-2">
                {THINKING_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setNanoThinkingLevel(opt.key);
                      setThinking(opt.key);
                    }}
                    className={`py-2 px-2 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                      thinking === opt.key ? cardActive + ' text-[#7E6439] dark:text-[#DFCCA6]' : cardIdle + ' text-[#1A2230] dark:text-[#E6E8EE]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-[#556074] dark:text-[#94A0B4] mt-1.5 leading-snug">
                Mức cao giúp AI hiểu prompt phức tạp và bám chi tiết tốt hơn nhưng tạo ảnh lâu hơn.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default NanoModelPicker;
