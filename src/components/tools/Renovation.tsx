import React from 'react';
import { ARCH_ASSETS } from '../../data/mockAssets';
import { StudioWorkspace } from './StudioWorkspace';

import { DEMO_IMAGES } from '../../data/demoImages';

const renoFacadeImg = DEMO_IMAGES.renovationFacade;
const modeInteriorImg = DEMO_IMAGES.modeInterior;
const modeLandscapeImg = DEMO_IMAGES.modeLandscape;

// Prompt mặc định theo từng chế độ — lấy đúng bản tiếng Việt của Opzen (Renovation.tsx)
const RENO_DEFAULT_PROMPTS: Record<string, string> = {
  interior: 'Cải tạo không gian nội thất này theo phong cách hiện đại, tone màu ấm.',
  exterior: 'Cải tạo mặt tiền công trình theo phong cách tối giản, sử dụng vật liệu gỗ và kính.',
  landscape: 'Cải tạo sân vườn hiện trạng thành khu vườn nhiệt đới với nhiều cây xanh và hồ nước.',
  spatial: 'Sắp xếp lại bố cục không gian để tối ưu hóa diện tích sử dụng và ánh sáng tự nhiên.',
};

export const Renovation: React.FC = () => {
  return (
    <StudioWorkspace
      toolId="renovation"
      toolName="Cải Tạo AI"
      dashboardTitle="Bạn muốn Cải tạo không gian nào?"
      dashboardSubtitle="Chọn chế độ cải tạo để AI tập trung tối ưu hóa các thành phần không gian phù hợp."
      modes={[
        {
          id: 'interior',
          title: 'Cải tạo Nội thất',
          desc: 'Nâng cấp, thay đổi phong cách và vật liệu cho không gian bên trong.',
          icon: 'chair',
          image: modeInteriorImg,
        },
        {
          id: 'exterior',
          title: 'Cải tạo Ngoại thất',
          desc: 'Làm mới mặt tiền, thay đổi hình khối và vật liệu kiến trúc bên ngoài.',
          icon: 'apartment',
          image: renoFacadeImg,
        },
        {
          id: 'landscape',
          title: 'Cải tạo Sân vườn',
          desc: 'Quy hoạch lại cảnh quan, thêm cây xanh và tiểu cảnh ngoài trời.',
          icon: 'park',
          image: modeLandscapeImg,
        },
        {
          id: 'spatial',
          title: 'Thiết kế không gian thực tế',
          desc: 'Sắp xếp lại công năng và bố cục không gian dựa trên ảnh hiện trạng.',
          icon: 'architecture',
          image: DEMO_IMAGES.kitchenModern,
        },
      ]}
      uploadTitle="1. Tải Lên Ảnh Hiện Trạng"
      uploadDragText="Tải ảnh không gian hiện trạng"
      uploadFormatsText="Ảnh chụp điện thoại, hiện trạng nhà cũ hoặc ảnh flycam"
      samples={[
        { title: 'Hiện trạng mặt tiền nhà phố cũ', image: ARCH_ASSETS.renovationBefore },
        { title: 'Hiện trạng phòng khách xuống cấp', image: DEMO_IMAGES.renoLivingBefore },
        { title: 'Sân sau bỏ trống chưa cải tạo', image: DEMO_IMAGES.renoYardBefore },
      ]}
      promptTitle="2. Chi tiết yêu cầu"
      promptPlaceholder="Mô tả chi tiết những thay đổi bạn muốn..."
      defaultPrompt={RENO_DEFAULT_PROMPTS.interior}
      defaultPromptByMode={RENO_DEFAULT_PROMPTS}
      autoPromptsByMode={{
        interior: [
          'Cải tạo phòng khách cũ sang phong cách Japandi ấm áp, sàn gỗ sồi sáng, vách TV ốp đá tự nhiên kết hợp nan gỗ, sofa boucle bo cong và rèm voan đón nắng',
          'Cải tạo khu bếp cũ thành bếp đảo hiện đại, tủ bếp cánh phẳng vân gỗ óc chó, mặt đá thạch anh vân mây và hệ đèn thả tinh tế',
        ],
        exterior: [
          'Cải tạo mặt tiền nhà phố 3 tầng phong cách Tropical Modern, giữ nguyên hệ dầm cột, bọc mới lam gỗ chắn nắng và đá travertine, ban công cây xanh rủ tầng',
          'Làm mới mặt đứng công trình theo hướng tối giản hiện đại, sơn hiệu ứng bê tông mài, bổ sung hệ kính trượt tràn viền và đèn rọi cột kiến trúc',
        ],
        landscape: [
          'Cải tạo sân trước trống trải thành vườn nhiệt đới thư giãn, lát đá bazan xen cỏ Nhật, hồ nước nhỏ và đèn chiếu sáng cảnh quan ban đêm',
          'Nâng cấp sân thượng thành khu lounge ngoài trời có giàn pergola gỗ, ghế mây và bồn cây xanh bao quanh',
        ],
        spatial: [
          'Mở thông phòng khách và bếp thành không gian liên hoàn, bố trí lại sofa hướng ra cửa sổ lớn để tận dụng ánh sáng tự nhiên',
          'Bố trí lại phòng ngủ nhỏ: giường sát tường, tủ âm tường kịch trần và góc làm việc cạnh cửa sổ để tối ưu diện tích',
        ],
      }}
      optionGroups={[]}
      generateLabel="Tạo Phương Án Cải Tạo"
      comparatorBeforeLabel="AI"
      comparatorAfterLabel="GỐC"
      emptyHintText="Dành cho người dùng mới — tải ảnh hiện trạng ở Bước 1, mô tả thay đổi rồi bấm Tạo Phương Án Cải Tạo."
      guideTitle="Hướng dẫn Cải Tạo AI"
      guideSteps={[
        {
          title: 'Tải ảnh hiện trạng',
          desc: 'Chụp chính diện hoặc góc nghiêng rõ ràng mặt tiền hay không gian nội thất cũ cần cải tạo.',
        },
        {
          title: 'Mô tả yêu cầu',
          desc: 'Ghi rõ phong cách, vật liệu và những gì cần giữ nguyên. Có thể thêm ảnh tham chiếu phong cách.',
        },
        {
          title: 'Đối chiếu Trước / Sau',
          desc: 'Kéo thanh trượt AI / GỐC trực tiếp trên ảnh kết quả để thuyết trình khách hàng.',
        },
      ]}
      downloadPrefix="ACHIPICS_RENOVATION"
      zoomTitle="Bản Xem Phương Án Cải Tạo"
    />
  );
};
