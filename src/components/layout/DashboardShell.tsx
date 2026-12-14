import React, { useState } from 'react';
import {
  Bell,
  Building2,
  CalendarDays,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Stethoscope,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser, HospitalSettings, UserRole } from '../../types/medicare';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { MediCareLogo } from '../ui/Primitives';

export type NavSection =
  | 'overview'
  | 'appointments'
  | 'patients'
  | 'doctors'
  | 'billing'
  | 'staff'
  | 'notifications'
  | 'settings';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    icon: LayoutDashboard,
    roles: ['admin', 'doctor', 'receptionist', 'patient'],
  },
  {
    id: 'appointments',
    label: 'Appointments',
    icon: CalendarDays,
    roles: ['admin', 'doctor', 'receptionist', 'patient'],
  },
  {
    id: 'patients',
    label: 'Patients',
    icon: Users,
    roles: ['admin', 'doctor', 'receptionist'],
  },
  {
    id: 'doctors',
    label: 'Doctors & Depts',
    icon: Stethoscope,
    roles: ['admin', 'doctor', 'receptionist', 'patient'],
  },
  {
    id: 'billing',
    label: 'Billing & Bank',
    icon: CreditCard,
    roles: ['admin', 'receptionist', 'patient'],
  },
  {
    id: 'staff',
    label: 'Staff Accounts',
    icon: UserCog,
    roles: ['admin'],
  },
  {
    id: 'notifications',
    label: 'Notifications',
    icon: Bell,
    roles: ['admin', 'doctor', 'receptionist', 'patient'],
  },
  {
    id: 'settings',
    label: 'Profile & Settings',
    icon: Settings,
    roles: ['admin', 'doctor', 'receptionist', 'patient'],
  },
];

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrator',
  doctor: 'Physician',
  receptionist: 'Receptionist',
  patient: 'Patient Portal',
};

interface DashboardShellProps {
  user: AuthUser;
  hospitalSettings: HospitalSettings;
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  unreadNotifications: number;
  onLogout: () => void;
  primaryAction?: { label: string; onClick: () => void };
  children: React.ReactNode;
}

export function DashboardShell({
  user,
  hospitalSettings,
  activeSection,
  onSelectSection,
  unreadNotifications,
  onLogout,
  primaryAction,
  children,
}: DashboardShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const currentLabel = visibleNav.find((n) => n.id === activeSection)?.label || 'Overview';

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <MediCareLogo />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-5 py-3.5 border-b border-slate-100">
        <div className="text-xs font-medium text-slate-500 truncate">
          {hospitalSettings.hospital_name}
        </div>
        <div className="mt-0.5 text-sm font-semibold text-slate-900 truncate">{user.name}</div>
        <div className="mt-0.5 text-xs text-sky-700 font-medium">
          {ROLE_LABELS[user.role]} · <span className="font-mono">{user.user_code}</span>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-sky-50 text-sky-800'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-600' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </span>
              {item.id === 'notifications' && unreadNotifications > 0 && (
                <span className="text-xs font-mono tabular-nums font-semibold text-sky-700">
                  {unreadNotifications}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 pb-safe border-t border-slate-200">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  const mobileQuickNav: NavItem[] = [
    visibleNav.find((n) => n.id === 'overview'),
    visibleNav.find((n) => n.id === 'appointments'),
    visibleNav.find((n) => n.id === 'billing') ||
      visibleNav.find((n) => n.id === 'patients') ||
      visibleNav.find((n) => n.id === 'doctors'),
  ].filter((item): item is NavItem => Boolean(item));

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] h-full z-10">{SidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Contextual Breadcrumb Left + Actions Right */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-2.5 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-4">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-w-[38px] min-h-[38px] flex items-center justify-center -ml-0.5 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <Building2 className="w-4 h-4 text-slate-400 hidden sm:inline shrink-0" />
              <span className="text-slate-500 hidden sm:inline truncate">
                {ROLE_LABELS[user.role]}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate text-sm sm:text-base">
                {currentLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => onSelectSection('notifications')}
              aria-label="View notifications"
              className="relative min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full bg-sky-600 text-[10px] font-mono font-semibold text-white">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            {primaryAction && (
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="sm:hidden">
                  {primaryAction.label === 'Book Appointment' ? 'Book' : primaryAction.label}
                </span>
                <span className="hidden sm:inline">{primaryAction.label}</span>
              </button>
            )}
          </div>
        </header>

        {hospitalSettings.announcement_banner && (
          <div className="bg-emerald-50/70 border-b border-emerald-200/80 px-3.5 sm:px-8 py-2 text-xs text-emerald-900">
            {hospitalSettings.announcement_banner}
          </div>
        )}

        <main className="flex-1 p-3.5 sm:p-8 pb-20 lg:pb-8 max-w-[1280px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-14 items-center">
          {mobileQuickNav.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`flex flex-col items-center justify-center h-full px-1 transition-colors ${
                  active ? 'text-sky-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-sky-600' : 'text-slate-400'}`} />
                <span className="mt-1 text-[10px] font-medium tracking-tight truncate max-w-full">
                  {item.id === 'billing' ? 'Billing' : item.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center h-full px-1 text-slate-500 hover:text-slate-900 transition-colors"
          >
            <Menu className="w-4 h-4 text-slate-400" />
            <span className="mt-1 text-[10px] font-medium tracking-tight">More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
