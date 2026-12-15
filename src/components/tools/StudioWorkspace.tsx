import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { BeforeAfterSlider } from '../common/BeforeAfterSlider';
import { ImageZoomModal } from '../common/ImageZoomModal';
import { useImageGeneration } from '../../hooks/useImageGeneration';
import {
  calculateUnitCost,
  getProxyDownloadUrl,
  GptMode,
  ImageResolution,
  isSafeDisplayUrl,
  ModelKind,
} from '../../services/ai';
import { buildToolPrompt, toolRequiresSource } from '../../services/ai/toolPrompts';

export interface StudioModeCard {
  id: string;
  title: string;
  desc: string;
  icon: string;
  image: string;
}

export interface StudioSampleItem {
  title: string;
  image: string;
}

export interface StudioOptionItem {
  value: string;
  label: string;
}

export interface StudioOptionGroup {
  key: string;
  label: string;
  defaultValue: string;
  options: StudioOptionItem[];
}

export interface StudioGuideStep {
  title: string;
  desc: string;
}

export type StudioModelType = 'nano-banana' | 'gpt-2';
export type StudioResolutionKey = 'Standard' | '1K' | '2K' | '4K' | 'Cơ bản' | 'Cao cấp';

interface OptionSelectorProps {
  label: string;
  value: string;
  options: StudioOptionItem[];
  onChange: (value: string) => void;
}

