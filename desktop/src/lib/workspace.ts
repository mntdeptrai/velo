import type { Conversation, Project, ProjectStage, Task, TaskPriority, TaskStatus, User } from '../types/domain';

export const PROJECT_STAGES: { key: ProjectStage; label: string; short: string }[] = [
  { key: 'survey', label: 'Khảo sát', short: 'Khảo sát' },
  { key: 'quotation', label: 'Chờ báo giá', short: 'Báo giá' },
  { key: 'implementation', label: 'Triển khai', short: 'Triển khai' },
  { key: 'testing', label: 'Kiểm thử', short: 'Kiểm thử' },
  { key: 'review', label: 'Review / Nghiệm thu', short: 'Review' },
  { key: 'completed', label: 'Hoàn thành', short: 'Hoàn thành' },
];

export const TASK_STATUSES: { key: TaskStatus; label: string }[] = [
  { key: 'todo', label: 'To Do' },
  { key: 'in_progress', label: 'Doing' },
  { key: 'review', label: 'Review' },
  { key: 'done', label: 'Done' },
];

export const TASK_PRIORITIES: { key: TaskPriority; label: string }[] = [
  { key: 'urgent', label: 'Khẩn cấp' },
  { key: 'high', label: 'Cao' },
  { key: 'medium', label: 'Trung bình' },
  { key: 'low', label: 'Thấp' },
];

export type DeadlineHealth = 'none' | 'completed' | 'on_track' | 'due_soon' | 'overdue';

export function getDeadlineHealth(
  deadline: string | null,
  isCompleted: boolean,
  now: Date = new Date(),
): DeadlineHealth {
  if (isCompleted) return 'completed';
  if (!deadline) return 'none';
  const diffMs = new Date(deadline).getTime() - now.getTime();
  if (Number.isNaN(diffMs)) return 'none';
  if (diffMs < 0) return 'overdue';
  if (diffMs <= 24 * 60 * 60 * 1000) return 'due_soon';
  return 'on_track';
}

export interface GroupedTasks {
  overdue: Task[];
  today: Task[];
  upcoming: Task[];
  noDeadline: Task[];
}

export function groupMyTasks(tasks: Task[], now: Date = new Date()): GroupedTasks {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 24 * 60 * 60 * 1000 - 1;
  const nowMs = now.getTime();

  const grouped: GroupedTasks = {
    overdue: [],
    today: [],
    upcoming: [],
    noDeadline: [],
  };

  for (const task of tasks) {
    if (!task.deadline) {
      grouped.noDeadline.push(task);
      continue;
    }
    const ts = new Date(task.deadline).getTime();
    if (task.status !== 'done' && ts < nowMs) {
      grouped.overdue.push(task);
    } else if (ts >= startOfToday && ts <= endOfToday) {
      grouped.today.push(task);
    } else {
      grouped.upcoming.push(task);
    }
  }

  return grouped;
}

export function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function parseTimestamp(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ts = Date.parse(iso);
  return Number.isNaN(ts) ? 0 : ts;
}

export function sortProjectsByActivity(
  projects: Project[],
  conversations: Conversation[],
): Project[] {
  const convTsByProject = new Map<string, number>();
  const convTsById = new Map<string, number>();

  for (const conv of conversations) {
    if (conv.type !== 'project') continue;
    const ts = parseTimestamp(conv.lastMessageAt);
    if (ts <= 0) continue;
    if (conv.projectId) {
      convTsByProject.set(conv.projectId, Math.max(convTsByProject.get(conv.projectId) ?? 0, ts));
    }
    convTsById.set(conv.id, Math.max(convTsById.get(conv.id) ?? 0, ts));
  }

  return [...projects].sort((a, b) => {
    const aConvTs = Math.max(
      convTsByProject.get(a.id) ?? 0,
      a.conversationId ? (convTsById.get(a.conversationId) ?? 0) : 0,
    );
    const bConvTs = Math.max(
      convTsByProject.get(b.id) ?? 0,
      b.conversationId ? (convTsById.get(b.conversationId) ?? 0) : 0,
    );
    const aScore = Math.max(parseTimestamp(a.updatedAt), aConvTs);
    const bScore = Math.max(parseTimestamp(b.updatedAt), bConvTs);
    return bScore - aScore;
  });
}

export function sortColleaguesByActivity(
  colleagues: User[],
  conversations: Conversation[],
  currentUserId?: string | null,
): User[] {
  const dmTsByUser = new Map<string, number>();

  for (const conv of conversations) {
    if (conv.type !== 'direct') continue;
    const ts = parseTimestamp(conv.lastMessageAt);
    if (ts <= 0) continue;
    for (const participant of conv.participants) {
      if (participant.userId === currentUserId) continue;
      dmTsByUser.set(participant.userId, Math.max(dmTsByUser.get(participant.userId) ?? 0, ts));
    }
  }

  return [...colleagues].sort((a, b) => {
    const diff = (dmTsByUser.get(b.id) ?? 0) - (dmTsByUser.get(a.id) ?? 0);
    if (diff !== 0) return diff;
    return a.fullName.localeCompare(b.fullName, 'vi');
  });
}
