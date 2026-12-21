export type SystemRole = 'boss' | 'staff';
export type ProjectRole = 'lead' | 'member';
export type ProjectStage =
  | 'survey'
  | 'quotation'
  | 'implementation'
  | 'testing'
  | 'review'
  | 'completed';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'done';
export type TaskAssigneeRole = 'owner' | 'collaborator' | 'reviewer';
export type MessageType = 'text' | 'file' | 'image' | 'task_card' | 'system';
export type NotificationType =
  | 'task_assigned'
  | 'stage_changed'
  | 'mention'
  | 'deadline_soon'
  | 'overdue'
  | 'daily_digest';

export interface User {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  systemRole: SystemRole;
  isActive: boolean;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  projectRole: ProjectRole;
  joinedAt: string;
  user: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'>;
}

export interface ProjectStageLog {
  id: string;
  projectId: string;
  fromStage: ProjectStage | null;
  toStage: ProjectStage;
  changedBy: string;
  changedByUser?: Pick<User, 'id' | 'fullName'>;
  note: string | null;
  createdAt: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  clientName: string;
  description: string | null;
  currentStage: ProjectStage;
  progressPercent: number;
  startDate: string | null;
  deadline: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  conversationId?: string;
  members: ProjectMember[];
}

export interface TaskAssignee {
  id: string;
  taskId: string;
  userId: string;
  role: TaskAssigneeRole;
  user: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl'>;
}

export interface Task {
  id: string;
  projectId: string;
  projectName?: string;
  projectCode?: string;
  stage: ProjectStage;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  estimateHours: number;
  progressPercent: number;
  deadline: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  assignees: TaskAssignee[];
}

export interface TaskAttachment {
  id: string;
  taskId: string;
  fileName: string;
  messageType: MessageType;
  attachmentUrl: string;
  senderId: string;
  sender: Pick<User, 'id' | 'fullName'>;
  createdAt: string;
}

export interface MessageReaction {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  sender: Pick<User, 'id' | 'fullName' | 'avatarUrl'>;
  content: string;
  messageType: MessageType;
  attachmentUrl: string | null;
  linkedTaskId: string | null;
  linkedTask?: Pick<Task, 'id' | 'title' | 'status' | 'priority' | 'deadline'> | null;
  replyToId: string | null;
  replyTo?: Pick<Message, 'id' | 'content' | 'sender'> | null;
  isPinned: boolean;
  reactions: MessageReaction[];
  createdAt: string;
}

export interface ConversationParticipant {
  userId: string;
  lastReadMessageId: string | null;
  isMuted: boolean;
  user: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'>;
}

export interface Conversation {
  id: string;
  type: 'project' | 'direct';
  projectId: string | null;
  lastMessageAt: string | null;
  participants: ConversationParticipant[];
  unreadCount?: number;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  referenceType: 'project' | 'task' | 'message';
  referenceId: string;
  isRead: boolean;
  createdAt: string;
}

export interface AnalyticsSummary {
  totalProjects: number;
  overdueProjects: number;
  dueSoonProjects: number;
  completedProjects: number;
  totalTasks: number;
  completedTasks: number;
  incompleteTasks: number;
  overdueTasks: number;
  completionRate: number;
}

export interface StageBreakdownItem {
  stage: ProjectStage;
  count: number;
}

export interface MemberTaskStat {
  userId: string;
  fullName: string;
  email: string;
  systemRole: SystemRole;
  totalTasks: number;
  completedTasks: number;
  incompleteTasks: number;
  overdueTasks: number;
  completionRate: number;
}

export interface DailyReportAnalytics {
  todayDate: string;
  mySubmittedToday: boolean;
  myReportsThisMonth: number;
  myLast7Days: { date: string; submitted: boolean }[];
  myReportDates?: string[];
  memberReportDates?: { userId: string; fullName: string; dates: string[] }[];
  teamToday: {
    totalStaff: number;
    submittedCount: number;
    submittedRate: number;
    missingStaff: { id: string; fullName: string }[];
  } | null;
  teamLast7Days: { date: string; count: number; totalStaff: number }[];
}

export interface TicketAnalytics {
  total: number;
  open: number;
  inProgress: number;
  closed: number;
  overdue: number;
}

export interface AnalyticsOverview {
  summary: AnalyticsSummary;
  stageBreakdown: StageBreakdownItem[];
  memberStats: MemberTaskStat[];
  dailyReports?: DailyReportAnalytics;
  tickets?: TicketAnalytics;
}

export interface DailyReportAttachment {
  id: string;
  fileName: string;
  fileType: 'image' | 'file';
  fileSize: number;
  url: string;
}

export interface DailyReport {
  id: string;
  userId: string;
  reportDate: string;
  completedWork: string;
  nextPlan: string;
  blockers: string;
  attachments: DailyReportAttachment[];
  createdAt: string;
  updatedAt: string;
  user: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'>;
}

export interface DailyReportListResponse {
  reportDate: string;
  reports: DailyReport[];
  myHistory: DailyReport[];
  stats: {
    totalStaff: number;
    submittedStaffCount: number;
    missingStaff: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'>[];
  } | null;
}

export type TicketStatus = 'open' | 'in_progress' | 'closed';

export interface TicketAttachment {
  id: string;
  fileName: string;
  fileType: 'image' | 'file';
  fileSize: number;
  url: string;
}

export interface SupportTicket {
  id: string;
  code: string;
  customerName: string;
  customerContact: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TicketStatus;
  deadline: string | null;
  createdBy: string;
  assigneeId: string;
  resolutionReport: string;
  resolutionAttachments: TicketAttachment[];
  closedAt: string | null;
  closedById: string | null;
  createdAt: string;
  updatedAt: string;
  creator: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'>;
  assignee: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'>;
  closedBy: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'> | null;
}

export interface SharedBreadcrumb {
  id: string;
  name: string;
}

export interface SharedFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  creator: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'>;
  _count: {
    children: number;
    files: number;
  };
}

export interface SharedFile {
  id: string;
  folderId: string | null;
  fileName: string;
  storageName: string;
  mimeType: string;
  fileSize: number;
  description: string;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
  isImage: boolean;
  downloadUrl: string;
  uploader: Pick<User, 'id' | 'fullName' | 'email' | 'avatarUrl' | 'systemRole'>;
  folder: { id: string; name: string } | null;
}
