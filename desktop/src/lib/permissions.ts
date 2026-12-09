import type { Project, ProjectRole, Task, User } from '../types/domain';

export function isBoss(user: User | null): boolean {
  return user?.systemRole === 'boss';
}

export function getProjectRole(user: User | null, project: Project | null): ProjectRole | null {
  if (!user || !project) return null;
  const member = project.members.find((m) => m.userId === user.id);
  return member?.projectRole ?? null;
}

export function canManageProject(user: User | null, project: Project | null): boolean {
  return isBoss(user) || getProjectRole(user, project) === 'lead';
}

export function canManageMembers(user: User | null): boolean {
  return isBoss(user);
}

export function canDeleteProject(user: User | null): boolean {
  return isBoss(user);
}

export function canCreateProject(user: User | null): boolean {
  return isBoss(user);
}

export function canManageTasks(user: User | null, project: Project | null): boolean {
  return canManageProject(user, project);
}

export function canUpdateTaskProgress(
  user: User | null,
  project: Project | null,
  task: Task,
): boolean {
  if (!user) return false;
  if (canManageProject(user, project)) return true;
  return task.assignees.some((a) => a.userId === user.id);
}

export function canPinOrConvertMessage(user: User | null, project: Project | null): boolean {
  return canManageProject(user, project);
}
