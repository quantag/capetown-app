// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

// Takes the place of apps/web/src/lib/tools/sync.ts. The terminal has none of the tools: it keeps nothing of what the
// person's other devices send about their settings, sends nothing and answers no question about them.
import type { ToolsWire } from '../../../web/src/lib/tools/sync';

export type { ToolsWire };
export const toolsQuestion = async (): Promise<ToolsWire> => ({ t: 'tools' });
export const outgoingTools = async (_all: boolean, _ask = false): Promise<{ pieces: ToolsWire[]; done: () => Promise<void> } | null> => null;
export const receiveTools = async (_w: ToolsWire): Promise<{ changed: boolean; answer: false | 'all' | 'rest'; reply: ToolsWire[] }> => ({ changed: false, answer: false, reply: [] });
