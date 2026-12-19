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
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { pickLang } from '../../i18n/translations';
import { NavSectionId } from '../../types/models';
import { HeaderCalendarPopover } from './HeaderCalendarPopover';
import { RETENTION_WINDOW_DAYS } from '../../utils/multiDayTrendEngine';
import { EliteComplyLogo } from '../ui/EliteComplyLogo';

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
    labelEn: 'Daily review',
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
    labelEn: 'Quality & reports',
    labelAr: 'الجودة والتقارير',
    items: [
      { id: 'benefits_deficiencies', icon: Scale },
      { id: 'corrective_actions', icon: CheckSquare },
      { id: 'reports_review', icon: FileBarChart2 },
      { id: 'settings', icon: Settings },
    ],
  },
];

function getInitials(nameOrEmail: string | null): string {
  if (!nameOrEmail) return 'U';
  const cleaned = nameOrEmail.trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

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

  const syncDotClass =
    cloudSyncStatus === 'syncing' || cloudSyncStatus === 'loading'
      ? 'bg-amber-500 animate-pulse'
      : cloudSyncStatus === 'error'
      ? 'bg-red-500'
      : 'bg-emerald-500';

  return (
    <div className="min-h-dvh flex text-[#0F172A]">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/25 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Elite Frosted Clinical Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 z-50 h-dvh w-[260px] shrink-0 bg-[#EEF4F4]/92 backdrop-blur-md border-e border-[#0C6E72]/12 text-slate-800 flex flex-col transition-transform duration-200 ${
          mobileMenuOpen
            ? 'translate-x-0'
            : lang === 'ar'
            ? 'translate-x-full lg:translate-x-0'
            : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-4 py-4 border-b border-[#0C6E72]/10 flex items-center justify-between gap-2">
          <EliteComplyLogo variant="compact" subtitle={t.brand.subtitle} />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-[#0C6E72]/8 transition-colors"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grouped Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main Navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.labelEn} className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-[#52606D]">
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
                    className={`relative w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-all duration-150 text-start active:scale-[0.99] ${
                      isActive
                        ? 'bg-white/95 text-[#0F172A] font-medium shadow-[0_1px_3px_rgba(12,110,114,0.08)] ring-1 ring-[#0C6E72]/14'
                        : 'text-[#475569] hover:bg-white/60 hover:text-[#0F172A] font-normal'
                    }`}
                  >
                    {isActive && (
                      <span
                        className="absolute start-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-gradient-to-b from-[#0C6E72] to-[#24B8B4]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#0C6E72]' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{t.nav[item.id]}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Account & Hospital Footer */}
        <div className="px-3.5 py-3.5 border-t border-[#0C6E72]/10 space-y-3 bg-white/45">
          {authReady && (
            <div className="space-y-2">
              {cloudUser ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {cloudUser.avatarUrl ? (
                        <img
                          src={cloudUser.avatarUrl}
                          alt={cloudUser.displayName || cloudUser.email || 'Account'}
                          className="w-7 h-7 rounded-full object-cover ring-1 ring-slate-200 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-[#0D7377]/12 text-[#0D7377] text-[11px] font-semibold flex items-center justify-center shrink-0">
                          {getInitials(cloudUser.displayName || cloudUser.email)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {cloudUser.displayName || cloudUser.email}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-data flex items-center gap-1.5 mt-0.5">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncDotClass}`} />
                          <span className="truncate">
                            {cloudSyncStatus === 'syncing' || cloudSyncStatus === 'loading'
                              ? lang === 'ar'
                                ? 'جاري المزامنة...'
                                : 'Syncing...'
                              : lang === 'ar'
                              ? `${cloudSavedCount}/${RETENTION_WINDOW_DAYS} يوم`
                              : `${cloudSavedCount}/${RETENTION_WINDOW_DAYS} days`}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void signOutCloud()}
                      title={lang === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
                      aria-label={lang === 'ar' ? 'تسجيل الخروج' : 'Sign out'}
                      className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {hasUnsyncedLocalDays && (
                    <button
                      type="button"
                      onClick={() => void syncLocalUploadsToCloud()}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md bg-[#0D7377] hover:bg-[#0A5C60] active:scale-[0.98] text-white text-[11px] font-medium transition-all"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>
                        {lang === 'ar' ? 'مزامنة الملفات المحلية' : 'Sync local uploads'}
                      </span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-white hover:bg-slate-50 active:scale-[0.98] text-slate-800 border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] text-xs font-medium transition-all"
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                    />
                    <path
                      fill="#34A853"
                      d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                    />
                  </svg>
                  <span>
                    {lang === 'ar' ? 'تسجيل الدخول بحساب Google' : 'Sign in with Google'}
                  </span>
                </button>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200/80 text-[11px] font-medium text-slate-600 truncate">
            {hospitalName}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Frosted Single-Row Top Header Bar */}
        <header className="sticky top-0 z-30 surface-glass border-b px-4 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ms-2 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-900 truncate">{currentSectionLabel}</span>
              <span className="hidden md:inline text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="hidden md:inline text-xs text-slate-500 truncate">
                {hospitalName}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {availableReportingDates.length > 0 && <HeaderCalendarPopover />}

            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200/90 rounded-lg hover:bg-slate-50 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#0D7377]" />
              <span>{t.common.languageSwitch}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveNav('data_import_validation')}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0D7377] hover:bg-[#0A5C60] active:scale-[0.98] rounded-lg shadow-[0_1px_2px_rgba(13,115,119,0.2)] transition-all whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {lang === 'ar' ? 'رفع ملف اليوم' : 'Upload sheet'}
              </span>
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 end-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg border border-white/10"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
