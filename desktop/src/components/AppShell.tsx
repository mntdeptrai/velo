import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  CheckSquare,
  FolderKanban,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  Power,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore, type ActiveNav } from '../stores/workspace.store';
import { canCreateProject, getProjectRole, isBoss } from '../lib/permissions';
import {
  getDeadlineHealth,
  getInitials,
  getQuickAccessMap,
  pickQuickAccessColleagues,
  pickQuickAccessProjects,
  sortColleaguesByActivity,
} from '../lib/workspace';
import {
  getAutostartEnabled,
  setAutostartEnabled,
  syncTaskbarBadge,
} from '../lib/desktop';
import {
  checkAndDownloadUpdate,
  restartToApplyUpdate,
  type UpdateState,
} from '../lib/updater';
import { ChangePasswordModal } from './ChangePasswordModal';

interface AppShellProps {
  children: ReactNode;
  onOpenCreateProject: () => void;
}

const healthDotClass: Record<string, string> = {
  overdue: 'bg-rose-500',
  due_soon: 'bg-amber-400',
  on_track: 'bg-emerald-500',
  completed: 'bg-slate-400',
  none: 'bg-slate-300',
};

const navTitleMap: Record<ActiveNav, string> = {
  dashboard: 'Tổng quan',
  projects: 'Dự án',
  'my-tasks': 'Việc của tôi',
  dm: 'Tin nhắn riêng',
  staff: 'Nhân sự',
};

