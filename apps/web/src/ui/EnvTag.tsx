// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { markOf, useProjects, type Colour, type Kind } from '../lib/projects/store';
import './projects.css';

/**
 * To which environment of a project something belongs: a small sign beside its name in every tool, and a bar across a
 * terminal or the window of a database, so that nobody takes the real one for a test one. Nothing is shown for what is
 * in no project, or belongs to a whole project.
 */
export const EnvSign = ({ name, colour, prod, title }: { name: string; colour: Colour; prod?: boolean; title?: string }) => <span className="envtag" data-env={name} data-colour={prod ? 'prod' : colour} title={title}>{name}</span>;
export function EnvTag({ kind, id }: { kind: Kind; id: string }) {
  const k = useProjects(), m = k && markOf(k.projects, kind, id);
  return m ? <EnvSign name={m.env} colour={m.colour} prod={m.prod} title={`${m.env} of ${m.project}`} /> : null;
}
export function EnvBar({ kind, id }: { kind: Kind; id?: string }) {
  const k = useProjects(), m = k && id ? markOf(k.projects, kind, id) : null;
  return m ? <div className="envbar" role="status" data-envbar={m.env} data-colour={m.prod ? 'prod' : m.colour}>{m.env}<span>{m.project}</span></div> : null;
}
