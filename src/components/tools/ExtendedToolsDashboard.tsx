import React from 'react';
import { useApp } from '../../context/AppContext';
import { ExtendedToolType } from '../../types';
import { StudioWorkspace, StudioModeCard, StudioSampleItem } from './StudioWorkspace';
import { PromptSuggester } from './PromptSuggester';
import { DEMO_IMAGES } from '../../data/demoImages';

interface ExtendedToolCardInfo {
  id: ExtendedToolType;
  title: string;
  desc: string;
  badge: string;
  icon: string;
  image: string;
  defaultPrompt: string;
  autoPrompts: string[];
  samples: StudioSampleItem[];
}

const COMMON_SAMPLES: StudioSampleItem[] = [
  { title: 'Biệt thự hồ bơi hiện đại', image: DEMO_IMAGES.modeArchitecture },
  { title: 'Nội thất phòng khách Japandi', image: DEMO_IMAGES.modeInterior },
  { title: 'Mặt tiền nhà phố nhiệt đới', image: DEMO_IMAGES.renovationFacade },
  { title: 'Biệt thự hoàng hôn', image: DEMO_IMAGES.villaTwilight },
];

export const EXTENDED_TOOLS: ExtendedToolCardInfo[] = [
  {
    id: 'rerender',
    title: 'ReRender Phối Cảnh',
    desc: 'Render lại ảnh cũ với phong cách, thời tiết hoặc góc sáng hoàn toàn mới.',
    badge: 'Phổ biến',
    icon: 'refresh',
    image: DEMO_IMAGES.modeArchitecture,
    defaultPrompt:
      'Render lại công trình theo phong cách hiện đại sang trọng, bầu trời giờ xanh sau hoàng hôn, đèn nội thất ấm 3000K hắt qua kính, mặt nước phản chiếu',
    autoPrompts: [
      'Chuyển phối cảnh sang buổi sáng sương mù nhẹ, nắng xiên dịu, cây xanh ướt sương, tông màu điện ảnh',
      'Render lại sau cơn mưa: mặt đường và sân ướt phản chiếu ánh đèn, bầu trời xám bạc, không khí trong trẻo',
    ],
    samples: COMMON_SAMPLES,
  },
  {
    id: 'text-to-image',
    title: 'Text to Image Chuyên Sâu',
    desc: 'Tạo ảnh kiến trúc chỉ từ mô tả văn bản tiếng Việt hoặc tiếng Anh.',
    badge: 'Neural AI',
    icon: 'text_fields',
    image: DEMO_IMAGES.nordicResidence,
    defaultPrompt:
      'Biệt thự kính và gỗ trên sườn núi tuyết lúc chạng vạng, đèn nội thất ấm, bếp lửa ngoài trời, góc phối cảnh 3/4, ảnh kiến trúc chân thực 4K',
    autoPrompts: [
      'Nhà phố 5 tầng phong cách nhiệt đới hiện đại tại Sài Gòn, lam gỗ, cây xanh rủ ban công, ánh hoàng hôn',
      'Resort bungalow mái lá ven biển Phú Quốc, hồ bơi vô cực, hàng dừa, nắng chiều vàng',
    ],
    samples: COMMON_SAMPLES,
  },
  {
    id: 'image-to-image',
    title: 'Image to Image Render',
    desc: 'Chuyển ảnh chụp mô hình thô hoặc SketchUp thành phối cảnh kiến trúc hoàn thiện.',
    badge: '3D Studio',
    icon: 'layers',
    image: DEMO_IMAGES.cliffsideVilla,
    defaultPrompt:
      'Hoàn thiện mô hình thành ảnh render chân thực: bê tông mài, gỗ thông tự nhiên, kính low-E, cảnh quan nhiệt đới, ánh sáng ban ngày',
    autoPrompts: [
      'Biến mô hình trắng thành phối cảnh ban đêm, đèn hắt tường, cây xanh chiếu sáng, bầu trời xanh thẫm',
      'Render vật liệu đá travertine, gỗ óc chó, kính tràn viền và sân vườn Nhật Bản tối giản',
    ],
    samples: [
      { title: 'Phác thảo tay biệt thự', image: DEMO_IMAGES.villaSketch },
      { title: 'Bản vẽ mặt đứng kỹ thuật', image: DEMO_IMAGES.elevationDrawing },
      ...COMMON_SAMPLES.slice(0, 2),
    ],
  },
  {
    id: 'sketch-to-render',
    title: 'Phác Thảo Tay Sang 3D',
    desc: 'Biến nét vẽ phác bằng bút chì, bút kim trên giấy thành ảnh render 3D thực tế.',
    badge: 'Sáng Tạo',
    icon: 'draw',
    image: DEMO_IMAGES.villaSketch,
    defaultPrompt:
      'Biến bản phác thảo thành ảnh render biệt thự hiện đại: bê tông sáng, gỗ ấm, kính tràn viền, hồ bơi vô cực, cây nhiệt đới, hoàng hôn',
    autoPrompts: [
      'Render chân thực theo đúng nét phác: vật liệu đá tự nhiên, khung thép đen, ánh sáng ban ngày trong trẻo',
      'Diễn họa phác thảo thành phối cảnh ban đêm lung linh, đèn nội thất ấm và mặt nước phản chiếu',
    ],
    samples: [
      { title: 'Phác thảo tay biệt thự hồ bơi', image: DEMO_IMAGES.villaSketch },
      { title: 'Bản vẽ mặt đứng biệt thự', image: DEMO_IMAGES.elevationDrawing },
      { title: 'Mặt bằng căn hộ 2D', image: DEMO_IMAGES.floorplan2d },
    ],
  },
  {
    id: 'upscale',
    title: 'Upscale Độ Phân Giải 4K',
    desc: 'Tăng chi tiết ảnh render lên 2K, 4K siêu nét, phục vụ in ấn brochure khổ lớn.',
    badge: '4K Ultra',
    icon: 'zoom_in',
    image: DEMO_IMAGES.mediterraneanVilla,
    defaultPrompt:
      'Tăng độ phân giải và độ sắc nét, giữ nguyên 100% nội dung, làm rõ vân vật liệu, khử nhiễu và vệt nén',
    autoPrompts: [
      'Upscale 4K giữ nguyên bố cục, làm nét cạnh kiến trúc, tăng chi tiết lá cây và mặt nước',
      'Phục hồi ảnh mờ: khử nhiễu, làm nét chi tiết gỗ, đá và kính, giữ màu sắc gốc',
    ],
    samples: COMMON_SAMPLES,
  },
  {
    id: 'relighting',
    title: 'Thay Đổi Ánh Sáng',
    desc: 'Chuyển đổi ánh sáng giữa ban ngày, hoàng hôn rực rỡ và ban đêm đèn ấm.',
    badge: 'Ánh Sáng',
    icon: 'wb_sunny',
    image: DEMO_IMAGES.villaTwilight,
    defaultPrompt:
      'Chuyển cảnh sang hoàng hôn vàng cam, bật toàn bộ đèn nội thất 3000K, đèn hắt cây và đèn âm sàn sân vườn',
    autoPrompts: [
      'Chuyển sang ban đêm giờ xanh, bầu trời xanh thẫm, ánh đèn ấm hắt qua kính, mặt nước phản chiếu',
      'Chuyển sang buổi trưa nắng gắt nhiệt đới, bóng đổ sắc nét, bầu trời xanh trong mây trắng',
    ],
    samples: COMMON_SAMPLES,
  },
  {
    id: 'material-change',
    title: 'Đổi Vật Liệu Bề Mặt',
    desc: 'Thay đổi gạch, đá hoa cương, kính hay gỗ trên bề mặt công trình tức thì.',
    badge: 'Vật Liệu',
    icon: 'texture',
    image: DEMO_IMAGES.kitchenModern,
    defaultPrompt:
      'Đổi tủ bếp sang gỗ sồi sáng màu, mặt đảo bếp sang đá marble trắng vân xám, sàn sang gạch terrazzo',
    autoPrompts: [
      'Đổi mặt tiền sang ốp đá travertine vân ngang kết hợp lam nhôm vân gỗ',
      'Đổi sàn sang gỗ óc chó xương cá, tường sang sơn hiệu ứng bê tông mài',
    ],
    samples: [
      { title: 'Bếp hiện đại gỗ óc chó', image: DEMO_IMAGES.kitchenModern },
      ...COMMON_SAMPLES.slice(1, 3),
    ],
  },
  {
    id: 'edit-by-note',
    title: 'Chỉnh Sửa Theo Ghi Chú',
    desc: 'Viết ghi chú các điểm cần sửa trên ảnh để AI thực thi.',
    badge: 'Interactive',
    icon: 'edit_note',
    image: DEMO_IMAGES.modeInterior,
    defaultPrompt:
      '1) Thay sofa thành sofa da màu cognac. 2) Thêm thảm len hoa văn nhẹ dưới bàn trà. 3) Thêm cây bàng Singapore ở góc phải.',
    autoPrompts: [
      '1) Đổi rèm sang rèm voan trắng. 2) Thêm đèn cây cạnh sofa. 3) Treo tranh trừu tượng lên tường.',
      '1) Xóa đồ thừa trên bàn. 2) Thêm bình hoa gốm. 3) Đổi sàn sang gỗ sồi sáng.',
    ],
    samples: [
      { title: 'Phòng khách Japandi', image: DEMO_IMAGES.modeInterior },
      { title: 'Penthouse thông tầng', image: DEMO_IMAGES.penthouseInterior },
      { title: 'Bếp hiện đại', image: DEMO_IMAGES.kitchenModern },
    ],
  },
  {
    id: 'real-estate-poster',
    title: 'Poster Bất Động Sản',
    desc: 'Tự động bố cục ảnh, thông số diện tích và tiêu đề quảng bá dự án sang trọng.',
    badge: 'Marketing',
    icon: 'campaign',
    image: DEMO_IMAGES.realEstatePoster,
    defaultPrompt:
      'Poster quảng bá biệt thự cao cấp, tông navy và vàng champagne, tiêu đề "LUXURY VILLA", khu vực thông số 4 phòng ngủ - 450m² - hồ bơi riêng',
    autoPrompts: [
      'Poster mở bán căn hộ hạng sang, phong cách tạp chí kiến trúc, nền trắng ngà, chữ serif thanh lịch',
      'Poster cho thuê villa nghỉ dưỡng, tông xanh biển và cát, bố cục hiện đại tối giản',
    ],
    samples: [
      { title: 'Biệt thự hoàng hôn', image: DEMO_IMAGES.villaTwilight },
      { title: 'Villa Địa Trung Hải', image: DEMO_IMAGES.mediterraneanVilla },
      { title: 'Penthouse view biển', image: DEMO_IMAGES.penthouseInterior },
    ],
  },
  {
    id: 'drawing-generator',
    title: 'Bản Vẽ Kỹ Thuật CAD',
    desc: 'Tự động bóc tách mặt đứng, bản vẽ nét kỹ thuật 2D từ ảnh phối cảnh 3D.',
    badge: 'Kỹ Thuật',
    icon: 'architecture',
    image: DEMO_IMAGES.elevationDrawing,
    defaultPrompt:
      'Xuất bản vẽ mặt đứng chính diện dạng nét CAD, nét đen trên nền trắng, ký hiệu vật liệu bằng hatch, có cao độ tầng',
    autoPrompts: [
      'Xuất bản vẽ mặt cắt dọc công trình, nét kỹ thuật rõ ràng, ghi cao độ sàn',
      'Xuất bản vẽ line-art phối cảnh dạng nét mực, không tô màu, phục vụ hồ sơ ý tưởng',
    ],
    samples: COMMON_SAMPLES,
  },
  {
    id: 'image-analysis',
    title: 'Phân Tích Thông Số Ảnh',
    desc: 'Phân tích bảng màu vật liệu, phong cách thiết kế, hướng sáng và tỷ lệ công trình.',
    badge: 'Chuyên Gia',
    icon: 'analytics',
    image: DEMO_IMAGES.culturalFacade,
    defaultPrompt:
      'Lập bảng phân tích kiến trúc: khối chính, bảng vật liệu kèm mẫu màu, mũi tên hướng nắng và lưới tỷ lệ mặt đứng',
    autoPrompts: [
      'Phân tích phong cách và vật liệu chủ đạo, đánh dấu các chi tiết đặc trưng bằng chú thích gọn',
      'Phân tích ánh sáng: hướng nắng, vùng bóng đổ và các nguồn sáng nhân tạo',
    ],
    samples: [
      { title: 'Trung tâm văn hóa ven sông', image: DEMO_IMAGES.culturalFacade },
      ...COMMON_SAMPLES.slice(0, 3),
    ],
  },
  {
    id: 'prompt-suggester',
    title: 'Gợi Ý Prompt Chuyên Sâu',
    desc: 'Tạo ra câu prompt kiến trúc chuẩn xác với từ vựng chuyên ngành KTS.',
    badge: 'Trợ Thủ',
    icon: 'auto_fix_high',
    image: DEMO_IMAGES.penthouseInterior,
    defaultPrompt: '',
    autoPrompts: [],
    samples: [],
  },
];

