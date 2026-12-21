// AUTO-GENERATED từ danh sách tùy chọn của Opzen (components/ImageGenerator.tsx + i18n vi).
// Mỗi chế độ Render có bộ tùy chọn riêng, mặc định 'none' (= Mặc định).
import type { StudioOptionGroup } from '../components/tools/StudioWorkspace';

export type RenderModeId = 'architecture' | 'interior' | 'urban' | 'landscape';

export const RENDER_OPTION_GROUPS: Record<RenderModeId, StudioOptionGroup[]> = {
  "architecture": [
    {
      "key": "buildingType",
      "label": "Loại công trình",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Single-Family Home",
          "label": "Nhà ở đơn lập"
        },
        {
          "value": "Townhouse",
          "label": "Nhà phố"
        },
        {
          "value": "Apartment Building",
          "label": "Tòa nhà căn hộ"
        },
        {
          "value": "Commercial Office",
          "label": "Văn phòng thương mại"
        },
        {
          "value": "Retail Store",
          "label": "Cửa hàng bán lẻ"
        },
        {
          "value": "Mixed-Use Building",
          "label": "Tòa nhà đa năng"
        },
        {
          "value": "Industrial Building",
          "label": "Tòa nhà công nghiệp"
        },
        {
          "value": "School",
          "label": "Trường học"
        },
        {
          "value": "Hotel",
          "label": "Khách sạn"
        },
        {
          "value": "Public Building",
          "label": "Tòa nhà công cộng"
        },
        {
          "value": "Villa",
          "label": "Biệt thự"
        },
        {
          "value": "One-story House",
          "label": "Nhà cấp 4 / 1 tầng"
        },
        {
          "value": "Office",
          "label": "Tòa nhà văn phòng"
        },
        {
          "value": "Cafe",
          "label": "Quán Cafe"
        },
        {
          "value": "Restaurant",
          "label": "Nhà hàng"
        }
      ]
    },
    {
      "key": "style",
      "label": "Phong cách",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Modern",
          "label": "Hiện đại"
        },
        {
          "value": "Contemporary",
          "label": "Đương đại"
        },
        {
          "value": "Scandinavian",
          "label": "Phong cách Bắc Âu"
        },
        {
          "value": "Industrial",
          "label": "Công nghiệp (Industrial)"
        },
        {
          "value": "Mid-Century Modern",
          "label": "Hiện đại giữa thế kỷ"
        },
        {
          "value": "Victorian",
          "label": "Victoria"
        },
        {
          "value": "Craftsman",
          "label": "Craftsman (Thủ công)"
        },
        {
          "value": "Mediterranean",
          "label": "Địa Trung Hải"
        },
        {
          "value": "Neoclassical",
          "label": "Tân cổ điển"
        },
        {
          "value": "Biophilic",
          "label": "Biophilic (Hướng về thiên nhiên)"
        },
        {
          "value": "Minimalist",
          "label": "Tối giản"
        },
        {
          "value": "Tropical",
          "label": "Nhiệt đới"
        },
        {
          "value": "Indochine",
          "label": "Đông Dương (Indochine)"
        },
        {
          "value": "Japandi",
          "label": "Japandi"
        }
      ]
    },
    {
      "key": "viewType",
      "label": "Góc nhìn",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Eye-Level View",
          "label": "Góc nhìn ngang tầm mắt"
        },
        {
          "value": "Bird's-Eye View",
          "label": "Góc nhìn từ trên cao"
        },
        {
          "value": "Aerial View",
          "label": "Góc nhìn từ trên không"
        },
        {
          "value": "Worm's-Eye View",
          "label": "Góc nhìn từ dưới lên"
        },
        {
          "value": "Front Elevation",
          "label": "Mặt đứng chính"
        },
        {
          "value": "Three-Quarter Perspective",
          "label": "Góc phối cảnh 3/4"
        },
        {
          "value": "Close-Up Detail",
          "label": "Cận cảnh chi tiết"
        },
        {
          "value": "Interior Walking View",
          "label": "Góc nhìn bước đi nội thất"
        },
        {
          "value": "Cross-Section View",
          "label": "Mặt cắt công trình"
        },
        {
          "value": "Wide-Angle Shot",
          "label": "Góc quay rộng"
        },
        {
          "value": "Distant Landscape View",
          "label": "Góc nhìn cảnh quan xa"
        }
      ]
    },
    {
      "key": "context",
      "label": "Bối cảnh",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Vietnam Street",
          "label": "Phố Việt Nam"
        },
        {
          "value": "Vietnam Countryside",
          "label": "Làng quê Việt Nam"
        },
        {
          "value": "Modern Urban Area",
          "label": "Khu đô thị hiện đại"
        },
        {
          "value": "T-Junction",
          "label": "Ngã ba đường"
        },
        {
          "value": "Crossroads",
          "label": "Ngã tư đường"
        },
        {
          "value": "Urban Downtown",
          "label": "Trung tâm đô thị"
        },
        {
          "value": "Suburban Neighborhood",
          "label": "Khu dân cư ngoại ô"
        },
        {
          "value": "Beachfront",
          "label": "Bãi biển"
        },
        {
          "value": "Forest",
          "label": "Rừng cây"
        },
        {
          "value": "Countryside",
          "label": "Vùng quê"
        },
        {
          "value": "Lakeside",
          "label": "Ven hồ"
        },
        {
          "value": "Industrial Zone",
          "label": "Khu công nghiệp"
        },
        {
          "value": "Historic District",
          "label": "Khu phố cổ"
        },
        {
          "value": "Desert",
          "label": "Sa mạc"
        },
        {
          "value": "Studio Background",
          "label": "Nền phông Studio"
        }
      ]
    },
    {
      "key": "lighting",
      "label": "Ánh sáng",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Soft Sunrise",
          "label": "Bình minh nhẹ nhàng"
        },
        {
          "value": "Sunny Noon",
          "label": "Nắng giữa trưa"
        },
        {
          "value": "Sunset",
          "label": "Hoàng hôn"
        },
        {
          "value": "Evening",
          "label": "Chiều tối"
        },
        {
          "value": "Night Stars",
          "label": "Đêm đầy sao"
        },
        {
          "value": "Golden Hour",
          "label": "Hoàng hôn (Giờ vàng)"
        },
        {
          "value": "Blue Hour",
          "label": "Giờ xanh chạng vạng"
        },
        {
          "value": "Midday Sunlight",
          "label": "Nắng chói giữa trưa"
        },
        {
          "value": "Overcast",
          "label": "Trời âm u"
        },
        {
          "value": "Night",
          "label": "Ban đêm"
        },
        {
          "value": "Cinematic",
          "label": "Điện ảnh"
        },
        {
          "value": "Sunrise",
          "label": "Bình minh"
        },
        {
          "value": "Interior Ambient Light",
          "label": "Ánh sáng chan hòa nội thất"
        },
        {
          "value": "Studio Lighting",
          "label": "Ánh sáng Studio"
        },
        {
          "value": "Bright lighting",
          "label": "Ánh sáng chan hòa"
        }
      ]
    },
    {
      "key": "weather",
      "label": "Thời tiết",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Sunny",
          "label": "Nắng"
        },
        {
          "value": "Partly Cloudy",
          "label": "Mây rải rác"
        },
        {
          "value": "Rainy",
          "label": "Mưa"
        },
        {
          "value": "Foggy",
          "label": "Nhiều sương mù"
        },
        {
          "value": "Winter",
          "label": "Mùa đông"
        },
        {
          "value": "Stormy",
          "label": "Giông bão"
        },
        {
          "value": "Autumn",
          "label": "Mùa thu"
        },
        {
          "value": "Frosty",
          "label": "Băng giá"
        },
        {
          "value": "Hazy",
          "label": "Mù sương"
        },
        {
          "value": "Post-Rain",
          "label": "Sau mưa"
        }
      ]
    }
  ],
  "interior": [
    {
      "key": "roomType",
      "label": "Loại phòng",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Living Room",
          "label": "Phòng khách"
        },
        {
          "value": "Master Bedroom",
          "label": "Phòng ngủ chính"
        },
        {
          "value": "Kitchen & Dining",
          "label": "Bếp & Phòng ăn"
        },
        {
          "value": "Home Office",
          "label": "Phòng làm việc"
        },
        {
          "value": "Bathroom",
          "label": "Phòng tắm"
        },
        {
          "value": "Walk-in Closet",
          "label": "Phòng thay đồ"
        },
        {
          "value": "Home Theater",
          "label": "Phòng chiếu phim gia đình"
        },
        {
          "value": "Entryway",
          "label": "Sảnh vào"
        },
        {
          "value": "Sunroom",
          "label": "Phòng đón nắng"
        },
        {
          "value": "Cafe Lounge",
          "label": "Góc Cafe thư giãn"
        }
      ]
    },
    {
      "key": "style",
      "label": "Phong cách",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Modern Minimalist",
          "label": "Hiện đại tối giản"
        },
        {
          "value": "Scandinavian",
          "label": "Phong cách Bắc Âu"
        },
        {
          "value": "Industrial Loft",
          "label": "Loft công nghiệp"
        },
        {
          "value": "Mid-Century Modern",
          "label": "Hiện đại giữa thế kỷ"
        },
        {
          "value": "Japandi",
          "label": "Japandi"
        },
        {
          "value": "Bohemian",
          "label": "Bohemian"
        },
        {
          "value": "Traditional European",
          "label": "Châu Âu truyền thống"
        },
        {
          "value": "Modern Farmhouse",
          "label": "Nhà vườn hiện đại"
        },
        {
          "value": "Art Deco",
          "label": "Art Deco"
        },
        {
          "value": "Biophilic Interior",
          "label": "Nội thất xanh Biophilic"
        },
        {
          "value": "Neoclassical",
          "label": "Tân cổ điển"
        },
        {
          "value": "Tropical",
          "label": "Nhiệt đới"
        },
        {
          "value": "Indochine",
          "label": "Đông Dương (Indochine)"
        }
      ]
    },
    {
      "key": "lighting",
      "label": "Ánh sáng",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Warm Ambient",
          "label": "Ánh sáng ấm cúng"
        },
        {
          "value": "Natural Daylight",
          "label": "Ánh sáng tự nhiên"
        },
        {
          "value": "Cozy Mood Lighting",
          "label": "Ánh sáng không gian ấm cúng"
        },
        {
          "value": "Bright Task Lighting",
          "label": "Ánh sáng làm việc sáng rõ"
        },
        {
          "value": "Cinematic",
          "label": "Điện ảnh"
        },
        {
          "value": "Golden Hour",
          "label": "Hoàng hôn (Giờ vàng)"
        },
        {
          "value": "Studio Lighting",
          "label": "Ánh sáng Studio"
        },
        {
          "value": "Recessed Spotlight",
          "label": "Đèn âm trần"
        },
        {
          "value": "Neon",
          "label": "Đèn Neon"
        },
        {
          "value": "Fireplace",
          "label": "Ánh lửa lò sưởi"
        }
      ]
    },
    {
      "key": "colorPalette",
      "label": "Tông màu",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Warm",
          "label": "Tông màu ấm"
        },
        {
          "value": "Cool",
          "label": "Tông màu lạnh"
        },
        {
          "value": "Neutral",
          "label": "Tông màu trung tính"
        },
        {
          "value": "Neutral Earthy",
          "label": "Trung tính màu đất"
        },
        {
          "value": "Monochrome",
          "label": "Đơn sắc"
        },
        {
          "value": "Muted Pastels",
          "label": "Màu Pastel dịu"
        },
        {
          "value": "Dark & Moody",
          "label": "Tông tối huyền bí"
        },
        {
          "value": "Warm Terracotta",
          "label": "Đất nướng Terracotta"
        },
        {
          "value": "Sage Green & Wood",
          "label": "Xanh lá xám & Gỗ"
        },
        {
          "value": "Bold Jewel Tones",
          "label": "Màu đá quý đậm"
        },
        {
          "value": "Creamy Off-White",
          "label": "Kem trắng sữa"
        },
        {
          "value": "Coastal Breeze",
          "label": "Gió biển xanh"
        },
        {
          "value": "Industrial Grays",
          "label": "Xám công nghiệp"
        }
      ]
    }
  ],
  "urban": [
    {
      "key": "viewType",
      "label": "Góc nhìn",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Master Plan View",
          "label": "Góc nhìn tổng mặt bằng"
        },
        {
          "value": "Bird's-Eye Perspective",
          "label": "Phối cảnh từ trên cao"
        },
        {
          "value": "Axonometric Projection",
          "label": "Bản vẽ trục đo"
        },
        {
          "value": "Street-Level Isometry",
          "label": "Phối cảnh tầm đường phố"
        },
        {
          "value": "Pedestrian Walkthrough",
          "label": "Góc nhìn người đi bộ"
        },
        {
          "value": "Drone View",
          "label": "Góc nhìn Drone"
        },
        {
          "value": "Satellite View",
          "label": "Góc nhìn vệ tinh"
        },
        {
          "value": "Waterfront Panorama",
          "label": "Toàn cảnh ven sông/biển"
        },
        {
          "value": "Cross-Sectional Elevation",
          "label": "Mặt đứng kết hợp mặt cắt"
        },
        {
          "value": "Exploded Urban View",
          "label": "Góc nhìn bóc tách đô thị"
        }
      ]
    },
    {
      "key": "density",
      "label": "Mật độ",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "High-Density Core",
          "label": "Trung tâm mật độ cao"
        },
        {
          "value": "Medium-Density Mixed",
          "label": "Khu hỗn hợp mật độ trung bình"
        },
        {
          "value": "Low-Density Suburban",
          "label": "Ngoại ô mật độ thấp"
        },
        {
          "value": "Sprawling Urban Grid",
          "label": "Lưới đô thị trải rộng"
        },
        {
          "value": "Transit-Oriented",
          "label": "Phát triển gắn với giao thông"
        },
        {
          "value": "Rural Settlement",
          "label": "Khu dân cư nông thôn"
        },
        {
          "value": "Compact Urban Block",
          "label": "Khối đô thị nén"
        },
        {
          "value": "Greenfield Development",
          "label": "Phát triển đất trống"
        },
        {
          "value": "Infill Development",
          "label": "Tái thiết đô thị"
        },
        {
          "value": "Industrial Cluster",
          "label": "Cụm công nghiệp"
        }
      ]
    },
    {
      "key": "context",
      "label": "Bối cảnh",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Metropolitan Downtown",
          "label": "Trung tâm đại đô thị"
        },
        {
          "value": "Historic European Core",
          "label": "Bằng lịch sử Châu Âu"
        },
        {
          "value": "Coastal Waterfront",
          "label": "Bờ biển ven biển"
        },
        {
          "value": "River Delta",
          "label": "Đồng bằng sông"
        },
        {
          "value": "Mountainous",
          "label": "Vùng núi cao"
        },
        {
          "value": "Desert Oasis",
          "label": "Ốc đảo sa mạc"
        },
        {
          "value": "Suburban Greenbelt",
          "label": "Vành đai xanh ngoại ô"
        },
        {
          "value": "Post-Industrial Waterfront",
          "label": "Bờ sông hậu công nghiệp"
        },
        {
          "value": "Rainforest Edge",
          "label": "Rìa rừng nhiệt đới"
        },
        {
          "value": "Farmland Border",
          "label": "Ranh giới cánh đồng"
        }
      ]
    },
    {
      "key": "lighting",
      "label": "Ánh sáng",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Clear Midday Sun",
          "label": "Nắng trưa rực rỡ"
        },
        {
          "value": "Golden Hour",
          "label": "Hoàng hôn (Giờ vàng)"
        },
        {
          "value": "Urban Nightscape",
          "label": "Cảnh đêm đô thị"
        },
        {
          "value": "Overcast",
          "label": "Trời âm u"
        },
        {
          "value": "Dusk",
          "label": "Hoàng hôn muộn"
        },
        {
          "value": "Early Morning Fog",
          "label": "Sương mù sáng sớm"
        },
        {
          "value": "Cinematic Sunset",
          "label": "Hoàng hôn điện ảnh"
        },
        {
          "value": "High-Contrast Sunlight",
          "label": "Nắng gắt tương phản cao"
        },
        {
          "value": "Ambient Studio Glow",
          "label": "Ánh sáng Studio mềm"
        },
        {
          "value": "Solar Analysis",
          "label": "Mô phỏng phân tích hướng nắng"
        }
      ]
    },
    {
      "key": "weather",
      "label": "Thời tiết",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Clear Sky",
          "label": "Bầu trời trong xanh"
        },
        {
          "value": "Scattered Clouds",
          "label": "Mây rải rác"
        },
        {
          "value": "Overcast",
          "label": "Trời âm u"
        },
        {
          "value": "Light Rain",
          "label": "Mưa nhẹ"
        },
        {
          "value": "Autumn",
          "label": "Mùa thu"
        },
        {
          "value": "Winter",
          "label": "Mùa đông"
        },
        {
          "value": "Post-Rain Clearing",
          "label": "Tạnh mưa tản mây"
        },
        {
          "value": "Summer Haze",
          "label": "Nắng mù mùa hè"
        },
        {
          "value": "Dramatic Storm Clouds",
          "label": "Mây giông bão"
        },
        {
          "value": "Spring Morning",
          "label": "Sáng mùa xuân"
        }
      ]
    }
  ],
  "landscape": [
    {
      "key": "gardenStyle",
      "label": "Phong cách sân vườn",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Japanese Zen",
          "label": "Vườn Thiền Nhật Bản"
        },
        {
          "value": "Tropical",
          "label": "Nhiệt đới"
        },
        {
          "value": "Modern Minimalist",
          "label": "Hiện đại tối giản"
        },
        {
          "value": "English Cottage",
          "label": "Vườn tiểu cảnh Anh Quốc"
        },
        {
          "value": "French Formal",
          "label": "Vườn cổ điển Pháp"
        },
        {
          "value": "Mediterranean",
          "label": "Địa Trung Hải"
        },
        {
          "value": "Scandinavian Contemporary",
          "label": "Bắc Âu đương đại"
        },
        {
          "value": "Modern Farmhouse",
          "label": "Nhà vườn hiện đại"
        },
        {
          "value": "Xeriscaping",
          "label": "Vườn tiết kiệm nước"
        },
        {
          "value": "Tropical Oasis",
          "label": "Ốc đảo nhiệt đới"
        },
        {
          "value": "Native Garden",
          "label": "Vườn cây bản địa"
        }
      ]
    },
    {
      "key": "features",
      "label": "Điểm nhấn",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Swimming Pool",
          "label": "Hồ bơi"
        },
        {
          "value": "Fire Pit Lounge",
          "label": "Góc sưởi ngoài trời"
        },
        {
          "value": "Outdoor Kitchen",
          "label": "Bếp ngoài trời"
        },
        {
          "value": "Pergola",
          "label": "Mái che Pergola"
        },
        {
          "value": "Water Feature",
          "label": "Tiểu cảnh nước"
        },
        {
          "value": "Koi Pond",
          "label": "Hồ cá Koi"
        },
        {
          "value": "Wooden Deck",
          "label": "Sàn gỗ ngoài trời"
        },
        {
          "value": "Stone Path",
          "label": "Lối đi lát đá"
        },
        {
          "value": "Outdoor Furniture",
          "label": "Bàn ghế sân vườn"
        },
        {
          "value": "Sunken Seating Area",
          "label": "Góc ngồi âm sàn"
        },
        {
          "value": "Pathway",
          "label": "Lối đi bộ"
        },
        {
          "value": "Patio Dining",
          "label": "Bàn ăn mái hiên"
        },
        {
          "value": "Living Green Wall",
          "label": "Tường cây xanh đứng"
        }
      ]
    },
    {
      "key": "context",
      "label": "Bối cảnh",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Suburban Backyard",
          "label": "Sân sau nhà ngoại ô"
        },
        {
          "value": "Urban Rooftop",
          "label": "Sân thượng đô thị"
        },
        {
          "value": "Coastal",
          "label": "Bờ biển"
        },
        {
          "value": "Mountain",
          "label": "Núi rừng"
        },
        {
          "value": "Lakeside View",
          "label": "Hướng nhìn ra hồ"
        },
        {
          "value": "Country Estate",
          "label": "Trang trại / Biệt thự đồng quê"
        },
        {
          "value": "Inner Courtyard",
          "label": "Sân trong nội khu"
        },
        {
          "value": "Golf Course Edge",
          "label": "Rìa sân golf"
        },
        {
          "value": "Cliffside Garden",
          "label": "Vườn vách đá"
        },
        {
          "value": "Arid Canyon",
          "label": "Hẻm núi khô hạn"
        }
      ]
    },
    {
      "key": "lighting",
      "label": "Ánh sáng",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Golden Hour",
          "label": "Hoàng hôn (Giờ vàng)"
        },
        {
          "value": "Twilight String Lights",
          "label": "Đèn dây trang trí chập tối"
        },
        {
          "value": "Landscape Spotlighting",
          "label": "Đèn rọi tiểu cảnh cảnh quan"
        },
        {
          "value": "Dappled Sunlight",
          "label": "Nắng qua kẽ lá"
        },
        {
          "value": "Fireplace Glow",
          "label": "Ánh lò sưởi"
        },
        {
          "value": "Pathway Lighting",
          "label": "Đèn dải lối đi sân vườn"
        },
        {
          "value": "Moonlit Night",
          "label": "Đêm trăng sáng"
        },
        {
          "value": "Overcast Daylight",
          "label": "Ánh sáng ngày mây dịu"
        },
        {
          "value": "Accent Lighting",
          "label": "Ánh sáng điểm nhấn"
        },
        {
          "value": "Midday Sun",
          "label": "Nắng giữa trưa"
        }
      ]
    },
    {
      "key": "weather",
      "label": "Thời tiết",
      "defaultValue": "none",
      "options": [
        {
          "value": "none",
          "label": "Mặc định"
        },
        {
          "value": "Clear & Sunny",
          "label": "Trời nắng trong"
        },
        {
          "value": "Morning Dew",
          "label": "Sương sáng"
        },
        {
          "value": "Summer Breeze",
          "label": "Gió mùa hè"
        },
        {
          "value": "Overcast Sky",
          "label": "Bầu trời âm u"
        },
        {
          "value": "Rain Shower",
          "label": "Cơn mưa rào"
        },
        {
          "value": "Autumn Crisp",
          "label": "Mùa thu mát lạnh"
        },
        {
          "value": "Winter Frost",
          "label": "Sương giá mùa đông"
        },
        {
          "value": "Light Snowfall",
          "label": "Tuyết rơi nhẹ"
        },
        {
          "value": "Post-Rain",
          "label": "Sau mưa"
        },
        {
          "value": "Summer Haze",
          "label": "Nắng mù mùa hè"
        }
      ]
    }
  ]
};

export const RENDER_DEFAULT_PROMPTS: Record<RenderModeId, string> = {
  "architecture": "Biến thành ảnh chụp thực tế nhà ở",
  "interior": "Biến thành ảnh chụp thực tế không gian nội thất",
  "urban": "Biến thành ảnh chụp thực tế công trình quy hoạch",
  "landscape": "Biến thành ảnh chụp thực tế sân vườn/cảnh quan"
};

export const RENDER_PROMPT_WORDS = {
  "with": "với",
  "style": "phong cách",
  "view": "góc nhìn",
  "inContext": "bối cảnh",
  "lighting": "ánh sáng",
  "weather": "thời tiết",
  "colorPalette": "tông màu",
  "density": "mật độ",
  "featuring": "với"
} as const;
