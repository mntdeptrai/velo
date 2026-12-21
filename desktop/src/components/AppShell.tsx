import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownCircle,
  Bell,
  CheckSquare,
  ClipboardList,
  FolderKanban,
  FolderOpen,
  Headphones,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Power,
  RefreshCw,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore, type ActiveNav } from '../stores/workspace.store';
import { isBoss } from '../lib/permissions';
import { getInitials } from '../lib/workspace';
import { getAutostartEnabled, setAutostartEnabled, syncTaskbarBadge } from '../lib/desktop';
import {
  checkAndDownloadUpdate,
  restartToApplyUpdate,
  type UpdateState,
} from '../lib/updater';
import { ChangePasswordModal } from './ChangePasswordModal';

interface AppShellProps {
  children: ReactNode;
}

const navTitleMap: Record<ActiveNav, string> = {
  dashboard: 'Tổng quan',
  projects: 'Dự án',
  'my-tasks': 'Việc của tôi',
  tickets: 'Ticket hỗ trợ',
  dm: 'Tin nhắn riêng',
  'daily-reports': 'Báo cáo ngày',
  'shared-files': 'File chung',
  notifications: 'Thông báo',
  staff: 'Nhân sự',
};

export function AppShell({ children }: AppShellProps) {
  const { user, logout } = useAuthStore();
  const {
    activeNav,
    setActiveNav,
    tickets,
    conversations,
    notifications,
    setQuickSearchOpen,
    reloadAll,
  } = useWorkspaceStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'profile' | 'settings' | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState>({ status: 'idle', version: null });
  const [autostartEnabled, setAutostartEnabledState] = useState<boolean | null>(null);
  const [autostartSaving, setAutostartSaving] = useState(false);
  const [reloading, setReloading] = useState(false);

  const handleReload = async () => {
    if (reloading) return;
    setReloading(true);
    try {
      await reloadAll();
    } finally {
      setReloading(false);
    }
  };

  const railRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    void getAutostartEnabled().then((enabled) => {
      if (active) setAutostartEnabledState(enabled);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (railRef.current && !railRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const handleToggleAutostart = async () => {
    if (autostartEnabled === null || autostartSaving) return;
    const next = !autostartEnabled;
    setAutostartSaving(true);
    try {
      const actual = await setAutostartEnabled(next);
      setAutostartEnabledState(actual);
    } catch {
      const current = await getAutostartEnabled();
      setAutostartEnabledState(current);
    } finally {
      setAutostartSaving(false);
    }
  };

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void checkAndDownloadUpdate(setUpdateState);
    }, 5_000);
    const interval = window.setInterval(() => {
      void checkAndDownloadUpdate(setUpdateState);
    }, 30 * 60 * 1000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const openTicketsCount = tickets.filter((t) => t.status !== 'closed').length;
  const bossUser = isBoss(user);

  let totalProjectUnread = 0;
  let totalDmUnread = 0;

  for (const conv of conversations) {
    const count = conv.unreadCount ?? 0;
    if (count <= 0) continue;
    if (conv.type === 'project' && conv.projectId) {
      totalProjectUnread += count;
    } else if (conv.type === 'direct') {
      totalDmUnread += count;
    }
  }

  const formatBadgeCount = (count: number) => (count > 99 ? '99+' : String(count));
  const totalTaskbarBadge = unreadCount + totalProjectUnread + totalDmUnread;

  useEffect(() => {
    void syncTaskbarBadge(totalTaskbarBadge);
  }, [totalTaskbarBadge]);

  const navItems: {
    id: ActiveNav;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    hidden?: boolean;
  }[] = [
    {
      id: 'dashboard',
      label: bossUser ? 'Tổng quan' : 'Thống kê của tôi',
      icon: LayoutDashboard,
    },
    { id: 'projects', label: 'Dự án', icon: FolderKanban, badge: totalProjectUnread },
    { id: 'my-tasks', label: 'Việc của tôi', icon: CheckSquare },
    { id: 'tickets', label: 'Ticket hỗ trợ', icon: Headphones, badge: openTicketsCount },
    { id: 'dm', label: 'Tin nhắn riêng', icon: MessageSquare, badge: totalDmUnread },
    { id: 'daily-reports', label: 'Báo cáo ngày', icon: ClipboardList },
    { id: 'shared-files', label: 'File chung', icon: FolderOpen },
    { id: 'notifications', label: 'Thông báo', icon: Bell, badge: unreadCount },
    { id: 'staff', label: 'Nhân sự', icon: Users, hidden: !bossUser },
  ];

  const visibleNavItems = navItems.filter((item) => !item.hidden);

  const handleNavClick = (id: ActiveNav) => {
    setActiveNav(id);
    setOpenMenu(null);
    setMobileMenuOpen(false);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-slate-50 lg:flex-row">
      {/* Mobile top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            title="Mở menu"
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2">
            <img
              src="/logo-icon.png"
              alt="Nhật Minh Discussing"
              className="h-7 w-7 rounded-lg object-contain"
            />
            <span className="text-[15px] font-semibold text-slate-900">
              {activeNav === 'dashboard' && !bossUser ? 'Thống kê của tôi' : navTitleMap[activeNav]}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {updateState.status === 'ready' && (
            <button
              type="button"
              title={`Khởi động lại để cập nhật lên v${updateState.version ?? ''}`}
              onClick={() => void restartToApplyUpdate()}
              className="rounded-full bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm transition hover:bg-blue-700"
            >
              Cập nhật →
            </button>
          )}
          <button
            type="button"
            title="Tìm nhanh (Ctrl/Cmd + K)"
            onClick={() => setQuickSearchOpen(true)}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            title="Tải lại dữ liệu"
            disabled={reloading}
            onClick={() => void handleReload()}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${reloading ? 'animate-spin text-indigo-600' : ''}`} />
          </button>
          <button
            type="button"
            title="Thông báo"
            onClick={() => handleNavClick('notifications')}
            className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {formatBadgeCount(unreadCount)}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Desktop Zalo-style slim Icon Rail */}
      <aside
        ref={railRef}
        className="relative z-30 hidden w-[68px] shrink-0 flex-col items-center border-r border-slate-200/90 bg-[#f4f6fa] py-3.5 lg:flex"
      >
        {/* User Avatar */}
        <div className="relative mb-4">
          <button
            type="button"
            title={user?.fullName ?? 'Tài khoản'}
            onClick={() => setOpenMenu((prev) => (prev === 'profile' ? null : 'profile'))}
            className={`relative flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-[13px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 ${
              openMenu === 'profile' ? 'ring-2 ring-indigo-300 ring-offset-2 ring-offset-[#f4f6fa]' : ''
            }`}
          >
            {getInitials(user?.fullName ?? 'U')}
            <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#f4f6fa] bg-emerald-500" />
          </button>

          {openMenu === 'profile' && (
            <div className="absolute top-0 left-[60px] z-50 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[13px] font-semibold text-indigo-700">
                  {getInitials(user?.fullName ?? 'U')}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-semibold text-slate-900">
                    {user?.fullName}
                  </div>
                  <div className="truncate text-[11.5px] text-slate-500">{user?.email}</div>
                  <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {bossUser ? 'Boss / Admin' : 'Nhân viên'}
                  </span>
                </div>
              </div>
              <div className="mt-2 space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setChangePasswordOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  <KeyRound className="h-4 w-4 text-slate-400" />
                  Đổi mật khẩu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    logout();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-rose-600 transition hover:bg-rose-50"
                >
                  <LogOut className="h-4 w-4" />
                  Đăng xuất
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Main navigation icons */}
        <nav className="flex flex-1 flex-col items-center gap-1.5">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            const badge = item.badge ?? 0;

            return (
              <div key={item.id} className="group relative flex items-center justify-center">
                {active && (
                  <span className="absolute -left-[12px] h-6 w-1 rounded-r-full bg-indigo-600" />
                )}
                <button
                  type="button"
                  aria-label={item.label}
                  onClick={() => handleNavClick(item.id)}
                  className={`relative flex h-11 w-11 items-center justify-center rounded-xl transition ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white hover:text-indigo-600 hover:shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                  }`}
                >
                  <Icon className="h-[20px] w-[20px]" />
                  {badge > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-[#f4f6fa] bg-rose-500 px-1 text-[10px] font-bold leading-none text-white tabular-nums">
                      {formatBadgeCount(badge)}
                    </span>
                  )}
                </button>
                <div className="pointer-events-none absolute left-[56px] z-40 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
                  {item.label}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom utility icons */}
        <div className="mt-auto flex flex-col items-center gap-1.5 pt-3">
          {updateState.status === 'ready' && (
            <div className="group relative flex items-center justify-center">
              <button
                type="button"
                aria-label={`Cập nhật lên v${updateState.version ?? ''}`}
                onClick={() => void restartToApplyUpdate()}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm transition hover:bg-blue-700"
              >
                <ArrowDownCircle className="h-5 w-5" />
              </button>
              <div className="pointer-events-none absolute left-[54px] z-40 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
                Khởi động lại để cập nhật v{updateState.version ?? ''}
              </div>
            </div>
          )}

          <div className="group relative flex items-center justify-center">
            <button
              type="button"
              aria-label="Tải lại dữ liệu"
              disabled={reloading}
              onClick={() => {
                setOpenMenu(null);
                void handleReload();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white hover:text-indigo-600 hover:shadow-[0_1px_2px_rgba(15,23,42,0.06)] disabled:opacity-60"
            >
              <RefreshCw className={`h-[18px] w-[18px] ${reloading ? 'animate-spin text-indigo-600' : ''}`} />
            </button>
            <div className="pointer-events-none absolute left-[54px] z-40 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
              Tải lại dữ liệu
            </div>
          </div>

          <div className="group relative flex items-center justify-center">
            <button
              type="button"
              aria-label="Tìm nhanh (⌘K)"
              onClick={() => {
                setOpenMenu(null);
                setQuickSearchOpen(true);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 transition hover:bg-white hover:text-indigo-600 hover:shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
            >
              <Search className="h-[19px] w-[19px]" />
            </button>
            <div className="pointer-events-none absolute left-[54px] z-40 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
              Tìm nhanh (⌘K)
            </div>
          </div>

          <div className="relative flex items-center justify-center">
            <div className="group relative flex items-center justify-center">
              <button
                type="button"
                aria-label="Cài đặt"
                onClick={() => setOpenMenu((prev) => (prev === 'settings' ? null : 'settings'))}
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                  openMenu === 'settings'
                    ? 'bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200'
                    : 'text-slate-600 hover:bg-white hover:text-indigo-600 hover:shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                }`}
              >
                <Settings className="h-[19px] w-[19px]" />
              </button>
              {openMenu !== 'settings' && (
                <div className="pointer-events-none absolute left-[54px] z-40 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100">
                  Cài đặt
                </div>
              )}
            </div>

            {openMenu === 'settings' && (
              <div className="absolute bottom-0 left-[58px] z-50 w-64 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <img
                    src="/logo.png"
                    alt="Nhật Minh Discussing"
                    className="h-6 w-auto max-w-[140px] object-contain object-left"
                  />
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                    Discussing
                  </span>
                </div>

                {autostartEnabled !== null && (
                  <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
                    <div className="flex min-w-0 items-center gap-2 text-[12.5px] font-medium text-slate-700">
                      <Power className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">Tự khởi động</span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autostartEnabled}
                      disabled={autostartSaving}
                      onClick={() => void handleToggleAutostart()}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
                        autostartEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                          autostartEnabled ? 'translate-x-[18px]' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                )}

                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setChangePasswordOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    <KeyRound className="h-4 w-4 text-slate-400" />
                    Đổi mật khẩu
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      logout();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-rose-600 transition hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" />
                    Đăng xuất
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-64 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <img
                src="/logo.png"
                alt="Nhật Minh Discussing"
                className="h-7 w-auto max-w-[150px] object-contain object-left"
              />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                const badge = item.badge ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[14px] font-medium transition ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-600' : 'text-slate-400'}`}
                    />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {badge > 0 && (
                      <span className="min-w-[18px] rounded-full bg-rose-500 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-white tabular-nums">
                        {formatBadgeCount(badge)}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-200 p-3">
              {autostartEnabled !== null && (
                <div className="mb-2 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-2">
                  <span className="text-[12.5px] font-medium text-slate-700">Tự khởi động</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autostartEnabled}
                    disabled={autostartSaving}
                    onClick={() => void handleToggleAutostart()}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      autostartEnabled ? 'bg-indigo-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                        autostartEnabled ? 'translate-x-[18px]' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[12px] font-semibold text-indigo-700">
                    {getInitials(user?.fullName ?? 'U')}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-slate-900">
                      {user?.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {bossUser ? 'Boss / Admin' : 'Nhân viên'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Đổi mật khẩu"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setChangePasswordOpen(true);
                    }}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  >
                    <KeyRound className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Đăng xuất"
                    onClick={logout}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      <main className="min-w-0 flex-1 overflow-hidden">{children}</main>

      {changePasswordOpen && (
        <ChangePasswordModal onClose={() => setChangePasswordOpen(false)} />
      )}
    </div>
  );
}
