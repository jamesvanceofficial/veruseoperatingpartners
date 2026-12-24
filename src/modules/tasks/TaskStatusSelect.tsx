"use client";

import { SaveSelect } from "@/shared/ui/SaveSelect";
import { TASK_STATUSES, TASK_STATUS_LABELS } from "./labels";
import type { Task } from "./types";

/** Also updates the task's linked scope item (if any) on the build package it came from — see updateTask() in tasks/data.ts. */
export function TaskStatusSelect({ task }: { task: Task }) {
  return (
    <SaveSelect
      label={`Status of ${task.title}`}
      value={task.status}
      url={`/api/tasks/${task.id}`}
      body={(status) => ({
        title: task.title,
        description: task.description,
        projectId: task.project_id,
        orgId: task.org_id,
        assignee: task.assignee,
        priority: task.priority,
        status,
        dueDate: task.due_date,
        notes: task.notes,
      })}
      options={TASK_STATUSES.map((value) => ({ value, label: TASK_STATUS_LABELS[value] }))}
      className="w-full min-w-[140px]"
    />
  );
}
