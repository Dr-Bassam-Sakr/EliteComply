import React, { useState } from 'react';
import {
  LayoutDashboard,
  Building2,
  Stethoscope,
  ClipboardList,
  FileCheck2,
  Scale,
  CheckSquare,
  TrendingUp,
  FileBarChart2,
  Settings,
  Globe,
  Upload,
  FileSpreadsheet,
  Menu,
  X,
  Cloud,
  LogIn,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import { NavSectionId } from '../../types/models';
import { HeaderCalendarPopover } from './HeaderCalendarPopover';
import { RETENTION_WINDOW_DAYS } from '../../utils/multiDayTrendEngine';

interface NavGroup {
  labelEn: string;
  labelAr: string;
  items: Array<{
    id: NavSectionId;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelEn: 'Daily Audit',
    labelAr: 'المراجعة اليومية',
    items: [
      { id: 'executive_dashboard', icon: LayoutDashboard },
      { id: 'data_import_validation', icon: FileSpreadsheet },
      { id: 'clinical_audit', icon: FileCheck2 },
      { id: 'patient_tracker', icon: ClipboardList },
    ],
  },
  {
    labelEn: 'Performance',
    labelAr: 'الأداء والتحليل',
    items: [
      { id: 'department_intelligence', icon: Building2 },
      { id: 'physician_intelligence', icon: Stethoscope },
      { id: 'performance_tracking', icon: TrendingUp },
    ],
  },
  {
    labelEn: 'Quality & Reports',
    labelAr: 'الجودة والتقارير',
    items: [
      { id: 'benefits_deficiencies', icon: Scale },
      { id: 'corrective_actions', icon: CheckSquare },
      { id: 'reports_review', icon: FileBarChart2 },
      { id: 'settings', icon: Settings },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    state,
    availableReportingDates,
    allDailySummaries,
    authReady,
    cloudUser,
    cloudSyncStatus,
    cloudSavedCount,
    signInWithGoogle,
    signOutCloud,
    syncLocalUploadsToCloud,
    lang,
    t,
    activeNav,
    setActiveNav,
    toggleLanguage,
    toastMessage,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const hospitalName = pickLang(lang, state.hospital.nameEn, state.hospital.nameAr);
  const currentSectionLabel = t.nav[activeNav];
  const hasUnsyncedLocalDays =
    Boolean(cloudUser) && allDailySummaries.some((s) => s.source === 'local');

  return (
    <div className="min-h-screen flex bg-[#F6F8FB] text-[#0F172A]">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0B1F3A]/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 z-50 h-screen w-[252px] shrink-0 bg-[#0B1F3A] text-white flex flex-col transition-transform duration-200 ${
          mobileMenuOpen
            ? 'translate-x-0'
            : lang === 'ar'
            ? 'translate-x-full lg:translate-x-0'
            : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-lg font-bold tracking-tight text-white">
              {t.brand.name}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5 truncate">
              {t.brand.subtitle}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white"
            aria-label={t.common.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Grouped Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main Navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.labelEn} className="space-y-1">
              <div className="px-3 text-[11px] font-medium text-slate-400">
                {lang === 'ar' ? group.labelAr : group.labelEn}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors text-start ${
                      isActive
                        ? 'bg-[#0D7377] text-white font-medium'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white font-normal'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 opacity-90" />
                    <span className="truncate">{t.nav[item.id]}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Cloud Sync Account + Hospital Footer */}
        <div className="px-4 py-3.5 border-t border-white/10 text-[11px] text-slate-300 space-y-2.5">
          {authReady && (
            <div className="pb-2.5 border-b border-white/10 space-y-2">
              {cloudUser ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-white truncate">
                        {cloudUser.displayName || cloudUser.email}
                      </div>
                      <div className="text-[10px] text-teal-300 font-mono-data flex items-center gap-1 mt-0.5">
                        <Cloud className="w-3 h-3 shrink-0" />
                        <span>
                          {cloudSyncStatus === 'syncing' || cloudSyncStatus === 'loading'
                            ? lang === 'ar'
                              ? 'جاري الحفظ...'
                              : 'Syncing...'
                            : lang === 'ar'
                            ? `${cloudSavedCount} / ${RETENTION_WINDOW_DAYS} يوم محفوظ`
                            : `${cloudSavedCount} / ${RETENTION_WINDOW_DAYS} days saved`}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void signOutCloud()}
                      title={lang === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
                      className="p-1.5 rounded hover:bg-white/10 text-slate-300 hover:text-white shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {hasUnsyncedLocalDays && (
                    <button
                      type="button"
                      onClick={() => void syncLocalUploadsToCloud()}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-[#0D7377] hover:bg-[#0A5C60] text-white text-[11px] font-medium transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>
                        {lang === 'ar' ? 'حفظ الأيام في السحابة' : 'Save Local Days to Cloud'}
                      </span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-teal-300" />
                  <span>
                    {lang === 'ar' ? 'دخول Google لحفظ السجل' : 'Sign In to Sync History'}
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="font-medium text-slate-200 truncate">{hospitalName}</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Single-Row Top Header Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ms-2 text-slate-600 hover:text-[#0B1F3A]"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-[#0B1F3A] whitespace-nowrap shrink-0">
                {t.brand.name}
              </span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="text-slate-600 truncate">{currentSectionLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {availableReportingDates.length > 0 && <HeaderCalendarPopover />}

            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#0D7377]" />
              <span>{t.common.languageSwitch}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveNav('data_import_validation')}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {lang === 'ar' ? 'رفع ملف إشغال الأسرّة' : 'Upload Sheet'}
              </span>
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 end-5 z-50 bg-[#0B1F3A] text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg border border-white/10"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
