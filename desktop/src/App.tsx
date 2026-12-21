import { useEffect, useState } from 'react';
import { useAuthStore } from './stores/auth.store';
import { useWorkspaceStore } from './stores/workspace.store';
import { canManageTasks, isBoss } from './lib/permissions';
import { ensureNotificationPermission } from './lib/desktop';
import { LoginPage } from './pages/LoginPage';
import { AppShell } from './components/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { ProjectWorkspacePage } from './pages/ProjectWorkspacePage';
import { MyTasksPage } from './pages/MyTasksPage';
import { DirectMessagesPage } from './pages/DirectMessagesPage';
import { StaffPage } from './pages/StaffPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { DailyReportsPage } from './pages/DailyReportsPage';
import { SharedFilesPage } from './pages/SharedFilesPage';
import { TicketsPage } from './pages/TicketsPage';
import { QuickSearchModal } from './components/QuickSearchModal';
import { CreateTaskModal, ProjectFormModal } from './components/ProjectModals';

export function App() {
  const { user, loading, hydrate } = useAuthStore();
  const {
    activeNav,
    setActiveNav,
    projects,
    selectedProjectId,
    bootstrap,
    bindRealtime,
    setQuickSearchOpen,
    quickTaskOpen,
    setQuickTaskOpen,
  } = useWorkspaceStore();

  const [createProjectOpen, setCreateProjectOpen] = useState(false);

  useEffect(() => {
    void hydrate();
    void ensureNotificationPermission();
  }, [hydrate]);

  const userId = user?.id ?? null;
  const userRole = user?.systemRole ?? null;

  useEffect(() => {
    if (!userId || !userRole) return;
    setActiveNav(userRole === 'boss' ? 'dashboard' : 'projects');
    void bootstrap();
    const unbind = bindRealtime(userId);
    return () => {
      unbind();
    };
  }, [userId, userRole, bootstrap, bindRealtime, setActiveNav]);

  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen(true);
      } else if (e.key.toLowerCase() === 'n') {
        const currentProject = projects.find((p) => p.id === selectedProjectId) ?? null;
        if (currentProject && canManageTasks(user, currentProject)) {
          e.preventDefault();
          setQuickTaskOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, projects, selectedProjectId, setQuickSearchOpen, setQuickTaskOpen]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 text-xs text-slate-500">
        Đang khởi động Nhật Minh Discussing...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const activeProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  return (
    <>
      <AppShell>
        {activeNav === 'dashboard' && (
          <DashboardPage onOpenCreateProject={() => setCreateProjectOpen(true)} />
        )}
        {activeNav === 'projects' && (
          <ProjectWorkspacePage onOpenCreateProject={() => setCreateProjectOpen(true)} />
        )}
        {activeNav === 'my-tasks' && <MyTasksPage />}
        {activeNav === 'tickets' && <TicketsPage />}
        {activeNav === 'dm' && <DirectMessagesPage />}
        {activeNav === 'daily-reports' && <DailyReportsPage />}
        {activeNav === 'shared-files' && <SharedFilesPage />}
        {activeNav === 'notifications' && <NotificationsPage />}
        {activeNav === 'staff' && isBoss(user) && <StaffPage />}
      </AppShell>

      <QuickSearchModal />
      {createProjectOpen && <ProjectFormModal onClose={() => setCreateProjectOpen(false)} />}
      {quickTaskOpen && activeProject && (
        <CreateTaskModal project={activeProject} onClose={() => setQuickTaskOpen(false)} />
      )}
    </>
  );
}
