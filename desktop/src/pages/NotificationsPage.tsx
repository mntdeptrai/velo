import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  AtSign,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckSquare,
  ClipboardList,
  GitBranch,
  Trash2,
} from 'lucide-react';
import { useWorkspaceStore } from '../stores/workspace.store';
import type { NotificationItem, NotificationType } from '../types/domain';

type FilterTab = 'all' | 'unread' | 'task_assigned' | 'reminders' | 'mention';

function getDayBucket(iso: string): 'today' | 'yesterday' | 'older' {
  const date = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const ts = date.getTime();
  if (ts >= startOfToday) return 'today';
  if (ts >= startOfYesterday) return 'yesterday';
  return 'older';
}

function formatNotificationTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

function getTypeMeta(type: NotificationType, referenceId: string) {
  if (referenceId === 'daily-reports') {
    return {
      label: 'Báo cáo ngày',
      icon: ClipboardList,
      badgeClass: 'bg-emerald-50 text-emerald-700',
      iconWrapClass: 'bg-emerald-100 text-emerald-700',
    };
  }
  switch (type) {
    case 'task_assigned':
      return {
        label: 'Giao việc',
        icon: CheckSquare,
        badgeClass: 'bg-indigo-50 text-indigo-700',
        iconWrapClass: 'bg-indigo-100 text-indigo-700',
      };
    case 'mention':
      return {
        label: '@Nhắc tên',
        icon: AtSign,
        badgeClass: 'bg-sky-50 text-sky-700',
        iconWrapClass: 'bg-sky-100 text-sky-700',
      };
    case 'overdue':
      return {
        label: 'Quá hạn',
        icon: AlertTriangle,
        badgeClass: 'bg-rose-50 text-rose-700',
        iconWrapClass: 'bg-rose-100 text-rose-700',
      };
    case 'deadline_soon':
      return {
        label: 'Sắp đến hạn',
        icon: CalendarClock,
        badgeClass: 'bg-amber-50 text-amber-700',
        iconWrapClass: 'bg-amber-100 text-amber-700',
      };
    case 'stage_changed':
      return {
        label: 'Chuyển giai đoạn',
        icon: GitBranch,
        badgeClass: 'bg-violet-50 text-violet-700',
        iconWrapClass: 'bg-violet-100 text-violet-700',
      };
    default:
      return {
        label: 'Nhắc việc',
        icon: Bell,
        badgeClass: 'bg-slate-100 text-slate-700',
        iconWrapClass: 'bg-slate-200/80 text-slate-700',
      };
  }
}

export function NotificationsPage() {
  const {
    notifications,
    markAllNotificationsRead,
    markNotificationRead,
    deleteNotification,
    deleteAllNotifications,
    openNotification,
  } = useWorkspaceStore();
  const [filter, setFilter] = useState<FilterTab>('all');

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications],
  );

  const filtered = useMemo(() => {
    return notifications.filter((item) => {
      if (filter === 'unread') return !item.isRead;
      if (filter === 'task_assigned') return item.type === 'task_assigned';
      if (filter === 'mention') return item.type === 'mention';
      if (filter === 'reminders') {
        return (
          item.type === 'deadline_soon' ||
          item.type === 'overdue' ||
          item.type === 'daily_digest' ||
          item.type === 'stage_changed'
        );
      }
      return true;
    });
  }, [notifications, filter]);

  const grouped = useMemo(() => {
    const groups: { key: 'today' | 'yesterday' | 'older'; title: string; items: NotificationItem[] }[] = [
      { key: 'today', title: 'Hôm nay', items: [] },
      { key: 'yesterday', title: 'Hôm qua', items: [] },
      { key: 'older', title: 'Trước đó', items: [] },
    ];
    for (const item of filtered) {
      const bucket = getDayBucket(item.createdAt);
      const target = groups.find((g) => g.key === bucket);
      if (target) target.items.push(item);
    }
    return groups.filter((g) => g.items.length > 0);
  }, [filtered]);

  const tabs: { id: FilterTab; label: string; count?: number }[] = [
    { id: 'all', label: 'Tất cả', count: notifications.length },
    { id: 'unread', label: 'Chưa đọc', count: unreadCount },
    { id: 'task_assigned', label: 'Giao việc' },
    { id: 'reminders', label: 'Nhắc việc & Hạn' },
    { id: 'mention', label: '@Nhắc tên' },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden bg-slate-50">
      <header className="shrink-0 border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[18px] font-semibold text-slate-900">Thông báo</h1>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                    {unreadCount} chưa đọc
                  </span>
                )}
              </div>
              <p className="text-[12.5px] text-slate-500">
                Theo dõi giao việc, nhắc tiến độ, báo cáo hằng ngày và lượt nhắc tên.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
              >
                <CheckCheck className="h-4 w-4" />
                Đánh dấu tất cả đã đọc
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('Bạn có chắc muốn xóa tất cả thông báo?')) {
                    void deleteAllNotifications();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-medium text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-4 w-4" />
                Xóa tất cả
              </button>
            )}
          </div>
        </div>

        <div className="mx-auto mt-3.5 flex max-w-4xl flex-wrap items-center gap-1.5">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    {tab.count > 99 ? '99+' : tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-4xl">
          {grouped.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                <Bell className="h-6 w-6" />
              </div>
              <p className="mt-3 text-[15px] font-semibold text-slate-700">
                {filter === 'unread' ? 'Bạn đã đọc hết thông báo' : 'Chưa có thông báo nào'}
              </p>
              <p className="mt-1 text-[13px] text-slate-400">
                Thông báo mới về dự án, công việc và tin nhắn sẽ hiển thị tại đây.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {grouped.map((group) => (
                <section key={group.key}>
                  <h2 className="mb-2.5 px-1 text-[11.5px] font-semibold uppercase tracking-wider text-slate-400">
                    {group.title} ({group.items.length})
                  </h2>
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                    {group.items.map((item) => {
                      const meta = getTypeMeta(item.type, item.referenceId);
                      const Icon = meta.icon;
                      return (
                        <div
                          key={item.id}
                          onClick={() => openNotification(item)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openNotification(item);
                            }
                          }}
                          className={`flex cursor-pointer items-start gap-3.5 px-4 py-3.5 transition hover:bg-slate-50 ${
                            item.isRead ? 'bg-white' : 'bg-indigo-50/35'
                          }`}
                        >
                          <div
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.iconWrapClass}`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-[14px] ${
                                  item.isRead
                                    ? 'font-medium text-slate-700'
                                    : 'font-semibold text-slate-900'
                                }`}
                              >
                                {item.title}
                              </span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <p className="mt-1 text-[13px] leading-relaxed text-slate-600">
                              {item.body}
                            </p>
                            <div className="mt-1.5 text-[11.5px] text-slate-400">
                              {formatNotificationTime(item.createdAt)}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {!item.isRead && (
                              <>
                                <button
                                  type="button"
                                  title="Đánh dấu đã đọc"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void markNotificationRead(item.id);
                                  }}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11.5px] font-medium text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700"
                                >
                                  Đã đọc
                                </button>
                                <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
                              </>
                            )}
                            <button
                              type="button"
                              title="Xóa thông báo"
                              aria-label="Xóa thông báo"
                              onClick={(e) => {
                                e.stopPropagation();
                                void deleteNotification(item.id);
                              }}
                              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
