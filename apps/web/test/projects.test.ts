// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, vi } from 'vitest';
const box = new Map<string, unknown>();
vi.mock('../src/lib/storage', () => ({ secureGet: async (n: string) => structuredClone(box.get(n)), secureSet: async (n: string, v: unknown) => { box.set(n, structuredClone(v)); } }));
import { allow, joinVars, signOf, against, change, dropEnv, envsFor, keepRan, link, markOf, newProject, projectItems, read, readProject, takeProjects, vpnOf, webLink, type Project } from '../src/lib/projects/store';
import { EXAMPLE, EXAMPLE_KNOWN } from '../src/lib/projects/example';
import { siteFor } from '../src/lib/tester/run';
import type { Suite } from '../src/lib/tester/store';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const make = (): Project => { const p = newProject('Shop'); link(p, 'ssh', ID(1), 'Dev server', p.envs[0].id); link(p, 'ssh', ID(2), 'Prod server', p.envs[1].id); link(p, 'git', ID(3), 'shop'); return p; };

describe('a project', () => {
  it('begins with Dev and Prod, and Prod is the real one', () => {
    const p = newProject('Shop');
    expect(p.envs.map((e) => [e.name, !!e.prod])).toEqual([['Dev', false], ['Prod', true]]);
    expect(readProject(p.id, p)).toEqual(p);
  });
  it('links a thing once in an environment, and keeps its newest name', () => {
    const p = make(), dev = p.envs[0].id; link(p, 'ssh', ID(1), 'Renamed', dev);
    expect(p.items.filter((i) => i.ref === ID(1)).map((i) => i.name)).toEqual(['Renamed']);
    link(p, 'ssh', ID(1), 'Renamed'); expect(p.items.filter((i) => i.ref === ID(1))).toHaveLength(2);
  });
  it('takes from outside only what is sound', () => {
    const p = make(), env = p.envs[0].id, bad = { ...p, password: 'x', items: [...p.items,
      { id: ID(20), kind: 'link', ref: 'javascript:alert(1)', name: 'x' }, { id: ID(21), kind: 'link', ref: 'https://ann:secret' + '@example.org/', name: 'x' }, { id: ID(22), kind: 'pc', ref: ID(5), name: 'x' },
      { id: ID(23), kind: 'ssh', ref: ID(5), name: 'x', env: ID(99) }, { id: ID(24), kind: 'ssh', ref: ID(1), name: 'twice', env }, { id: ID(25), kind: 'ssh', ref: ID(6), name: 'fine', password: 'x' }],
    commands: [{ id: ID(30), name: 'a', command: 'ls\u0000', server: ID(1) }, { id: ID(31), name: 'b', command: 'ls\nid', server: ID(1), env }, { id: ID(32), name: 'c', command: 'ls', server: '../x' }] };
    const r = readProject(p.id, bad)!;
    expect(r.items).toHaveLength(4); expect(r.items[3]).toEqual({ id: ID(25), kind: 'ssh', ref: ID(6), name: 'fine' });
    expect(r.commands.map((c) => c.name)).toEqual(['b']); expect('password' in r).toBe(false);
    expect(readProject('nonsense', p)).toBe(null); expect(readProject(p.id, { ...p, name: '' })).toBe(null);
  });
  it('a web address is http or https and holds no password', () => {
    expect(webLink('dev.example.com')).toBe('https://dev.example.com/'); expect(webLink('http://10.0.0.1:8080/a')).toBe('http://10.0.0.1:8080/a');
    for (const x of ['javascript:alert(1)', 'data:text/html,x', 'https://a:b' + '@example.org', 'file:///etc/passwd', 'a b', '']) expect(webLink(x)).toBe(null);
  });
  it('an environment goes with its links and commands only', () => {
    const p = make(); p.commands.push({ id: ID(40), name: 'x', command: 'ls', server: ID(1), env: p.envs[0].id }); dropEnv(p, p.envs[0].id);
    expect(p.items.map((i) => i.ref)).toEqual([ID(2), ID(3)]); expect(p.commands).toEqual([]);
  });
  it('the VPN of an environment goes before the one of the whole project', () => {
    const p = make(); link(p, 'vpn', ID(8), 'all'); link(p, 'vpn', ID(9), 'prod', p.envs[1].id);
    expect(vpnOf(p, p.envs[0].id)).toBe(ID(8)); expect(vpnOf(p, p.envs[1].id)).toBe(ID(9)); expect(vpnOf(p)).toBe(ID(8));
  });
  it('what belongs to several environments shows the real one', () => {
    const p = make(); link(p, 'ssh', ID(2), 'x', p.envs[0].id);
    expect(markOf([p], 'ssh', ID(2))).toMatchObject({ env: 'Prod', prod: true }); expect(markOf([p], 'ssh', ID(1))).toMatchObject({ env: 'Dev', prod: false });
    expect(markOf([p], 'git', ID(3))).toBe(null); expect(markOf([p], 'db', ID(1))).toBe(null);
  });
});

