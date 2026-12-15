import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { ARCH_ASSETS } from '../../data/mockAssets';
import { useImageGeneration } from '../../hooks/useImageGeneration';
import {
  calculateBatchCost,
  getProxyDownloadUrl,
  GptMode,
  ImageResolution,
  isSafeDisplayUrl,
  ModelKind,
} from '../../services/ai';
import { BeforeAfterSlider } from '../common/BeforeAfterSlider';
import { ImageZoomModal } from '../common/ImageZoomModal';
import { OptionSelector, StudioModeCard, StudioOptionGroup } from './StudioWorkspace';

import { DEMO_IMAGES } from '../../data/demoImages';

const modeArchImg = DEMO_IMAGES.modeArchitecture;
const modeInteriorImg = DEMO_IMAGES.modeInterior;
const modeLandscapeImg = DEMO_IMAGES.modeLandscape;
const modeUrbanImg = DEMO_IMAGES.modeUrban;

const ASPECT_RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16'] as const;

const IMAGE_RESOLUTION_TIERS: {
  key: ImageResolution;
  badge: string;
  name: string;
  desc: string;
  cost: number;
}[] = [
  { key: 'Standard', badge: 'Nhanh', name: 'Standard', desc: 'Xem nhanh bố cục và hình khối', cost: 5 },
  { key: '1K', badge: 'Chi tiết', name: '1K', desc: 'Cân bằng tốc độ và độ sắc nét', cost: 10 },
  { key: '2K', badge: 'Sắc nét', name: '2K', desc: 'Chuẩn trình bày chủ đầu tư (auto-upscale)', cost: 20 },
  { key: '4K', badge: 'Siêu thực', name: '4K', desc: 'Chất lượng studio in ấn (auto-upscale)', cost: 30 },
];

const GPT_MODE_TIERS: {
  key: GptMode;
  badge: string;
  name: string;
  desc: string;
  cost: number;
}[] = [
  { key: 'low', badge: 'Nhanh', name: 'Low (Cơ bản)', desc: 'Kết xuất ổn định, tiết kiệm xu', cost: 15 },
  { key: 'medium', badge: 'Studio', name: 'Medium (Cao cấp)', desc: 'Chi tiết vật liệu & ánh sáng sâu', cost: 40 },
];

const AUTO_PROMPTS_BY_MODE: Record<string, string[]> = {
  architecture: [
    'Biệt thự hiện đại 3 tầng, hệ lam nhôm chắn nắng vân gỗ, cửa kính hộp low-E kịch trần, hồ bơi tràn bờ, ánh hoàng hôn vàng cam phản xạ trên mặt nước, render quang học chân thực',
    'Nhà phố mặt tiền 6m phong cách Indochine đương đại, gạch bông gió mỹ thuật, ban công cây xanh rủ tầng, ánh sáng ban mai mềm mại',
  ],
  interior: [
    'Phòng khách phong cách Japandi đương đại, tường bê tông mài kết hợp nan gỗ sồi, sofa cong bọc vải boucle tự nhiên, bàn trà travertine, nắng sớm rọi qua cửa kính lớn',
    'Phòng ngủ master sang trọng tông gỗ óc chó trầm ấm, vách đầu giường bọc da lộn, đèn hắt khe 3000K, view nhìn ra vườn nhiệt đới',
  ],
  urban: [
    'Phối cảnh tổng thể khu đô thị ven sông hiện đại lúc hoàng hôn, các khối tháp giật cấp phủ vườn treo sinh thái, tuyến phố đi bộ lát đá granite sống động',
    'Quảng trường thương mại trung tâm với mái vòm hữu cơ biophilic, mặt nước cảnh quan phản chiếu ánh đèn kiến trúc ban đêm',
  ],
  landscape: [
    'Sân vườn biệt thự nghỉ dưỡng nhiệt đới, lối đi đá bước dặm qua hồ cá koi, dương xỉ xanh mướt, đèn rọi cây ấm áp giờ vàng hoàng hôn',
    'Khu vực hồ bơi resort ngoài trời bao quanh bởi đá travertine, hàng dừa nghiêng bóng và chòi nghỉ gỗ tối giản',
  ],
};

