<div align="center">
<img width="1200" alt="ArchiPics — AI Architecture Rendering" src="public/og-cover.jpg" />
</div>

# ArchiPics — Nền tảng Render & Tạo ảnh Kiến trúc AI

Web app hỗ trợ KTS & NTK render ngoại thất, nội thất, cải tạo, mặt bằng 2D→3D, ViewSync đa góc nhìn, chỉnh sửa ảnh (mask inpaint) và 11 công cụ mở rộng (Upscale, Poster BĐS, Bản vẽ kỹ thuật, Phân tích ảnh, Gợi ý Prompt…).

## Chạy local

**Yêu cầu:** Node.js 20+

1. Cài thư viện: `npm install`
2. Tạo file `.env` từ `.env.example` và điền Supabase + API key của provider tạo ảnh.
3. Chạy app (Express + Vite trên cổng 3000): `npm run dev`
4. Build production: `npm run build`, kiểm tra kiểu: `npm run lint`

## Cấu trúc chính

| Thư mục | Nội dung |
|---|---|
| `src/components/tools` | Các công cụ AI (ImageGenerator, StudioWorkspace dùng chung, FloorPlan, Renovation, ViewSync, ImageEditor, Extended tools, Prompt Suggester) |
| `src/services/ai` | Pipeline tạo ảnh thật: trừ/hoàn xu, job, polling, upscale, lưu Supabase Storage, prompt theo từng công cụ (`toolPrompts.ts`) |
| `src/data/demoImages.ts` | Toàn bộ ảnh demo/showcase (WebP tối ưu, đóng gói cùng app — không phụ thuộc link ngoài) |
| `server/legacyApi.js` | API Express: auth, profile, credits, history, payments, contact |
| `api/index.js` | Cloudflare Worker gateway (`/flow-create`, `/flow-check`, `/flow-upscale`, `/proxy-download`) |
| `supabase_schema.sql` | Schema Supabase (chạy trong SQL Editor) |
