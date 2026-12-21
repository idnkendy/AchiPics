import React from 'react';
import { X, Download, ZoomIn, ZoomOut } from 'lucide-react';
import { getProxyDownloadUrl } from '../../services/ai';

interface ImageZoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  title?: string;
}

export const ImageZoomModal: React.FC<ImageZoomModalProps> = ({
  isOpen,
  onClose,
  imageUrl,
  title = 'Bản Xem Chi Tiết',
}) => {
  const [scale, setScale] = React.useState(1);

  // Reset mức zoom mỗi lần mở & hỗ trợ phím ESC để đóng
  React.useEffect(() => {
    if (!isOpen) return;
    setScale(1);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !imageUrl) return null;

  const handleDownload = () => {
    const href = /^https?:\/\//i.test(imageUrl) ? getProxyDownloadUrl(imageUrl) : imageUrl;
    const a = document.createElement('a');
    a.href = href;
    a.download = `ARCHIPICS_RENDER_${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xl flex flex-col justify-between p-4 sm:p-6 animate-in fade-in duration-200"
      onClick={onClose}
    >
      {/* Top action bar */}
      <div
        className="flex items-center justify-between z-10 max-w-7xl mx-auto w-full"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="text-white font-bold text-sm sm:text-base">{title}</h3>
          <span className="text-[#DDCDA8] text-xs">Phóng to xem từng chi tiết vật liệu &amp; ánh sáng</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Thu nhỏ"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-white/70 text-xs tabular-nums w-10 text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.5, s + 0.25))}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Phóng to"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-[#D9C9A3] to-[#EDE2C8] text-[#0E1726] text-xs font-bold shadow-lg hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Tải về</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors ml-2 cursor-pointer"
            title="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Image Viewport */}
      <div className="flex-1 flex items-center justify-center overflow-auto p-4">
        <div
          className="transition-transform duration-200 ease-out origin-center max-w-full max-h-full"
          style={{ transform: `scale(${scale})` }}
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src={imageUrl}
            alt={title}
            className="max-h-[80vh] max-w-full object-contain rounded-xl shadow-2xl border border-white/10"
            referrerPolicy="no-referrer"
          />
        </div>
      </div>

      {/* Bottom Hint */}
      <div className="text-center text-xs text-gray-400 pb-2">
        Nhấn ESC hoặc bấm ra ngoài ảnh để quay lại workspace
      </div>
    </div>
  );
};
