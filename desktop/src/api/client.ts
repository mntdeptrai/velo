import type {
  AnalyticsOverview,
  Conversation,
  DailyReport,
  DailyReportAttachment,
  DailyReportListResponse,
  Message,
  NotificationItem,
  Project,
  ProjectRole,
  ProjectStage,
  ProjectStageLog,
  SharedBreadcrumb,
  SharedFile,
  SharedFolder,
  SupportTicket,
  SystemRole,
  Task,
  TaskAssigneeRole,
  TaskAttachment,
  TaskPriority,
  TaskStatus,
  TicketAttachment,
  TicketStatus,
  User,
} from '../types/domain';

const PRIMARY_API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(
  /\/+$/,
  '',
);
const FALLBACK_API_BASE = (import.meta.env.VITE_FALLBACK_API_URL || '').trim().replace(/\/+$/, '');

let activeApiBase = PRIMARY_API_BASE;
let fallbackActivatedAt = 0;
let authToken: string | null = localStorage.getItem('velo_token');

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export function isUsingFallbackBackend(): boolean {
  return Boolean(FALLBACK_API_BASE) && activeApiBase === FALLBACK_API_BASE;
}

function shouldRetryWithFallback(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function toFriendlyNetworkError(err: unknown): Error {
  if (err instanceof ApiError) return err;
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new Error('Kết nối tới máy chủ bị gián đoạn (timeout), vui lòng thử lại');
  }
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes('abort') || msg.includes('failed to fetch') || msg.includes('load failed')) {
      return new Error('Không thể kết nối tới máy chủ, vui lòng kiểm tra mạng hoặc bấm Tải lại');
    }
    return err;
  }
  return new Error('Không thể kết nối tới máy chủ, vui lòng thử lại');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function tryOnce(path: string, init: RequestInit): Promise<Response> {
  const isUpload = init.body instanceof FormData;
  const primaryTimeoutMs = isUpload ? 60_000 : FALLBACK_API_BASE ? 6_000 : 15_000;
  const fallbackTimeoutMs = isUpload ? 60_000 : 12_000;

  if (
    FALLBACK_API_BASE &&
    activeApiBase === FALLBACK_API_BASE &&
    Date.now() - fallbackActivatedAt > 120_000
  ) {
    activeApiBase = PRIMARY_API_BASE;
  }

  const alternateBase =
    FALLBACK_API_BASE && activeApiBase !== FALLBACK_API_BASE
      ? FALLBACK_API_BASE
      : activeApiBase === FALLBACK_API_BASE
        ? PRIMARY_API_BASE
        : '';

  try {
    const response = await fetchWithTimeout(`${activeApiBase}${path}`, init, primaryTimeoutMs);
    if (alternateBase && shouldRetryWithFallback(response.status)) {
      activeApiBase = alternateBase;
      if (alternateBase === FALLBACK_API_BASE) fallbackActivatedAt = Date.now();
      return fetchWithTimeout(`${alternateBase}${path}`, init, fallbackTimeoutMs);
    }
    return response;
  } catch (err) {
    if (alternateBase) {
      activeApiBase = alternateBase;
      if (alternateBase === FALLBACK_API_BASE) fallbackActivatedAt = Date.now();
      return fetchWithTimeout(`${alternateBase}${path}`, init, fallbackTimeoutMs);
    }
    throw err;
  }
}

async function fetchEndpoint(path: string, init: RequestInit): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 3 : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await tryOnce(path, init);
      if (attempt < maxAttempts - 1 && shouldRetryWithFallback(response.status)) {
        await delay(700 * (attempt + 1));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts - 1) {
        await delay(700 * (attempt + 1));
        continue;
      }
    }
  }

  throw toFriendlyNetworkError(lastError);
}

async function fetchAttachmentResponse(url: string, headers: Headers): Promise<Response> {
  const buildFallbackUrl = () => {
    if (!FALLBACK_API_BASE) return null;
    try {
      const target = new URL(url);
      const fallback = new URL(FALLBACK_API_BASE);
      if (target.origin === fallback.origin) return null;
      return `${fallback.origin}${target.pathname}${target.search}`;
    } catch {
      return null;
    }
  };

  try {
    const response = await fetch(url, { headers });
    if (shouldRetryWithFallback(response.status)) {
      const fallbackUrl = buildFallbackUrl();
      if (fallbackUrl) {
        return fetch(fallbackUrl, { headers });
      }
    }
    return response;
  } catch (err) {
    const fallbackUrl = buildFallbackUrl();
    if (fallbackUrl) {
      return fetch(fallbackUrl, { headers });
    }
    throw err;
  }
}