const SAMPLES = [
  { title: 'Phác thảo tay biệt thự hồ bơi', image: ARCH_ASSETS.sketchInput },
  { title: 'Bản vẽ mặt đứng kỹ thuật', image: DEMO_IMAGES.elevationDrawing },
  { title: 'Hiện trạng mặt tiền nhà phố', image: ARCH_ASSETS.renovationBefore },
  { title: 'Phối cảnh biệt thự hồ bơi', image: modeArchImg },
  { title: 'Nội thất phòng khách Japandi', image: modeInteriorImg },
  { title: 'Cảnh quan sân vườn resort', image: modeLandscapeImg },
];

export const ImageGenerator: React.FC = () => {
  const { t, setActiveRoute, pendingPrompt, setPendingPrompt } = useApp();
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

  const modes: StudioModeCard[] = [
    {
      id: 'architecture',
      title: t('modeArchitecture'),
      desc: t('modeArchitectureDesc'),
      icon: 'apartment',
      image: modeArchImg,
    },
    {
      id: 'interior',
      title: t('modeInterior'),
      desc: t('modeInteriorDesc'),
      icon: 'chair',
      image: modeInteriorImg,
    },
    {
      id: 'urban',
      title: t('modeUrban'),
      desc: t('modeUrbanDesc'),
      icon: 'location_city',
      image: modeUrbanImg,
    },
    {
      id: 'landscape',
      title: t('modeLandscape'),
      desc: t('modeLandscapeDesc'),
      icon: 'park',
      image: modeLandscapeImg,
    },
  ];

  const optionGroups: StudioOptionGroup[] = [
    {
      key: 'style',
      label: t('styleLabel'),
      defaultValue: 'Modern Minimalist',
      options: [
        { value: 'Modern Minimalist', label: 'Hiện đại tối giản' },
        { value: 'Japandi', label: 'Japandi Zen' },
        { value: 'Indochine', label: 'Đông Dương' },
        { value: 'Tropical Modern', label: 'Nhiệt đới hiện đại' },
        { value: 'Neoclassical', label: 'Tân cổ điển' },
        { value: 'Brutalism', label: 'Bê tông thô mộc' },
      ],
    },
    {
      key: 'buildingType',
      label: t('buildingTypeLabel'),
      defaultValue: 'Biệt thự đơn lập',
      options: [
        { value: 'Biệt thự đơn lập', label: 'Biệt thự đơn lập' },
        { value: 'Nhà phố mặt tiền', label: 'Nhà phố / Shophouse' },
        { value: 'Căn hộ Penthouse', label: 'Căn hộ Penthouse' },
        { value: 'Tòa nhà văn phòng', label: 'Cao ốc thương mại' },
        { value: 'Khu nghỉ dưỡng Resort', label: 'Resort / Bungalow' },
      ],
    },
    {
      key: 'lighting',
      label: t('lightingLabel'),
      defaultValue: 'Hoàng hôn (Golden Hour)',
      options: [
        { value: 'Hoàng hôn (Golden Hour)', label: 'Hoàng hôn ấm áp' },
        { value: 'Ban ngày tự nhiên', label: 'Nắng sớm trong trẻo' },
        { value: 'Đèn ấm ban đêm', label: 'Ban đêm đèn ấm' },
        { value: 'Ánh sáng khuếch tán', label: 'Khuếch tán dịu nhẹ' },
      ],
    },
    {
      key: 'weather',
      label: t('weatherLabel'),
      defaultValue: 'Trời quang mây',
      options: [
        { value: 'Trời quang mây', label: 'Trời quang mây' },
        { value: 'Mưa nhẹ phản chiếu', label: 'Mưa ướt phản chiếu' },
        { value: 'Sương mù ban mai', label: 'Sương mù ban mai' },
        { value: 'Nắng hè nhiệt đới', label: 'Nắng hè rực rỡ' },
      ],
    },
    {
      key: 'context',
      label: t('contextLabel'),
      defaultValue: 'Khu đô thị sinh thái',
      options: [
        { value: 'Khu đô thị sinh thái', label: 'Đô thị sinh thái' },
        { value: 'Ven biển nhiệt đới', label: 'Ven biển nhiệt đới' },
        { value: 'Đồi thông Đà Lạt', label: 'Đồi thông cao nguyên' },
        { value: 'Trung tâm phố thị', label: 'Phố thị sầm uất' },
      ],
    },
    {
      key: 'cameraAngle',
      label: 'Góc máy',
      defaultValue: 'Góc phối cảnh 3/4',
      options: [
        { value: 'Góc phối cảnh 3/4', label: 'Phối cảnh 3/4' },
        { value: 'Góc chính diện', label: 'Chính diện cân đối' },
        { value: 'Góc nhìn tầm mắt', label: 'Tầm mắt người đi' },
        { value: 'Flycam từ trên cao', label: 'Flycam toàn cảnh' },
      ],
    },
  ];

  const [selectedMode, setSelectedMode] = useState<string | null>(null);
  const [isModeDropdownOpen, setIsModeDropdownOpen] = useState(false);
  const modeDropdownRef = useRef<HTMLDivElement>(null);

  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [refImages, setRefImages] = useState<string[]>([]);
  const sourceInputRef = useRef<HTMLInputElement>(null);

  const [optionValues, setOptionValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    optionGroups.forEach((g) => {
      initial[g.key] = g.defaultValue;
    });
    return initial;
  });

  const [aspectRatio, setAspectRatio] = useState<string>('16:9');
  const [modelType, setModelType] = useState<ModelKind>('image');
  const [resolution, setResolution] = useState<ImageResolution>('2K');
  const [gptMode, setGptMode] = useState<GptMode>('low');
  const [imageCount, setImageCount] = useState<number>(2);
  const [prompt, setPrompt] = useState<string>(
    'Biệt thự hiện đại 3 tầng, cấu trúc cantilever vươn dài, tường ốp gỗ sồi thermo và kính tràn viền, bể bơi vô cực phản chiếu ánh đèn hoàng hôn, cảnh quan nhiệt đới tối giản'
  );

  const [selectedResultIndex, setSelectedResultIndex] = useState<number>(0);
  const [isZoomOpen, setIsZoomOpen] = useState<boolean>(false);
  const [isSampleModalOpen, setIsSampleModalOpen] = useState<boolean>(false);
  const [isPromptModalOpen, setIsPromptModalOpen] = useState<boolean>(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState<boolean>(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (modeDropdownRef.current && !modeDropdownRef.current.contains(e.target as Node)) {
        setIsModeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Prompt handed over from the Prompt Suggester tool
  useEffect(() => {
    if (pendingPrompt) {
      setPrompt(pendingPrompt);
      setSelectedMode((prev) => prev || 'architecture');
      setPendingPrompt(null);
    }
  }, [pendingPrompt, setPendingPrompt]);

  // Clamp selectedResultIndex when new progressive images arrive
  useEffect(() => {
    if (progressiveUrls.length > 0 && selectedResultIndex >= progressiveUrls.length) {
      setSelectedResultIndex(0);
    }
  }, [progressiveUrls.length, selectedResultIndex]);

  const totalCost = calculateBatchCost({
    modelType,
    resolution,
    gptMode,
    numberOfImages: imageCount,
  });

  const activeModeMeta = modes.find((m) => m.id === selectedMode) || modes[0];
  const completedCount = slots.filter((s) => s.status === 'completed').length;
  const currentResultImage = progressiveUrls[selectedResultIndex] || '';
  const activeSlotForDisplay = slots.find((s) => s.imageUrl === currentResultImage) || null;

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setUploadedImage(reader.result as string);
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

  const handleAutoPrompt = () => {
    const list = AUTO_PROMPTS_BY_MODE[selectedMode || 'architecture'] || AUTO_PROMPTS_BY_MODE.architecture;
    const picked = list[Math.floor(Math.random() * list.length)];
    setPrompt(picked);
  };

  const buildComposedPrompt = () => {
    const details = [
      optionValues.style && `Phong cách: ${optionValues.style}`,
      optionValues.buildingType && `Loại công trình: ${optionValues.buildingType}`,
      optionValues.lighting && `Ánh sáng: ${optionValues.lighting}`,
      optionValues.weather && `Thời tiết: ${optionValues.weather}`,
      optionValues.context && `Bối cảnh: ${optionValues.context}`,
      optionValues.cameraAngle && `Góc máy: ${optionValues.cameraAngle}`,
    ]
      .filter(Boolean)
      .join(', ');

    return `${prompt.trim()}. ${details}.`;
  };

  const handleGenerate = async () => {
    setSelectedResultIndex(0);
    await startGeneration({
      toolId: `render_${selectedMode || 'architecture'}`,
      toolName: `Tạo Ảnh AI (${activeModeMeta.title})`,
      prompt: buildComposedPrompt(),
      modelType,
      resolution,
      gptMode,
      aspectRatio,
      numberOfImages: imageCount,
      imageModel: 'GEM_PIX_2',
      sourceImage: uploadedImage,
      referenceImages: modelType === 'image' && resolution === 'Standard' ? [] : refImages,
      styleLabel: optionValues.style,
    });
  };

  const handleDownloadCurrent = () => {
    if (!isSafeDisplayUrl(currentResultImage)) return;
    const downloadHref = /^https?:\/\//i.test(currentResultImage)
      ? getProxyDownloadUrl(currentResultImage)
      : currentResultImage;

    const link = document.createElement('a');
    link.href = downloadHref;
    link.download = `ARCHIPICS_RENDER_${selectedResultIndex + 1}_${Date.now()}.webp`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 1. Mode Selection Dashboard
  if (!selectedMode) {
    return (
      <div className="py-10 px-4 sm:px-6 lg:px-8 max-w-[1440px] mx-auto w-full">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <p className="text-xs font-bold uppercase tracking-[3px] text-[#7E6439] dark:text-[#DFCCA6] mb-2">
            ArchiPics AI Engine
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-[#1A2230] dark:text-[#E6E8EE] tracking-tight">
            {t('modeSelectTitle')}
          </h2>
          <p className="text-sm text-[#556074] dark:text-[#94A0B4] mt-2.5 leading-relaxed">
            Chọn không gian bạn muốn kiến tạo để hệ thống kích hoạt bộ thông số và luồng xử lý AI tối ưu nhất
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

  // 2. Main Split Workspace
  return (
    <div className="max-w-[1920px] mx-auto w-full flex flex-col lg:flex-row gap-6 lg:gap-8 px-4 pt-6 pb-6">
      {/* LEFT SIDEBAR */}
      <aside className="w-full lg:w-[40%] lg:sticky lg:top-[128px] lg:h-[calc(100vh-152px)] rounded-2xl border shadow-xs bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Header & Mode Switcher */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setSelectedMode(null)}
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
                      {activeModeMeta.icon}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[11px] font-medium text-[#7E6439] dark:text-[#DFCCA6]">
                      Bấm để chuyển chế độ
                    </span>
                    <span className="block text-sm font-bold text-[#1A2230] dark:text-[#E6E8EE] truncate">
                      {activeModeMeta.title}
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
                  {modes.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        setSelectedMode(card.id);
                        setIsModeDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-xs transition-colors cursor-pointer ${
                        card.id === selectedMode
                          ? 'bg-[#ECEEF2] dark:bg-[#273044] text-[#7E6439] dark:text-[#DFCCA6] font-bold'
                          : 'text-[#1A2230] dark:text-[#E6E8EE] hover:bg-[#F4F5F7] dark:hover:bg-[#1D2332]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="material-symbols-outlined text-[18px]">{card.icon}</span>
                        <span>{card.title}</span>
                      </div>
                      {card.id === selectedMode && (
                        <span className="material-symbols-outlined text-[16px]">check_circle</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Step 1: Upload Source Sketch */}
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#151A25] p-4 border border-[#E5E9F0] dark:border-[#222938]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                1. {t('uploadImage')}
              </h3>
              <button
                type="button"
                onClick={() => setIsSampleModalOpen(true)}
                className="w-6 h-6 rounded-full border border-[#D8DEE8] dark:border-[#293244] bg-[#FFFFFF] dark:bg-[#1D2332] text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] flex items-center justify-center transition-colors cursor-pointer"
                title="Chọn ảnh mẫu"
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
                <img src={uploadedImage} alt="Ảnh gốc" className="w-full h-full object-cover" />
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
                  {t('dragDropText')}
                </p>
                <p className="text-[11px] text-[#7C8699] dark:text-[#6E7A91] mt-0.5">
                  {t('supportFormats')}
                </p>
              </button>
            )}
          </div>

          {/* Step 2: Prompt */}
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#151A25] p-4 border border-[#E5E9F0] dark:border-[#222938]">
            <h3 className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE] mb-2.5">
              2. Mô tả Prompt
            </h3>
            <div className="relative">
              <textarea
                rows={5}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t('promptPlaceholder')}
                className="w-full p-3 pr-10 pb-9 text-xs leading-relaxed rounded-xl border bg-[#FFFFFF] dark:bg-[#12161F] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE] placeholder:text-[#7C8699] dark:placeholder:text-[#6E7A91] focus:outline-none focus:border-[#C2AC84] resize-none"
              />
              <button
                type="button"
                onClick={() => setIsPromptModalOpen(true)}
                className="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-lg border border-[#D8DEE8] dark:border-[#293244] bg-[#F4F5F7] dark:bg-[#1D2332] text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] flex items-center justify-center transition-colors cursor-pointer"
                title="Mở rộng khung soạn Prompt"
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

          {/* Step 3: Detailed Architectural Options */}
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#151A25] p-4 border border-[#E5E9F0] dark:border-[#222938] space-y-3">
            <h3 className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE]">
              3. Tùy chọn chi tiết
            </h3>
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

          {/* Step 4: Output Config */}
          <div className="rounded-2xl bg-[#F8F9FB] dark:bg-[#151A25] p-4 border border-[#E5E9F0] dark:border-[#222938] space-y-4">
            <h3 className="text-xs font-bold text-[#1A2230] dark:text-[#E6E8EE]">
              4. Cấu hình đầu ra
            </h3>

            {/* Reference Images (max 5, locked on Standard) */}
            <div>
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
                {t('referenceImages')}
              </label>

              {modelType === 'image' && resolution === 'Standard' ? (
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
                      className="relative aspect-square rounded-xl overflow-hidden border border-[#D8DEE8] dark:border-[#293244] bg-[#12161F]"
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

            {/* Aspect Ratio */}
            <div>
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
                {t('aspectRatioLabel')}
              </label>
              <div className="rounded-xl p-1 bg-[#ECEEF2] dark:bg-[#12161F] border border-[#D8DEE8] dark:border-[#293244] grid grid-cols-5 gap-1">
                {ASPECT_RATIOS.map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setAspectRatio(ratio)}
                    className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer tabular-nums border ${
                      aspectRatio === ratio
                        ? 'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40'
                        : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] hover:bg-[#FFFFFF]/60 dark:hover:bg-[#1D2332]'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            {/* Model + Resolution Selector */}
            <div>
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
                Chọn Model & Độ phân giải
              </label>

              <div className="rounded-xl p-1 bg-[#ECEEF2] dark:bg-[#12161F] border border-[#D8DEE8] dark:border-[#293244] grid grid-cols-2 gap-1 mb-2.5">
                <button
                  type="button"
                  onClick={() => setModelType('image')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer border ${
                    modelType === 'image'
                      ? 'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40'
                      : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]'
                  }`}
                >
                  Nano Banana
                </button>
                <button
                  type="button"
                  onClick={() => setModelType('gpt')}
                  className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer border ${
                    modelType === 'gpt'
                      ? 'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40'
                      : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]'
                  }`}
                >
                  GPT Image 2
                </button>
              </div>

              {modelType === 'image' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {IMAGE_RESOLUTION_TIERS.map((tier) => {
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
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {GPT_MODE_TIERS.map((tier) => {
                    const isActive = gptMode === tier.key;
                    return (
                      <button
                        key={tier.key}
                        type="button"
                        onClick={() => setGptMode(tier.key)}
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
              )}
            </div>

            {/* Image Count */}
            <div>
              <label className="text-[11px] font-semibold text-[#556074] dark:text-[#94A0B4] block mb-2">
                {t('imageCountLabel')}
              </label>
              <div className="rounded-xl p-1 bg-[#ECEEF2] dark:bg-[#12161F] border border-[#D8DEE8] dark:border-[#293244] grid grid-cols-4 gap-1">
                {[1, 2, 3, 4].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setImageCount(num)}
                    className={`py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer tabular-nums border ${
                      imageCount === num
                        ? 'bg-[#FFFFFF] text-[#1A2230] border-[#C2AC84]/70 shadow-2xs dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/40'
                        : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] hover:bg-[#FFFFFF]/60 dark:hover:bg-[#1D2332]'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Alerts / Error / Refund Summary */}
          {errorBanner && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{errorBanner}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveRoute('/pricing')}
                  className="px-2.5 py-1 rounded-lg bg-[#242D3E] text-[#F8F6F1] dark:bg-[#C2AC84] dark:text-[#141821] font-bold cursor-pointer"
                >
                  Nạp xu
                </button>
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="p-1 text-rose-400 hover:text-rose-200 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              </div>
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
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] shrink-0">account_balance_wallet</span>
              <span>{refundSummary}</span>
            </div>
          )}
        </div>

        {/* Sticky Footer CTA */}
        <div className="p-4 border-t border-[#E5E9F0] dark:border-[#293244] bg-[#FFFFFF] dark:bg-[#181D29] shrink-0 flex gap-2">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className={`flex-1 py-3.5 px-5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              isGenerating
                ? 'bg-[#ECEEF2] dark:bg-[#222938] text-[#7C8699] dark:text-[#6E7A91] cursor-not-allowed'
                : 'bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] dark:text-[#141821] shadow-sm'
            }`}
          >
            {isGenerating ? (
              <>
                <span className="material-symbols-outlined text-[18px] animate-spin">
                  progress_activity
                </span>
                <span>
                  {t('generatingBtn')} ({completedCount}/{imageCount})
                </span>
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
              className="px-4 py-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300 text-xs font-bold hover:bg-rose-500/20 cursor-pointer"
            >
              Dừng
            </button>
          )}
        </div>
      </aside>

      {/* RIGHT VIEWPORT */}
      <section className="flex-1 lg:sticky lg:top-[128px] lg:h-[calc(100vh-152px)] min-h-[540px] rounded-2xl border shadow-xs bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] flex flex-col overflow-hidden relative">
        <div className="flex-1 relative p-3 sm:p-4 flex flex-col overflow-hidden gap-3">
          {/* Top Action Bar */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              {isGenerating && (
                <div className="px-3 py-1.5 rounded-full bg-[#181D29]/85 backdrop-blur-md text-[#E6E8EE] text-xs font-semibold flex items-center gap-2 border border-white/10">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-[#C2AC84] border-t-transparent animate-spin" />
                  <span className="tabular-nums">
                    Đang kết xuất ({completedCount}/{slots.length || imageCount})
                  </span>
                </div>
              )}
              {activeSlotForDisplay?.upscaleWarning && (
                <div className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-medium">
                  {activeSlotForDisplay.upscaleWarning}
                </div>
              )}
            </div>

            {currentResultImage && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCurrent}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F5F7] dark:bg-[#1D2332] hover:bg-[#E6E9F0] dark:hover:bg-[#273044] border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] shadow-2xs transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">download</span>
                  <span className="hidden sm:inline">{t('btnDownload')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsZoomOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F5F7] dark:bg-[#1D2332] hover:bg-[#E6E9F0] dark:hover:bg-[#273044] border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] shadow-2xs transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">zoom_in</span>
                  <span className="hidden sm:inline">Phóng to</span>
                </button>
              </div>
            )}
          </div>

          {/* Main Display Frame */}
          <div className="flex-1 rounded-2xl overflow-hidden bg-[#F4F5F7] dark:bg-[#12161F] border border-[#E5E9F0] dark:border-[#222938] relative flex items-center justify-center">
            {currentResultImage && isSafeDisplayUrl(currentResultImage) ? (
              uploadedImage ? (
                <BeforeAfterSlider
                  beforeImage={currentResultImage}
                  afterImage={uploadedImage}
                  beforeLabel="AI"
                  afterLabel="GỐC"
                />
              ) : (
                <img
                  src={currentResultImage}
                  alt="Kết quả Render AI"
                  className="w-full h-full object-contain"
                />
              )
            ) : isGenerating ? (
              <div className="flex flex-col items-center justify-center gap-4 p-6 text-center max-w-md">
                <div className="w-12 h-12 rounded-full border-3 border-[#C2AC84] border-t-transparent animate-spin" />
                <div>
                  <p className="text-sm font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                    AI đang kiến tạo phối cảnh của bạn...
                  </p>
                  <p className="text-xs text-[#556074] dark:text-[#94A0B4] mt-1">
                    Ảnh nào hoàn tất trước sẽ hiển thị ngay lập tức trong thanh kết quả bên dưới.
                  </p>
                </div>
                {slots.length > 0 && (
                  <div className="w-full space-y-2 mt-2">
                    {slots.map((slot) => (
                      <div
                        key={slot.index}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#181D29] border border-[#D8DEE8] dark:border-[#293244] text-xs"
                      >
                        <span className="font-semibold text-[#1A2230] dark:text-[#E6E8EE]">
                          Ảnh #{slot.index + 1}
                        </span>
                        <span
                          className={
                            slot.status === 'failed'
                              ? 'text-rose-500 font-medium'
                              : slot.status === 'completed'
                                ? 'text-emerald-500 font-semibold'
                                : 'text-[#7E6439] dark:text-[#DFCCA6]'
                          }
                        >
                          {slot.stageText}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-center p-8 max-w-md">
                <div className="w-16 h-16 rounded-2xl bg-[#FFFFFF] dark:bg-[#1D2332] border border-[#D8DEE8] dark:border-[#293244] flex items-center justify-center text-[#7E6439] dark:text-[#DFCCA6] mb-4 shadow-2xs">
                  <span className="material-symbols-outlined text-[30px]">auto_awesome</span>
                </div>
                <h3 className="text-base font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                  Không gian kết quả AI
                </h3>
                <p className="text-xs text-[#556074] dark:text-[#94A0B4] mt-2 leading-relaxed">
                  Tải ảnh phác thảo hoặc nhập mô tả ở cột bên trái, sau đó bấm BẮT ĐẦU RENDER để xem kết quả.
                </p>
                <div className="flex items-center gap-2 mt-5">
                  <button
                    type="button"
                    onClick={() => setIsSampleModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1D2332] border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] hover:border-[#C2AC84] transition-colors cursor-pointer"
                  >
                    Chọn ảnh mẫu
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsGuideModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1D2332] border border-[#D8DEE8] dark:border-[#293244] text-xs font-semibold text-[#1A2230] dark:text-[#E6E8EE] hover:border-[#C2AC84] transition-colors cursor-pointer"
                  >
                    Hướng dẫn
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Progressive Batch Thumbnail Strip */}
          {slots.length > 0 && (
            <div className="shrink-0 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {slots.map((slot) => {
                const urlIndex = slot.imageUrl ? progressiveUrls.indexOf(slot.imageUrl) : -1;
                const isSelected = urlIndex >= 0 && urlIndex === selectedResultIndex;

                return (
                  <button
                    key={slot.index}
                    type="button"
                    disabled={!slot.imageUrl}
                    onClick={() => {
                      if (urlIndex >= 0) setSelectedResultIndex(urlIndex);
                    }}
                    className={`relative h-20 rounded-xl overflow-hidden border text-left transition-all ${
                      isSelected
                        ? 'border-[#C2AC84] ring-2 ring-[#C2AC84]/35'
                        : 'border-[#D8DEE8] dark:border-[#293244]'
                    } ${slot.imageUrl ? 'cursor-pointer' : 'cursor-default bg-[#F4F5F7] dark:bg-[#12161F]'}`}
                  >
                    {slot.imageUrl && isSafeDisplayUrl(slot.imageUrl) ? (
                      <>
                        <img
                          src={slot.imageUrl}
                          alt={`Phương án ${slot.index + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold text-white">
                          #{slot.index + 1}
                        </span>
                      </>
                    ) : slot.status === 'failed' ? (
                      <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                        <span className="material-symbols-outlined text-[18px] text-rose-500">
                          error_outline
                        </span>
                        <span className="text-[10px] font-semibold text-rose-500 line-clamp-1 mt-0.5">
                          Lỗi {slot.refundedAmount > 0 ? `(+${slot.refundedAmount} xu)` : ''}
                        </span>
                      </div>
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                        <span className="w-4 h-4 rounded-full border-2 border-[#C2AC84] border-t-transparent animate-spin" />
                        <span className="text-[10px] text-[#556074] dark:text-[#94A0B4] line-clamp-1 mt-1">
                          {slot.stageText}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Modals */}
      {isZoomOpen && currentResultImage && (
        <ImageZoomModal
          isOpen={isZoomOpen}
          imageUrl={currentResultImage}
          title="Bản Xem Phối Cảnh Chi Tiết"
          onClose={() => setIsZoomOpen(false)}
        />
      )}

      {isSampleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsSampleModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-[#FFFFFF] dark:bg-[#181D29] border border-[#D8DEE8] dark:border-[#293244] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                Chọn ảnh phác thảo mẫu
              </h3>
              <button
                type="button"
                onClick={() => setIsSampleModalOpen(false)}
                className="p-1 text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {SAMPLES.map((sample) => (
                <button
                  key={sample.title}
                  type="button"
                  onClick={() => {
                    setUploadedImage(sample.image);
                    setIsSampleModalOpen(false);
                  }}
                  className="group relative aspect-video rounded-xl overflow-hidden border border-[#D8DEE8] dark:border-[#293244] hover:border-[#C2AC84] text-left cursor-pointer"
                >
                  <img
                    src={sample.image}
                    alt={sample.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 to-transparent">
                    <span className="text-xs font-semibold text-white">{sample.title}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {isPromptModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsPromptModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-[#FFFFFF] dark:bg-[#181D29] border border-[#D8DEE8] dark:border-[#293244] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                Trình soạn thảo Prompt chi tiết
              </h3>
              <button
                type="button"
                onClick={() => setIsPromptModalOpen(false)}
                className="p-1 text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <textarea
              rows={10}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full p-3.5 text-sm leading-relaxed rounded-xl border bg-[#F8F9FB] dark:bg-[#12161F] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE] focus:outline-none focus:border-[#C2AC84]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIsPromptModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] dark:text-[#141821] text-xs font-bold cursor-pointer"
              >
                Xong
              </button>
            </div>
          </div>
        </div>
      )}

      {isGuideModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsGuideModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] dark:bg-[#181D29] border border-[#D8DEE8] dark:border-[#293244] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1A2230] dark:text-[#E6E8EE]">
                Hướng dẫn sử dụng Tạo Ảnh AI
              </h3>
              <button
                type="button"
                onClick={() => setIsGuideModalOpen(false)}
                className="p-1 text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <ol className="space-y-3 text-xs text-[#556074] dark:text-[#94A0B4] list-decimal list-inside">
              <li>Tải ảnh phác thảo SketchUp/Revit/hiện trạng hoặc dùng mô tả trực tiếp.</li>
              <li>Chọn độ phân giải 1K–4K (Nano Banana) hoặc Low/Medium (GPT Image 2) để mở khóa tối đa 5 ảnh tham chiếu vật liệu.</li>
              <li>Hệ thống tự động luân chuyển tài khoản, upscale 2K/4K, lưu lâu dài lên Storage và hoàn xu tự động nếu có ảnh gặp sự cố.</li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
};
