import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  apiConfirmPaymentOrder,
  apiCreatePaymentOrder,
  apiGetPaymentStatus,
  subscribeToPaymentOrder,
} from '../../lib/supabase';
import { HomepageHeader } from '../layout/HomepageHeader';
import { Footer } from '../layout/Footer';
import { Check, QrCode, ShieldCheck, ArrowLeft, Sparkles, Copy, CheckCheck, RefreshCw } from 'lucide-react';

export const PaymentPage: React.FC = () => {
  const { selectedPaymentPlan, user, setUser, setActiveRoute, setRedirectAfterLogin, theme } = useApp();
  const isLight = theme === 'light';
  const [copiedField, setCopiedField] = useState<'acc' | 'code' | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [serverTransferCode, setServerTransferCode] = useState<string | null>(null);
  const [autoVerifyEnabled, setAutoVerifyEnabled] = useState(false);
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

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

  // SePay MB Bank receiving account
  const BANK_ID = 'MBBank';
  const BANK_NAME = 'MB Bank (Ngân hàng TMCP Quân Đội)';
  const BANK_ACCOUNT = '0901040678';
  const BANK_ACCOUNT_NAME = 'TRUONG VO HAI AU';

  const fallbackTransferCode = useMemo(() => {
    const shortUid = (user.id || 'USER').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase();
    const rand = Math.floor(10000 + Math.random() * 90000);
    return `ARCHIPICS${shortUid}${normalizedPlanId.toUpperCase()}${rand}`;
  }, [user.id, normalizedPlanId]);

  const transferCode = serverTransferCode || fallbackTransferCode;

  const vietQrUrl = `https://qr.sepay.vn/img?bank=${BANK_ID}&acc=${BANK_ACCOUNT}&template=compact&amount=${planAmount}&des=${encodeURIComponent(
    transferCode
  )}`;

  // Create or reuse a pending order in the backend so the webhook can match the transfer code
  useEffect(() => {
    if (!user.isLoggedIn || !user.id) {
      setOrderId(null);
      setServerTransferCode(null);
      return;
    }

    let cancelled = false;
    setIsCreatingOrder(true);
    setConfirmError(null);

    apiCreatePaymentOrder({ planId: normalizedPlanId, userId: user.id })
      .then((res) => {
        if (cancelled) return;
        if (res?.order) {
          setOrderId(res.order.id);
          setServerTransferCode(res.order.transfer_code);
        }
        setAutoVerifyEnabled(Boolean(res?.autoVerifyEnabled));
      })
      .catch(() => {
        // Fall back to client-generated code when backend is unavailable
      })
      .finally(() => {
        if (!cancelled) setIsCreatingOrder(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user.isLoggedIn, user.id, normalizedPlanId]);

  const applyCompletedProfile = (profile: any) => {
    setUser((prev) => ({
      ...prev,
      credits: profile?.credits ?? prev.credits + planCredits,
      plan: (profile?.plan as 'Starter' | 'Pro' | 'Ultra') || planLabel,
      expiryDate: profile?.expiry_date || prev.expiryDate,
    }));
    setIsSuccess(true);
  };

  // Subscribe to Supabase Realtime + poll every 3.5s while waiting for SePay webhook
  useEffect(() => {
    if (!orderId || isSuccess) return;
    let active = true;

    const checkOnce = async () => {
      try {
        const res = await apiGetPaymentStatus(orderId);
        if (!active) return;
        if (typeof res?.autoVerifyEnabled === 'boolean') {
          setAutoVerifyEnabled(res.autoVerifyEnabled);
        }
        if (res?.status === 'completed') {
          applyCompletedProfile(res.profile);
        }
      } catch {
        // Ignore transient polling errors
      }
    };

    const unsubscribe = subscribeToPaymentOrder(orderId, () => {
      void checkOnce();
    });
    const timer = window.setInterval(() => {
      void checkOnce();
    }, 3500);

    return () => {
      active = false;
      unsubscribe();
      window.clearInterval(timer);
    };
  }, [orderId, isSuccess]);

  const handleCheckStatusNow = async () => {
    if (!orderId || isCheckingStatus) return;
    setIsCheckingStatus(true);
    setConfirmError(null);
    try {
      const res = await apiGetPaymentStatus(orderId);
      if (res?.status === 'completed') {
        applyCompletedProfile(res.profile);
      } else {
        setConfirmError(
          'Chưa ghi nhận tiền về cho mã chuyển khoản này. Nếu bạn vừa chuyển xong, vui lòng đợi thêm 5–10 giây rồi bấm kiểm tra lại.'
        );
      }
    } catch (err: any) {
      setConfirmError(err?.message || 'Không thể kiểm tra trạng thái đơn hàng.');
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleCopy = (text: string, field: 'acc' | 'code') => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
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
        orderId: orderId || undefined,
        planId: normalizedPlanId,
        transferCode,
        userId: user.id,
      });
      applyCompletedProfile(res?.profile);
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
                <span>Quét mã VietQR (SePay) chuyển khoản 24/7</span>
              </div>

              {/* QR Image Frame */}
              <div
                className={`w-52 h-52 mx-auto rounded-2xl p-3 bg-white border-4 shadow-xl flex flex-col items-center justify-center ${
                  isLight ? 'border-[#8E733D]/40' : 'border-[#D9C9A3]/60'
                }`}
              >
                {user.isLoggedIn && isCreatingOrder && !serverTransferCode ? (
                  <span className="w-7 h-7 rounded-full border-2 border-[#8E733D] border-t-transparent animate-spin" />
                ) : (
                  <img
                    src={vietQrUrl}
                    alt={`VietQR chuyển khoản ${planPrice}`}
                    className="w-full h-full object-contain"
                  />
                )}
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
                    {BANK_NAME}
                  </span>
                </div>
                <div>
                  <span className={`block text-[11px] ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                    Số tài khoản:
                  </span>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span
                      className={`font-bold font-mono text-sm tracking-wider select-all ${
                        isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'
                      }`}
                    >
                      {BANK_ACCOUNT}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(BANK_ACCOUNT, 'acc')}
                      className={`text-xs flex items-center gap-1 cursor-pointer transition-colors ${
                        isLight
                          ? 'text-[#57657E] hover:text-[#0E1726]'
                          : 'text-[#9AA3B5] hover:text-[#F1ECE2]'
                      }`}
                      title="Sao chép số tài khoản"
                    >
                      {copiedField === 'acc' ? (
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
                      type="button"
                      onClick={() => handleCopy(transferCode, 'code')}
                      className={`text-xs flex items-center gap-1 cursor-pointer transition-colors ${
                        isLight
                          ? 'text-[#57657E] hover:text-[#0E1726]'
                          : 'text-[#9AA3B5] hover:text-[#F1ECE2]'
                      }`}
                      title="Sao chép mã"
                    >
                      {copiedField === 'code' ? (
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

              {/* Live Auto-Check Status & Action Button */}
              {orderId && !isSuccess && (
                <div
                  className={`flex items-center justify-center gap-2 text-[11px] font-medium py-2 px-3 rounded-xl border ${
                    isLight
                      ? 'bg-[#FAF7F0] border-[#E2D9C8] text-[#7A6232]'
                      : 'bg-[#0E1726] border-[#24304A] text-[#D9C9A3]'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Đang chờ SePay xác nhận tự động từ MB Bank...</span>
                </div>
              )}

              {confirmError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-left text-rose-600 dark:text-rose-300">
                  {confirmError}
                </div>
              )}

              {autoVerifyEnabled && user.isLoggedIn ? (
                <button
                  onClick={handleCheckStatusNow}
                  disabled={isCheckingStatus || !orderId}
                  className="w-full py-3.5 rounded-xl bg-[#D9C9A3] hover:bg-[#EDE2C8] disabled:opacity-60 disabled:cursor-wait text-[#0E1726] font-bold text-xs shadow-lg shadow-[#D9C9A3]/20 cursor-pointer flex items-center justify-center gap-2 transition-all hover:scale-[1.01]"
                >
                  <RefreshCw className={`w-4 h-4 text-[#0E1726] ${isCheckingStatus ? 'animate-spin' : ''}`} />
                  <span>
                    {isCheckingStatus ? 'Đang kiểm tra giao dịch...' : 'Kiểm tra giao dịch ngay'}
                  </span>
                </button>
              ) : (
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
              )}
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};
