import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { LANGUAGES } from '../../i18n/translations';
import { signOutSupabase } from '../../lib/supabase';

const LanguageFlagIcon: React.FC<{ code: string }> = ({ code }) => {
  if (code === 'vi') {
    return (
      <svg
        viewBox="0 0 24 16"
        className="w-4 h-3 rounded-[2px] shrink-0 shadow-2xs"
        aria-hidden="true"
      >
        <rect width="24" height="16" fill="#C83E37" />
        <polygon
          points="12,3.4 13.15,6.95 16.88,6.95 13.86,9.14 15.02,12.7 12,10.5 8.98,12.7 10.14,9.14 7.12,6.95 10.85,6.95"
          fill="#F2D06B"
        />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 16"
      className="w-4 h-3 rounded-[2px] shrink-0 shadow-2xs"
      aria-hidden="true"
    >
      <rect width="24" height="16" fill="#2C4A8A" />
      <path d="M0 0L24 16M24 0L0 16" stroke="#F4F5F7" strokeWidth="2.6" />
      <path d="M0 0L24 16M24 0L0 16" stroke="#C83E37" strokeWidth="1.2" />
      <path d="M12 0V16M0 8H24" stroke="#F4F5F7" strokeWidth="4" />
      <path d="M12 0V16M0 8H24" stroke="#C83E37" strokeWidth="2.2" />
    </svg>
  );
};

export const AppHeader: React.FC = () => {
  const {
    t,
    language,
    setLanguage,
    setActiveRoute,
    user,
    setUser,
    theme,
    toggleTheme,
    setIsMobileMenuOpen,
    notifications,
    markNotificationsRead,
  } = useApp();

  const [isAvatarOpen, setIsAvatarOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isLangOpen, setIsLangOpen] = useState(false);

  const avatarRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (avatarRef.current && !avatarRef.current.contains(target)) setIsAvatarOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setIsNotifOpen(false);
      if (langRef.current && !langRef.current.contains(target)) setIsLangOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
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
    setActiveRoute('/');
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeLang = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];

  return (
    <header className="fixed top-0 left-0 right-0 z-40 h-[64px] backdrop-blur-xl border-b px-4 sm:px-6 flex items-center justify-between transition-colors bg-[#FFFFFF]/95 dark:bg-[#12161F]/95 border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
      {/* Left: Mobile Toggle + Square Brand Logo + App Name */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="p-1.5 rounded-lg md:hidden cursor-pointer transition-colors text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] hover:bg-[#ECEEF2] dark:hover:bg-[#1D2332]"
          aria-label="Open Navigation"
        >
          <span className="material-symbols-outlined text-[22px] block">menu</span>
        </button>

        <button
          onClick={() => setActiveRoute('/')}
          className="flex items-center gap-2.5 cursor-pointer group select-none whitespace-nowrap shrink-0"
        >
          <div className="w-8 h-8 rounded-lg bg-[#242D3E] dark:bg-[#C2AC84] flex items-center justify-center text-[#DFCCA6] dark:text-[#141821] font-extrabold text-[15px] tracking-tight group-hover:scale-105 transition-transform shadow-xs">
            A
          </div>
          <span className="text-[17px] font-bold tracking-tight text-[#1A2230] dark:text-[#E6E8EE] group-hover:text-[#7E6439] dark:group-hover:text-[#DFCCA6] transition-colors">
            AchiPics
          </span>
        </button>
      </div>

      {/* Right Controls: Credit Pill, Notifications, Theme Toggle, Language Dropdown, Circular Avatar */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {/* Credit Pill */}
        {user.isLoggedIn && (
          <div className="flex items-center gap-2 pl-2.5 pr-1 py-1 rounded-full border transition-colors bg-[#F4F5F7] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
            <span className="material-symbols-outlined text-[16px] text-[#9A7B46] dark:text-[#DFCCA6]">
              monetization_on
            </span>
            <span className="text-xs font-bold tabular-nums">
              {user.credits.toLocaleString()}
            </span>
            <button
              onClick={() => setActiveRoute('/payment')}
              className="px-2.5 py-1 text-[11px] font-semibold bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] dark:text-[#141821] rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {t('btnTopUp')}
            </button>
          </div>
        )}

        {/* Notifications Dropdown */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => {
              const next = !isNotifOpen;
              setIsNotifOpen(next);
              if (next && unreadCount > 0) markNotificationsRead();
            }}
            className="relative w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer bg-[#F4F5F7] dark:bg-[#181D29] hover:bg-[#E6E9F0] dark:hover:bg-[#252C3D] border-[#D8DEE8] dark:border-[#293244] text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]"
            aria-label="Thông báo"
            title="Thông báo"
          >
            <span className="material-symbols-outlined text-[19px]">notifications</span>
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-[#FFFFFF] dark:ring-[#12161F]" />
            )}
          </button>

          {isNotifOpen && (
            <div className="absolute right-0 mt-2 w-80 border rounded-2xl shadow-2xl overflow-hidden z-50 bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
              <div className="px-4 py-3 border-b border-[#E5E9F0] dark:border-[#293244] flex items-center justify-between">
                <span className="text-xs font-bold">{t('tabNotifications')}</span>
                <span className="text-[11px] text-[#556074] dark:text-[#94A0B4]">
                  {notifications.length} mục
                </span>
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-[#E5E9F0] dark:divide-[#293244]">
                {notifications.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 hover:bg-[#F8F9FB] dark:hover:bg-[#1D2332] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold">{item.title}</p>
                      <span className="text-[10px] text-[#7C8699] dark:text-[#6E7A91] whitespace-nowrap shrink-0">
                        {item.time}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#556074] dark:text-[#94A0B4] mt-1 leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Light / Dark Mode Toggle */}
        <button
          onClick={toggleTheme}
          title={theme === 'light' ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
          aria-label={theme === 'light' ? 'Chuyển sang Dark mode' : 'Chuyển sang Light mode'}
          className="w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer bg-[#F4F5F7] dark:bg-[#181D29] hover:bg-[#E6E9F0] dark:hover:bg-[#252C3D] border-[#D8DEE8] dark:border-[#293244] text-[#556074] dark:text-[#DFCCA6] hover:text-[#1A2230]"
        >
          <span className="material-symbols-outlined text-[19px]">
            {theme === 'light' ? 'dark_mode' : 'light_mode'}
          </span>
        </button>

        {/* Language Selector Dropdown (Clean globe icon + single code, no emoji double-text) */}
        <div className="relative" ref={langRef}>
          <button
            onClick={() => setIsLangOpen(!isLangOpen)}
            className="h-9 px-3 rounded-full border flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer bg-[#F4F5F7] dark:bg-[#181D29] hover:bg-[#E6E9F0] dark:hover:bg-[#252C3D] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]"
            aria-label="Chọn ngôn ngữ"
          >
            <span className="material-symbols-outlined text-[16px] text-[#556074] dark:text-[#94A0B4]">
              language
            </span>
            <span>{activeLang.short}</span>
            <span
              className={`material-symbols-outlined text-[15px] text-[#556074] dark:text-[#94A0B4] transition-transform ${
                isLangOpen ? 'rotate-180' : ''
              }`}
            >
              expand_more
            </span>
          </button>

          {isLangOpen && (
            <div className="absolute right-0 mt-2 w-44 border rounded-2xl shadow-2xl p-1.5 z-50 bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
              {LANGUAGES.map((lang) => {
                const isSelected = language === lang.code;
                return (
                  <button
                    key={lang.code}
                    onClick={() => {
                      setLanguage(lang.code);
                      setIsLangOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#ECEEF2] dark:bg-[#273044] text-[#7E6439] dark:text-[#DFCCA6] font-bold'
                        : 'hover:bg-[#F4F5F7] dark:hover:bg-[#1D2332]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <LanguageFlagIcon code={lang.code} />
                      <span>{lang.name}</span>
                    </span>
                    {isSelected && (
                      <span className="material-symbols-outlined text-[15px]">check</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Circular Avatar or Login CTA */}
        {user.isLoggedIn ? (
          <div className="relative" ref={avatarRef}>
            <button
              onClick={() => setIsAvatarOpen(!isAvatarOpen)}
              className="w-9 h-9 rounded-full bg-[#242D3E] dark:bg-[#273044] text-[#DFCCA6] font-bold text-xs flex items-center justify-center shadow-xs hover:opacity-90 transition-opacity cursor-pointer ring-1 ring-[#D8DEE8] dark:ring-[#C2AC84]/40"
              aria-label="Tài khoản cá nhân"
              aria-expanded={isAvatarOpen}
            >
              {user.name.charAt(0).toUpperCase() || 'U'}
            </button>

            {isAvatarOpen && (
              <div className="absolute right-0 mt-2 w-64 border rounded-2xl shadow-2xl py-3 z-50 bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
                <div className="px-4 py-2 border-b border-[#E5E9F0] dark:border-[#293244]">
                  <p className="text-sm font-bold">{user.name}</p>
                  <p className="text-xs truncate text-[#556074] dark:text-[#94A0B4]">
                    {user.email || 'Chưa liên kết email'}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-[#556074] dark:text-[#94A0B4]">{t('creditsText')}:</span>
                    <span className="font-bold text-[#7E6439] dark:text-[#DFCCA6] tabular-nums">
                      {user.credits.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs mt-1">
                    <span className="text-[#556074] dark:text-[#94A0B4]">Gói hiện tại:</span>
                    <span className="font-bold text-[#7E6439] dark:text-[#DFCCA6]">{user.plan}</span>
                  </div>
                </div>

                <div className="py-1">
                  <button
                    onClick={() => {
                      setActiveRoute('/profile');
                      setIsAvatarOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs transition-colors cursor-pointer text-[#556074] dark:text-[#94A0B4] hover:bg-[#F4F5F7] dark:hover:bg-[#1D2332] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]"
                  >
                    <span className="material-symbols-outlined text-[17px] text-[#7E6439] dark:text-[#DFCCA6]">
                      person
                    </span>
                    <span>{t('tabProfile')}</span>
                  </button>
                  <button
                    onClick={() => {
                      setActiveRoute('/history');
                      setIsAvatarOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs transition-colors cursor-pointer text-[#556074] dark:text-[#94A0B4] hover:bg-[#F4F5F7] dark:hover:bg-[#1D2332] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]"
                  >
                    <span className="material-symbols-outlined text-[17px] text-[#7E6439] dark:text-[#DFCCA6]">
                      photo_library
                    </span>
                    <span>{t('navHistory')}</span>
                  </button>
                </div>

                <div className="pt-1 border-t border-[#E5E9F0] dark:border-[#293244]">
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-rose-500 hover:bg-rose-500/10 cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-[17px]">logout</span>
                    <span>{t('logout')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <button
            onClick={() => setActiveRoute('/auth')}
            className="px-4 py-1.5 rounded-full bg-[#242D3E] hover:bg-[#1B2230] text-[#F8F6F1] dark:bg-[#C2AC84] dark:hover:bg-[#CEBA95] dark:text-[#141821] text-xs font-semibold transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0"
          >
            {t('btnLogin')}
          </button>
        )}
      </div>
    </header>
  );
};
