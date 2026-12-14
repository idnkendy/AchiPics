import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { ExtendedToolType, MainToolType } from '../../types';

export const NavigationBar: React.FC = () => {
  const {
    t,
    activeRoute,
    setActiveRoute,
    activeMainTool,
    setActiveMainTool,
    activeExtendedTool,
    setActiveExtendedTool,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
  } = useApp();

  const [isVisible, setIsVisible] = useState(true);
  const lastScrollYRef = useRef(0);
  const [isExtendedDropdownOpen, setIsExtendedDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      if (currentScrollY > 100) {
        if (currentScrollY > lastScrollYRef.current && currentScrollY - lastScrollYRef.current > 8) {
          setIsVisible(false);
        } else if (lastScrollYRef.current - currentScrollY > 8) {
          setIsVisible(true);
        }
      } else {
        setIsVisible(true);
      }
      lastScrollYRef.current = currentScrollY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsExtendedDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const mainTools: { id: MainToolType; label: string; icon: string }[] = [
    { id: 'render', label: t('navRender'), icon: 'auto_awesome' },
    { id: 'floorplan', label: t('navFloorPlan'), icon: 'layers' },
    { id: 'renovation', label: t('navRenovation'), icon: 'autorenew' },
    { id: 'viewsync', label: t('navViewSync'), icon: 'visibility' },
    { id: 'editor', label: t('navEditor'), icon: 'edit' },
  ];

  const extendedMenuItems: { id: ExtendedToolType; label: string; icon: string }[] = [
    { id: 'rerender', label: 'ReRender Phối Cảnh', icon: 'refresh' },
    { id: 'text-to-image', label: 'Text to Image (Prompt)', icon: 'text_fields' },
    { id: 'image-to-image', label: 'Image to Image Render', icon: 'layers' },
    { id: 'sketch-to-render', label: 'Phác Thảo Tay Sang 3D', icon: 'draw' },
    { id: 'upscale', label: 'Upscale 4K Siêu Nét', icon: 'zoom_in' },
    { id: 'relighting', label: 'Thay Đổi Ánh Sáng', icon: 'wb_sunny' },
    { id: 'material-change', label: 'Đổi Vật Liệu Bề Mặt', icon: 'texture' },
    { id: 'edit-by-note', label: 'Chỉnh Sửa Theo Ghi Chú', icon: 'edit_note' },
    { id: 'real-estate-poster', label: 'Poster Bất Động Sản', icon: 'campaign' },
    { id: 'drawing-generator', label: 'Bản Vẽ Kỹ Thuật CAD', icon: 'architecture' },
    { id: 'image-analysis', label: 'Phân Tích Ảnh Kiến Trúc', icon: 'analytics' },
    { id: 'prompt-suggester', label: 'Gợi Ý Prompt (Miễn phí)', icon: 'auto_fix_high' },
  ];

  const handleExtendedSelect = (toolId: ExtendedToolType) => {
    setActiveExtendedTool(toolId);
    if (activeRoute !== '/image') {
      setActiveRoute('/image');
    }
    setIsExtendedDropdownOpen(false);
  };

  const handleToolSelect = (toolId: MainToolType) => {
    setActiveMainTool(toolId);
    setActiveExtendedTool(null);
    if (activeRoute !== '/image') {
      setActiveRoute('/image');
    }
    setIsExtendedDropdownOpen(false);
  };

  return (
    <>
      <div
        className={`fixed top-[64px] left-0 right-0 z-30 h-[52px] transition-transform duration-300 pointer-events-none ${
          isVisible ? 'translate-y-0' : '-translate-y-[120%]'
        }`}
      >
        <div className="max-w-[1920px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between">
          {/* Left: Circular Home Button */}
          <button
            onClick={() => setActiveRoute('/')}
            className="pointer-events-auto w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors cursor-pointer shadow-xs bg-[#FFFFFF]/92 dark:bg-[#181D29]/92 hover:bg-[#E6E9F0] dark:hover:bg-[#252C3D] border-[#D8DEE8] dark:border-[#293244] text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE]"
            title="Về Trang Chủ"
            aria-label="Home"
          >
            <span className="material-symbols-outlined text-[19px]">home</span>
          </button>

          {/* Center: Floating Pill Navigation Container */}
          <div className="pointer-events-auto hidden sm:flex items-center gap-0.5 p-1 rounded-full backdrop-blur-md border shadow-sm bg-[#FFFFFF]/95 dark:bg-[#181D29]/95 border-[#D8DEE8] dark:border-[#293244]">
            {mainTools.map((tool, idx) => {
              const isActive = activeMainTool === tool.id && !activeExtendedTool && activeRoute === '/image';
              return (
                <React.Fragment key={tool.id}>
                  {idx > 0 && (
                    <span className="w-px h-3.5 my-auto mx-0.5 bg-[#E5E9F0] dark:bg-[#293244]" />
                  )}
                  <button
                    onClick={() => handleToolSelect(tool.id)}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs rounded-full transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 border ${
                      isActive
                        ? 'bg-[#242D3E] text-[#F8F6F1] border-[#242D3E] dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/35 font-semibold shadow-2xs'
                        : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] hover:bg-[#ECEEF2] dark:hover:bg-[#1D2332] font-medium'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">{tool.icon}</span>
                    <span className="hidden md:inline">{tool.label}</span>
                  </button>
                </React.Fragment>
              );
            })}

            <span className="w-px h-3.5 my-auto mx-0.5 bg-[#E5E9F0] dark:bg-[#293244]" />

            {/* Extended Tools Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setIsExtendedDropdownOpen(!isExtendedDropdownOpen)}
                className={`flex items-center gap-1 px-3.5 py-1.5 text-xs rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                  activeExtendedTool
                    ? 'bg-[#242D3E] text-[#F8F6F1] border-[#242D3E] dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/35 font-semibold shadow-2xs'
                    : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] hover:bg-[#ECEEF2] dark:hover:bg-[#1D2332] font-medium'
                }`}
              >
                <span>{t('navExtended')}</span>
                <span
                  className={`material-symbols-outlined text-[16px] transition-transform ${
                    isExtendedDropdownOpen ? 'rotate-180' : ''
                  }`}
                >
                  expand_more
                </span>
              </button>

              {isExtendedDropdownOpen && (
                <div className="absolute left-1/2 -translate-x-1/2 mt-2 w-64 border rounded-2xl shadow-2xl p-2 z-50 bg-[#FFFFFF] dark:bg-[#181D29] border-[#D8DEE8] dark:border-[#293244] text-[#1A2230] dark:text-[#E6E8EE]">
                  <div className="px-3 py-1.5 border-b border-[#E5E9F0] dark:border-[#293244] mb-1">
                    <p className="text-[11px] font-bold text-[#7E6439] dark:text-[#DFCCA6]">
                      Công cụ mở rộng AI
                    </p>
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-0.5">
                    {extendedMenuItems.map((ext) => (
                      <button
                        key={ext.id}
                        onClick={() => handleExtendedSelect(ext.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs text-left rounded-xl transition-colors cursor-pointer ${
                          activeExtendedTool === ext.id
                            ? 'bg-[#ECEEF2] dark:bg-[#273044] font-semibold'
                            : 'hover:bg-[#ECEEF2] dark:hover:bg-[#252C3D]'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px] text-[#7E6439] dark:text-[#DFCCA6]">
                          {ext.icon}
                        </span>
                        <span>{ext.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Pill History */}
          <button
            onClick={() => setActiveRoute('/history')}
            className={`pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 text-xs rounded-full backdrop-blur-md border transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0 ${
              activeRoute === '/history'
                ? 'bg-[#242D3E] text-[#F8F6F1] border-[#242D3E] dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/35 font-semibold'
                : 'bg-[#FFFFFF]/92 dark:bg-[#181D29]/92 hover:bg-[#E6E9F0] dark:hover:bg-[#252C3D] border-[#D8DEE8] dark:border-[#293244] text-[#556074] dark:text-[#94A0B4] hover:text-[#1A2230] dark:hover:text-[#E6E8EE] font-medium'
            }`}
            title="Lịch Sử Tạo Ảnh"
          >
            <span className="material-symbols-outlined text-[16px]">history</span>
            <span className="hidden sm:inline">{t('navHistory')}</span>
          </button>
        </div>
      </div>

      {/* Mobile Tools Drawer */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col justify-end">
          <div className="bg-[#FFFFFF] dark:bg-[#181D29] border-t border-[#D8DEE8] dark:border-[#293244] rounded-t-3xl p-6 max-h-[85vh] overflow-y-auto space-y-6 text-[#1A2230] dark:text-[#E6E8EE]">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E9F0] dark:border-[#293244]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#242D3E] dark:bg-[#C2AC84] flex items-center justify-center text-[#DFCCA6] dark:text-[#141821] font-bold text-xs">
                  A
                </div>
                <h3 className="text-base font-bold">Công Cụ AchiPics</h3>
              </div>
              <button
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-1.5 rounded-full text-[#556074] dark:text-[#94A0B4] hover:bg-[#ECEEF2] dark:hover:bg-[#252C3D]"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="space-y-1">
              <p className="text-[11px] font-bold text-[#7E6439] dark:text-[#DFCCA6] px-2 mb-2">
                Công cụ chính
              </p>
              {mainTools.map((tool) => {
                const isActive = activeMainTool === tool.id && !activeExtendedTool && activeRoute === '/image';
                return (
                  <button
                    key={tool.id}
                    onClick={() => {
                      handleToolSelect(tool.id);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between p-3 rounded-xl text-sm font-medium transition-colors border ${
                      isActive
                        ? 'bg-[#242D3E] text-[#F8F6F1] border-[#242D3E] dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/35 font-semibold'
                        : 'border-transparent text-[#556074] dark:text-[#94A0B4] hover:bg-[#ECEEF2] dark:hover:bg-[#1D2332]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-[18px]">{tool.icon}</span>
                      <span>{tool.label}</span>
                    </div>
                    {isActive && (
                      <span className="material-symbols-outlined text-[18px]">check_circle</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <p className="text-[11px] font-bold text-[#7E6439] dark:text-[#DFCCA6] px-2 mb-2">
                Công cụ mở rộng AI
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {extendedMenuItems.map((ext) => (
                  <button
                    key={ext.id}
                    onClick={() => {
                      handleExtendedSelect(ext.id);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-2 p-2.5 rounded-xl text-xs text-left border transition-colors ${
                      activeExtendedTool === ext.id
                        ? 'bg-[#242D3E] text-[#F8F6F1] border-[#242D3E] dark:bg-[#273044] dark:text-[#DFCCA6] dark:border-[#C2AC84]/35 font-semibold'
                        : 'border-[#E5E9F0] dark:border-[#293244] text-[#556074] dark:text-[#94A0B4] hover:bg-[#ECEEF2] dark:hover:bg-[#1D2332]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px] shrink-0">{ext.icon}</span>
                    <span className="leading-tight">{ext.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-[#E5E9F0] dark:border-[#293244] space-y-2">
              <button
                onClick={() => {
                  setActiveRoute('/history');
                  setIsMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-3 p-3 rounded-xl bg-[#F4F5F7] dark:bg-[#1D2332] text-sm font-medium"
              >
                <span className="material-symbols-outlined text-[18px] text-[#7E6439] dark:text-[#DFCCA6]">
                  history
                </span>
                <span>{t('navHistory')}</span>
              </button>
              <button
                onClick={() => {
                  setActiveRoute('/pricing');
                  setIsMobileMenuOpen(false);
                }}
                className="w-full flex items-center gap-3 p-3 rounded-xl bg-[#F4F5F7] dark:bg-[#1D2332] text-sm font-medium"
              >
                <span className="material-symbols-outlined text-[18px] text-[#7E6439] dark:text-[#DFCCA6]">
                  payments
                </span>
                <span>{t('navPricing')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
