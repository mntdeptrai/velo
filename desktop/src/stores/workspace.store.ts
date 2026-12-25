import { create } from 'zustand';
import { api } from '../api/client';
import { connectSocket } from '../api/socket';
import { isAppWindowFocused, notifyDesktop } from '../lib/desktop';
import { recordQuickAccess } from '../lib/workspace';
import type {
  AnalyticsOverview,
  Conversation,
  DailyReportListResponse,
  Message,
  NotificationItem,
  Project,
  ProjectStage,
  ProjectStageLog,
  SupportTicket,
  Task,
  User,
} from '../types/domain';

export type ActiveNav =
  | 'dashboard'
  | 'projects'
  | 'my-tasks'
  | 'tickets'
  | 'dm'
  | 'daily-reports'
  | 'shared-files'
  | 'notifications'
  | 'staff';

interface WorkspaceState {
  activeNav: ActiveNav;
  selectedProjectId: string | null;
  selectedConversationId: string | null;
  selectedTaskId: string | null;
  notificationsOpen: boolean;
  quickSearchOpen: boolean;
  quickTaskOpen: boolean;

  users: User[];
  projects: Project[];
  projectTasks: Record<string, Task[]>;
  projectStageLogs: Record<string, ProjectStageLog[]>;
  myTasks: Task[];
  tickets: SupportTicket[];
  conversations: Conversation[];
  messagesByConversation: Record<string, Message[]>;
  nextCursorByConversation: Record<string, string | null>;
  notifications: NotificationItem[];
  analytics: AnalyticsOverview | null;
  onlineUserIds: string[];
  typingByConversation: Record<string, string[]>;
  dailyReportsByDate: Record<string, DailyReportListResponse>;
  dailyReportRefreshTick: number;
  loadingWorkspace: boolean;
  error: string | null;

  setActiveNav: (nav: ActiveNav) => void;
  selectProject: (projectId: string | null) => void;
  selectConversation: (conversationId: string | null) => void;
  selectTask: (taskId: string | null) => void;
  setNotificationsOpen: (open: boolean) => void;
  setQuickSearchOpen: (open: boolean) => void;
  setQuickTaskOpen: (open: boolean) => void;

  reset: () => void;
  bootstrap: () => Promise<void>;
  reloadAll: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  refreshUsers: () => Promise<void>;
  refreshAnalytics: () => Promise<void>;
  loadProjectDetail: (projectId: string) => Promise<void>;
  loadMyTasks: () => Promise<void>;
  loadTickets: () => Promise<void>;
  setDailyReportCache: (date: string, data: DailyReportListResponse) => void;
  loadMessages: (conversationId: string) => Promise<void>;
  loadOlderMessages: (conversationId: string) => Promise<void>;
  upsertMessage: (message: Message) => void;
  markConversationReadLocal: (conversationId: string) => void;
  openDirectChat: (targetUserId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
  deleteAllNotifications: () => Promise<void>;
  openNotification: (item: NotificationItem) => void;
  bindRealtime: (currentUserId: string) => () => void;
}

const initialWorkspaceData = {
  activeNav: 'projects' as ActiveNav,
  selectedProjectId: null as string | null,
  selectedConversationId: null as string | null,
  selectedTaskId: null as string | null,
  notificationsOpen: false,
  quickSearchOpen: false,
  quickTaskOpen: false,

  users: [] as User[],
  projects: [] as Project[],
  projectTasks: {} as Record<string, Task[]>,
  projectStageLogs: {} as Record<string, ProjectStageLog[]>,
  myTasks: [] as Task[],
  tickets: [] as SupportTicket[],
  conversations: [] as Conversation[],
  messagesByConversation: {} as Record<string, Message[]>,
  nextCursorByConversation: {} as Record<string, string | null>,
  notifications: [] as NotificationItem[],
  analytics: null as AnalyticsOverview | null,
  onlineUserIds: [] as string[],
  typingByConversation: {} as Record<string, string[]>,
  dailyReportsByDate: {} as Record<string, DailyReportListResponse>,
  dailyReportRefreshTick: 0,
  loadingWorkspace: false,
  error: null as string | null,
};

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  ...initialWorkspaceData,

  reset: () => set({ ...initialWorkspaceData }),

