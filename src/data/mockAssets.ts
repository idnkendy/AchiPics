// Showcase assets used by the landing page, history samples and before/after demos.
// Previously these were hand-drawn inline SVG placeholders; they now point to real
// optimized renders bundled in `src/assets/images` (see `demoImages.ts`).
import { DEMO_IMAGES } from './demoImages';

export const ARCH_ASSETS = {
  heroVilla: DEMO_IMAGES.villaTwilight,
  heroInterior: DEMO_IMAGES.penthouseInterior,
  renovationBefore: DEMO_IMAGES.renoFacadeBefore,
  renovationAfter: DEMO_IMAGES.renovationFacade,
  floorPlan2D: DEMO_IMAGES.floorplan2d,
  floorPlan3D: DEMO_IMAGES.floorplanIso,
  sketchInput: DEMO_IMAGES.villaSketch,
  sketchRender: DEMO_IMAGES.modeArchitecture,
  landscapeUrban: DEMO_IMAGES.urbanMasterplan,
};

// 5 images for the 3D Carousel on the landing page
export const CAROUSEL_SLIDES = [
  {
    id: 1,
    title: 'Biệt Thự Hiện Đại Hoàng Hôn',
    subtitle: 'Ngoại thất Luxury Villa · Phong cách Minimalist',
    image: DEMO_IMAGES.villaTwilight,
    badge: 'Render Kiến Trúc',
  },
  {
    id: 2,
    title: 'Penthouse Thông Tầng View Biển',
    subtitle: 'Nội thất sang trọng · Ánh sáng tự nhiên',
    image: DEMO_IMAGES.penthouseInterior,
    badge: 'Render Nội Thất',
  },
  {
    id: 3,
    title: 'Biệt Thự Kính Trên Núi Tuyết',
    subtitle: 'Nordic Residence · Ánh đèn ấm ban đêm',
    image: DEMO_IMAGES.nordicResidence,
    badge: 'Render Ngoại Thất',
  },
  {
    id: 4,
    title: 'Trung Tâm Văn Hóa Ven Sông',
    subtitle: 'Mặt đứng cong · Giờ xanh hoàng hôn',
    image: DEMO_IMAGES.culturalFacade,
    badge: 'Công Trình Công Cộng',
  },
  {
    id: 5,
    title: 'Villa Địa Trung Hải Bên Vách Đá',
    subtitle: 'Hồ bơi vô cực · Nắng trưa rực rỡ',
    image: DEMO_IMAGES.mediterraneanVilla,
    badge: 'Resort & Nghỉ Dưỡng',
  },
];
