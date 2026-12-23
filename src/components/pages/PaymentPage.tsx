import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  apiConfirmPaymentOrder,
  apiCreatePaymentOrder,
  apiGetPaymentStatus,
  subscribeToPaymentOrder,
} from '../../lib/supabase';
import { HomepageHeader } from '../layout/HomepageHeader';
import { Footer } from '../layout/Footer';
import {
  Check,
  ShieldCheck,
  ArrowLeft,
  Sparkles,
  Copy,
  CheckCheck,
  RefreshCw,
  Lock,
  AlertCircle,
  Gem,
} from 'lucide-react';

export const PaymentPage: React.FC = () => {
  const { selectedPaymentPlan, user, setUser, setActiveRoute, setRedirectAfterLogin, theme } = useApp();
  const isLight = theme === 'light';
  const [copiedField, setCopiedField] = useState<'acc' | 'amount' | 'code' | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [serverTransferCode, setServerTransferCode] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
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

  const planDurationDays =
    normalizedPlanId === 'starter' ? 30 : normalizedPlanId === 'ultra' ? 180 : 90;

  // SePay MB Bank receiving account
  const BANK_ID = 'MBBank';
  const BANK_NAME = 'MB Bank (Ngân hàng TMCP Quân Đội)';
  const BANK_ACCOUNT = '0901040678';
  const BANK_ACCOUNT_NAME = 'TRUONG VO HAI AU';

  const vietQrUrl = serverTransferCode
    ? `https://qr.sepay.vn/img?bank=${BANK_ID}&acc=${BANK_ACCOUNT}&template=compact&amount=${planAmount}&des=${encodeURIComponent(
        serverTransferCode
      )}`
    : '';

  const loadOrCreateOrder = useCallback(
    async (forceNew = false) => {
      if (!user.isLoggedIn || !user.id) {
        setOrderId(null);
        setServerTransferCode(null);
        setOrderError(null);
        return;
      }

      setIsCreatingOrder(true);
      setOrderError(null);
      setConfirmError(null);

      try {
        const res = await apiCreatePaymentOrder({
          planId: normalizedPlanId,
          userId: user.id,
          forceNew,
        });
        if (res?.order?.id && res?.order?.transfer_code) {
          setOrderId(res.order.id);
          setServerTransferCode(res.order.transfer_code);
          setAutoVerifyEnabled(Boolean(res?.autoVerifyEnabled));
        } else {
          setOrderError('Không nhận được mã đơn hàng từ máy chủ. Vui lòng thử lại.');
        }
      } catch (err: any) {
        setOrderError(
          err?.message || 'Không thể kết nối máy chủ tạo đơn thanh toán. Vui lòng thử lại.'
        );
      } finally {
        setIsCreatingOrder(false);
      }
    },
    [user.isLoggedIn, user.id, normalizedPlanId]
  );

  // Create or reuse a persisted pending order so the SePay webhook can match it
  useEffect(() => {
    void loadOrCreateOrder(false);
  }, [loadOrCreateOrder]);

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

  const handleCopy = (text: string, field: 'acc' | 'amount' | 'code') => {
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

    if (!orderId || !serverTransferCode) {
      setConfirmError('Đơn hàng chưa được khởi tạo trên máy chủ. Vui lòng tải lại mã VietQR.');
      return;
    }

    setIsConfirming(true);
    try {
      const res = await apiConfirmPaymentOrder({
        orderId,
        planId: normalizedPlanId,
        transferCode: serverTransferCode,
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

      <main className="pt-28 pb-20 flex-1 max-w-5xl mx-auto px-4 sm:px-6 w-full relative">
        {/* Subtle Ambient Radial Glow */}
        <div
          className={`absolute top-10 left-1/2 -translate-x-1/2 w-[700px] h-[350px] pointer-events-none ${
            isLight
              ? 'bg-[radial-gradient(ellipse,rgba(217,201,163,0.08)_0%,transparent_70%)]'
              : 'bg-[radial-gradient(ellipse,rgba(217,201,163,0.12)_0%,rgba(142,115,61,0.03)_45%,transparent_70%)]'
          }`}
        />

        {/* Top Bar: Back + Secure badge */}
        <div className="flex items-center justify-between gap-4 mb-6 relative z-10">
          <button
            onClick={() => setActiveRoute('/pricing')}
            className={`flex items-center gap-2 text-sm font-medium cursor-pointer transition-colors ${
              isLight
                ? 'text-[#57657E] hover:text-[#7A6232]'
                : 'text-[#9AA3B5] hover:text-[#D9C9A3]'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại</span>
          </button>

          <div
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold ${
              isLight
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Thanh toán bảo mật</span>
          </div>
        </div>

        {isSuccess ? (
          <div
            className={`border-2 rounded-3xl p-8 sm:p-12 text-center max-w-lg mx-auto shadow-2xl relative z-10 ${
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
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start relative z-10">
            {/* LEFT: Transfer Information (QR + Bank Info + Transfer Code) */}
            <div
              className={`lg:col-span-7 border rounded-3xl p-6 sm:p-8 flex flex-col gap-6 ${
                isLight
                  ? 'bg-[#FFFFFF] border-[#E2D9C8] shadow-sm'
                  : 'bg-[#16213A]/90 border-[#24304A]'
              }`}
            >
              <h2
                className={`text-xl font-bold tracking-tight ${
                  isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                }`}
              >
                Thông tin chuyển khoản
              </h2>

              {!user.isLoggedIn ? (
                <div className="py-10 text-center space-y-4">
                  <div
                    className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center border ${
                      isLight
                        ? 'bg-[#FAF7F0] border-[#E2D9C8] text-[#8E733D]'
                        : 'bg-[#0E1726] border-[#24304A] text-[#D9C9A3]'
                    }`}
                  >
                    <Lock className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className={`text-base font-bold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                      Đăng nhập để nhận mã VietQR
                    </h3>
                    <p
                      className={`text-xs leading-relaxed max-w-xs mx-auto ${
                        isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'
                      }`}
                    >
                      Bạn cần đăng nhập để hệ thống tạo mã đơn hàng gắn với tài khoản và tự động cộng Credits qua SePay ngay sau khi chuyển khoản.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setRedirectAfterLogin('/payment');
                      setActiveRoute('/auth');
                    }}
                    className="w-full max-w-xs mx-auto py-3.5 rounded-xl bg-[#D9C9A3] hover:bg-[#EDE2C8] text-[#0E1726] font-bold text-xs shadow-lg shadow-[#D9C9A3]/20 cursor-pointer transition-all hover:scale-[1.01]"
                  >
                    Đăng nhập để tạo mã VietQR →
                  </button>
                </div>
              ) : isCreatingOrder && !serverTransferCode ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3">
                  <span className="w-8 h-8 rounded-full border-2 border-[#8E733D] border-t-transparent animate-spin" />
                  <p className={`text-xs font-medium ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                    Đang khởi tạo đơn hàng & mã VietQR...
                  </p>
                </div>
              ) : !orderId || !serverTransferCode ? (
                <div className="py-8 space-y-4">
                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-300 flex items-start gap-2.5 text-left">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {orderError || 'Không thể khởi tạo đơn hàng thanh toán gắn với tài khoản. Vui lòng thử lại.'}
                    </span>
                  </div>
                  <button
                    onClick={() => void loadOrCreateOrder(true)}
                    className="w-full py-3.5 rounded-xl bg-[#D9C9A3] hover:bg-[#EDE2C8] text-[#0E1726] font-bold text-xs shadow-lg shadow-[#D9C9A3]/20 cursor-pointer flex items-center justify-center gap-2 transition-all hover:scale-[1.01]"
                  >
                    <RefreshCw className="w-4 h-4 text-[#0E1726]" />
                    <span>Thử tạo lại đơn hàng</span>
                  </button>
                </div>
              ) : (
                <>
                  {/* QR + Account Details Side-by-Side */}
                  <div className="grid grid-cols-1 sm:grid-cols-[216px_1fr] gap-6 items-center">
                    {/* QR Column */}
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-[216px] h-[216px] rounded-2xl p-3 bg-white shadow-lg flex items-center justify-center">
                        <img
                          src={vietQrUrl}
                          alt={`VietQR chuyển khoản ${planPrice}`}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <p className={`text-xs font-medium text-center ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                        Mở App Ngân hàng để quét mã
                      </p>
                    </div>

                    {/* Bank & Transfer Code Column */}
                    <div className="space-y-4">
                      {/* Bank Info Box */}
                      <div
                        className={`p-4 sm:p-5 rounded-2xl border space-y-3.5 ${
                          isLight
                            ? 'bg-[#FAF7F0] border-[#E2D9C8]'
                            : 'bg-[#0E1726]/80 border-[#24304A]'
                        }`}
                      >
                        <div>
                          <span
                            className={`block text-[10px] font-semibold uppercase tracking-wider mb-0.5 ${
                              isLight ? 'text-[#8E733D]' : 'text-[#DDCDA8]'
                            }`}
                          >
                            Ngân hàng
                          </span>
                          <span
                            className={`text-base font-bold ${
                              isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                            }`}
                          >
                            MB
                          </span>
                        </div>

                        <div>
                          <span
                            className={`block text-[10px] font-semibold uppercase tracking-wider mb-0.5 ${
                              isLight ? 'text-[#8E733D]' : 'text-[#DDCDA8]'
                            }`}
                          >
                            Số tài khoản
                          </span>
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-lg font-extrabold font-mono tracking-wide select-all ${
                                isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                              }`}
                            >
                              {BANK_ACCOUNT}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(BANK_ACCOUNT, 'acc')}
                              className={`p-1 rounded-md transition-colors cursor-pointer ${
                                isLight
                                  ? 'text-[#7A6232] hover:bg-[#EDE5D6]'
                                  : 'text-[#D9C9A3] hover:bg-[#24304A]'
                              }`}
                              title="Sao chép số tài khoản"
                              aria-label="Sao chép số tài khoản"
                            >
                              {copiedField === 'acc' ? (
                                <CheckCheck className="w-4 h-4 text-emerald-500" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div>
                          <span
                            className={`block text-[10px] font-semibold uppercase tracking-wider mb-0.5 ${
                              isLight ? 'text-[#8E733D]' : 'text-[#DDCDA8]'
                            }`}
                          >
                            Chủ tài khoản
                          </span>
                          <span
                            className={`text-sm font-bold uppercase tracking-wide ${
                              isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                            }`}
                          >
                            {BANK_ACCOUNT_NAME}
                          </span>
                        </div>
                      </div>

                      {/* Transfer Content Highlight Box */}
                      <div
                        className={`p-4 rounded-2xl border space-y-2.5 ${
                          isLight
                            ? 'bg-amber-50/70 border-amber-300'
                            : 'bg-[#1D202A]/80 border-[#C2AC84]/45'
                        }`}
                      >
                        <span
                          className={`block text-[10px] font-bold uppercase tracking-wider ${
                            isLight ? 'text-amber-700' : 'text-[#D9C9A3]'
                          }`}
                        >
                          Nội dung chuyển khoản
                        </span>
                        <div
                          className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
                            isLight
                              ? 'bg-[#FFFFFF] border-amber-200'
                              : 'bg-[#0E1726] border-[#C2AC84]/35'
                          }`}
                        >
                          <span
                            className={`font-mono font-bold text-xs sm:text-sm select-all truncate ${
                              isLight ? 'text-[#7A6232]' : 'text-[#F1ECE2]'
                            }`}
                          >
                            {serverTransferCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopy(serverTransferCode, 'code')}
                            className={`text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                              copiedField === 'code'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : isLight
                                ? 'text-[#7A6232] hover:text-[#0E1726]'
                                : 'text-[#D9C9A3] hover:text-[#EDE2C8]'
                            }`}
                            title="Sao chép nội dung chuyển khoản"
                          >
                            {copiedField === 'code' ? 'Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                        <p className="text-[10px] font-semibold text-center uppercase tracking-wide text-rose-500 dark:text-rose-400 leading-snug">
                          Lưu ý: Tuyệt đối không thay đổi nội dung chuyển khoản
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Divider + Waiting Status Pill */}
                  <div
                    className={`pt-5 border-t flex flex-col items-center gap-3 ${
                      isLight ? 'border-[#E2D9C8]' : 'border-[#24304A]'
                    }`}
                  >
                    <div
                      className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-full border text-xs font-medium ${
                        isLight
                          ? 'bg-[#FAF7F0] border-[#E2D9C8] text-[#57657E]'
                          : 'bg-[#0E1726] border-[#24304A] text-[#9AA3B5]'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full border-2 border-t-transparent animate-spin ${
                          isLight ? 'border-[#8E733D]' : 'border-[#D9C9A3]'
                        }`}
                      />
                      <span>Đang chờ ngân hàng xác nhận...</span>
                    </div>

                    {confirmError && (
                      <div className="w-full p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-left text-rose-600 dark:text-rose-300">
                        {confirmError}
                      </div>
                    )}

                    {autoVerifyEnabled ? (
                      <button
                        onClick={handleCheckStatusNow}
                        disabled={isCheckingStatus || !orderId}
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait ${
                          isLight
                            ? 'text-[#7A6232] hover:text-[#0E1726]'
                            : 'text-[#D9C9A3] hover:text-[#EDE2C8]'
                        }`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
                        <span>
                          {isCheckingStatus ? 'Đang kiểm tra...' : 'Kiểm tra giao dịch ngay'}
                        </span>
                      </button>
                    ) : (
                      <button
                        onClick={handleConfirmPayment}
                        disabled={isConfirming}
                        className="w-full max-w-xs py-3 rounded-xl bg-[#D9C9A3] hover:bg-[#EDE2C8] disabled:opacity-60 disabled:cursor-wait text-[#0E1726] font-bold text-xs shadow-lg shadow-[#D9C9A3]/20 cursor-pointer flex items-center justify-center gap-2 transition-all hover:scale-[1.01]"
                      >
                        {isConfirming ? (
                          <span className="w-4 h-4 rounded-full border-2 border-[#0E1726] border-t-transparent animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4 text-[#0E1726]" />
                        )}
                        <span>
                          {isConfirming
                            ? 'Đang xác nhận giao dịch...'
                            : 'Tôi Đã Chuyển Khoản Thành Công'}
                        </span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* RIGHT: Order Details (Compact, Clean) */}
            <div
              className={`lg:col-span-5 border rounded-3xl p-6 sm:p-8 space-y-6 ${
                isLight
                  ? 'bg-[#FFFFFF] border-[#E2D9C8] shadow-sm'
                  : 'bg-[#16213A]/90 border-[#24304A]'
              }`}
            >
              <h2
                className={`text-xl font-bold tracking-tight ${
                  isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                }`}
              >
                Chi tiết đơn hàng
              </h2>

              {/* Plan Row */}
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#D9C9A3] to-[#B89D6C] text-[#0E1726] flex items-center justify-center shrink-0 shadow-md">
                    <Gem className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      className={`text-base font-bold truncate ${
                        isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                      }`}
                    >
                      {planName}
                    </h3>
                    <p className={`text-xs mt-0.5 ${isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}`}>
                      {planCredits.toLocaleString()} Credits • {planDurationDays} ngày
                    </p>
                  </div>
                </div>
                <span
                  className={`text-sm font-bold shrink-0 tabular-nums ${
                    isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                  }`}
                >
                  {planAmount.toLocaleString('vi-VN')} đ
                </span>
              </div>

              <div className={`border-t ${isLight ? 'border-[#E2D9C8]' : 'border-[#24304A]'}`} />

              {/* Compact Summary Rows */}
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Credits nhận được</span>
                  <span className={`font-semibold tabular-nums ${isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'}`}>
                    +{planCredits.toLocaleString()} Credits
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Hạn sử dụng</span>
                  <span className={`font-semibold ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                    {planDurationDays} ngày
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className={isLight ? 'text-[#57657E]' : 'text-[#9AA3B5]'}>Tạm tính</span>
                  <span className={`font-medium tabular-nums ${isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'}`}>
                    {planAmount.toLocaleString('vi-VN')} đ
                  </span>
                </div>
              </div>

              <div className={`border-t ${isLight ? 'border-[#E2D9C8]' : 'border-[#24304A]'}`} />

              {/* Total */}
              <div className="flex items-center justify-between gap-4">
                <span
                  className={`text-sm font-bold ${
                    isLight ? 'text-[#0E1726]' : 'text-[#F1ECE2]'
                  }`}
                >
                  Tổng thanh toán
                </span>
                <span
                  className={`text-2xl font-extrabold tabular-nums ${
                    isLight ? 'text-[#7A6232]' : 'text-[#D9C9A3]'
                  }`}
                >
                  {planAmount.toLocaleString('vi-VN')} đ
                </span>
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};
