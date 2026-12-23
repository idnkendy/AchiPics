import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  Coins,
  User,
  LogOut,
  Image as ImageIcon,
  Menu,
  X,
  CreditCard,
  ChevronDown,
  Sun,
  Moon,
} from 'lucide-react';

import { signOutSupabase } from '../../lib/supabase';

export const HomepageHeader: React.FC = () => {
  const {
    t,
    setActiveRoute,
    user,
    setUser,
    theme,
    toggleTheme,
  } = useApp();

  const isLight = theme === 'light';

  const [isScrolled, setIsScrolled] = useState(false);
  const [isAvatarOpen, setIsAvatarOpen] = useState(false);
  const [isMobileMenu, setIsMobileMenu] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleLogout = async () => {
    await signOutSupabase();
    setUser({
      id: '',
      name: 'Khách',
      email: '',
      phone: '',
      credits: 0,
      plan: 'Free',
      expiryDate: '',
      isLoggedIn: false,
    });
    setIsAvatarOpen(false);
  };

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 h-[64px] transition-all duration-300 flex items-center px-6 ${
        isScrolled
          ? isLight
            ? 'bg-[#FFFFFF]/95 backdrop-blur-xl border-b border-[#D8DEE8] shadow-xs text-[#1A2230]'
            : 'bg-[#12161F]/95 backdrop-blur-xl border-b border-[#293244] shadow-xl text-[#E6E8EE]'
          : isLight
            ? 'bg-transparent text-[#1A2230]'
            : 'bg-transparent text-[#E6E8EE]'
      }`}
    >
      <div className="max-w-[1200px] w-full mx-auto flex items-center justify-between">
        {/* Left: Brand Logo (AchiPics) */}
        <div
          onClick={() => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            setActiveRoute('/');
          }}
          className="flex items-center gap-2.5 cursor-pointer group select-none"
        >
          <div className="w-8 h-8 rounded-lg bg-[#242D3E] dark:bg-[#C2AC84] flex items-center justify-center text-[#DFCCA6] dark:text-[#141821] font-extrabold text-[15px] tracking-tight group-hover:scale-105 transition-transform shadow-xs">
            A
          </div>
          <span
            className={`text-[18px] font-bold tracking-tight transition-colors ${
              isLight
                ? 'text-[#1A2230] group-hover:text-[#7E6439]'
                : 'text-[#E6E8EE] group-hover:text-[#DFCCA6]'
            }`}
          >
            AchiPics
          </span>
        </div>

        {/* Center: Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-8">
          <button
            onClick={() => setActiveRoute('/image')}
            className={`text-[14px] font-semibold tracking-[0.2px] transition-colors cursor-pointer flex items-center gap-1.5 ${
              isLight
                ? 'text-[#7E6439] hover:text-[#1A2230]'
                : 'text-[#DFCCA6] hover:text-[#E6E8EE]'
            }`}
          >
            <span>Tạo ảnh</span>
          </button>
          <button
            onClick={() => setActiveRoute('/pricing')}
            className={`text-[13px] font-medium tracking-[0.2px] transition-colors cursor-pointer ${
              isLight
                ? 'text-[#556074] hover:text-[#7E6439]'
                : 'text-[#94A0B4] hover:text-[#E6E8EE]'
            }`}
          >
            {t('navPricing')}
          </button>
          <a
            href="/contacts"
            onClick={(e) => {
              e.preventDefault();
              setActiveRoute('/contacts');
            }}
            className={`text-[13px] font-medium tracking-[0.2px] transition-colors ${
              isLight
                ? 'text-[#556074] hover:text-[#7E6439]'
                : 'text-[#94A0B4] hover:text-[#E6E8EE]'
            }`}
          >
            Liên hệ
          </a>
        </nav>

        {/* Right: Actions */}
        <div className="hidden md:flex items-center gap-3">
          {user.isLoggedIn ? (
            <div className="flex items-center gap-3">
              {/* Credits badge */}
              <div
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full border transition-colors ${
                  isLight
                    ? 'bg-[#F4F5F7] border-[#D8DEE8] text-[#1A2230]'
                    : 'bg-[#181D29] border-[#293244] text-[#E6E8EE]'
                }`}
              >
                <Coins className="w-4 h-4 text-[#9A7B46] dark:text-[#DFCCA6]" />
                <span className="text-xs font-bold tabular-nums">
                  {user.credits.toLocaleString()}
                </span>
                <button
                  onClick={() => setActiveRoute('/pricing')}
                  className="px-2.5 py-0.5 text-[11px] font-semibold bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] dark:text-[#141821] rounded-full transition-colors cursor-pointer"
                >
                  {t('btnTopUp')}
                </button>
              </div>

              {/* Light / Dark Mode Toggle */}
              <button
                onClick={toggleTheme}
                title={isLight ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
                aria-label={isLight ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
                className={`p-2 rounded-full border transition-colors cursor-pointer flex items-center justify-center ${
                  isLight
                    ? 'bg-[#F4F5F7] hover:bg-[#E6E9F0] border-[#D8DEE8] text-[#556074]'
                    : 'bg-[#181D29] hover:bg-[#252C3D] border-[#293244] text-[#DFCCA6]'
                }`}
              >
                {isLight ? (
                  <Moon className="w-4 h-4 transition-transform hover:-rotate-12" />
                ) : (
                  <Sun className="w-4 h-4 transition-transform hover:rotate-45" />
                )}
              </button>

              {/* Avatar Dropdown */}
              <div className="relative">
                <button
                  onClick={() => setIsAvatarOpen(!isAvatarOpen)}
                  className={`flex items-center gap-1.5 p-1 pl-1.5 pr-2 rounded-xl border transition-colors cursor-pointer shadow-2xs ${
                    isLight
                      ? 'bg-[#F4F5F7] hover:bg-[#E6E9F0] border-[#D8DEE8] text-[#1A2230]'
                      : 'bg-[#181D29] hover:bg-[#252C3D] border-[#293244] text-[#E6E8EE]'
                  }`}
                  aria-label="Tài khoản cá nhân"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#242D3E] dark:bg-[#273044] flex items-center justify-center text-[#DFCCA6] font-bold text-xs">
                    {user.name.charAt(0).toUpperCase() || 'U'}
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      isLight ? 'text-[#556074]' : 'text-[#94A0B4]'
                    } ${isAvatarOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {isAvatarOpen && (
                  <div
                    className={`absolute right-0 mt-2 w-64 border rounded-2xl shadow-2xl py-3 z-50 ${
                      isLight
                        ? 'bg-[#FFFFFF] border-[#D8DEE8] text-[#1A2230]'
                        : 'bg-[#181D29] border-[#293244] text-[#E6E8EE]'
                    }`}
                  >
                    <div
                      className={`px-4 py-2 border-b ${
                        isLight ? 'border-[#E5E9F0]' : 'border-[#293244]'
                      }`}
                    >
                      <p className="text-sm font-bold">{user.name}</p>
                      <p
                        className={`text-xs truncate ${
                          isLight ? 'text-[#556074]' : 'text-[#94A0B4]'
                        }`}
                      >
                        {user.email}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        <span className={isLight ? 'text-[#556074]' : 'text-[#94A0B4]'}>
                          {t('creditsText')}:
                        </span>
                        <span
                          className={`font-bold tabular-nums ${
                            isLight ? 'text-[#7E6439]' : 'text-[#DFCCA6]'
                          }`}
                        >
                          {user.credits.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs mt-1">
                        <span className={isLight ? 'text-[#556074]' : 'text-[#94A0B4]'}>Gói:</span>
                        <span
                          className={`font-bold ${
                            isLight ? 'text-[#7E6439]' : 'text-[#DFCCA6]'
                          }`}
                        >
                          {user.plan}
                        </span>
                      </div>
                    </div>

                    <div className="py-1">
                      <button
                        onClick={() => {
                          setActiveRoute('/profile');
                          setIsAvatarOpen(false);
                        }}
                        className={`w-full flex items-center gap-2 px-4 py-2 text-xs transition-colors cursor-pointer ${
                          isLight
                            ? 'text-[#556074] hover:bg-[#F4F5F7] hover:text-[#1A2230]'
                            : 'text-[#94A0B4] hover:bg-[#1D2332] hover:text-[#E6E8EE]'
                        }`}
                      >
                        <User className={`w-4 h-4 ${isLight ? 'text-[#7E6439]' : 'text-[#DFCCA6]'}`} />
                        <span>{t('tabProfile')}</span>
                      </button>
                      <button
                        onClick={() => {
                          setActiveRoute('/history');
                          setIsAvatarOpen(false);
                        }}
                        className={`w-full flex items-center gap-2 px-4 py-2 text-xs transition-colors cursor-pointer ${
                          isLight
                            ? 'text-[#556074] hover:bg-[#F4F5F7] hover:text-[#1A2230]'
                            : 'text-[#94A0B4] hover:bg-[#1D2332] hover:text-[#E6E8EE]'
                        }`}
                      >
                        <ImageIcon
                          className={`w-4 h-4 ${isLight ? 'text-[#7E6439]' : 'text-[#DFCCA6]'}`}
                        />
                        <span>{t('navHistory')}</span>
                      </button>
                      <button
                        onClick={() => {
                          setActiveRoute('/pricing');
                          setIsAvatarOpen(false);
                        }}
                        className={`w-full flex items-center gap-2 px-4 py-2 text-xs transition-colors cursor-pointer ${
                          isLight
                            ? 'text-[#556074] hover:bg-[#F4F5F7] hover:text-[#1A2230]'
                            : 'text-[#94A0B4] hover:bg-[#1D2332] hover:text-[#E6E8EE]'
                        }`}
                      >
                        <CreditCard
                          className={`w-4 h-4 ${isLight ? 'text-[#7E6439]' : 'text-[#DFCCA6]'}`}
                        />
                        <span>{t('navPricing')}</span>
                      </button>
                    </div>

                    <div
                      className={`pt-1 border-t ${
                        isLight ? 'border-[#E5E9F0]' : 'border-[#293244]'
                      }`}
                    >
                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-4 py-2 text-xs text-rose-500 hover:bg-rose-500/10 cursor-pointer transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>{t('logout')}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={toggleTheme}
                title={isLight ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
                aria-label={isLight ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
                className={`p-2 rounded-full border transition-colors cursor-pointer flex items-center justify-center ${
                  isLight
                    ? 'bg-[#F4F5F7] hover:bg-[#E6E9F0] border-[#D8DEE8] text-[#556074]'
                    : 'bg-[#181D29] hover:bg-[#252C3D] border-[#293244] text-[#DFCCA6]'
                }`}
              >
                {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              </button>

              <button
                onClick={() => setActiveRoute('/auth')}
                className={`text-[13px] font-medium px-3.5 py-2 rounded-full transition-colors cursor-pointer ${
                  isLight
                    ? 'text-[#556074] hover:text-[#1A2230] hover:bg-[#ECEEF2]'
                    : 'text-[#94A0B4] hover:text-[#E6E8EE] hover:bg-[#1D2332]'
                }`}
              >
                Đăng nhập
              </button>
              <button
                onClick={() => setActiveRoute('/image')}
                className="px-5 py-2 text-[13px] font-semibold rounded-full shadow-xs transition-colors cursor-pointer bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] dark:text-[#141821]"
              >
                Bắt đầu
              </button>
            </div>
          )}
        </div>

        {/* Mobile Controls */}
        <div className="flex md:hidden items-center gap-2">
          <button
            onClick={toggleTheme}
            title={isLight ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
            aria-label={isLight ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
            className={`p-2 rounded-lg border transition-colors cursor-pointer flex items-center justify-center ${
              isLight
                ? 'bg-[#F4F5F7] hover:bg-[#E6E9F0] border-[#D8DEE8] text-[#556074]'
                : 'bg-[#181D29] hover:bg-[#252C3D] border-[#293244] text-[#DFCCA6]'
            }`}
          >
            {isLight ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
          </button>

          <button
            onClick={() => setIsMobileMenu(!isMobileMenu)}
            className={`p-2 border rounded-lg cursor-pointer transition-colors ${
              isLight
                ? 'text-[#1A2230] hover:bg-[#ECEEF2] bg-[#FFFFFF] border-[#D8DEE8]'
                : 'text-[#E6E8EE] hover:text-white bg-[#181D29] border-[#293244]'
            }`}
            aria-label="Toggle navigation"
          >
            {isMobileMenu ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {isMobileMenu && (
        <div
          className={`md:hidden fixed inset-0 top-[64px] z-50 p-6 flex flex-col justify-between overflow-y-auto ${
            isLight ? 'bg-[#F3F4F6] text-[#1A2230]' : 'bg-[#12161F] text-[#E6E8EE]'
          }`}
        >
          <div className="flex flex-col gap-3">
            <button
              onClick={() => {
                setActiveRoute('/image');
                setIsMobileMenu(false);
              }}
              className="text-left text-base font-semibold p-3.5 rounded-xl bg-[#242D3E] text-[#F8F6F1] dark:bg-[#C2AC84] dark:text-[#141821] flex items-center gap-3 transition-colors shadow-xs cursor-pointer"
            >
              <span className="material-symbols-outlined">auto_awesome</span>
              <span>Tạo ảnh</span>
            </button>

            <button
              onClick={() => {
                setActiveRoute('/pricing');
                setIsMobileMenu(false);
              }}
              className={`text-left text-base font-semibold p-3.5 rounded-xl border flex items-center gap-3 transition-colors cursor-pointer ${
                isLight
                  ? 'text-[#1A2230] bg-[#FFFFFF] hover:bg-[#ECEEF2] border-[#D8DEE8]'
                  : 'text-[#E6E8EE] bg-[#181D29] hover:bg-[#252C3D] border-[#293244]'
              }`}
            >
              <span className={`material-symbols-outlined ${isLight ? 'text-[#7E6439]' : 'text-[#DFCCA6]'}`}>
                payments
              </span>
              <span>{t('navPricing')}</span>
            </button>

            <a
              href="/contacts"
              onClick={(e) => {
                e.preventDefault();
                setIsMobileMenu(false);
                setActiveRoute('/contacts');
              }}
              className={`text-base font-semibold p-3.5 rounded-xl border flex items-center gap-3 transition-colors cursor-pointer ${
                isLight
                  ? 'text-[#1A2230] bg-[#FFFFFF] hover:bg-[#ECEEF2] border-[#D8DEE8]'
                  : 'text-[#E6E8EE] bg-[#181D29] hover:bg-[#252C3D] border-[#293244]'
              }`}
            >
              <span className={`material-symbols-outlined ${isLight ? 'text-[#7E6439]' : 'text-[#DFCCA6]'}`}>
                mail
              </span>
              <span>Liên hệ</span>
            </a>
          </div>

          <div
            className={`pt-6 border-t flex flex-col gap-3 ${
              isLight ? 'border-[#D8DEE8]' : 'border-[#293244]'
            }`}
          >
            {user.isLoggedIn ? (
              <div className="flex flex-col gap-2">
                <div
                  className={`flex items-center justify-between p-3.5 rounded-xl border ${
                    isLight
                      ? 'bg-[#FFFFFF] border-[#D8DEE8]'
                      : 'bg-[#181D29] border-[#293244]'
                  }`}
                >
                  <div>
                    <p className={`text-sm font-bold ${isLight ? 'text-[#1A2230]' : 'text-[#E6E8EE]'}`}>
                      {user.name}
                    </p>
                    <p className={`text-xs font-semibold ${isLight ? 'text-[#7E6439]' : 'text-[#DFCCA6]'}`}>
                      {user.credits.toLocaleString()} Credits
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setActiveRoute('/pricing');
                      setIsMobileMenu(false);
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-[#242D3E] text-[#F8F6F1] dark:bg-[#C2AC84] dark:text-[#141821] rounded-full"
                  >
                    {t('btnTopUp')}
                  </button>
                </div>
                <button
                  onClick={handleLogout}
                  className="w-full py-3 text-sm font-semibold text-rose-500 border border-rose-500/30 rounded-xl"
                >
                  {t('logout')}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <button
                  onClick={() => {
                    setActiveRoute('/auth');
                    setIsMobileMenu(false);
                  }}
                  className={`w-full py-3.5 text-center text-sm font-semibold border rounded-xl ${
                    isLight
                      ? 'text-[#1A2230] bg-[#FFFFFF] border-[#D8DEE8]'
                      : 'text-[#E6E8EE] bg-[#181D29] border-[#293244]'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  onClick={() => {
                    setActiveRoute('/image');
                    setIsMobileMenu(false);
                  }}
                  className="w-full py-3.5 text-center text-sm font-semibold rounded-xl bg-[#242D3E] text-[#F8F6F1] dark:bg-[#C2AC84] dark:text-[#141821]"
                >
                  Bắt đầu miễn phí
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
