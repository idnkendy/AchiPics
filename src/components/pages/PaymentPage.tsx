import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { apiConfirmPaymentOrder } from '../../lib/supabase';
import { HomepageHeader } from '../layout/HomepageHeader';
import { Footer } from '../layout/Footer';
import { Check, QrCode, ShieldCheck, ArrowLeft, Sparkles, Copy, CheckCheck } from 'lucide-react';

export const PaymentPage: React.FC = () => {
  const { selectedPaymentPlan, user, setUser, setActiveRoute, setRedirectAfterLogin, theme } = useApp();
  const isLight = theme === 'light';
  const [copied, setCopied] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const normalizedPlanId =
    selectedPaymentPlan === 'starter'
      ? 'starter'
      : selectedPaymentPlan === 'ultra'
      ? 'ultra'
      : 'pro';

  const planName =
    normalizedPlanId === 'starter'
      ? 'Starter'
      : normalizedPlanId === 'ultra'
      ? 'Ultra Enterprise'
      : 'Pro Studio';

  const planLabel: 'Starter' | 'Pro' | 'Ultra' =
    normalizedPlanId === 'starter'
      ? 'Starter'
      : normalizedPlanId === 'ultra'
      ? 'Ultra'
      : 'Pro';

  const planPrice =
    normalizedPlanId === 'starter'
      ? '299,000 VNĐ'
      : normalizedPlanId === 'ultra'
      ? '1,999,000 VNĐ'
      : '599,000 VNĐ';

  const planCredits =
    normalizedPlanId === 'starter' ? 3000 : normalizedPlanId === 'ultra' ? 25000 : 7000;

  const planAmount =
    normalizedPlanId === 'starter' ? 299000 : normalizedPlanId === 'ultra' ? 1999000 : 599000;

  // Receiving account (VietQR standard — scannable by every Vietnamese banking app)
  const BANK_BIN = 'MB';
  const BANK_ACCOUNT = '0988889999';
  const BANK_ACCOUNT_NAME = 'CONG TY CONG NGHE ACHIPICS AI';

  const transferCode = useMemo(() => {
    const shortUid = (user.id || 'USER').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase();
    const rand = Math.floor(10000 + Math.random() * 90000);
    return `ARCHIPICS-${shortUid}-${normalizedPlanId.toUpperCase()}-${rand}`;
  }, [user.id, normalizedPlanId]);

  const vietQrUrl = `https://img.vietqr.io/image/${BANK_BIN}-${BANK_ACCOUNT}-compact2.png?amount=${planAmount}&addInfo=${encodeURIComponent(
    transferCode
  )}&accountName=${encodeURIComponent(BANK_ACCOUNT_NAME)}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(transferCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConfirmPayment = async () => {
    if (isConfirming) return;
    setConfirmError(null);

    // Credits must be attached to a real account
    if (!user.isLoggedIn || !user.id) {
      setRedirectAfterLogin('/payment');
      setActiveRoute('/auth');
      return;
    }

    setIsConfirming(true);
    try {
      const res = await apiConfirmPaymentOrder({
        planId: normalizedPlanId,
        transferCode,
        userId: user.id,
      });
      setUser((prev) => ({
        ...prev,
        credits: res?.profile?.credits ?? prev.credits + planCredits,
        plan: (res?.profile?.plan as 'Starter' | 'Pro' | 'Ultra') || planLabel,
        expiryDate: res?.profile?.expiry_date || prev.expiryDate,
      }));
      setIsSuccess(true);
    } catch (err: any) {
      // Never grant credits on the client when the server could not confirm the order
      setConfirmError(
        err?.message
          ? `Chưa xác nhận được giao dịch: ${err.message}. Vui lòng thử lại sau ít phút hoặc liên hệ hỗ trợ kèm mã chuyển khoản.`
          : 'Chưa xác nhận được giao dịch. Vui lòng thử lại sau ít phút hoặc liên hệ hỗ trợ kèm mã chuyển khoản.'
      );
    } finally {
      setIsConfirming(false);
    }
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

      <main className="pt-32 pb-20 flex-1 max-w-4xl mx-auto px-4 w-full relative">
        {/* Subtle Ambient Radial Glow */}
        <div
          className={`absolute top-10 left-1/2 -translate-x-1/2 w-[700px] h-[350px] pointer-events-none ${
            isLight
              ? 'bg-[radial-gradient(ellipse,rgba(217,201,163,0.07)_0%,transparent_70%)]'
              : 'bg-[radial-gradient(ellipse,rgba(217,201,163,0.16)_0%,rgba(142,115,61,0.04)_45%,transparent_70%)]'
          }`}
        />

        <button
          onClick={() => setActiveRoute('/pricing')}
          className={`flex items-center gap-2 text-xs font-semibold mb-6 cursor-pointer transition-colors relative z-10 ${
            isLight
              ? 'text-[#57657E] hover:text-[#7A6232]'
              : 'text-[#9AA3B5] hover:text-[#D9C9A3]'
          }`}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại Bảng giá</span>
        </button>

        {isSuccess ? (
          <div
            className={`border-2 rounded-2xl p-8 sm:p-12 text-center max-w-lg mx-auto shadow-2xl relative z-10 ${
              isLight
                ? 'bg-[#FFFFFF] border-[#8E733D] shadow-[#8E733D]/10'
                : 'bg-[#16213A] border-[#D9C9A3] shadow-[#D9C9A3]/10'
            }`}
          >
            <div className="w-16 h-16 rounded-full bg-[#D9C9A3] text-[#0E1726] flex items-center justify-center mx-auto mb-5 shadow-lg shadow-[#D9C9A3]/25">
              <Check className="w-8 h-8 stroke-[3]" />
            </div>
            <h2
              className={`text-2xl font-bold font-serif-display mb-2 ${
                isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
              }`}
            >
              Thanh Toán Thành Công!
            </h2>
            <p className={`text-sm mb-6 leading-relaxed ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
              Bạn đã nạp thành công{' '}
              <strong className={`font-bold ${isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'}`}>
                {planCredits.toLocaleString()} Credits
              </strong>{' '}
              cho gói {planName}.
            </p>
            <div
              className={`p-4 rounded-xl border mb-8 text-left space-y-2.5 text-xs ${
                isLight ? 'bg-[#FAF7F0] border-[#E2D9C8]' : 'bg-[#0E1726] border-[#24304A]'
              }`}
            >
              <div className="flex justify-between">
                <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Tài khoản:</span>
                <span className={`font-semibold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                  {user.email || user.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Số dư hiện tại:</span>
                <span className={`font-bold ${isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'}`}>
                  {user.credits.toLocaleString()} Credits
                </span>
              </div>
              <div className="flex justify-between">
                <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Hạn sử dụng:</span>
                <span className={`font-semibold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                  {user.expiryDate || '—'}
                </span>
              </div>
            </div>
            <button
              onClick={() => setActiveRoute('/image')}
              className="w-full py-3.5 rounded-xl bg-[#D9C9A3] hover:bg-[#EDE2C8] text-[#0E1726] font-bold text-sm shadow-lg shadow-[#D9C9A3]/20 cursor-pointer transition-all hover:scale-[1.01]"
            >
              Vào Không Gian Thiết Kế Ngay →
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start relative z-10">
            {/* Left: Plan Summary */}
            <div
              className={`border rounded-2xl p-6 sm:p-7 space-y-6 ${
                isLight ? 'bg-[#FFFFFF] border-[#E2D9C8] shadow-sm' : 'bg-[#16213A] border-[#24304A]'
              }`}
            >
              <div>
                <span
                  className={`text-xs font-bold uppercase tracking-wider ${
                    isLight ? 'text-[#8E733D]' : 'text-[#DDCDA8]'
                  }`}
                >
                  Xác nhận đơn hàng
                </span>
                <h2
                  className={`text-2xl font-black font-serif-display mt-1 ${
                    isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                  }`}
                >
                  Gói {planName}
                </h2>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className={`text-3xl font-extrabold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                    {planPrice}
                  </span>
                </div>
              </div>

              <div
                className={`p-4 rounded-xl border space-y-2.5 text-xs ${
                  isLight ? 'bg-[#FAF7F0] border-[#E2D9C8]' : 'bg-[#0E1726] border-[#24304A]'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Số Credits nhận được:</span>
                  <span className={`font-bold ${isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'}`}>
                    +{planCredits.toLocaleString()} Credits
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Hạn dùng gói:</span>
                  <span className={`font-semibold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                    30 - 180 ngày
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Hỗ trợ kỹ thuật:</span>
                  <span className={`font-semibold ${isLight ? 'text-[#15803D]' : 'text-[#D9C9A3]'}`}>
                    24/7 Zalo / Hotline
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Hóa đơn VAT:</span>
                  <span className={`font-semibold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                    Hỗ trợ xuất hóa đơn điện tử
                  </span>
                </div>
              </div>

              <div
                className={`pt-2 border-t flex items-center gap-2.5 text-xs ${
                  isLight ? 'border-[#E2D9C8] text-[#57657E]' : 'border-[#24304A] text-[#9AA3B5]'
                }`}
              >
                <ShieldCheck className={`w-5 h-5 shrink-0 ${isLight ? 'text-[#8E733D]' : 'text-[#D9C9A3]'}`} />
                <span>Kích hoạt tự động ngay sau khi ngân hàng báo Có</span>
              </div>
            </div>

            {/* Right: VietQR */}
            <div
              className={`border rounded-2xl p-6 sm:p-7 space-y-5 text-center ${
                isLight ? 'bg-[#FFFFFF] border-[#E2D9C8] shadow-sm' : 'bg-[#16213A] border-[#24304A]'
              }`}
            >
              <div
                className={`flex items-center justify-center gap-2 text-xs font-bold ${
                  isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'
                }`}
              >
                <QrCode className={`w-4 h-4 ${isLight ? 'text-[#8E733D]' : 'text-[#D9C9A3]'}`} />
                <span>Quét mã VietQR chuyển khoản 24/7</span>
              </div>

              {/* QR Image Frame */}
              <div
                className={`w-52 h-52 mx-auto rounded-2xl p-3 bg-white border-4 shadow-xl flex flex-col items-center justify-center ${
                  isLight ? 'border-[#8E733D]/40' : 'border-[#D9C9A3]/60'
                }`}
              >
                <img
                  src={vietQrUrl}
                  alt={`VietQR chuyển khoản ${planPrice}`}
                  className="w-full h-full object-contain"
                />
              </div>

              {/* Transfer Details */}
              <div
                className={`text-left p-4 rounded-xl border space-y-2.5 text-xs ${
                  isLight ? 'bg-[#FAF7F0] border-[#E2D9C8]' : 'bg-[#0E1726] border-[#24304A]'
                }`}
              >
                <div>
                  <span className={`block text-[11px] ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                    Ngân hàng nhận:
                  </span>
                  <span className={`font-bold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                    MB Bank (Ngân hàng Quân Đội)
                  </span>
                </div>
                <div>
                  <span className={`block text-[11px] ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                    Số tài khoản:
                  </span>
                  <span
                    className={`font-bold font-mono text-sm tracking-wider ${
                      isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'
                    }`}
                  >
                    {BANK_ACCOUNT}
                  </span>
                </div>
                <div>
                  <span className={`block text-[11px] ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                    Chủ tài khoản:
                  </span>
                  <span className={`font-bold uppercase ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                    {BANK_ACCOUNT_NAME}
                  </span>
                </div>
                <div>
                  <span className={`block text-[11px] ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                    Nội dung chuyển khoản (bắt buộc):
                  </span>
                  <div
                    className={`flex items-center justify-between mt-1 p-2.5 rounded-lg border ${
                      isLight ? 'bg-[#FFFFFF] border-[#E2D9C8]' : 'bg-[#111B2D] border-[#24304A]'
                    }`}
                  >
                    <span
                      className={`font-mono font-bold text-xs select-all ${
                        isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'
                      }`}
                    >
                      {transferCode}
                    </span>
                    <button
                      onClick={handleCopy}
                      className={`text-xs flex items-center gap-1 cursor-pointer transition-colors ${
                        isLight
                          ? 'text-[#57657E] hover:text-[#0E1726]'
                          : 'text-[#9AA3B5] hover:text-[#F1ECE2]'
                      }`}
                      title="Sao chép mã"
                    >
                      {copied ? (
                        <>
                          <CheckCheck className={`w-3.5 h-3.5 ${isLight ? 'text-[#15803D]' : 'text-[#D9C9A3]'}`} />
                          <span className={`font-medium ${isLight ? 'text-[#15803D]' : 'text-[#D9C9A3]'}`}>
                            Đã chép
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Confirm Button */}
              {confirmError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-left text-rose-600 dark:text-rose-300">
                  {confirmError}
                </div>
              )}
              <button
                onClick={handleConfirmPayment}
                disabled={isConfirming}
                className="w-full py-3.5 rounded-xl bg-[#D9C9A3] hover:bg-[#EDE2C8] disabled:opacity-60 disabled:cursor-wait text-[#0E1726] font-bold text-xs shadow-lg shadow-[#D9C9A3]/20 cursor-pointer flex items-center justify-center gap-2 transition-all hover:scale-[1.01]"
              >
                {isConfirming ? (
                  <span className="w-4 h-4 rounded-full border-2 border-[#0E1726] border-t-transparent animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 text-[#0E1726]" />
                )}
                <span>
                  {isConfirming
                    ? 'Đang xác nhận giao dịch...'
                    : user.isLoggedIn
                      ? 'Tôi Đã Chuyển Khoản Thành Công'
                      : 'Đăng nhập để xác nhận thanh toán'}
                </span>
              </button>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};
