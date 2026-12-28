// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useState } from 'react';
import { engine } from '../lib/engine';
import { roleOf, type Role } from '../lib/moderation';
import { I, Icon } from './icons';

/** "Admin" or "Moderator" on a profile. The server says it, for accounts whose role counts right now; everybody else gets nothing. */
export function StaffMark({ userId }: { userId: string }) {
  const mine = userId === engine.me?.id;
  const [role, setRole] = useState<Role>('user');
  useEffect(() => {
    if (mine) return;
    let gone = false;
    setRole('user');
    roleOf(userId).then((r) => { if (!gone) setRole(r); }).catch(() => {}); // an older server does not know the question
    return () => { gone = true; };
  }, [userId, mine]);
  const shown = mine ? engine.role : role;
  if (shown === 'user') return null;
  return <span className="staffmark" data-role={shown}><Icon d={I.shield} size={14} />{shown === 'admin' ? 'Admin' : 'Moderator'}</span>;
}
