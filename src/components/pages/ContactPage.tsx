import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { HomepageHeader } from '../layout/HomepageHeader';
import { Footer } from '../layout/Footer';
import { apiSubmitContact } from '../../lib/supabase';
import { Mail, Send, Check, ArrowRight, AlertCircle } from 'lucide-react';

interface ContactChannel {
  id: string;
  title: string;
  badge: string;
  desc: string;
  href: string;
  icon: React.ReactNode;
}

export const ContactPage: React.FC = () => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await apiSubmitContact({ name, email, message });
      setSubmitted(true);
      setName('');
      setEmail('');
      setMessage('');
    } catch (err: any) {
      setSubmitError(
        err?.message || 'Gửi yêu cầu chưa thành công. Vui lòng thử lại sau ít phút.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const channels: ContactChannel[] = [
    {
      id: 'zalo',
      title: 'Zalo / Hotline',
      badge: '0901 040 678',
      desc: 'Tư vấn gói dịch vụ & hỗ trợ kỹ thuật trực tiếp',
      href: 'https://zalo.me/0901040678',
      icon: (
        <div className="w-7 h-7 rounded-lg bg-[#0068FF] flex items-center justify-center text-white text-[9px] font-extrabold tracking-tight">
          Zalo
        </div>
      ),
    },
    {
      id: 'facebook',
      title: 'Facebook Fanpage',
      badge: 'Võ Hải Âu',
      desc: 'Cập nhật tính năng mới & thảo luận cộng đồng',
      href: 'https://www.facebook.com/vohaiau.truong/',
      icon: (
        <svg viewBox="0 0 24 24" className="w-6 h-6 text-[#1877F2] fill-current">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      ),
    },
    {
      id: 'email',
      title: 'Email Support',
      badge: 'truongvohaiaune@gmail.com',
      desc: 'Gửi phản hồi chi tiết, hợp tác & giải đáp hóa đơn',
      href: 'mailto:truongvohaiaune@gmail.com',
      icon: <Mail className="w-5 h-5 text-[#EA4335]" />,
    },
    {
      id: 'youtube',
      title: 'YouTube Channel',
      badge: '@rubikidn1246',
      desc: 'Video hướng dẫn chi tiết & ví dụ thực tế',
      href: 'https://www.youtube.com/@rubikidn1246',
      icon: (
        <svg viewBox="0 0 24 24" className="w-6 h-6 text-[#FF0000] fill-current">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      ),
    },
  ];

  return (
    <div
      className={`min-h-screen flex flex-col font-sans transition-colors ${
        isLight
          ? 'bg-[#F8F5EE] text-[#0E1726] selection:bg-[#8E733D] selection:text-[#FFFFFF]'
          : 'bg-[#0E1726] text-[#F1ECE2] selection:bg-[#D9C9A3] selection:text-[#0E1726]'
      }`}
    >
      <HomepageHeader />

      <main className="pt-32 pb-20 flex-1 max-w-6xl mx-auto px-4 sm:px-6 w-full relative">
        {/* Ambient Radial Glow */}
        <div
          className={`absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[420px] pointer-events-none ${
            isLight
              ? 'bg-[radial-gradient(ellipse,rgba(217,201,163,0.16)_0%,transparent_70%)]'
              : 'bg-[radial-gradient(ellipse,rgba(217,201,163,0.14)_0%,rgba(142,115,61,0.04)_45%,transparent_70%)]'
          }`}
        />

        {/* Hero Heading */}
        <div className="text-center max-w-2xl mx-auto mb-12 relative z-10">
          <div
            className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs font-semibold mb-5 ${
              isLight
                ? 'bg-[#FFFFFF] border-[#E2D9C8] text-[#7A6232]'
                : 'bg-[#16213A] border-[#24304A] text-[#D9C9A3]'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isLight ? 'bg-[#8E733D]' : 'bg-[#D9C9A3]'}`} />
            <span>Hỗ trợ khách hàng 24/7</span>
          </div>
          <h1
            className={`text-3xl sm:text-5xl font-bold font-serif-display tracking-tight ${
              isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
            }`}
          >
            Liên hệ với AchiPics
          </h1>
          <p className={`text-sm sm:text-base mt-4 leading-relaxed ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
            Bạn có thắc mắc về gói dịch vụ, tư vấn giải pháp hay cần hỗ trợ kỹ thuật? Hãy chọn kênh liên hệ bên dưới.
          </p>
        </div>

        {/* 4 Contact Channel Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-14 relative z-10">
          {channels.map((ch) => (
            <a
              key={ch.id}
              href={ch.href}
              target={ch.href.startsWith('http') ? '_blank' : undefined}
              rel={ch.href.startsWith('http') ? 'noreferrer' : undefined}
              className={`group rounded-2xl border p-6 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 ${
                isLight
                  ? 'bg-[#FFFFFF] border-[#E2D9C8] hover:border-[#8E733D]/70 shadow-sm hover:shadow-md'
                  : 'bg-[#16213A] border-[#24304A] hover:border-[#D9C9A3]/60'
              }`}
            >
              <div>
                <div
                  className={`w-12 h-12 rounded-xl border flex items-center justify-center mb-5 transition-transform group-hover:scale-105 ${
                    isLight
                      ? 'bg-[#FAF7F0] border-[#E2D9C8]'
                      : 'bg-[#0E1726] border-[#24304A]'
                  }`}
                >
                  {ch.icon}
                </div>

                <h3
                  className={`text-base font-bold mb-2.5 ${
                    isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                  }`}
                >
                  {ch.title}
                </h3>

                <span
                  className={`inline-block max-w-full truncate px-2.5 py-1 rounded-lg text-[11px] font-bold mb-3.5 border ${
                    isLight
                      ? 'bg-[#FAF7F0] border-[#E2D9C8] text-[#7A6232]'
                      : 'bg-[#0E1726]/80 border-[#24304A] text-[#D9C9A3]'
                  }`}
                  title={ch.badge}
                >
                  {ch.badge}
                </span>

                <p className={`text-xs leading-relaxed ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                  {ch.desc}
                </p>
              </div>

              <div
                className={`mt-6 pt-4 border-t flex items-center justify-between text-xs font-bold ${
                  isLight
                    ? 'border-[#EDE5D6] text-[#0E1726]'
                    : 'border-[#24304A] text-[#F1ECE2]'
                }`}
              >
                <span>Mở liên kết</span>
                <ArrowRight
                  className={`w-4 h-4 transition-transform group-hover:translate-x-1 ${
                    isLight ? 'text-[#8E733D]' : 'text-[#D9C9A3]'
                  }`}
                />
              </div>
            </a>
          ))}
        </div>

        {/* Contact Form Section Below */}
        <div
          className={`max-w-2xl mx-auto p-6 sm:p-8 rounded-2xl border shadow-xl relative z-10 ${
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
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className={`mt-2 px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                  isLight
                    ? 'border-[#E2D9C8] text-[#7A6232] hover:bg-[#FAF7F0]'
                    : 'border-[#24304A] text-[#D9C9A3] hover:bg-[#0E1726]'
                }`}
              >
                Gửi yêu cầu khác
              </button>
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

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 rounded-xl bg-[#D9C9A3] hover:bg-[#EDE2C8] disabled:opacity-60 disabled:cursor-wait text-[#0E1726] font-bold text-xs shadow-md shadow-[#D9C9A3]/20 flex items-center justify-center gap-2 cursor-pointer transition-all hover:scale-[1.01]"
              >
                {isSubmitting ? (
                  <span className="w-4 h-4 rounded-full border-2 border-[#0E1726] border-t-transparent animate-spin" />
                ) : (
                  <Send className="w-4 h-4 text-[#0E1726]" />
                )}
                <span>{isSubmitting ? 'Đang gửi yêu cầu...' : 'Gửi Tin Nhắn Đi'}</span>
              </button>
            </form>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};
