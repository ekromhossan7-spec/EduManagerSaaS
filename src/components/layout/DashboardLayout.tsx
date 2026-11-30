import React, { useEffect, useState } from 'react';
import {
  GraduationCap,
  LogOut,
  Menu,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useUiConfig } from '../../context/ThemeUiContext.tsx';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface DashboardLayoutProps {
  navItems: NavItem[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  breadcrumbSection: string;
  breadcrumbCurrent: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  org_owner: 'Institution Owner',
  org_admin: 'Institution Admin',
  academic_admin: 'Academic Admin',
  accountant: 'Accountant',
  teacher: 'Teacher',
  student: 'Student',
  guardian: 'Guardian',
};

export function DashboardLayout({
  navItems,
  activeTab,
  onTabChange,
  breadcrumbSection,
  breadcrumbCurrent,
  headerAction,
  children,
}: DashboardLayoutProps) {
  const { user, logout } = useAuth();
  const { isThemedScope, themedStyleVars, logoUrl, brandColor, t } = useUiConfig();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [logoUrl]);

  const isInstituteUser = Boolean(user && user.primaryRole !== 'super_admin');
  const showInstituteLogo = isInstituteUser && Boolean(logoUrl) && !logoFailed;

  const handleNavClick = (id: string) => {
    onTabChange(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-14 flex items-center gap-2.5 px-4 border-b border-slate-200 shrink-0">
        {showInstituteLogo ? (
          <img
            src={logoUrl}
            alt={user?.organizationName || 'Institute Logo'}
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            className="w-8 h-8 rounded-md object-cover border border-slate-200 bg-white shrink-0"
          />
        ) : (
          <div
            className="w-7 h-7 rounded-md bg-blue-700 text-white flex items-center justify-center shrink-0"
            style={isInstituteUser && brandColor ? { backgroundColor: brandColor } : undefined}
          >
            <GraduationCap className="w-4 h-4" />
          </div>
        )}
        <span className="text-sm font-bold tracking-tight text-slate-900 truncate">
          {isInstituteUser && user?.organizationName
            ? user.organizationName
            : t('app.brandName', 'EduManage')}
        </span>
      </div>

      <div className="px-4 pt-4 pb-2">
        <p className="text-xs font-medium text-slate-500 px-2 truncate">
          {isInstituteUser && user?.organizationCode
            ? `${t('app.brandName', 'EduManage')} · ${user.organizationCode}`
            : user?.organizationName || 'Platform Control'}
        </p>
        <p className="text-xs text-slate-400 px-2 mt-0.5 truncate">
          {user ? ROLE_LABELS[user.primaryRole] || user.primaryRole : ''}
          {user?.organizationType && user.primaryRole !== 'super_admin' ? ` · ${user.organizationType.charAt(0).toUpperCase() + user.organizationType.slice(1)}` : ''}
        </p>
      </div>

      <nav className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto" aria-label="Dashboard navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-50 text-blue-800 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}

        <div className="pt-3 mt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleNavClick('profile')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'profile'
                ? 'bg-blue-50 text-blue-800 font-semibold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium'
            }`}
          >
            <UserIcon className={`w-4 h-4 shrink-0 ${activeTab === 'profile' ? 'text-blue-700' : 'text-slate-400'}`} />
            <span>{t('nav.profile', 'Personal Profile')}</span>
          </button>
        </div>
      </nav>

      <div className="p-3 border-t border-slate-200 shrink-0">
        <div className="px-2 py-1.5 mb-2">
          <p className="text-sm font-medium text-slate-900 truncate">{user?.fullName}</p>
          <p className="text-xs text-slate-500 truncate">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>{t('nav.signOut', 'Sign Out')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      data-ui-themed={isThemedScope ? 'true' : undefined}
      style={isThemedScope ? themedStyleVars : undefined}
      className="min-h-screen flex bg-slate-50 text-slate-900"
    >
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3 p-1.5 text-slate-500 hover:text-slate-900 rounded-md z-20"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
              {showInstituteLogo && (
                <img
                  src={logoUrl}
                  alt={user?.organizationName || 'Institute Logo'}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="w-6 h-6 rounded object-cover border border-slate-200 shrink-0 sm:hidden"
                />
              )}
              <span className="text-slate-500 truncate hidden sm:inline">
                {user?.organizationName || `${t('app.brandName', 'EduManage')} SaaS`}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="text-slate-500 truncate">{breadcrumbSection}</span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{breadcrumbCurrent}</span>
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {headerAction}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
