/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AppProvider, PROTECTED_ROUTES, useApp } from './context/AppContext';
import { Homepage } from './components/home/Homepage';
import { AppHeader } from './components/layout/AppHeader';
import { NavigationBar } from './components/layout/NavigationBar';
import { ImageGenerator } from './components/tools/ImageGenerator';
import { FloorPlan } from './components/tools/FloorPlan';
import { Renovation } from './components/tools/Renovation';
import { ViewSync } from './components/tools/ViewSync';
import { ImageEditor } from './components/tools/ImageEditor';
import { ExtendedToolsDashboard } from './components/tools/ExtendedToolsDashboard';
import { PublicPricing } from './components/pages/PublicPricing';
import { PaymentPage } from './components/pages/PaymentPage';
import { AuthPage } from './components/pages/AuthPage';
import { HistoryPanel } from './components/pages/HistoryPanel';
import { UserProfile } from './components/pages/UserProfile';
import { ContactPage } from './components/pages/ContactPage';
import { TermsPage } from './components/pages/TermsPage';
import { PrivacyPolicyPage } from './components/pages/PrivacyPolicyPage';

const AppContent: React.FC = () => {
  const { activeRoute, activeMainTool, activeExtendedTool, user, isAuthLoading } = useApp();

  // 1. Public standalone pages
  if (activeRoute === '/') {
    return <Homepage />;
  }

  if (activeRoute === '/auth') {
    return <AuthPage />;
  }

  if (activeRoute === '/pricing') {
    return <PublicPricing />;
  }

  if (activeRoute === '/payment') {
    return <PaymentPage />;
  }

  if (activeRoute === '/contacts') {
    return <ContactPage />;
  }

  if (activeRoute === '/terms-of-service' || activeRoute === '/term-of-service') {
    return <TermsPage />;
  }

  if (activeRoute === '/privacy-policy') {
    return <PrivacyPolicyPage />;
  }

  // 2. Hard Auth Gate for all workspace & account pages (/image, /history, /profile, etc.)
  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F4F6] dark:bg-[#12161F] text-[#1A2230] dark:text-[#E6E8EE]">
        <div className="flex flex-col items-center gap-3">
          <span className="w-8 h-8 rounded-full border-2 border-[#C2AC84] border-t-transparent animate-spin" />
          <p className="text-xs font-medium text-[#556074] dark:text-[#94A0B4]">
            Đang kiểm tra phiên đăng nhập...
          </p>
        </div>
      </div>
    );
  }

  if (!user.isLoggedIn || (PROTECTED_ROUTES.has(activeRoute) && !user.isLoggedIn)) {
    return <AuthPage />;
  }

  // 3. Authenticated workspace pages with AppHeader (64px) + Floating NavigationBar (52px)
  return (
    <div className="min-h-screen flex flex-col transition-colors bg-[#F3F4F6] dark:bg-[#12161F] text-[#1A2230] dark:text-[#E6E8EE]">
      <AppHeader />
      <NavigationBar />

      {/* Main workspace container with 116px top offset for header + floating subnav */}
      <main className="pt-[116px] flex-1 flex flex-col">
        {activeRoute === '/history' ? (
          <HistoryPanel />
        ) : activeRoute === '/profile' ? (
          <UserProfile />
        ) : activeExtendedTool ? (
          <ExtendedToolsDashboard />
        ) : (
          <>
            {activeMainTool === 'render' && <ImageGenerator />}
            {activeMainTool === 'floorplan' && <FloorPlan />}
            {activeMainTool === 'renovation' && <Renovation />}
            {activeMainTool === 'viewsync' && <ViewSync />}
            {activeMainTool === 'editor' && <ImageEditor />}
          </>
        )}
      </main>
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
