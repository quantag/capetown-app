// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { lazy } from 'react';
import Projects, { type Windows } from './Projects';

/** Projects in the messenger: with the windows of the tools it opens. The public page has the project alone, with an example. */
const WINDOWS: Windows = {
  ssh: lazy(() => import('./Ssh')), vpn: lazy(() => import('./Vpn')), db: lazy(() => import('./Db')), git: lazy(() => import('./Git')),
  suite: lazy(() => import('./Tester')), check: lazy(() => import('./Monitor')), fm: lazy(() => import('./Fm')),
  server: lazy(() => import('./FmServer').then((m) => ({ default: m.ServerForm }))),
};
export default function ProjectsInChats({ onClose }: { onClose: () => void }) { return <Projects onClose={onClose} windows={WINDOWS} />; }
