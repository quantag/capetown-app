// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * How Projects opens another tool: at one of its entries, at the settings of one, or at its form for a new one. A tool
 * opened so tells what was made or picked (`done`) and closes with its window; it knows nothing else of projects.
 */
export type Start =
  | { is: 'open'; id: string; /** The Tester: the environment to run against. */ env?: string; /** The Tester: the press was "Run". */ run?: true }
  | { is: 'edit'; id: string }
  | { is: 'add'; env?: string; done: (id: string, name: string) => void }
  /** Git, whose list is on the Disk: a repository is picked there, or cloned. */
  | { is: 'pick'; done: (id: string, name: string) => void };
export interface Opened { onClose: () => void; start?: Start }
