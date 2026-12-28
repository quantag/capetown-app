// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Takes the place of apps/web/src/lib/tasks/store.ts. The terminal has no tasks: it keeps nothing of what the person's
// other devices send about theirs, sends nothing and answers no question about it.
import type { TasksWire } from '../../../web/src/lib/tasks/store';

export type { TasksWire };
export const onTasks = (_l: () => void): (() => void) => () => {};
export const loadTasks = async (): Promise<void> => {};
export const taskReminders = (_from: number, _to: number): { id: string; title: string; at: number }[] => [];
export const tasksQuestion = async (): Promise<TasksWire> => ({ t: 'tasks' });
export const receiveTasks = async (_w: TasksWire): Promise<{ changed: boolean; answer: boolean }> => ({ changed: false, answer: false });
export const outgoingTasks = async (_all: boolean): Promise<{ pieces: TasksWire[]; done: () => Promise<void> } | null> => null;
/** The account leaves this device: only the erasing itself is left to do. */
export const forgetTasks = (erase: () => Promise<void>): Promise<void> => erase();
export const followGiven = async (_m: string, _done: boolean, _at: number): Promise<void> => {};
