import { useState } from 'react';
import { FolderKanban, MessageSquare, Search, CheckSquare, X } from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';

export function QuickSearchModal() {
  const { user } = useAuthStore();
  const {
    quickSearchOpen,
    setQuickSearchOpen,
    projects,
    myTasks,
    users,
    selectProject,
    selectTask,
    openDirectChat,
    setActiveNav,
  } = useWorkspaceStore();

  const [query, setQuery] = useState('');

  if (!quickSearchOpen) return null;

  const q = query.trim().toLowerCase();
  const matchedProjects = projects
    .filter((p) => !q || `${p.code} ${p.name} ${p.clientName}`.toLowerCase().includes(q))
    .slice(0, 6);
  const matchedTasks = myTasks
    .filter((t) => !q || t.title.toLowerCase().includes(q))
    .slice(0, 6);
  const matchedUsers = users
    .filter(
      (u) =>
        u.id !== user?.id &&
        u.isActive &&
        (!q || `${u.fullName} ${u.email}`.toLowerCase().includes(q)),
    )
    .slice(0, 6);

  const close = () => {
    setQuery('');
    setQuickSearchOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/40 pt-16 p-4 sm:pt-20"
      onClick={close}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm dự án, task hoặc nhân sự..."
            className="min-w-0 flex-1 text-[14px] text-slate-900 outline-none"
          />
          <button type="button" onClick={close} className="text-slate-400 hover:text-slate-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 space-y-4 overflow-y-auto p-4 text-xs">
          <div>
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Dự án
            </div>
            {matchedProjects.length === 0 ? (
              <div className="text-stone-400">Không có kết quả</div>
            ) : (
              matchedProjects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    selectProject(p.id);
                    close();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-indigo-50/70"
                >
                  <FolderKanban className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="font-mono text-[12px] text-slate-500">{p.code}</span>
                  <span className="font-medium text-slate-900">{p.name}</span>
                </button>
              ))
            )}
          </div>

          <div>
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Task của tôi
            </div>
            {matchedTasks.length === 0 ? (
              <div className="text-stone-400">Không có kết quả</div>
            ) : (
              matchedTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveNav('my-tasks');
                    selectTask(t.id);
                    close();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-indigo-50/70"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="font-medium text-slate-900">{t.title}</span>
                </button>
              ))
            )}
          </div>

          <div>
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Nhắn tin riêng
            </div>
            {matchedUsers.length === 0 ? (
              <div className="text-stone-400">Không có kết quả</div>
            ) : (
              matchedUsers.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    void openDirectChat(u.id);
                    close();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-indigo-50/70"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="font-medium text-slate-900">{u.fullName}</span>
                  <span className="text-slate-400">{u.email}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