export const ExtendedToolsDashboard: React.FC = () => {
  const { activeExtendedTool, setActiveExtendedTool } = useApp();

  // Prompt Suggester is a text tool (no credits, no image generation)
  if (activeExtendedTool === 'prompt-suggester') {
    return <PromptSuggester onBack={() => setActiveExtendedTool(null)} />;
  }

  // If a specific extended tool is active, open it inside the unified StudioWorkspace!
  if (activeExtendedTool) {
    const imageTools = EXTENDED_TOOLS.filter((item) => item.id !== 'prompt-suggester');
    const modeCards: StudioModeCard[] = imageTools.map((item) => ({
      id: item.id,
      title: item.title,
      desc: item.desc,
      icon: item.icon,
      image: item.image,
    }));

    const autoPromptsByMode: Record<string, string[]> = {};
    imageTools.forEach((item) => {
      autoPromptsByMode[item.id] = [item.defaultPrompt, ...item.autoPrompts];
    });

    const activeToolMeta = imageTools.find((t) => t.id === activeExtendedTool) || imageTools[0];

    return (
      <StudioWorkspace
        toolId={activeToolMeta.id}
        toolName={activeToolMeta.title}
        dashboardTitle="Công cụ Mở rộng AI"
        dashboardSubtitle="Chọn công cụ chuyên sâu cho từng bước thiết kế và diễn họa"
        modes={modeCards}
        initialMode={activeToolMeta.id}
        onModeChange={(modeId) => {
          if (modeId) setActiveExtendedTool(modeId as ExtendedToolType);
        }}
        onBackFromWorkspace={() => setActiveExtendedTool(null)}
        samples={activeToolMeta.samples}
        defaultPrompt={activeToolMeta.defaultPrompt}
        autoPromptsByMode={autoPromptsByMode}
        optionGroups={[
          {
            key: 'intensity',
            label: 'Cường độ xử lý AI',
            defaultValue: 'Cân bằng (70%)',
            options: [
              { value: 'Nhẹ nhàng (40%)', label: 'Nhẹ nhàng (40%)' },
              { value: 'Cân bằng (70%)', label: 'Cân bằng (70%)' },
              { value: 'Tối đa (95%)', label: 'Tối đa (95%)' },
            ],
          },
          {
            key: 'style',
            label: 'Định hướng thẩm mỹ',
            defaultValue: 'Hiện đại tối giản',
            options: [
              { value: 'Hiện đại tối giản', label: 'Hiện đại tối giản' },
              { value: 'Nhiệt đới sang trọng', label: 'Nhiệt đới sang trọng' },
              { value: 'Japandi ấm áp', label: 'Japandi ấm áp' },
            ],
          },
          {
            key: 'lighting',
            label: 'Ánh sáng',
            defaultValue: 'Giữ ánh sáng gốc',
            options: [
              { value: 'Giữ ánh sáng gốc', label: 'Giữ ánh sáng gốc' },
              { value: 'Hoàng hôn ấm', label: 'Hoàng hôn ấm áp' },
              { value: 'Ban ngày trong trẻo', label: 'Ban ngày trong trẻo' },
            ],
          },
          {
            key: 'detail',
            label: 'Độ chi tiết vật liệu',
            defaultValue: 'Studio siêu nét',
            options: [
              { value: 'Studio siêu nét', label: 'Studio siêu nét' },
              { value: 'Tự nhiên mềm mại', label: 'Tự nhiên mềm mại' },
            ],
          },
        ]}
        comparatorBeforeLabel="AI XỬ LÝ"
        comparatorAfterLabel="ẢNH GỐC"
        emptyHintText={
          activeToolMeta.id === 'text-to-image'
            ? 'Nhập mô tả ở Bước 2, chọn thông số rồi bấm BẮT ĐẦU RENDER — công cụ này không cần ảnh đầu vào.'
            : 'Tải ảnh đầu vào ở Bước 1 (hoặc bấm ? chọn ảnh mẫu), điều chỉnh thông số và bấm BẮT ĐẦU RENDER.'
        }
        guideTitle={`Hướng dẫn ${activeToolMeta.title}`}
        guideSteps={[
          {
            title: activeToolMeta.id === 'text-to-image' ? 'Viết mô tả chi tiết' : 'Tải ảnh đầu vào',
            desc:
              activeToolMeta.id === 'text-to-image'
                ? 'Mô tả loại công trình, phong cách, vật liệu, ánh sáng và góc máy mong muốn.'
                : 'Chọn ảnh phối cảnh, bản vẽ hoặc ảnh chụp cần xử lý bằng công cụ AI chuyên sâu.',
          },
          {
            title: 'Thiết lập thông số',
            desc: 'Nhập yêu cầu bổ sung, chọn cường độ AI, model và độ phân giải 1K–4K.',
          },
          {
            title: 'So sánh & tải kết quả',
            desc: 'Xem nhanh nhiều biến thể ở dải thumbnail và kéo thanh so sánh trước khi tải về.',
          },
        ]}
        downloadPrefix={`ACHIPICS_${activeToolMeta.id.toUpperCase().replace(/-/g, '_')}`}
        zoomTitle={`Kết Quả — ${activeToolMeta.title}`}
      />
    );
  }

  // Otherwise, render the Extended Tools Dashboard Grid!
  return (
    <div className="min-h-[calc(100vh-116px)] p-4 sm:p-8 bg-[#F8F5EE] dark:bg-[#0E1726]">
      <div className="max-w-[1440px] mx-auto space-y-8">
        <div className="text-center max-w-2xl mx-auto">
          <p className="text-xs font-bold uppercase tracking-[3px] text-[#8E733D] dark:text-[#DDCDA8] mb-2">
            AchiPics Studio
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-[#121D30] dark:text-[#F1ECE2] tracking-tight">
            Hệ Thống Công Cụ Kiến Trúc Chuyên Sâu
          </h2>
          <p className="text-xs sm:text-sm text-[#57657E] dark:text-[#9AA3B5] mt-2.5">
            Khám phá thêm các công cụ AI hỗ trợ từng công đoạn thiết kế, thuyết trình và quảng bá bất động sản
          </p>
        </div>

        {/* Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {EXTENDED_TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveExtendedTool(tool.id)}
              className="group relative h-80 rounded-3xl overflow-hidden border border-[#E2D9C8] dark:border-[#24304A] hover:border-[#D9C9A3] text-left cursor-pointer shadow-lg transition-all duration-300 hover:-translate-y-1"
            >
              <img
                src={tool.image}
                alt={tool.title}
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                loading="lazy"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/15" />

              <span className="absolute top-4 right-4 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#D9C9A3] text-[#0E1726] shadow-xs">
                {tool.badge}
              </span>

              <div className="absolute inset-x-0 bottom-0 p-5 flex flex-col gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center text-white shadow-sm">
                  <span className="material-symbols-outlined text-[20px]">{tool.icon}</span>
                </div>

                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight">{tool.title}</h3>
                  <p className="text-xs text-white/80 mt-1 leading-relaxed line-clamp-2">
                    {tool.desc}
                  </p>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D9C9A3] group-hover:gap-2.5 transition-all pt-0.5">
                  <span>Bắt đầu ngay</span>
                  <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