export function setAuthToken(token: string | null): void {
  authToken = token;
  if (token) {
    localStorage.setItem('velo_token', token);
  } else {
    localStorage.removeItem('velo_token');
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const response = await fetchEndpoint(path, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string; message?: string };
      message = body.error || body.message || message;
    } catch {
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const json = (await response.json()) as { data?: T } & T;
  return (json.data !== undefined ? json.data : json) as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: () => request<User>('/auth/me'),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  listUsers: () => request<User[]>('/users'),

  createUser: (payload: {
    fullName: string;
    email: string;
    password: string;
    systemRole: SystemRole;
  }) =>
    request<User>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (
    userId: string,
    payload: Partial<Pick<User, 'fullName' | 'systemRole' | 'isActive'>>,
  ) =>
    request<User>(`/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  resetUserPassword: (userId: string, newPassword: string) =>
    request<User>(`/users/${userId}/password`, {
      method: 'PATCH',
      body: JSON.stringify({ newPassword }),
    }),

  deleteUser: (userId: string) =>
    request<void>(`/users/${userId}`, { method: 'DELETE' }),

  listProjects: () => request<Project[]>('/projects'),

  createProject: (payload: {
    code?: string;
    name: string;
    clientName: string;
    description?: string;
    deadline?: string | null;
  }) =>
    request<Project>('/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProject: (
    projectId: string,
    payload: Partial<Pick<Project, 'name' | 'clientName' | 'description' | 'deadline'>>,
  ) =>
    request<Project>(`/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteProject: (projectId: string) =>
    request<void>(`/projects/${projectId}`, { method: 'DELETE' }),

  addProjectMember: (projectId: string, userId: string, projectRole: ProjectRole) =>
    request<Project>(`/projects/${projectId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId, projectRole }),
    }),

  updateProjectMemberRole: (projectId: string, userId: string, projectRole: ProjectRole) =>
    request<Project>(`/projects/${projectId}/members/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ projectRole }),
    }),

  removeProjectMember: (projectId: string, userId: string) =>
    request<Project>(`/projects/${projectId}/members/${userId}`, { method: 'DELETE' }),

  updateProjectStage: (projectId: string, toStage: ProjectStage, note?: string) =>
    request<Project>(`/projects/${projectId}/stage`, {
      method: 'PATCH',
      body: JSON.stringify({ toStage, note }),
    }),

  listProjectStageLogs: (projectId: string) =>
    request<ProjectStageLog[]>(`/projects/${projectId}/stage-logs`),

  listProjectTasks: (projectId: string) => request<Task[]>(`/projects/${projectId}/tasks`),

  listMyTasks: (params?: { priority?: TaskPriority; status?: TaskStatus }) => {
    const query = new URLSearchParams();
    if (params?.priority) query.set('priority', params.priority);
    if (params?.status) query.set('status', params.status);
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request<Task[]>(`/tasks/my-tasks${suffix}`);
  },

  createTask: (
    projectId: string,
    payload: {
      stage: ProjectStage;
      title: string;
      description?: string;
      priority: TaskPriority;
      estimateHours: number;
      deadline?: string | null;
      assignees: { userId: string; role: TaskAssigneeRole }[];
    },
  ) =>
    request<Task>(`/projects/${projectId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTask: (
    taskId: string,
    payload: Partial<{
      title: string;
      description: string | null;
      stage: ProjectStage;
      priority: TaskPriority;
      status: TaskStatus;
      estimateHours: number;
      progressPercent: number;
      deadline: string | null;
    }>,
  ) =>
    request<Task>(`/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteTask: (taskId: string) => request<void>(`/tasks/${taskId}`, { method: 'DELETE' }),

  listTaskAttachments: (taskId: string) =>
    request<TaskAttachment[]>(`/tasks/${taskId}/attachments`),

  uploadTaskAttachment: (taskId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<TaskAttachment>(`/tasks/${taskId}/attachments`, {
      method: 'POST',
      body: form,
    });
  },

  deleteTaskAttachment: (taskId: string, attachmentId: string) =>
    request<void>(`/tasks/${taskId}/attachments/${attachmentId}`, { method: 'DELETE' }),

  listConversations: () => request<Conversation[]>('/conversations'),

  openDirectConversation: (targetUserId: string) =>
    request<Conversation>('/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    }),

  listMessages: (conversationId: string, cursor?: string) =>
    request<{ items: Message[]; nextCursor: string | null }>(
      `/conversations/${conversationId}/messages${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    ),

  sendMessage: (conversationId: string, content: string, replyToId?: string | null) =>
    request<Message>(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, replyToId }),
    }),

  uploadAttachment: (conversationId: string, file: File, content?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (content) form.append('content', content);
    return request<Message>(`/conversations/${conversationId}/attachments`, {
      method: 'POST',
      body: form,
    });
  },

  fetchAttachmentBlobUrl: async (url: string): Promise<string> => {
    const headers = new Headers();
    if (authToken) {
      headers.set('Authorization', `Bearer ${authToken}`);
    }
    const response = await fetchAttachmentResponse(url, headers);
    if (!response.ok) {
      if (response.status === 410) {
        throw new Error('Tệp đã hết hạn trên máy chủ');
      }
      throw new Error(`Không thể tải tệp đính kèm (HTTP ${response.status})`);
    }
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  },

  fetchAttachmentBytes: async (url: string): Promise<Uint8Array> => {
    const headers = new Headers();
    if (authToken) {
      headers.set('Authorization', `Bearer ${authToken}`);
    }
    const response = await fetchAttachmentResponse(url, headers);
    if (!response.ok) {
      if (response.status === 410) {
        throw new Error('Tệp đã hết hạn trên máy chủ');
      }
      throw new Error(`Không thể tải tệp đính kèm (HTTP ${response.status})`);
    }
    const buf = await response.arrayBuffer();
    return new Uint8Array(buf);
  },

  markConversationRead: (conversationId: string, lastReadMessageId: string) =>
    request<void>(`/conversations/${conversationId}/read`, {
      method: 'PATCH',
      body: JSON.stringify({ lastReadMessageId }),
    }),

  convertMessageToTask: (
    messageId: string,
    payload: {
      stage: ProjectStage;
      title: string;
      priority: TaskPriority;
      estimateHours: number;
      deadline?: string | null;
      ownerId: string;
    },
  ) =>
    request<{ task: Task; message: Message }>(`/messages/${messageId}/convert-to-task`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleReaction: (messageId: string, emoji: string) =>
    request<Message>(`/messages/${messageId}/reactions`, {
      method: 'POST',
      body: JSON.stringify({ emoji }),
    }),

  togglePinMessage: (messageId: string) =>
    request<Message>(`/messages/${messageId}/pin`, { method: 'PATCH' }),

  recallMessage: (messageId: string) =>
    request<Message>(`/messages/${messageId}/recall`, { method: 'PATCH' }),

  listNotifications: () => request<NotificationItem[]>('/notifications'),

  markNotificationRead: (notificationId: string) =>
    request<void>(`/notifications/${notificationId}/read`, { method: 'PATCH' }),

  markAllNotificationsRead: () =>
    request<void>('/notifications/read-all', { method: 'PATCH' }),

  deleteNotification: (notificationId: string) =>
    request<void>(`/notifications/${notificationId}`, { method: 'DELETE' }),

  deleteAllNotifications: () =>
    request<void>('/notifications', { method: 'DELETE' }),

  getAnalyticsOverview: () => request<AnalyticsOverview>('/analytics/overview'),

  listDailyReports: (params?: { date?: string; userId?: string }) => {
    const query = new URLSearchParams();
    if (params?.date) query.set('date', params.date);
    if (params?.userId) query.set('userId', params.userId);
    const qs = query.toString();
    return request<DailyReportListResponse>(`/daily-reports${qs ? `?${qs}` : ''}`);
  },

  upsertDailyReport: (payload: {
    reportDate?: string;
    completedWork: string;
    nextPlan?: string;
    blockers?: string;
    attachments?: DailyReportAttachment[];
  }) =>
    request<DailyReport>('/daily-reports', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  uploadDailyReportAttachment: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<DailyReportAttachment>('/daily-reports/attachments', {
      method: 'POST',
      body: form,
    });
  },

  listTickets: (params?: { status?: TicketStatus; assigneeId?: string }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.assigneeId) query.set('assigneeId', params.assigneeId);
    const qs = query.toString();
    return request<SupportTicket[]>(`/tickets${qs ? `?${qs}` : ''}`);
  },

  createTicket: (payload: {
    customerName: string;
    customerContact?: string;
    title: string;
    description?: string;
    priority: TaskPriority;
    deadline?: string | null;
    assigneeId: string;
  }) =>
    request<SupportTicket>('/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTicketStatus: (ticketId: string, status: 'open' | 'in_progress') =>
    request<SupportTicket>(`/tickets/${ticketId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  closeTicket: (
    ticketId: string,
    payload: {
      resolutionReport: string;
      attachments?: TicketAttachment[];
    },
  ) =>
    request<SupportTicket>(`/tickets/${ticketId}/close`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTicket: (ticketId: string) =>
    request<void>(`/tickets/${ticketId}`, { method: 'DELETE' }),

  uploadTicketAttachment: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<TicketAttachment>('/tickets/attachments', {
      method: 'POST',
      body: form,
    });
  },

  listSharedFolders: (params?: { parentId?: string | null; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.parentId) query.set('parentId', params.parentId);
    if (params?.search?.trim()) query.set('search', params.search.trim());
    const qs = query.toString();
    return request<SharedFolder[]>(`/shared-folders${qs ? `?${qs}` : ''}`);
  },

  getSharedFolderBreadcrumbs: (folderId: string) =>
    request<SharedBreadcrumb[]>(`/shared-folders/${folderId}/breadcrumbs`),

  createSharedFolder: (payload: { name: string; parentId?: string | null }) =>
    request<SharedFolder>('/shared-folders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  renameSharedFolder: (folderId: string, name: string) =>
    request<SharedFolder>(`/shared-folders/${folderId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  deleteSharedFolder: (folderId: string) =>
    request<void>(`/shared-folders/${folderId}`, { method: 'DELETE' }),

  listSharedFiles: (params?: { folderId?: string | null; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.folderId) query.set('folderId', params.folderId);
    if (params?.search?.trim()) query.set('search', params.search.trim());
    const qs = query.toString();
    return request<SharedFile[]>(`/shared-files${qs ? `?${qs}` : ''}`);
  },

  uploadSharedFile: (
    file: File,
    options?: { folderId?: string | null; description?: string },
    onProgress?: (percent: number) => void,
  ): Promise<SharedFile> => {
    const form = new FormData();
    form.append('file', file);
    if (options?.folderId) form.append('folderId', options.folderId);
    if (options?.description?.trim()) form.append('description', options.description.trim());

    return new Promise<SharedFile>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${activeApiBase}/shared-files`);
      xhr.timeout = 30 * 60 * 1000;
      if (authToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
      }

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const parsed = xhr.responseText
            ? (JSON.parse(xhr.responseText) as { data?: SharedFile; error?: string })
            : {};
          if (xhr.status >= 200 && xhr.status < 300 && parsed.data) {
            resolve(parsed.data);
          } else {
            reject(new ApiError(parsed.error || `Tải lên thất bại (${xhr.status})`, xhr.status));
          }
        } catch {
          reject(new ApiError(`Tải lên thất bại (${xhr.status})`, xhr.status));
        }
      };

      xhr.onerror = () => {
        reject(new Error('Không thể kết nối tới máy chủ để tải tệp lên'));
      };

      xhr.ontimeout = () => {
        reject(new Error('Quá thời gian tải tệp lên, vui lòng thử lại'));
      };

      xhr.send(form);
    });
  },

  updateSharedFile: (
    fileId: string,
    payload: { fileName?: string; description?: string },
  ) =>
    request<SharedFile>(`/shared-files/${fileId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSharedFile: (fileId: string) =>
    request<void>(`/shared-files/${fileId}`, { method: 'DELETE' }),
};