describe('a suite against an environment', () => {
  const suite: Suite = { id: ID(50), name: 'API', vars: [{ name: 'base', value: 'https://a.example.com' }, { name: 'token', secret: true, vault: ID(60) }, { name: 'n', value: '1' }], steps: [{ id: ID(51), name: '', method: 'GET', url: '{{base}}/x', headers: [['x-token', '{{token}}']], body: '', checks: [], take: [] }] };
  it('uses its values, and the service of a secret follows its address', () => {
    const p = make(), e = p.envs[1]; e.vars = [{ name: 'base', value: 'https://shop.example.com' }];
    const s = against(suite, e);
    expect(s.vars.find((v) => v.name === 'base')!.value).toBe('https://shop.example.com'); expect(s.vars.find((v) => v.name === 'n')!.value).toBe('1');
    expect(siteFor(suite, 'token')).toBe('https://a.example.com'); expect(siteFor(s, 'token')).toBe('https://shop.example.com');
    expect(against(suite, undefined)).toBe(suite); expect(suite.vars[0].value).toBe('https://a.example.com');
  });
  it('gives no plain value in the place of a secret', () => {
    const e = make().envs[1]; e.vars = [{ name: 'token', value: 'abc' }, { name: 'n', value: '2' }];
    expect(against(suite, e).vars.find((v) => v.name === 'token')).toEqual({ name: 'token', secret: true, vault: ID(60) }); expect(against(suite, e).vars.find((v) => v.name === 'n')!.value).toBe('2');
  });
  it('an edited list keeps what the Tester stored meanwhile', () => {
    const base = [{ name: 'a', value: '1' }, { name: 'token', secret: true as const }, { name: 'b', value: '1' }], now = [{ name: 'a', value: '1' }, { name: 'token', secret: true as const, vault: ID(61) }, { name: 'b', value: '1' }, { name: 'key', secret: true as const, vault: ID(62) }];
    expect(joinVars(base, [{ name: 'a', value: '2' }, { name: 'token', secret: true }], now)).toEqual([{ name: 'a', value: '2' }, now[1], now[3]]);
  });
  it('runs where it is linked', () => {
    const p = make(); expect(envsFor([p], suite.id)).toEqual([]);
    link(p, 'suite', suite.id, 'API', p.envs[0].id); expect(envsFor([p], suite.id).map((x) => x.env.name)).toEqual(['Dev']);
    link(p, 'suite', suite.id, 'API'); expect(envsFor([p], suite.id).map((x) => x.env.name)).toEqual(['Dev', 'Prod']);
  });
});

describe('what is kept', () => {
  it('goes to another device and back, the newest wins, results stay', async () => {
    box.clear();
    const p = make(); p.commands.push({ id: ID(40), name: 'x', command: 'ls', server: ID(1) });
    await change((k) => { k.projects.push(p); });
    await keepRan(p.commands[0], { at: 1, ok: true, status: 0, ms: 5, out: 'the-output' });
    const sent = await projectItems(); expect(sent).toHaveLength(1); expect(JSON.stringify(sent)).not.toContain('the-output');
    expect((await read()).ran[ID(40)].out).toBe('the-output');
    // The command says something else on the other device: its result here is not the result of that.
    const d = structuredClone(sent[0]) as any; d.v += 5; d.d.commands[0].command = 'id';
    expect(await takeProjects([d])).toBe(true); expect((await read()).ran).toEqual({}); expect(await takeProjects([sent[0]])).toBe(false);
    await change((k) => { k.projects = []; }); expect((await projectItems())[0].gone).toBe(true); expect(await takeProjects([d])).toBe(false);
  });
  it('what this device allowed stays here, and is of one text on one server', async () => {
    box.clear(); const p = make(), c = { id: ID(40), name: 'x', command: 'ls', server: ID(1) }; p.commands.push(c); await change((k) => { k.projects.push(p); }); await allow(c, 'ann@a:22');
    const sent = await projectItems(); expect(JSON.stringify(sent)).not.toContain('ann@a'); expect((await read()).sure[c.id]).toBe(signOf(c, 'ann@a:22'));
    const d = structuredClone(sent[0]) as any; d.v += 5; d.d.commands[0].command = 'id'; await takeProjects([d]);
    const k = await read(), now = k.projects[0].commands[0]; expect(now.command).toBe('id'); expect(k.sure[c.id]).not.toBe(signOf(now, 'ann@a:22')); expect(signOf(c, 'ann@b:22')).not.toBe(signOf(c, 'ann@a:22'));
  });
  it('takes no command that reads otherwise than it is', () => {
    const p = make(), c = (n: number, command: string) => ({ id: ID(n), name: 'a\u202eb', command, server: ID(1) }); p.commands = [c(40, 'ls'), c(41, 'ls \u202e# x'), c(42, 'ls \u2066x'), c(43, 'a\u2028b')];
    expect(readProject(p.id, p)!.commands).toEqual([{ ...c(40, 'ls'), name: 'ab' }]);
  });
  it('a change that is not sound leaves the project as it was', async () => {
    box.clear(); const p = make(); await change((k) => { k.projects.push(p); }); await change((k) => { k.projects[0].name = ''; });
    expect((await read()).projects[0].name).toBe('Shop');
  });
  it('the example of the public page is sound, and every part of it is there', () => {
    for (const p of EXAMPLE.projects) { expect(readProject(p.id, p)).toEqual(p); for (const i of p.items) if (i.kind !== 'git' && i.kind !== 'link') expect(EXAMPLE_KNOWN[i.kind]!.some((t) => t.id === i.ref)).toBe(true); }
  });
});