export const OptionSelector: React.FC<OptionSelectorProps> = ({
  label,
  value,
  options,
  onChange,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const currentOption = options.find((o) => o.value === value) || options[0];

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full rounded-lg border px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer bg-[#FFFFFF] dark:bg-[#12161F] border-[#D8DEE8] dark:border-[#293244] hover:border-[#C2AC84]"
      >
        <div className="min-w-0 flex-1">
          <span className="block text-[10px] font-medium text-[#556074] dark:text-[#94A0B4] truncate">
            {label}
          </span>
          <span className="block text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] truncate mt-0.5">
            {currentOption?.label || value}
          </span>
        </div>
        <span className="w-6 h-6 rounded-full bg-[#F4F5F7] dark:bg-[#1D2332] border border-[#E5E9F0] dark:border-[#293244] flex items-center justify-center shrink-0 text-[#556074] dark:text-[#94A0B4]">
          <span
            className={`material-symbols-outlined text-[15px] transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
          >
            expand_more
          </span>
        </span>
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 rounded-2xl shadow-2xl border p-1.5 z-40 max-h-56 overflow-y-auto bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244]">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#ECEEF2] dark:bg-[#273044] text-[#7E6439] dark:text-[#DFCCA6] font-semibold'
                    : 'text-[#1A2230] dark:text-[#E6E8EE] hover:bg-[#F4F5F7] dark:hover:bg-[#1D2332]'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <span className="material-symbols-outlined text-[16px] text-[#7E6439] dark:text-[#DFCCA6] shrink-0">
                    check_circle
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const NANO_BANANA_TIERS: {
  key: StudioResolutionKey;
  badge: string;
  name: string;
  desc: string;
  cost: number;
}[] = [
  { key: 'Standard', badge: 'Nhanh', name: 'Standard', desc: 'Xem nhanh bố cục và khối', cost: calculateUnitCost({ modelType: 'image', resolution: 'Standard' }) },
  { key: '1K', badge: 'Chi tiết', name: '1K', desc: 'Cân bằng tốc độ và độ nét', cost: calculateUnitCost({ modelType: 'image', resolution: '1K' }) },
  { key: '2K', badge: 'Sắc nét', name: '2K', desc: 'Chuẩn trình bày chủ đầu tư', cost: calculateUnitCost({ modelType: 'image', resolution: '2K' }) },
  { key: '4K', badge: 'Siêu thực', name: '4K', desc: 'Chất lượng studio in ấn', cost: calculateUnitCost({ modelType: 'image', resolution: '4K' }) },
];

const GPT2_TIERS: {
  key: StudioResolutionKey;
  badge: string;
  name: string;
  desc: string;
  cost: number;
}[] = [
  { key: 'Cơ bản', badge: 'Nhanh', name: 'Cơ bản', desc: 'Kết xuất ổn định, tiết kiệm xu', cost: calculateUnitCost({ modelType: 'gpt', gptMode: 'low' }) },
  { key: 'Cao cấp', badge: 'Studio', name: 'Cao cấp', desc: 'Chi tiết vật liệu & ánh sáng sâu', cost: calculateUnitCost({ modelType: 'gpt', gptMode: 'medium' }) },
];

/** Maps the Studio UI model/tier selection onto the real generation pipeline parameters. */
function mapStudioModel(
  aiModel: StudioModelType,
  resolution: StudioResolutionKey
): { modelType: ModelKind; resolution: ImageResolution; gptMode: GptMode } {
  if (aiModel === 'gpt-2') {
    return { modelType: 'gpt', resolution: '1K', gptMode: resolution === 'Cao cấp' ? 'medium' : 'low' };
  }
  const res: ImageResolution =
    resolution === 'Standard' || resolution === '1K' || resolution === '2K' || resolution === '4K'
      ? resolution
      : '2K';
  return { modelType: 'image', resolution: res, gptMode: 'low' };
}

const ASPECT_RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16'];

export interface StudioViewportContext {
  selectedMode: string;
  uploadedImage: string | null;
  currentResultImage: string;
  generatedImages: string[];
  isGenerating: boolean;
  openSampleModal: () => void;
  openGuideModal: () => void;
}

export interface StudioToolConfig {
  toolId: string;
  toolName: string;
  studioEyebrow?: string;
  dashboardTitle: string;
  dashboardSubtitle: string;
  modes: StudioModeCard[];
  initialMode?: string | null;
  onModeChange?: (modeId: string | null) => void;
  onBackFromWorkspace?: () => void;
  uploadTitle?: string;
  uploadDragText?: string;
  uploadFormatsText?: string;
  samples: StudioSampleItem[];
  promptTitle?: string;
  promptPlaceholder?: string;
  defaultPrompt: string;
  autoPromptsByMode: Record<string, string[]>;
  optionGroups: StudioOptionGroup[];
  /** @deprecated Results now come from the real AI pipeline; kept only for backwards compatibility. */
  resultPoolsByMode?: Record<string, string[]>;
  comparatorBeforeLabel?: string;
  comparatorAfterLabel?: string;
  emptyHintText: string;
  guideTitle: string;
  guideSteps: [StudioGuideStep, StudioGuideStep, StudioGuideStep];
  downloadPrefix: string;
  zoomTitle?: string;
  extraStepThreeTop?: React.ReactNode;
  renderCustomMainFrame?: (ctx: StudioViewportContext) => React.ReactNode | null;
  renderExtraTopBarLeft?: (ctx: StudioViewportContext) => React.ReactNode;
  onGenerationSuccess?: () => void;
  onUploadedImageChange?: (img: string | null) => void;
  /** Optional mask composite (original + RED mask overlay). Return null when no mask was drawn. */
  maskProvider?: (sourceImage: string) => Promise<string | null>;
  /** Override whether an input image is mandatory (defaults per toolId). */
  requiresSourceImage?: boolean;
}

export const StudioWorkspace: React.FC<StudioToolConfig> = ({
  toolId,
  toolName,
  studioEyebrow = 'AchiPics Studio',
  dashboardTitle,
  dashboardSubtitle,
  modes,
  initialMode = null,
  onModeChange,
  onBackFromWorkspace,
  uploadTitle,
  uploadDragText,
  uploadFormatsText,
  samples,
  promptTitle = '2. Mô tả Prompt',
  promptPlaceholder,
  defaultPrompt,
  autoPromptsByMode,
  optionGroups,
  comparatorBeforeLabel = 'AI',
  comparatorAfterLabel = 'GỐC',
  emptyHintText,
  guideTitle,
  guideSteps,
  downloadPrefix,
  zoomTitle = 'Bản Xem Phối Cảnh Chi Tiết',
  extraStepThreeTop,
  renderCustomMainFrame,
  renderExtraTopBarLeft,
  onGenerationSuccess,
  onUploadedImageChange,
  maskProvider,
  requiresSourceImage,
}) => {
  const { t, setActiveRoute, historyList, toggleFavorite } = useApp();
  const {
    isGenerating,
    slots,
    progressiveUrls,
    timerNotice,
    refundSummary,
    errorBanner,
    setErrorBanner,
    startGeneration,
    cancelGeneration,
  } = useImageGeneration();

  const [selectedMode, setSelectedModeState] = useState<string | null>(initialMode);
  const [isModeDropdownOpen, setIsModeDropdownOpen] = useState(false);
  const modeDropdownRef = useRef<HTMLDivElement>(null);

  const [uploadedImage, setUploadedImageState] = useState<string | null>(null);
  const [refImages, setRefImages] = useState<string[]>([]);
  const sourceInputRef = useRef<HTMLInputElement>(null);

  const [optionValues, setOptionValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    optionGroups.forEach((g) => {
      initial[g.key] = g.defaultValue;
    });
    return initial;
  });

  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [aiModel, setAiModel] = useState<StudioModelType>('nano-banana');
  const [resolution, setResolution] = useState<StudioResolutionKey>('2K');
  const [imageCount, setImageCount] = useState<number>(2);
  const [prompt, setPrompt] = useState<string>(defaultPrompt);

  const [isPreparing, setIsPreparing] = useState(false);
  const [selectedResultIndex, setSelectedResultIndex] = useState(0);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const [isSampleModalOpen, setIsSampleModalOpen] = useState(false);
  const [isPromptModalOpen, setIsPromptModalOpen] = useState(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const generatedImages = progressiveUrls;
  const batchDone = slots.filter((s) => s.status === 'completed').length;
  const isBusy = isGenerating || isPreparing;
  const wasGeneratingRef = useRef(false);

  // Fire `onGenerationSuccess` once a batch finishes with at least one image
  useEffect(() => {
    if (wasGeneratingRef.current && !isGenerating && progressiveUrls.length > 0) {
      onGenerationSuccess?.();
    }
    wasGeneratingRef.current = isGenerating;
  }, [isGenerating, progressiveUrls.length, onGenerationSuccess]);

  // Clamp selection when progressive results arrive
  useEffect(() => {
    if (progressiveUrls.length > 0 && selectedResultIndex >= progressiveUrls.length) {
      setSelectedResultIndex(0);
    }
  }, [progressiveUrls.length, selectedResultIndex]);

  useEffect(() => {
    setSelectedModeState(initialMode);
  }, [initialMode]);

  // Reset the prompt when the host tool switches (e.g. moving between extended tools)
  useEffect(() => {
    setPrompt(defaultPrompt);
  }, [defaultPrompt]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (modeDropdownRef.current && !modeDropdownRef.current.contains(e.target as Node)) {
        setIsModeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
    };
  }, []);

  const setSelectedMode = (next: string | null) => {
    setSelectedModeState(next);
    onModeChange?.(next);
  };

  const setUploadedImage = (img: string | null) => {
    setUploadedImageState(img);
    onUploadedImageChange?.(img);
  };

  const currentTiers = aiModel === 'nano-banana' ? NANO_BANANA_TIERS : GPT2_TIERS;
  const activeTier = currentTiers.find((tier) => tier.key === resolution) || currentTiers[0];
  const totalCost = activeTier.cost * imageCount;

  const handleModelSwitch = (nextModel: StudioModelType) => {
    setAiModel(nextModel);
    if (nextModel === 'nano-banana') {
      setResolution('2K');
    } else {
      setResolution('Cơ bản');
    }
  };

  const handleAutoPrompt = () => {
    const fallbackList = Object.values(autoPromptsByMode)[0] || [defaultPrompt];
    const list = autoPromptsByMode[selectedMode || modes[0]?.id || ''] || fallbackList;
    const picked = list[Math.floor(Math.random() * list.length)];
    setPrompt(picked);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setUploadedImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleRefUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const remaining = 5 - refImages.length;
    files.slice(0, remaining).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setRefImages((prev) => (prev.length < 5 ? [...prev, reader.result as string] : prev));
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleGenerate = async () => {
    setStatusNotice(null);
    setErrorBanner(null);

    const mustHaveSource = requiresSourceImage ?? toolRequiresSource(toolId);
    if (mustHaveSource && !uploadedImage) {
      setStatusNotice('Vui lòng tải ảnh đầu vào ở Bước 1 (hoặc bấm ? để chọn ảnh mẫu) trước khi render.');
      return;
    }
    if (!prompt.trim()) {
      setStatusNotice('Vui lòng nhập mô tả Prompt ở Bước 2.');
      return;
    }

    setIsPreparing(true);
    try {
      const maskComposite = uploadedImage && maskProvider ? await maskProvider(uploadedImage) : null;
      const pipeline = mapStudioModel(aiModel, resolution);
      const optionList = optionGroups.map((g) => {
        const value = optionValues[g.key] || g.defaultValue;
        const label = g.options.find((o) => o.value === value)?.label || value;
        return { label: g.label, value: label };
      });

      const finalPrompt = buildToolPrompt({
        toolId,
        mode: selectedMode,
        userPrompt: prompt,
        options: optionList,
        aspectRatio,
        hasSourceImage: Boolean(uploadedImage),
        hasMask: Boolean(maskComposite),
      });

      const allowRefs = !(pipeline.modelType === 'image' && pipeline.resolution === 'Standard');
      const referenceImages = [
        ...(maskComposite ? [maskComposite] : []),
        ...(allowRefs ? refImages : []),
      ];

      setSelectedResultIndex(0);
      setIsPreparing(false);
      await startGeneration({
        toolId,
        toolName: activeModeMeta?.title && activeModeMeta.title !== toolName
          ? `${toolName} · ${activeModeMeta.title}`
          : toolName,
        prompt: finalPrompt,
        modelType: pipeline.modelType,
        resolution: pipeline.resolution,
        gptMode: pipeline.gptMode,
        aspectRatio,
        numberOfImages: imageCount,
        imageModel: 'GEM_PIX_2',
        sourceImage: uploadedImage,
        referenceImages,
        styleLabel: optionList[0]?.value,
      });
    } catch (err: any) {
      setStatusNotice(err?.message || 'Không thể khởi tạo tác vụ render.');
    } finally {
      setIsPreparing(false);
    }
  };

  const handleDownloadCurrent = () => {
    if (!isSafeDisplayUrl(currentResultImage)) return;
    const href = /^https?:\/\//i.test(currentResultImage)
      ? getProxyDownloadUrl(currentResultImage)
      : currentResultImage;
    const link = document.createElement('a');
    link.href = href;
    link.download = `${downloadPrefix}_${selectedResultIndex + 1}_${Date.now()}.webp`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const activeModeMeta = modes.find((m) => m.id === selectedMode) || modes[0];
  const currentResultImage = generatedImages[selectedResultIndex] || '';

  // Favorite is synced with the persisted history item of the currently displayed result
  const currentSlot = slots.find((s) => s.imageUrl === currentResultImage) || null;
  const currentHistoryId = currentSlot?.jobId ? `${toolId}-${currentSlot.jobId}` : null;
  const currentHistoryItem = currentHistoryId
    ? historyList.find((h) => h.id === currentHistoryId) || null
    : null;
  const isFavorite = Boolean(currentHistoryItem?.isFavorite);
  const handleToggleFavorite = () => {
    if (currentHistoryItem) {
      toggleFavorite(currentHistoryItem.id);
    } else {
      setStatusNotice('Ảnh đang được lưu vào Lịch sử, vui lòng thử lại sau vài giây.');
    }
  };
  const failedSlots = slots.filter((s) => s.status === 'failed' && s.error);

  // 1. Mode Selection Dashboard (When no mode picked yet)
  if (!selectedMode) {
    return (
      <div className="py-10 px-4 sm:px-6 lg:px-8 max-w-[1440px] mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="text-xs font-bold uppercase tracking-[3px] text-[#7E6439] dark:text-[#DFCCA6] mb-2">
            {studioEyebrow}
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-[#1A2230] dark:text-[#E6E8EE] tracking-tight">
            {dashboardTitle}
          </h2>
          <p className="text-sm text-[#556074] dark:text-[#94A0B4] mt-2.5 leading-relaxed">
            {dashboardSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {modes.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => setSelectedMode(card.id)}
              className="group relative h-80 md:h-88 rounded-3xl overflow-hidden border border-[#D8DEE8] dark:border-[#293244] hover:border-[#C2AC84] text-left cursor-pointer shadow-md transition-all duration-300 hover:-translate-y-1"
            >
              <img
                src={card.image}
                alt={card.title}
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0D1118]/95 via-[#0D1118]/45 to-[#0D1118]/15" />

              <div className="absolute inset-x-0 bottom-0 p-6 flex flex-col gap-3">
                <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center text-white shadow-xs">
                  <span className="material-symbols-outlined text-[22px]">{card.icon}</span>
                </div>

                <div>
                  <h3 className="text-xl font-bold text-white tracking-tight">{card.title}</h3>
                  <p className="text-xs text-white/80 mt-1.5 leading-relaxed line-clamp-2">
                    {card.desc}
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#DFCCA6] group-hover:gap-2.5 transition-all pt-1">
                  <span>Bắt đầu ngay</span>
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const viewportCtx: StudioViewportContext = {
    selectedMode,
    uploadedImage,
    currentResultImage,
    generatedImages,
    isGenerating,
    openSampleModal: () => setIsSampleModalOpen(true),
    openGuideModal: () => setIsGuideModalOpen(true),
  };

  const customMainFrame = renderCustomMainFrame ? renderCustomMainFrame(viewportCtx) : null;

  // 2. Split Workspace (Layout 2 Independent Fixed-Height Cards)
  return (
    <div className="max-w-[1920px] mx-auto w-full flex flex-col lg:flex-row gap-6 lg:gap-8 px-4 pt-6 pb-6">
      {/* LEFT COLUMN */}
      <aside className="w-full lg:w-[40%] lg:sticky lg:top-[128px] lg:h-[calc(100vh-152px)] rounded-2xl border shadow-xs bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] flex flex-col overflow-hidden">
        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Header Sidebar */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                if (onBackFromWorkspace) {
                  onBackFromWorkspace();
                } else {
                  setSelectedMode(null);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer bg-[#F4F5F7] dark:bg-[#1D2332] hover:bg-[#E6E9F0] dark:hover:bg-[#252C3D] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]"
            >
              <span className="material-symbols-outlined text-[15px]">arrow_back</span>
              <span>Quay lại</span>
            </button>

            <div className="relative" ref={modeDropdownRef}>
              <button
                type="button"
                onClick={() => setIsModeDropdownOpen((prev) => !prev)}
                className="w-full p-3 rounded-2xl bg-[#F8F9FB] dark:bg-[#1D2332] border border-[#D8DEE8] dark:border-[#293244] hover:border-[#C2AC84]/70 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#242D3E] dark:bg-[#273044] text-[#DFCCA6] border border-transparent dark:border-[#C2AC84]/30 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[20px]">
                      {activeModeMeta?.icon || 'auto_awesome'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[11px] font-medium text-[#7E6439] dark:text-[#DFCCA6]">
                      Bấm để chuyển chế độ
                    </span>
                    <span className="block text-sm font-bold text-[#1A2230] dark:text-[#E6E8EE] truncate">
                      {activeModeMeta?.title}
                    </span>
                  </div>
                </div>
                <span
                  className={`material-symbols-outlined text-[20px] text-[#556074] dark:text-[#94A0B4] transition-transform ${
                    isModeDropdownOpen ? 'rotate-180' : ''
                  }`}
                >
                  expand_more
                </span>
              </button>

              {isModeDropdownOpen && (
                <div className="absolute left-0 right-0 mt-2 rounded-2xl shadow-2xl border p-1.5 z-40 max-h-72 overflow-y-auto bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244]">
                  {modes.map((card) => {
                    const isSelected = card.id === selectedMode;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          setSelectedMode(card.id);
                          setIsModeDropdownOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#ECEEF2] dark:bg-[#273044] text-[#7E6439] dark:text-[#DFCCA6] font-bold'
                            : 'text-[#1A2230] dark:text-[#E6E8EE] hover:bg-[#F4F5F7] dark:hover:bg-[#1D2332]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="material-symbols-outlined text-[18px]">{card.icon}</span>
                          <span>{card.title}</span>
                        </div>
                        {isSelected && (
                          <span className="material-symbols-outlined text-[16px]">check_circle</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Step Card 1: Upload Image */}
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#151A25] p-4 border border-[#E5E9F0] dark:border-[#222938]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                {uploadTitle || `1. ${t('uploadImage')}`}
              </h3>
              <button
                type="button"
                onClick={() => setIsSampleModalOpen(true)}
                className="w-6 h-6 rounded-full border border-[#D8DEE8] dark:border-[#293244] bg-[#FFFFFF] dark:bg-[#1D2332] text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] flex items-center justify-center transition-colors cursor-pointer"
                title="Chọn ảnh mẫu"
                aria-label="Chọn ảnh mẫu"
              >
                <span className="material-symbols-outlined text-[14px]">question_mark</span>
              </button>
            </div>

            <input
              ref={sourceInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              className="hidden"
            />

            {uploadedImage ? (
              <div className="relative max-w-[240px] aspect-video rounded-2xl border border-[#C2AC84] overflow-hidden bg-[#12161F] group">
                <img
                  src={uploadedImage}
                  alt="Ảnh gốc"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2">
                  <button
                    type="button"
                    onClick={() => sourceInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-lg bg-[#C2AC84] text-[#141821] text-[11px] font-bold hover:bg-[#CEBA95] cursor-pointer"
                  >
                    Thay đổi
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadedImage(null)}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-500 cursor-pointer"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => sourceInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center p-5 border border-dashed border-[#C7D0DE] dark:border-[#343F56] hover:border-[#C2AC84] rounded-xl bg-[#FFFFFF] dark:bg-[#12161F]/80 hover:bg-[#FFFFFF] dark:hover:bg-[#12161F] transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[28px] text-[#7E6439] dark:text-[#DFCCA6] mb-1.5">
                  cloud_upload
                </span>
                <p className="text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE]">
                  {uploadDragText || t('dragDropText')}
                </p>
                <p className="text-[11px] text-[#7C8699] dark:text-[#6E7A91] mt-0.5">
                  {uploadFormatsText || t('supportFormats')}
                </p>
              </button>
            )}
          </div>

          {/* Step Card 2: Prompt Description */}
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#151A25] p-4 border border-[#E5E9F0] dark:border-[#222938]">
            <h3 className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE] mb-2.5">
              {promptTitle}
            </h3>

            <div className="relative">
              <textarea
                rows={6}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={promptPlaceholder || t('promptPlaceholder')}
                className="w-full p-3 pr-10 pb-9 text-xs leading-relaxed rounded-xl border bg-[#FFFFFF] dark:bg-[#12161F] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE] placeholder:text-[#7C8699] dark:placeholder:text-[#6E7A91] focus:outline-none focus:border-[#C2AC84] resize-none"
              />
              <button
                type="button"
                onClick={() => setIsPromptModalOpen(true)}
                className="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-lg border border-[#D8DEE8] dark:border-[#293244] bg-[#F4F5F7] dark:bg-[#1D2332] text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] flex items-center justify-center transition-colors cursor-pointer"
                title="Mở rộng khung soạn Prompt"
                aria-label="Phóng to khung soạn Prompt"
              >
                <span className="material-symbols-outlined text-[16px]">open_in_full</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleAutoPrompt}
              className="w-full mt-2.5 py-2.5 px-4 bg-[#242D3E] hover:bg-[#1B2230] dark:bg-[#232B3D] dark:hover:bg-[#2C364D] text-[#F4F5F7] dark:text-[#E6E8EE] border border-transparent dark:border-[#323D54] rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px] text-[#DFCCA6]">auto_fix_high</span>
              <span>{t('autoPromptBtn')}</span>
            </button>
          </div>

          {/* Step Card 3: Detailed Options */}
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#151A25] p-4 border border-[#E5E9F0] dark:border-[#222938] space-y-3">
            <h3 className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE]">
              3. Tùy chọn chi tiết
            </h3>

            {extraStepThreeTop}

            <div className="grid grid-cols-2 gap-2.5">
              {optionGroups.map((group) => (
                <OptionSelector
                  key={group.key}
                  label={group.label}
                  value={optionValues[group.key] || group.defaultValue}
                  onChange={(val) =>
                    setOptionValues((prev) => ({
                      ...prev,
                      [group.key]: val,
                    }))
                  }
                  options={group.options}
                />
              ))}
            </div>
          </div>

          {/* Step Card 4: Output Configuration */}
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#151A25] p-4 border border-[#E5E9F0] dark:border-[#222938] space-y-4">
            <h3 className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE]">
              Cấu hình đầu ra
            </h3>

            {/* Reference Images (max 5, locked on Standard) */}
            <div>
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
                {t('referenceImages')}
              </label>

              {resolution === 'Standard' ? (
                <button
                  type="button"
                  onClick={() => setResolution('1K')}
                  className="w-full h-20 rounded-xl border border-dashed border-[#C7D0DE] dark:border-[#343F56] bg-[#FFFFFF] dark:bg-[#12161F]/80 hover:border-[#C2AC84] px-4 flex items-center justify-center gap-3 text-left transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[24px] text-[#9A7B46] dark:text-[#DFCCA6] shrink-0">
                    lock
                  </span>
                  <div className="text-[11px] leading-snug text-[#556074] dark:text-[#94A0B4]">
                    <span className="font-bold text-[#1A2230] dark:text-[#E6E8EE] block">
                      Ảnh tham chiếu đang khóa ở chế độ Standard
                    </span>
                    <span>Bấm để nâng lên 1K / 2K / 4K và mở khóa tối đa 5 ảnh</span>
                  </div>
                </button>
              ) : (
                <div className="grid grid-cols-5 gap-2">
                  {refImages.map((ref, idx) => (
                    <div
                      key={idx}
                      className="relative aspect-square rounded-xl overflow-hidden border border-[#D8DEE8] dark:border-[#293244] bg-[#12161F] group"
                    >
                      <img src={ref} alt={`Tham chiếu ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setRefImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white hover:text-rose-400 flex items-center justify-center cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[13px]">close</span>
                      </button>
                    </div>
                  ))}

                  {refImages.length < 5 && (
                    <label className="aspect-square flex flex-col items-center justify-center border border-dashed border-[#C7D0DE] dark:border-[#343F56] hover:border-[#C2AC84] rounded-xl cursor-pointer bg-[#FFFFFF] dark:bg-[#12161F]/80 text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] transition-colors">
                      <span className="material-symbols-outlined text-[18px]">add</span>
                      <span className="text-[10px] font-semibold mt-0.5">Thêm</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleRefUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* AspectRatioSelector */}
            <div>
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
                {t('aspectRatioLabel')}
              </label>
              <div className="rounded-xl p-1 bg-[#ECEEF2] dark:bg-[#12161F] border border-[#D8DEE8] dark:border-[#293244] grid grid-cols-5 gap-1">
                {ASPECT_RATIOS.map((ratio) => {
                  const isActive = aspectRatio === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer tabular-nums border ${
                        isActive
                          ? 'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40'
                          : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] hover:bg-[#FFFFFF]/60 dark:hover:bg-[#1D2332]'
                      }`}
                    >
                      {ratio}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ModelSelector + ResolutionSelector */}
            <div>
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
                Chọn Model & Độ phân giải
              </label>

              <div className="rounded-xl p-1 bg-[#ECEEF2] dark:bg-[#12161F] border border-[#D8DEE8] dark:border-[#293244] grid grid-cols-2 gap-1 mb-2.5">
                <button
                  type="button"
                  onClick={() => handleModelSwitch('nano-banana')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer border ${
                    aiModel === 'nano-banana'
                      ? 'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40'
                      : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]'
                  }`}
                >
                  Nano Banana
                </button>
                <button
                  type="button"
                  onClick={() => handleModelSwitch('gpt-2')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer border ${
                    aiModel === 'gpt-2'
                      ? 'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40'
                      : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]'
                  }`}
                >
                  GPT 2
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {currentTiers.map((tier) => {
                  const isActive = resolution === tier.key;
                  return (
                    <button
                      key={tier.key}
                      type="button"
                      onClick={() => setResolution(tier.key)}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                        isActive
                          ? 'bg-[#FBF8F1] dark:bg-[#202737] border-[#B89D6C] dark:border-[#C2AC84]/55 shadow-2xs'
                          : 'bg-[#FFFFFF] dark:bg-[#12161F] border-[#D8DEE8] dark:border-[#293244] hover:border-[#C2AC84]/50'
                      }`}
                    >
                      <div className="w-full">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                            {tier.name}
                          </span>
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
                        <p className="text-[11px] text-[#556074] dark:text-[#94A0B4] mt-1 line-clamp-1">
                          {tier.desc}
                        </p>
                      </div>

                      <div className="inline-flex items-center gap-1 self-start px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-[#181D29] border border-[#E5E9F0] dark:border-[#293244] text-[11px] font-bold text-[#7E6439] dark:text-[#DFCCA6] tabular-nums">
                        <span className="material-symbols-outlined text-[13px] text-[#9A7B46] dark:text-[#DFCCA6]">
                          monetization_on
                        </span>
                        <span>{tier.cost}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Image Count */}
            <div>
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
                {t('imageCountLabel')}
              </label>
              <div className="rounded-xl p-1 bg-[#ECEEF2] dark:bg-[#12161F] border border-[#D8DEE8] dark:border-[#293244] grid grid-cols-4 gap-1">
                {[1, 2, 3, 4].map((num) => {
                  const isActive = imageCount === num;
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setImageCount(num)}
                      className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer tabular-nums border ${
                        isActive
                          ? 'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40'
                          : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] hover:bg-[#FFFFFF]/60 dark:hover:bg-[#1D2332]'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {(statusNotice || errorBanner) && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{statusNotice || errorBanner}</span>
              {errorBanner && /xu|credit/i.test(errorBanner) ? (
                <button
                  type="button"
                  onClick={() => setActiveRoute('/pricing')}
                  className="px-2.5 py-1 rounded-lg bg-[#242D3E] text-[#F8F6F1] dark:bg-[#C2AC84] dark:text-[#141821] font-bold whitespace-nowrap cursor-pointer"
                >
                  Nạp Credits
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setStatusNotice(null);
                    setErrorBanner(null);
                  }}
                  className="p-1 rounded-lg hover:bg-rose-500/15 cursor-pointer"
                  aria-label="Đóng thông báo"
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>
              )}
            </div>
          )}

          {timerNotice && (
            <div
              className={`p-3 rounded-xl border text-xs ${
                timerNotice.level === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
                  : timerNotice.level === 'warning'
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                    : 'bg-sky-500/10 border-sky-500/30 text-sky-700 dark:text-sky-300'
              }`}
            >
              {timerNotice.message}
            </div>
          )}

          {refundSummary && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              {refundSummary}
            </div>
          )}

          {!isGenerating && failedSlots.length > 0 && (
            <div className="p-3 rounded-xl bg-rose-500/5 border border-rose-500/20 text-[11px] text-rose-600 dark:text-rose-300 space-y-1">
              {failedSlots.map((s) => (
                <p key={s.index}>
                  Ảnh #{s.index + 1}: {s.error}
                  {s.refundedAmount > 0 ? ` (đã hoàn ${s.refundedAmount} xu)` : ''}
                </p>
              ))}
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        <div className="p-4 border-t border-[#E5E9F0] dark:border-[#293244] bg-[#FFFFFF] dark:bg-[#181D29] shrink-0 flex gap-2">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isBusy}
            className={`flex-1 py-3.5 px-5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isBusy
                ? 'bg-[#ECEEF2] dark:bg-[#222938] text-[#7C8699] dark:text-[#6E7A91] cursor-not-allowed'
                : 'bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] dark:text-[#141821] shadow-sm'
            }`}
          >
            {isBusy ? (
              <>
                <span className="material-symbols-outlined text-[18px] animate-spin">
                  progress_activity
                </span>
                <span>{t('generatingBtn')}</span>
              </>
            ) : (
              <>
                <span>{t('generateBtn')}</span>
                <span className="opacity-40">|</span>
                <span className="tabular-nums">{totalCost}</span>
                <span className="material-symbols-outlined text-[18px] text-[#DFCCA6] dark:text-[#6B4E1E]">
                  monetization_on
                </span>
              </>
            )}
          </button>
          {isGenerating && (
            <button
              type="button"
              onClick={cancelGeneration}
              className="px-4 rounded-xl border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#556074] dark:text-[#94A0B4] hover:text-rose-500 hover:border-rose-400 transition-colors cursor-pointer"
              title="Hủy theo dõi tác vụ"
            >
              Hủy
            </button>
          )}
        </div>
      </aside>

      {/* RIGHT COLUMN */}
      <section className="flex-1 lg:sticky lg:top-[128px] lg:h-[calc(100vh-152px)] min-h-[540px] rounded-2xl border shadow-xs bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] flex flex-col overflow-hidden relative">
        <div className="flex-1 relative p-3 sm:p-4 flex flex-col overflow-hidden">
          {customMainFrame ? (
            <div className="flex-1 flex flex-col gap-3 overflow-hidden">
              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  {isGenerating && (
                    <div className="px-3 py-1.5 rounded-full bg-[#181D29]/85 backdrop-blur-md text-[#E6E8EE] text-xs font-semibold flex items-center gap-2 border border-white/10">
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-[#C2AC84] border-t-transparent animate-spin" />
                      <span className="tabular-nums">
                        Đang xử lý ({batchDone}/{imageCount})...
                      </span>
                    </div>
                  )}
                  {renderExtraTopBarLeft?.(viewportCtx)}
                </div>

                {generatedImages.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadCurrent}
                      className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F5F7] dark:bg-[#1D2332] hover:bg-[#E6E9F0] dark:hover:bg-[#273044] border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] shadow-2xs transition-colors"
                    >
                      <span className="material-symbols-outlined text-[16px]">download</span>
                      <span className="hidden sm:inline">{t('btnDownload')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsZoomOpen(true)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F5F7] dark:bg-[#1D2332] hover:bg-[#E6E9F0] dark:hover:bg-[#273044] border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] shadow-2xs transition-colors cursor-pointer"
                      title="Phóng to"
                    >
                      <span className="material-symbols-outlined text-[16px]">zoom_in</span>
                      <span className="hidden sm:inline">Phóng to</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleFavorite}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shadow-2xs transition-colors cursor-pointer ${
                        isFavorite
                          ? 'bg-[#242D3E] border-[#242D3E] text-[#F8F6F1] dark:bg-[#273044] dark:border-[#C2AC84]/50 dark:text-[#DFCCA6]'
                          : 'bg-[#F4F5F7] dark:bg-[#1D2332] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE] hover:bg-[#E6E9F0] dark:hover:bg-[#273044]'
                      }`}
                      title={t('btnFavorite')}
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        {isFavorite ? 'favorite' : 'favorite_border'}
                      </span>
                      <span className="hidden sm:inline">{t('btnFavorite')}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex-1 rounded-2xl overflow-hidden bg-[#F4F5F7] dark:bg-[#12161F] border border-[#E5E9F0] dark:border-[#222938] relative">
                {customMainFrame}
                {isGenerating && generatedImages.length === 0 && (
                  <div className="absolute inset-0 z-20 backdrop-blur-sm bg-[#F3F4F6]/80 dark:bg-[#12161F]/80 flex flex-col items-center justify-center gap-3">
                    <div className="w-11 h-11 rounded-full border-3 border-[#C2AC84] border-t-transparent animate-spin" />
                    <p className="text-sm font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                      Đang xử lý (0/{imageCount})...
                    </p>
                    <p className="text-xs text-[#556074] dark:text-[#94A0B4]">
                      Hệ thống đang xử lý chi tiết, vật liệu và ánh sáng AI
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : generatedImages.length === 0 ? (
            <div className="flex-1 rounded-2xl border border-dashed border-[#D8DEE8] dark:border-[#293244] bg-[#F4F5F7] dark:bg-[#12161F] flex flex-col items-center justify-center p-6 text-center relative overflow-hidden">
              <button
                type="button"
                onClick={() => setIsGuideModalOpen(true)}
                className="px-6 py-3 rounded-xl bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#273044] dark:hover:bg-[#303B54] dark:text-[#DFCCA6] dark:border dark:border-[#C2AC84]/35 font-semibold text-sm shadow-xs flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">menu_book</span>
                <span>{t('tabGuide')}</span>
              </button>
              <p className="text-xs text-[#556074] dark:text-[#94A0B4] mt-3 max-w-sm leading-relaxed">
                {emptyHintText}
              </p>

              {isGenerating && (
                <div className="absolute inset-0 z-20 backdrop-blur-sm bg-[#F3F4F6]/80 dark:bg-[#12161F]/80 flex flex-col items-center justify-center gap-3">
                  <div className="w-11 h-11 rounded-full border-3 border-[#C2AC84] border-t-transparent animate-spin" />
                  <p className="text-sm font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                    Đang xử lý (0/{imageCount})...
                  </p>
                  <p className="text-xs text-[#556074] dark:text-[#94A0B4]">
                    Hệ thống đang dựng ánh sáng, vật liệu và phối cảnh AI
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-3 overflow-hidden">
              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  {isGenerating && (
                    <div className="px-3 py-1.5 rounded-full bg-[#181D29]/85 backdrop-blur-md text-[#E6E8EE] text-xs font-semibold flex items-center gap-2 border border-white/10">
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-[#C2AC84] border-t-transparent animate-spin" />
                      <span className="tabular-nums">
                        Đang xử lý ({batchDone}/{imageCount})...
                      </span>
                    </div>
                  )}
                  {renderExtraTopBarLeft?.(viewportCtx)}
                </div>

                <div className="flex items-center gap-2">
                  <button
                      type="button"
                      onClick={handleDownloadCurrent}
                      className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F5F7] dark:bg-[#1D2332] hover:bg-[#E6E9F0] dark:hover:bg-[#273044] border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] shadow-2xs transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">download</span>
                    <span className="hidden sm:inline">{t('btnDownload')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsZoomOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F5F7] dark:bg-[#1D2332] hover:bg-[#E6E9F0] dark:hover:bg-[#273044] border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] shadow-2xs transition-colors cursor-pointer"
                    title="Phóng to"
                  >
                    <span className="material-symbols-outlined text-[16px]">zoom_in</span>
                    <span className="hidden sm:inline">Phóng to</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold shadow-2xs transition-colors cursor-pointer ${
                      isFavorite
                        ? 'bg-[#242D3E] border-[#242D3E] text-[#F8F6F1] dark:bg-[#273044] dark:border-[#C2AC84]/50 dark:text-[#DFCCA6]'
                        : 'bg-[#F4F5F7] dark:bg-[#1D2332] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE] hover:bg-[#E6E9F0] dark:hover:bg-[#273044]'
                    }`}
                    title={t('btnFavorite')}
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {isFavorite ? 'favorite' : 'favorite_border'}
                    </span>
                    <span className="hidden sm:inline">{t('btnFavorite')}</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 rounded-2xl overflow-hidden bg-[#F4F5F7] dark:bg-[#12161F] border border-[#E5E9F0] dark:border-[#222938] relative">
                {uploadedImage ? (
                  <BeforeAfterSlider
                    beforeImage={currentResultImage}
                    afterImage={uploadedImage}
                    beforeLabel={comparatorBeforeLabel}
                    afterLabel={comparatorAfterLabel}
                    className="h-full w-full rounded-none border-0"
                  />
                ) : (
                  <img
                    src={currentResultImage}
                    alt="Kết quả render AI"
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                )}
              </div>
            </div>
          )}

          {/* Floating Circular Help Button */}
          <button
            type="button"
            onClick={() => setIsGuideModalOpen(true)}
            className="absolute bottom-6 right-6 z-30 w-12 h-12 rounded-full bg-[#242D3E] dark:bg-[#273044] text-[#DFCCA6] border border-transparent dark:border-[#C2AC84]/40 shadow-lg flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
            title="Hướng dẫn sử dụng"
            aria-label="Hướng dẫn sử dụng"
          >
            <span className="material-symbols-outlined text-[22px]">help</span>
          </button>
        </div>

        {/* Fixed Bottom Thumbnail Strip */}
        {(generatedImages.length > 0 || isGenerating) && (
          <div className="border-t border-[#E5E9F0] dark:border-[#293244] p-2.5 bg-[#F8F9FB] dark:bg-[#151A25] shrink-0">
            <div className="flex items-center justify-center gap-2.5 overflow-x-auto py-0.5">
              {generatedImages.map((img, idx) => {
                const isSelected = selectedResultIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedResultIndex(idx)}
                    className={`w-16 md:w-20 aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-pointer shrink-0 ${
                      isSelected
                        ? 'border-[#C2AC84] scale-105 shadow-sm'
                        : 'border-[#D8DEE8] dark:border-[#293244] opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={img}
                      alt={`Kết quả ${idx + 1}`}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                );
              })}

              {isGenerating &&
                Array.from({ length: Math.max(0, imageCount - generatedImages.length) }).map(
                  (_, sIdx) => (
                    <div
                      key={`skel-${sIdx}`}
                      className="w-16 md:w-20 aspect-square rounded-lg border border-dashed border-[#C2AC84]/60 skeleton-shimmer bg-[#C2AC84]/10 flex items-center justify-center shrink-0"
                    >
                      <span className="material-symbols-outlined text-[18px] text-[#7E6439] dark:text-[#DFCCA6] animate-pulse">
                        image
                      </span>
                    </div>
                  )
                )}
            </div>
          </div>
        )}
      </section>

      {/* Zoom Modal */}
      <ImageZoomModal
        isOpen={isZoomOpen}
        onClose={() => setIsZoomOpen(false)}
        imageUrl={currentResultImage}
        title={zoomTitle}
      />

      {/* Sample Image Modal */}
      {isSampleModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-2xl w-full rounded-2xl border shadow-2xl overflow-hidden bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
            <div className="px-5 py-4 border-b border-[#E5E9F0] dark:border-[#293244] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Thư viện ảnh mẫu đầu vào</h3>
                <p className="text-xs text-[#556074] dark:text-[#94A0B4] mt-0.5">
                  Chọn nhanh một ảnh mẫu để thử nghiệm tính năng giữ khối & so sánh Before/After
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSampleModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#ECEEF2] dark:hover:bg-[#252C3D] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3">
              {samples.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setUploadedImage(sample.image);
                    setIsSampleModalOpen(false);
                  }}
                  className="group rounded-xl overflow-hidden border border-[#D8DEE8] dark:border-[#293244] hover:border-[#C2AC84] text-left cursor-pointer transition-all"
                >
                  <div className="aspect-video overflow-hidden bg-[#12161F]">
                    <img
                      src={sample.image}
                      alt={sample.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-2.5 text-xs font-semibold truncate">{sample.title}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Expanded Prompt Modal */}
      {isPromptModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-3xl w-full rounded-2xl border shadow-2xl overflow-hidden bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
            <div className="px-5 py-4 border-b border-[#E5E9F0] dark:border-[#293244] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-[#7E6439] dark:text-[#DFCCA6]">
                  edit_note
                </span>
                <h3 className="text-sm font-bold">Trình soạn thảo Prompt mở rộng</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPromptModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#ECEEF2] dark:hover:bg-[#252C3D] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="p-5 space-y-3">
              <textarea
                rows={10}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={promptPlaceholder || t('promptPlaceholder')}
                className="w-full p-4 text-sm leading-relaxed rounded-xl border bg-[#F8F9FB] dark:bg-[#12161F] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE] focus:outline-none focus:border-[#C2AC84]"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-[#556074] dark:text-[#94A0B4] tabular-nums">
                  {prompt.length} ký tự
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPrompt('')}
                    className="px-3 py-2 rounded-lg border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    Xóa tất cả
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyPrompt}
                    className="px-3 py-2 rounded-lg border border-[#D8DEE8] dark:border-[#293244] bg-[#F4F5F7] dark:bg-[#1D2332] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[15px]">content_copy</span>
                    <span>{copiedPrompt ? 'Đã copy' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPromptModalOpen(false)}
                    className="px-4 py-2 rounded-lg bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] dark:text-[#141821] text-xs font-bold cursor-pointer"
                  >
                    Xong
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* User Guide Modal */}
      {isGuideModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-2xl w-full rounded-2xl border shadow-2xl overflow-hidden bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
            <div className="px-5 py-4 border-b border-[#E5E9F0] dark:border-[#293244] flex items-center justify-between">
              <h3 className="text-base font-bold">{guideTitle}</h3>
              <button
                type="button"
                onClick={() => setIsGuideModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#ECEEF2] dark:hover:bg-[#252C3D] cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {guideSteps.map((step, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-[#F8F9FB] dark:bg-[#151A25] border border-[#E5E9F0] dark:border-[#222938]"
                >
                  <span className="w-7 h-7 rounded-lg bg-[#242D3E] dark:bg-[#273044] text-[#DFCCA6] flex items-center justify-center font-bold text-xs mb-3">
                    {idx + 1}
                  </span>
                  <h4 className="text-xs font-bold">{step.title}</h4>
                  <p className="text-[11px] text-[#556074] dark:text-[#94A0B4] mt-1.5 leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
