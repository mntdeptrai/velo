import { describe, expect, it } from 'vitest';
import {
  canDeleteProject,
  canManageMembers,
  canManageProject,
  canPinOrConvertMessage,
  canUpdateTaskProgress,
} from './permissions';
import { getDeadlineHealth, groupMyTasks } from './workspace';
import type { Project, Task, User } from '../types/domain';

const boss: User = {
  id: 'u-boss',
  fullName: 'Boss',
  email: 'boss@velo.local',
  avatarUrl: null,
  systemRole: 'boss',
  isActive: true,
  lastSeenAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
};

const lead: User = {
  ...boss,
  id: 'u-lead',
  fullName: 'Lead',
  email: 'lead@velo.local',
  systemRole: 'staff',
};

const member: User = {
  ...boss,
  id: 'u-member',
  fullName: 'Member',
  email: 'member@velo.local',
  systemRole: 'staff',
};

const project: Project = {
  id: 'p-1',
  code: 'PRJ-01',
  name: 'Core Platform',
  clientName: 'Acme',
  description: null,
  currentStage: 'implementation',
  progressPercent: 40,
  startDate: null,
  deadline: '2026-12-12T10:00:00.000Z',
  createdBy: boss.id,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  members: [
    {
      id: 'pm-1',
      projectId: 'p-1',
      userId: lead.id,
      projectRole: 'lead',
      joinedAt: '2026-12-01T00:00:00.000Z',
      user: {
        id: lead.id,
        fullName: lead.fullName,
        email: lead.email,
        avatarUrl: null,
        systemRole: 'staff',
      },
    },
    {
      id: 'pm-2',
      projectId: 'p-1',
      userId: member.id,
      projectRole: 'member',
      joinedAt: '2026-12-01T00:00:00.000Z',
      user: {
        id: member.id,
        fullName: member.fullName,
        email: member.email,
        avatarUrl: null,
        systemRole: 'staff',
      },
    },
  ],
};

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: 't-1',
    projectId: project.id,
    stage: 'implementation',
    title: 'Task',
    description: null,
    priority: 'medium',
    status: 'todo',
    estimateHours: 4,
    progressPercent: 0,
    deadline: null,
    createdBy: boss.id,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    assignees: [],
    ...overrides,
  };
}

describe('permissions', () => {
  it('enforces boss vs per-project lead vs member boundaries', () => {
    expect(canManageMembers(boss)).toBe(true);
    expect(canManageMembers(lead)).toBe(false);
    expect(canDeleteProject(lead)).toBe(false);

    expect(canManageProject(boss, project)).toBe(true);
    expect(canManageProject(lead, project)).toBe(true);
    expect(canManageProject(member, project)).toBe(false);
    expect(canPinOrConvertMessage(lead, project)).toBe(true);
    expect(canPinOrConvertMessage(member, project)).toBe(false);

    const assignedTask = makeTask({
      assignees: [
        {
          id: 'ta-1',
          taskId: 't-1',
          userId: member.id,
          role: 'owner',
          user: { id: member.id, fullName: member.fullName, email: member.email, avatarUrl: null },
        },
      ],
    });
    const unassignedTask = makeTask({ id: 't-2', assignees: [] });

    expect(canUpdateTaskProgress(member, project, assignedTask)).toBe(true);
    expect(canUpdateTaskProgress(member, project, unassignedTask)).toBe(false);
    expect(canUpdateTaskProgress(lead, project, unassignedTask)).toBe(true);
  });
});

describe('workspace helpers', () => {
  const now = new Date('2026-12-09T09:00:00.000Z');

  it('classifies deadline health accurately', () => {
    expect(getDeadlineHealth('2026-12-08T09:00:00.000Z', false, now)).toBe('overdue');
    expect(getDeadlineHealth('2026-12-09T20:00:00.000Z', false, now)).toBe('due_soon');
    expect(getDeadlineHealth('2026-12-15T09:00:00.000Z', false, now)).toBe('on_track');
    expect(getDeadlineHealth('2026-12-08T09:00:00.000Z', true, now)).toBe('completed');
    expect(getDeadlineHealth(null, false, now)).toBe('none');
  });

  it('groups my tasks into overdue, today, upcoming, and noDeadline', () => {
    const tasks = [
      makeTask({ id: 'overdue', deadline: '2026-12-08T12:00:00.000Z', status: 'in_progress' }),
      makeTask({ id: 'today', deadline: '2026-12-09T15:00:00.000Z', status: 'todo' }),
      makeTask({ id: 'upcoming', deadline: '2026-12-12T10:00:00.000Z', status: 'todo' }),
      makeTask({ id: 'none', deadline: null, status: 'todo' }),
    ];

    const grouped = groupMyTasks(tasks, now);
    expect(grouped.overdue.map((t) => t.id)).toEqual(['overdue']);
    expect(grouped.today.map((t) => t.id)).toEqual(['today']);
    expect(grouped.upcoming.map((t) => t.id)).toEqual(['upcoming']);
    expect(grouped.noDeadline.map((t) => t.id)).toEqual(['none']);
  });
});