  setActiveNav: (nav) => set({ activeNav: nav }),
  selectProject: (projectId) => {
    if (projectId) {
      recordQuickAccess('project', projectId);
    }
    set({ selectedProjectId: projectId, activeNav: 'projects', selectedTaskId: null });
    if (projectId) {
      void get().loadProjectDetail(projectId);
    }
  },
  selectConversation: (conversationId) => {
    set({ selectedConversationId: conversationId, activeNav: 'dm' });
    if (conversationId) {
      void get().loadMessages(conversationId);
    }
  },
  selectTask: (taskId) => set({ selectedTaskId: taskId }),
  setNotificationsOpen: (open) => set({ notificationsOpen: open }),
  setQuickSearchOpen: (open) => set({ quickSearchOpen: open }),
  setQuickTaskOpen: (open) => set({ quickTaskOpen: open }),

  bootstrap: async () => {
    set({ loadingWorkspace: true, error: null });
    try {
      const [users, projects, myTasks, tickets, conversations, notifications, analytics] = await Promise.all([
        api.listUsers(),
        api.listProjects(),
        api.listMyTasks(),
        api.listTickets().catch(() => [] as SupportTicket[]),
        api.listConversations(),
        api.listNotifications(),
        api.getAnalyticsOverview().catch(() => null),
      ]);
      const firstProjectId = get().selectedProjectId ?? projects[0]?.id ?? null;
      set({
        users,
        projects,
        myTasks,
        tickets,
        conversations,
        notifications,
        analytics,
        selectedProjectId: firstProjectId,
        loadingWorkspace: false,
      });
      if (firstProjectId) {
        void get().loadProjectDetail(firstProjectId);
      }
      void api
        .listDailyReports()
        .then((res) => {
          set((state) => ({
            dailyReportsByDate: { ...state.dailyReportsByDate, [res.reportDate]: res },
          }));
        })
        .catch(() => {});
    } catch (err) {
      set({
        loadingWorkspace: false,
        error: err instanceof Error ? err.message : 'Không thể tải dữ liệu workspace',
      });
    }
  },

  reloadAll: async () => {
    const socket = connectSocket();
    if (!socket.connected) {
      socket.connect();
    }
    await get().bootstrap();
    const { selectedConversationId, selectedProjectId } = get();
    if (selectedConversationId) {
      await get().loadMessages(selectedConversationId).catch(() => {});
    }
    if (selectedProjectId) {
      await get().loadProjectDetail(selectedProjectId).catch(() => {});
    }
    set((state) => ({ dailyReportRefreshTick: state.dailyReportRefreshTick + 1 }));
  },

  refreshProjects: async () => {
    const projects = await api.listProjects();
    set((state) => ({
      projects,
      selectedProjectId: projects.some((p) => p.id === state.selectedProjectId)
        ? state.selectedProjectId
        : (projects[0]?.id ?? null),
    }));
  },

  refreshUsers: async () => {
    const users = await api.listUsers();
    set({ users });
    void get().refreshAnalytics();
  },

  refreshAnalytics: async () => {
    try {
      const analytics = await api.getAnalyticsOverview();
      set({ analytics });
    } catch {
    }
  },

  loadProjectDetail: async (projectId) => {
    const [tasks, stageLogs] = await Promise.all([
      api.listProjectTasks(projectId),
      api.listProjectStageLogs(projectId),
    ]);
    set((state) => ({
      projectTasks: { ...state.projectTasks, [projectId]: tasks },
      projectStageLogs: { ...state.projectStageLogs, [projectId]: stageLogs },
    }));

    const project = get().projects.find((p) => p.id === projectId);
    const conv =
      get().conversations.find((c) => c.type === 'project' && c.projectId === projectId) ??
      (project?.conversationId ? { id: project.conversationId } : null);
    if (conv) {
      await get().loadMessages(conv.id);
    }
  },

  loadMyTasks: async () => {
    const myTasks = await api.listMyTasks();
    set({ myTasks });
  },

  loadTickets: async () => {
    const tickets = await api.listTickets();
    set({ tickets });
  },

  setDailyReportCache: (date, data) => {
    set((state) => ({
      dailyReportsByDate: { ...state.dailyReportsByDate, [date]: data },
    }));
  },

  loadMessages: async (conversationId) => {
    const res = await api.listMessages(conversationId);
    set((state) => ({
      messagesByConversation: {
        ...state.messagesByConversation,
        [conversationId]: res.items,
      },
      nextCursorByConversation: {
        ...state.nextCursorByConversation,
        [conversationId]: res.nextCursor,
      },
    }));
  },

