import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { HomepageHeader } from '../layout/HomepageHeader';
import { Footer } from '../layout/Footer';
import { Mail, Phone, MapPin, Send, Check, Sparkles } from 'lucide-react';

export const ContactPage: React.FC = () => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const [submitted, setSubmitted] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div
      className={`min-h-screen flex flex-col font-sans transition-colors ${
        isLight
          ? 'bg-[#F8F5EE] text-[#0E1726] selection:bg-[#8E733D] selection:text-[#FFFFFF]'
          : 'bg-[#0E1726] text-[#F1ECE2] selection:bg-[#D9C9A3] selection:text-[#0E1726]'
      }`}
    >
      <HomepageHeader />

      <main className="pt-32 pb-20 flex-1 max-w-5xl mx-auto px-4 w-full relative">
        {/* Ambient Radial Glow */}
        <div
          className={`absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] pointer-events-none ${
            isLight
              ? 'bg-[radial-gradient(ellipse,rgba(217,201,163,0.08)_0%,transparent_70%)]'
              : 'bg-[radial-gradient(ellipse,rgba(217,201,163,0.18)_0%,rgba(142,115,61,0.05)_45%,transparent_70%)]'
          }`}
        />

        <div className="text-center max-w-2xl mx-auto mb-12 relative z-10">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-semibold mb-4 shadow-sm ${
              isLight
                ? 'bg-[#FFFFFF] border-[#E2D9C8] text-[#7A6232]'
                : 'bg-[#16213A] border-[#24304A] text-[#D9C9A3]'
            }`}
          >
            <Sparkles className={`w-3.5 h-3.5 ${isLight ? 'text-[#8E733D]' : 'text-[#D9C9A3]'}`} />
            <span>HỖ TRỢ 24/7</span>
          </div>
          <h1
            className={`text-3xl sm:text-4xl font-bold font-serif-display tracking-tight ${
              isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
            }`}
          >
            Đồng Hành Cùng KTS & Doanh Nghiệp
          </h1>
          <p className={`text-xs sm:text-sm mt-3 leading-relaxed ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
            Đội ngũ chuyên gia kỹ thuật và kiến trúc sư của AchiPics luôn sẵn sàng hỗ trợ giải pháp render tối ưu nhất
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start relative z-10">
          <div className="space-y-4">
            <div
              className={`p-6 rounded-2xl border flex items-start gap-4 transition-colors ${
                isLight
                  ? 'bg-[#FFFFFF] border-[#E2D9C8] hover:border-[#8E733D]'
                  : 'bg-[#16213A] border-[#24304A] hover:border-[#8E733D]'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 font-bold shadow-md ${
                  isLight
                    ? 'bg-[#F0EAE0] border-[#E2D9C8] text-[#8E733D]'
                    : 'bg-[#1C2944] border-[#24304A] text-[#D9C9A3]'
                }`}
              >
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <h4 className={`text-sm font-bold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                  Hotline & Zalo Kỹ Thuật
                </h4>
                <p className={`text-xs mt-1 ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                  Hỗ trợ nhanh chóng qua kênh Zalo chính thức 24/7
                </p>
                <a
                  href="https://zaloapp.com/qr/p/e9xrusoaxxo7"
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-block text-xs font-bold hover:underline mt-2 ${
                    isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'
                  }`}
                >
                  Kết nối Zalo →
                </a>
              </div>
            </div>

            <div
              className={`p-6 rounded-2xl border flex items-start gap-4 transition-colors ${
                isLight
                  ? 'bg-[#FFFFFF] border-[#E2D9C8] hover:border-[#8E733D]'
                  : 'bg-[#16213A] border-[#24304A] hover:border-[#8E733D]'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 font-bold shadow-md ${
                  isLight
                    ? 'bg-[#F0EAE0] border-[#E2D9C8] text-[#8E733D]'
                    : 'bg-[#1C2944] border-[#24304A] text-[#D9C9A3]'
                }`}
              >
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h4 className={`text-sm font-bold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                  Email Hợp Tác & Studio
                </h4>
                <p className={`text-xs mt-1 ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                  Báo giá gói doanh nghiệp & tích hợp API riêng
                </p>
                <a
                  href="mailto:truongvohaiaune@gmail.com"
                  className={`inline-block text-xs font-bold hover:underline mt-2 ${
                    isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'
                  }`}
                >
                  truongvohaiaune@gmail.com
                </a>
              </div>
            </div>

            <div
              className={`p-6 rounded-2xl border flex items-start gap-4 transition-colors ${
                isLight
                  ? 'bg-[#FFFFFF] border-[#E2D9C8] hover:border-[#8E733D]'
                  : 'bg-[#16213A] border-[#24304A] hover:border-[#8E733D]'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 font-bold shadow-md ${
                  isLight
                    ? 'bg-[#F0EAE0] border-[#E2D9C8] text-[#8E733D]'
                    : 'bg-[#1C2944] border-[#24304A] text-[#D9C9A3]'
                }`}
              >
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h4 className={`text-sm font-bold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                  Trụ Sở Công Nghệ
                </h4>
                <p className={`text-xs mt-1 leading-relaxed ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                  Tòa nhà Innovation Hub, Khu Công Nghệ Cao, TP. Hồ Chí Minh
                </p>
              </div>
            </div>
          </div>

          {/* Form */}
          <div
            className={`p-6 sm:p-7 rounded-2xl border shadow-xl ${
              isLight ? 'bg-[#FFFFFF] border-[#E2D9C8]' : 'bg-[#16213A] border-[#24304A]'
            }`}
          >
            {submitted ? (
              <div className="py-12 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-[#D9C9A3] text-[#0E1726] flex items-center justify-center mx-auto shadow-md">
                  <Check className="w-6 h-6 stroke-[3]" />
                </div>
                <h3
                  className={`text-lg font-bold font-serif-display ${
                    isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                  }`}
                >
                  Đã Gửi Thành Công!
                </h3>
                <p className={`text-xs max-w-xs mx-auto leading-relaxed ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                  Cảm ơn bạn đã liên hệ. Đội ngũ kỹ thuật AchiPics sẽ phản hồi qua email trong vòng 30 phút.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <h3 className={`text-sm font-bold uppercase tracking-wider mb-2 ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                  Gửi Yêu Cầu Hỗ Trợ
                </h3>

                <div>
                  <label className={`text-xs font-medium block mb-1 ${isLight ? 'text-[#3A4558]' : 'text-[#D5C9B4]'}`}>
                    Họ và Tên
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="KTS Hoàng Long"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={`w-full px-3.5 py-2.5 border rounded-xl text-xs focus:outline-none ${
                      isLight
                        ? 'bg-[#FAF7F0] border-[#E2D9C8] text-[#0E1726] placeholder-[#646E84] focus:border-[#8E733D]'
                        : 'bg-[#0E1726] border-[#24304A] text-[#F1ECE2] placeholder-[#7C8699] focus:border-[#8E733D]'
                    }`}
                  />
                </div>

                <div>
                  <label className={`text-xs font-medium block mb-1 ${isLight ? 'text-[#3A4558]' : 'text-[#D5C9B4]'}`}>
                    Địa chỉ Email
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="long.kts@studio.vn"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={`w-full px-3.5 py-2.5 border rounded-xl text-xs focus:outline-none ${
                      isLight
                        ? 'bg-[#FAF7F0] border-[#E2D9C8] text-[#0E1726] placeholder-[#646E84] focus:border-[#8E733D]'
                        : 'bg-[#0E1726] border-[#24304A] text-[#F1ECE2] placeholder-[#7C8699] focus:border-[#8E733D]'
                    }`}
                  />
                </div>

                <div>
                  <label className={`text-xs font-medium block mb-1 ${isLight ? 'text-[#3A4558]' : 'text-[#D5C9B4]'}`}>
                    Nội dung lời nhắn
                  </label>
                  <textarea
                    rows={4}
                    required
                    placeholder="Tôi muốn tư vấn gói Studio và xuất hóa đơn VAT..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className={`w-full p-3.5 border rounded-xl text-xs focus:outline-none ${
                      isLight
                        ? 'bg-[#FAF7F0] border-[#E2D9C8] text-[#0E1726] placeholder-[#646E84] focus:border-[#8E733D]'
                        : 'bg-[#0E1726] border-[#24304A] text-[#F1ECE2] placeholder-[#7C8699] focus:border-[#8E733D]'
                    }`}
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 rounded-xl bg-[#D9C9A3] hover:bg-[#EDE2C8] text-[#0E1726] font-bold text-xs shadow-md shadow-[#D9C9A3]/20 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01]"
                >
                  <Send className="w-4 h-4 text-[#0E1726]" />
                  <span>Gửi Tin Nhắn Đi</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};
