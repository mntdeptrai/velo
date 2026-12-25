import { CheckCheck, Trash2, X } from 'lucide-react';
import { useWorkspaceStore } from '../stores/workspace.store';
import { formatDateTime } from '../lib/workspace';

export function NotificationsDrawer() {
  const {
    notificationsOpen,
    setNotificationsOpen,
    notifications,
    markAllNotificationsRead,
    deleteNotification,
    deleteAllNotifications,
    openNotification,
  } = useWorkspaceStore();

  if (!notificationsOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-[16px] font-semibold text-slate-900">Thông báo &amp; Nhắc tiến độ</h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void markAllNotificationsRead()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[12px] font-medium text-slate-600 hover:bg-slate-100"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Đọc tất cả
            </button>
            {notifications.length > 0 && (
              <button
                type="button"
                title="Xóa tất cả thông báo"
                onClick={() => {
                  if (window.confirm('Bạn có chắc muốn xóa tất cả thông báo?')) {
                    void deleteAllNotifications();
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[12px] font-medium text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotificationsOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-[14px] text-slate-400">Chưa có thông báo nào.</div>
          ) : (
            notifications.map((item) => (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => openNotification(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openNotification(item);
                  }
                }}
                className={`flex w-full cursor-pointer items-start gap-2 px-5 py-3.5 text-left transition hover:bg-slate-50 ${
                  item.isRead ? 'bg-white' : 'bg-indigo-50/50'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-slate-900">{item.title}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatDateTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-slate-600">{item.body}</p>
                </div>
                <button
                  type="button"
                  title="Xóa thông báo"
                  aria-label="Xóa thông báo"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteNotification(item.id);
                  }}
                  className="shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