  loadOlderMessages: async (conversationId) => {
    const cursor = get().nextCursorByConversation[conversationId];
    if (!cursor) return;
    const res = await api.listMessages(conversationId, cursor);
    set((state) => {
      const existing = state.messagesByConversation[conversationId] ?? [];
      const existingIds = new Set(existing.map((m) => m.id));
      const older = res.items.filter((m) => !existingIds.has(m.id));
      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [conversationId]: [...older, ...existing],
        },
        nextCursorByConversation: {
          ...state.nextCursorByConversation,
          [conversationId]: res.nextCursor,
        },
      };
    });
  },

  upsertMessage: (message) => {
    set((state) => {
      const list = state.messagesByConversation[message.conversationId] ?? [];
      const exists = list.some((m) => m.id === message.id);
      const nextMsgTs = Date.parse(message.createdAt);
      const nextList = exists
        ? list.map((m) => {
            if (m.id === message.id) return message;
            if (message.messageType === 'system' && m.replyToId === message.id && m.replyTo) {
              return { ...m, replyTo: { ...m.replyTo, content: message.content } };
            }
            return m;
          })
        : [...list, message];
      return {
        messagesByConversation: {
          ...state.messagesByConversation,
          [message.conversationId]: nextList,
        },
        conversations: state.conversations.map((c) => {
          if (c.id !== message.conversationId) return c;
          const prevTs = c.lastMessageAt ? Date.parse(c.lastMessageAt) : 0;
          if (!Number.isNaN(nextMsgTs) && nextMsgTs > prevTs) {
            return { ...c, lastMessageAt: message.createdAt };
          }
          return c;
        }),
      };
    });
  },

  markConversationReadLocal: (conversationId) => {
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId ? { ...c, unreadCount: 0 } : c,
      ),
    }));
  },

  openDirectChat: async (targetUserId) => {
    recordQuickAccess('dm', targetUserId);
    const existing = get().conversations.find(
      (c) =>
        c.type === 'direct' &&
        c.participants.some((p) => p.userId === targetUserId),
    );
    if (existing) {
      set({ selectedConversationId: existing.id, activeNav: 'dm' });
      void get().loadMessages(existing.id).catch(() => {});
      return;
    }

    set({ activeNav: 'dm' });
    const conv = await api.openDirectConversation(targetUserId);
    set((state) => ({
      conversations: state.conversations.some((c) => c.id === conv.id)
        ? state.conversations
        : [conv, ...state.conversations],
      selectedConversationId: conv.id,
      activeNav: 'dm',
    }));
    void get().loadMessages(conv.id).catch(() => {});
  },

  markNotificationRead: async (notificationId) => {
    await api.markNotificationRead(notificationId);
    set((state) => ({
      notifications: state.notifications.map((n) =>
        n.id === notificationId ? { ...n, isRead: true } : n,
      ),
    }));
  },

  markAllNotificationsRead: async () => {
    await api.markAllNotificationsRead();
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
    }));
  },

  deleteNotification: async (notificationId) => {
    await api.deleteNotification(notificationId);
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== notificationId),
    }));
  },

  deleteAllNotifications: async () => {
    await api.deleteAllNotifications();
    set({ notifications: [] });
  },

  openNotification: (item) => {
    const state = get();
    if (!item.isRead) void state.markNotificationRead(item.id);
    if (item.referenceId === 'dashboard') {
      state.setActiveNav('dashboard');
    } else if (item.referenceId === 'my-tasks') {
      state.setActiveNav('my-tasks');
    } else if (item.referenceId === 'daily-reports') {
      state.setActiveNav('daily-reports');
    } else if (item.referenceId === 'tickets') {
      state.setActiveNav('tickets');
    } else if (item.referenceType === 'project') {
      state.selectProject(item.referenceId);
    } else if (item.referenceType === 'message') {
      state.selectConversation(item.referenceId);
    } else if (item.referenceType === 'task') {
      if (state.myTasks.some((t) => t.id === item.referenceId)) {
        state.setActiveNav('my-tasks');
        state.selectTask(item.referenceId);
      } else {
        const matchedEntry = Object.entries(state.projectTasks).find(([, tasks]) =>
          tasks.some((t) => t.id === item.referenceId),
        );
        if (matchedEntry) {
          state.selectProject(matchedEntry[0]);
          state.selectTask(item.referenceId);
        } else {
          state.setActiveNav('my-tasks');
          void state.loadMyTasks().then(() => get().selectTask(item.referenceId));
        }
      }
    }
    state.setNotificationsOpen(false);
  },

  bindRealtime: (currentUserId) => {
    const socket = connectSocket();
    const recentTaskNotifies = new Map<string, number>();

    const shouldNotifyTask = (taskId: string) => {
      const now = Date.now();
      for (const [id, ts] of recentTaskNotifies.entries()) {
        if (now - ts > 10_000) {
          recentTaskNotifies.delete(id);
        }
      }
      if (recentTaskNotifies.has(taskId)) return false;
      recentTaskNotifies.set(taskId, now);
      return true;
    };

    const onPresenceUpdate = (payload: { onlineUserIds: string[] }) => {
      set({ onlineUserIds: payload.onlineUserIds });
    };

    const onNewMessage = (message: Message) => {
      get().upsertMessage(message);
      if (message.senderId === currentUserId) {
        get().markConversationReadLocal(message.conversationId);
        return;
      }

      const state = get();
      const activeProject = state.projects.find((p) => p.id === state.selectedProjectId);
      const activeProjectConvId =
        state.conversations.find(
          (c) => c.type === 'project' && c.projectId === state.selectedProjectId,
        )?.id ?? activeProject?.conversationId;

      const viewingDm = state.activeNav === 'dm' && state.selectedConversationId === message.conversationId;
      const viewingProjectChat =
        state.activeNav === 'projects' && activeProjectConvId === message.conversationId;
      const isActivelyReading = isAppWindowFocused() && (viewingDm || viewingProjectChat);

      if (!isActivelyReading) {
        void notifyDesktop(`Tin nhắn từ ${message.sender.fullName}`, message.content);
        const exists = state.conversations.some((c) => c.id === message.conversationId);
        if (exists) {
          set((prev) => ({
            conversations: prev.conversations.map((c) =>
              c.id === message.conversationId
                ? {
                    ...c,
                    unreadCount: (c.unreadCount ?? 0) + 1,
                    lastMessageAt: message.createdAt,
                  }
                : c,
            ),
          }));
        } else {
          void api
            .listConversations()
            .then((conversations) => set({ conversations }))
            .catch(() => {});
        }
      }
    };

    const onMessageReactionUpdated = (message: Message) => {
      get().upsertMessage(message);
    };

    const onTypingStart = (payload: { conversationId: string; userName: string }) => {
      set((state) => {
        const current = state.typingByConversation[payload.conversationId] ?? [];
        if (current.includes(payload.userName)) return state;
        return {
          typingByConversation: {
            ...state.typingByConversation,
            [payload.conversationId]: [...current, payload.userName],
          },
        };
      });
    };

    const onTypingStop = (payload: { conversationId: string; userName: string }) => {
      set((state) => ({
        typingByConversation: {
          ...state.typingByConversation,
          [payload.conversationId]: (state.typingByConversation[payload.conversationId] ?? []).filter(
            (name) => name !== payload.userName,
          ),
        },
      }));
    };

    const onProjectStageUpdated = (payload: {
      projectId: string;
      currentStage: ProjectStage;
      progressPercent?: number;
    }) => {
      set((state) => ({
        projects: state.projects.map((p) =>
          p.id === payload.projectId
            ? {
                ...p,
                currentStage: payload.currentStage,
                progressPercent: payload.progressPercent ?? p.progressPercent,
                updatedAt: new Date().toISOString(),
              }
            : p,
        ),
      }));
      if (get().selectedProjectId === payload.projectId) {
        void api.listProjectStageLogs(payload.projectId).then((logs) => {
          set((state) => ({
            projectStageLogs: { ...state.projectStageLogs, [payload.projectId]: logs },
          }));
        });
      }
      void get().refreshAnalytics();
    };

    const onProjectDeleted = (payload: { projectId: string }) => {
      set((state) => {
        const remaining = state.projects.filter((p) => p.id !== payload.projectId);
        return {
          projects: remaining,
          selectedProjectId:
            state.selectedProjectId === payload.projectId
              ? (remaining[0]?.id ?? null)
              : state.selectedProjectId,
        };
      });
      void get().refreshAnalytics();
    };

    const onTaskAssigned = (payload: { task: Task }) => {
      void get().loadMyTasks();
      void get().refreshAnalytics();
      if (get().selectedProjectId === payload.task.projectId) {
        void get().loadProjectDetail(payload.task.projectId);
      }
      if (shouldNotifyTask(payload.task.id)) {
        const body = payload.task.projectCode
          ? `${payload.task.title} (${payload.task.projectCode})`
          : payload.task.title;
        void notifyDesktop('Bạn được giao task mới', body);
      }
    };

    const onTaskUpdated = (payload: { projectId: string }) => {
      void get().refreshProjects();
      void get().loadMyTasks();
      void get().refreshAnalytics();
      if (get().selectedProjectId === payload.projectId) {
        void get().loadProjectDetail(payload.projectId);
      }
    };

    const onProgressReminder = (notification: NotificationItem) => {
      set((state) => ({
        notifications: [notification, ...state.notifications],
      }));
      if (notification.type === 'task_assigned' && !shouldNotifyTask(notification.referenceId)) {
        return;
      }
      void notifyDesktop(notification.title, notification.body);
    };

    const onUsersUpdated = () => {
      void get().refreshUsers();
    };

    const onMessagesRead = (payload: {
      conversationId: string;
      userId: string;
      lastReadMessageId: string;
    }) => {
      set((state) => ({
        conversations: state.conversations.map((c) => {
          if (c.id !== payload.conversationId) return c;
          return {
            ...c,
            unreadCount: payload.userId === currentUserId ? 0 : c.unreadCount,
            participants: c.participants.map((p) =>
              p.userId === payload.userId
                ? { ...p, lastReadMessageId: payload.lastReadMessageId }
                : p,
            ),
          };
        }),
      }));
    };

    const onNotificationRead = (payload: { notificationId: string }) => {
      set((state) => ({
        notifications: state.notifications.map((n) =>
          n.id === payload.notificationId ? { ...n, isRead: true } : n,
        ),
      }));
    };

    const onNotificationsReadAll = () => {
      set((state) => ({
        notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
      }));
    };

    const onNotificationDeleted = (payload: { notificationId: string }) => {
      set((state) => ({
        notifications: state.notifications.filter((n) => n.id !== payload.notificationId),
      }));
    };

    const onNotificationsDeletedAll = () => {
      set({ notifications: [] });
    };

    let hasConnectedOnce = false;
    const onSocketConnect = () => {
      if (!hasConnectedOnce) {
        hasConnectedOnce = true;
        return;
      }
      void Promise.all([api.listConversations(), api.listNotifications()])
        .then(([conversations, notifications]) => {
          set({ conversations, notifications });
        })
        .catch(() => {});
    };

    const onDailyReportSubmitted = () => {
      set((state) => ({ dailyReportRefreshTick: state.dailyReportRefreshTick + 1 }));
      void get().refreshAnalytics();
    };

    const onTicketUpdated = () => {
      void get().loadTickets();
      void get().refreshAnalytics();
    };

    socket.on('connect', onSocketConnect);
    socket.on('presence_update', onPresenceUpdate);
    socket.on('new_message', onNewMessage);
    socket.on('messages_read', onMessagesRead);
    socket.on('message_reaction_updated', onMessageReactionUpdated);
    socket.on('typing_start', onTypingStart);
    socket.on('typing_stop', onTypingStop);
    socket.on('project_stage_updated', onProjectStageUpdated);
    socket.on('project_deleted', onProjectDeleted);
    socket.on('task_assigned', onTaskAssigned);
    socket.on('task_updated', onTaskUpdated);
    socket.on('progress_reminder', onProgressReminder);
    socket.on('notification_read', onNotificationRead);
    socket.on('notifications_read_all', onNotificationsReadAll);
    socket.on('notification_deleted', onNotificationDeleted);
    socket.on('notifications_deleted_all', onNotificationsDeletedAll);
    socket.on('users_updated', onUsersUpdated);
    socket.on('daily_report_submitted', onDailyReportSubmitted);
    socket.on('ticket_updated', onTicketUpdated);

    return () => {
      socket.off('connect', onSocketConnect);
      socket.off('presence_update', onPresenceUpdate);
      socket.off('new_message', onNewMessage);
      socket.off('messages_read', onMessagesRead);
      socket.off('message_reaction_updated', onMessageReactionUpdated);
      socket.off('typing_start', onTypingStart);
      socket.off('typing_stop', onTypingStop);
      socket.off('project_stage_updated', onProjectStageUpdated);
      socket.off('project_deleted', onProjectDeleted);
      socket.off('task_assigned', onTaskAssigned);
      socket.off('task_updated', onTaskUpdated);
      socket.off('progress_reminder', onProgressReminder);
      socket.off('notification_read', onNotificationRead);
      socket.off('notifications_read_all', onNotificationsReadAll);
      socket.off('notification_deleted', onNotificationDeleted);
      socket.off('notifications_deleted_all', onNotificationsDeletedAll);
      socket.off('users_updated', onUsersUpdated);
      socket.off('daily_report_submitted', onDailyReportSubmitted);
      socket.off('ticket_updated', onTicketUpdated);
    };
  },
}));