export function AppShell({ children, onOpenCreateProject }: AppShellProps) {
  const { user, logout } = useAuthStore();
  const {
    activeNav,
    setActiveNav,
    projects,
    selectedProjectId,
    selectProject,
    users,
    onlineUserIds,
    conversations,
    openDirectChat,
    notifications,
    setNotificationsOpen,
    openNotification,
    setQuickSearchOpen,
  } = useWorkspaceStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState>({ status: 'idle', version: null });
  const [autostartEnabled, setAutostartEnabledState] = useState<boolean | null>(null);
  const [autostartSaving, setAutostartSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void getAutostartEnabled().then((enabled) => {
      if (active) setAutostartEnabledState(enabled);
    });
    return () => {
      active = false;
    };
  }, []);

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
  const bossUser = isBoss(user);

  const projectUnreadById = new Map<string, number>();
  const dmUnreadByUserId = new Map<string, number>();
  let totalProjectUnread = 0;
  let totalDmUnread = 0;

  for (const conv of conversations) {
    const count = conv.unreadCount ?? 0;
    if (count <= 0) continue;
    if (conv.type === 'project' && conv.projectId) {
      projectUnreadById.set(conv.projectId, count);
      totalProjectUnread += count;
    } else if (conv.type === 'direct') {
      totalDmUnread += count;
      for (const participant of conv.participants) {
        if (participant.userId !== user?.id) {
          dmUnreadByUserId.set(participant.userId, count);
        }
      }
    }
  }

  const formatBadgeCount = (count: number) => (count > 99 ? '99+' : String(count));
  const totalTaskbarBadge = unreadCount + totalProjectUnread + totalDmUnread;

  useEffect(() => {
    void syncTaskbarBadge(totalTaskbarBadge);
  }, [totalTaskbarBadge]);

  const navItems: { id: ActiveNav; label: string; icon: typeof FolderKanban; hidden?: boolean }[] =
    [
      {
        id: 'dashboard',
        label: bossUser ? 'Tổng quan' : 'Thống kê của tôi',
        icon: LayoutDashboard,
      },
      { id: 'projects', label: 'Dự án', icon: FolderKanban },
      { id: 'my-tasks', label: 'Việc của tôi', icon: CheckSquare },
      { id: 'dm', label: 'Tin nhắn riêng', icon: MessageSquare },
      { id: 'staff', label: 'Nhân sự', icon: Users, hidden: !bossUser },
    ];

  const colleagues = sortColleaguesByActivity(
    users.filter((u) => u.id !== user?.id && u.isActive),
    conversations,
    user?.id,
  );
  const quickUsage = getQuickAccessMap();
  const quickProjects = pickQuickAccessProjects(projects, conversations, quickUsage, 4);
  const quickColleagues = pickQuickAccessColleagues(colleagues, conversations, user?.id, quickUsage, 4);
  const hasMoreQuickItems =
    projects.length > quickProjects.length || colleagues.length > quickColleagues.length;
  const recentNotifications = notifications.slice(0, 4);

  const handleNavClick = (id: ActiveNav) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
  };

  const handleProjectClick = (id: string) => {
    selectProject(id);
    setMobileMenuOpen(false);
  };

  const handleDirectClick = (id: string) => {
    void openDirectChat(id);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="border-b border-slate-200 px-3 py-3">
        {updateState.status === 'ready' && (
          <button
            type="button"
            title={`Khởi động lại để cập nhật lên v${updateState.version ?? ''}`}
            onClick={() => void restartToApplyUpdate()}
            className="mb-2 w-full rounded-full bg-blue-600 px-3 py-1 text-[12px] font-medium text-white shadow-sm transition hover:bg-blue-700"
          >
            Restart to Update →
          </button>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setQuickSearchOpen(true);
            }}
            className="flex min-w-0 flex-1 items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[13px] font-medium text-slate-500 transition hover:border-slate-300 hover:bg-slate-100"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              Tìm nhanh...
            </span>
            <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        <nav className="space-y-1">
          {navItems
            .filter((item) => !item.hidden)
            .map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              const navUnread =
                item.id === 'projects'
                  ? totalProjectUnread
                  : item.id === 'dm'
                    ? totalDmUnread
                    : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[14px] font-medium transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-indigo-600' : 'text-slate-400'}`}
                  />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {navUnread > 0 && (
                    <span className="min-w-[18px] rounded-full bg-rose-500 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-white tabular-nums">
                      {formatBadgeCount(navUnread)}
                    </span>
                  )}
                </button>
              );
            })}
        </nav>

        <div className="mt-5 mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Truy cập nhanh
          </span>
          {canCreateProject(user) && (
            <button
              type="button"
              title="Tạo dự án mới"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenCreateProject();
              }}
              className="rounded-md p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>

        {quickProjects.length === 0 && quickColleagues.length === 0 ? (
          <div className="px-2 py-2 text-[13px] text-slate-400">Chưa có mục truy cập nhanh.</div>
        ) : (
          <div className="space-y-0.5">
            {quickProjects.map((project) => {
              const selected = activeNav === 'projects' && selectedProjectId === project.id;
              const health = getDeadlineHealth(
                project.deadline,
                project.currentStage === 'completed',
              );
              const role = getProjectRole(user, project);
              const projectUnread = projectUnreadById.get(project.id) ?? 0;
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => handleProjectClick(project.id)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition ${
                    selected
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${healthDotClass[health] ?? 'bg-slate-300'}`}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className={`mr-1.5 text-[11px] ${selected ? 'text-indigo-100' : 'text-slate-400'}`}>
                      {project.code}
                    </span>
                    {project.name}
                  </span>
                  {projectUnread > 0 && (
                    <span
                      className={`min-w-[18px] rounded-full px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none tabular-nums ${
                        selected ? 'bg-white text-indigo-700' : 'bg-rose-500 text-white'
                      }`}
                    >
                      {formatBadgeCount(projectUnread)}
                    </span>
                  )}
                  {role === 'lead' && !bossUser && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        selected ? 'bg-indigo-500 text-white' : 'bg-sky-50 text-sky-700'
                      }`}
                    >
                      Lead
                    </span>
                  )}
                </button>
              );
            })}

            {quickColleagues.map((person) => {
              const online = onlineUserIds.includes(person.id);
              const dmUnread = dmUnreadByUserId.get(person.id) ?? 0;
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => handleDirectClick(person.id)}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <div className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700">
                    {getInitials(person.fullName)}
                    <span
                      className={`absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full border border-white ${
                        online ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <span className="min-w-0 flex-1 truncate">{person.fullName}</span>
                  {dmUnread > 0 && (
                    <span className="min-w-[18px] rounded-full bg-rose-500 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-white tabular-nums">
                      {formatBadgeCount(dmUnread)}
                    </span>
                  )}
                  {person.systemRole === 'boss' && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                      Boss
                    </span>
                  )}
                </button>
              );
            })}

            {hasMoreQuickItems && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setQuickSearchOpen(true);
                }}
                className="mt-1 w-full rounded-lg px-2.5 py-1 text-left text-[12px] font-medium text-indigo-600 hover:bg-indigo-50"
              >
                Xem thêm (⌘K)...
              </button>
            )}
          </div>
        )}

        <div className="mt-5 mb-1.5 flex items-center justify-between border-t border-slate-100 px-2 pt-4">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Thông báo
            </span>
            {unreadCount > 0 && (
              <span className="min-w-[18px] rounded-full bg-rose-500 px-1.5 py-0.5 text-center text-[10px] font-semibold leading-none text-white tabular-nums">
                {formatBadgeCount(unreadCount)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setNotificationsOpen(true);
            }}
            className="text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
          >
            Xem tất cả
          </button>
        </div>

        {recentNotifications.length === 0 ? (
          <div className="px-2 py-2 text-[13px] text-slate-400">Chưa có thông báo mới.</div>
        ) : (
          <div className="space-y-1">
            {recentNotifications.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  openNotification(item);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100 ${
                  item.isRead ? 'text-slate-600' : 'bg-indigo-50/60 text-slate-900'
                }`}
              >
                <span
                  className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                    item.isRead ? 'bg-slate-300' : 'bg-indigo-600'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium">{item.title}</div>
                  <div className="truncate text-[11px] text-slate-500">{item.body}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {autostartEnabled !== null && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-white px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-slate-600">
            <Power className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">Tự khởi động cùng máy</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autostartEnabled}
            disabled={autostartSaving}
            onClick={() => void handleToggleAutostart()}
            title={autostartEnabled ? 'Đang bật tự khởi động cùng máy' : 'Đang tắt tự khởi động cùng máy'}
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

      <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[12px] font-semibold text-indigo-700">
            {getInitials(user?.fullName ?? 'U')}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold text-slate-900">
              {user?.fullName}
            </div>
            <div className="text-[11px] font-medium text-slate-500">
              {bossUser ? 'Boss / Admin' : 'Nhân viên'}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            title="Thông báo"
            onClick={() => {
              setMobileMenuOpen(false);
              setNotificationsOpen(true);
            }}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            title="Đổi mật khẩu"
            onClick={() => {
              setMobileMenuOpen(false);
              setChangePasswordOpen(true);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900"
          >
            <KeyRound className="h-4 w-4" />
          </button>

          <button
            type="button"
            title="Đăng xuất"
            onClick={logout}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-slate-50 lg:flex-row">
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
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Layers className="h-3.5 w-3.5" />
            </div>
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
              Restart to Update →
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
            title="Thông báo"
            onClick={() => setNotificationsOpen(true)}
            className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block xl:w-72">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl">
            {sidebarContent}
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
