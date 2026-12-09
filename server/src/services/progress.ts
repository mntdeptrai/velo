import type { TaskStatus } from '@prisma/client';

export interface ProgressTaskInput {
  estimateHours: number;
  progressPercent: number;
  status: TaskStatus;
}

export function computeProjectProgress(tasks: ProgressTaskInput[]): number {
  if (tasks.length === 0) return 0;

  let totalWeight = 0;
  let weightedSum = 0;

  for (const task of tasks) {
    const effective = task.status === 'done' ? 100 : Math.min(100, Math.max(0, task.progressPercent));
    const weight = Math.max(0, task.estimateHours);
    totalWeight += weight;
    weightedSum += weight * effective;
  }

  if (totalWeight > 0) {
    return Math.round(weightedSum / totalWeight);
  }

  const avg =
    tasks.reduce(
      (sum, task) =>
        sum + (task.status === 'done' ? 100 : Math.min(100, Math.max(0, task.progressPercent))),
      0,
    ) / tasks.length;
  return Math.round(avg);
}
