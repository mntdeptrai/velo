import { describe, expect, it } from 'vitest';
import {
  canDeleteProject,
  canManageMembers,
  canManageProject,
  canPinOrConvertMessage,
  canUpdateTaskProgress,
} from './permissions';
import {
  getDeadlineHealth,
  groupMyTasks,
  pickQuickAccessColleagues,
  pickQuickAccessProjects,
  sortColleaguesByActivity,
  sortProjectsByActivity,
} from './workspace';
import type { Conversation, Project, Task, User } from '../types/domain';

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

  it('sorts projects by latest activity across project update and chat messages', () => {
    const p1: Project = { ...project, id: 'p-1', updatedAt: '2026-12-08T10:00:00.000Z' };
    const p2: Project = { ...project, id: 'p-2', updatedAt: '2026-12-05T10:00:00.000Z' };
    const p3: Project = { ...project, id: 'p-3', updatedAt: '2026-12-09T08:00:00.000Z' };
    const convs: Conversation[] = [
      {
        id: 'c-2',
        type: 'project',
        projectId: 'p-2',
        lastMessageAt: '2026-12-09T11:00:00.000Z',
        participants: [],
      },
    ];
    expect(sortProjectsByActivity([p1, p2, p3], convs).map((p) => p.id)).toEqual(['p-2', 'p-3', 'p-1']);
  });

  it('sorts colleagues by latest direct message activity and falls back to name', () => {
    const u1: User = { ...lead, id: 'u-1', fullName: 'Bình' };
    const u2: User = { ...lead, id: 'u-2', fullName: 'An' };
    const u3: User = { ...lead, id: 'u-3', fullName: 'Cường' };
    const convs: Conversation[] = [
      {
        id: 'dm-1',
        type: 'direct',
        projectId: null,
        lastMessageAt: '2026-12-09T10:00:00.000Z',
        participants: [
          {
            userId: boss.id,
            lastReadMessageId: null,
            isMuted: false,
            user: {
              id: boss.id,
              fullName: boss.fullName,
              email: boss.email,
              avatarUrl: null,
              systemRole: 'boss',
            },
          },
          {
            userId: u3.id,
            lastReadMessageId: null,
            isMuted: false,
            user: {
              id: u3.id,
              fullName: u3.fullName,
              email: u3.email,
              avatarUrl: null,
              systemRole: 'staff',
            },
          },
        ],
      },
    ];
    expect(sortColleaguesByActivity([u1, u2, u3], convs, boss.id).map((u) => u.id)).toEqual([
      'u-3',
      'u-2',
      'u-1',
    ]);
  });

  it('picks quick access projects and colleagues prioritizing unread then recent/frequent within limit', () => {
    const projectsList = Array.from({ length: 6 }, (_, i) => ({
      ...project,
      id: `p-${i + 1}`,
      updatedAt: `2026-12-0${i + 1}T10:00:00.000Z`,
    }));
    const convs: Conversation[] = [
      {
        id: 'c-1',
        type: 'project',
        projectId: 'p-1',
        lastMessageAt: '2026-12-01T10:00:00.000Z',
        participants: [],
        unreadCount: 2,
      },
    ];
    const usage = {
      'project:p-2': { count: 10, lastOpenedAt: Date.parse('2026-12-09T12:00:00.000Z') },
    };

    const pickedProjects = pickQuickAccessProjects(projectsList, convs, usage, 4);
    expect(pickedProjects.map((p) => p.id)).toEqual(['p-1', 'p-2', 'p-6', 'p-5']);

    const staffList = Array.from({ length: 6 }, (_, i) => ({
      ...lead,
      id: `u-${i + 1}`,
      fullName: `Nhân sự ${i + 1}`,
    }));
    const dmUsage = {
      'dm:u-4': { count: 5, lastOpenedAt: Date.parse('2026-12-09T09:00:00.000Z') },
      'dm:u-2': { count: 1, lastOpenedAt: Date.parse('2026-12-08T09:00:00.000Z') },
    };
    const pickedStaff = pickQuickAccessColleagues(staffList, [], boss.id, dmUsage, 3);
    expect(pickedStaff.map((u) => u.id)).toEqual(['u-4', 'u-2', 'u-1']);
  });
});
