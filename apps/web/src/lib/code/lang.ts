// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import type { Extension } from '@codemirror/state';
import { StreamLanguage } from '@codemirror/language';

/**
 * The languages the code editor colours. Each is downloaded when a file of its kind is opened, not before: the
 * editor itself is small, and all languages together are not.
 */
export interface Lang { id: string; name: string; /** File endings, without the dot. */ ends: string[]; /** Whole file names. */ names?: string[]; load: () => Promise<Extension> }

const old = async (mode: Promise<Record<string, any>>, pick: string): Promise<Extension> => StreamLanguage.define((await mode)[pick]);

export const LANGS: Lang[] = [
  { id: 'text', name: 'Plain text', ends: ['txt', 'log', 'text'], load: async () => [] },
  { id: 'js', name: 'JavaScript', ends: ['js', 'mjs', 'cjs'], load: () => import('@codemirror/lang-javascript').then((m) => m.javascript()) },
  { id: 'jsx', name: 'JavaScript (JSX)', ends: ['jsx'], load: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ jsx: true })) },
  { id: 'ts', name: 'TypeScript', ends: ['ts', 'mts', 'cts'], load: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true })) },
  { id: 'tsx', name: 'TypeScript (TSX)', ends: ['tsx'], load: () => import('@codemirror/lang-javascript').then((m) => m.javascript({ typescript: true, jsx: true })) },
  { id: 'html', name: 'HTML', ends: ['html', 'htm', 'xhtml', 'vue', 'svelte'], load: () => import('@codemirror/lang-html').then((m) => m.html()) },
  { id: 'css', name: 'CSS', ends: ['css', 'scss', 'less'], load: () => import('@codemirror/lang-css').then((m) => m.css()) },
  { id: 'json', name: 'JSON', ends: ['json', 'jsonc', 'webmanifest', 'map'], load: () => import('@codemirror/lang-json').then((m) => m.json()) },
  { id: 'md', name: 'Markdown', ends: ['md', 'markdown'], load: () => import('@codemirror/lang-markdown').then((m) => m.markdown()) },
  { id: 'py', name: 'Python', ends: ['py', 'pyw', 'pyi'], load: () => import('@codemirror/lang-python').then((m) => m.python()) },
  { id: 'sh', name: 'Shell', ends: ['sh', 'bash', 'zsh', 'ksh', 'fish'], names: ['.bashrc', '.zshrc', '.profile', '.bash_profile'], load: () => old(import('@codemirror/legacy-modes/mode/shell'), 'shell') },
  { id: 'yaml', name: 'YAML', ends: ['yml', 'yaml'], load: () => import('@codemirror/lang-yaml').then((m) => m.yaml()) },
  { id: 'toml', name: 'TOML', ends: ['toml'], load: () => old(import('@codemirror/legacy-modes/mode/toml'), 'toml') },
  { id: 'ini', name: 'Settings (INI, .env)', ends: ['ini', 'conf', 'cfg', 'env', 'properties', 'service', 'timer', 'desktop', 'ovpn'], names: ['.env', '.gitconfig', '.editorconfig'], load: () => old(import('@codemirror/legacy-modes/mode/properties'), 'properties') },
  { id: 'nginx', name: 'Nginx', ends: ['nginx'], names: ['nginx.conf'], load: () => old(import('@codemirror/legacy-modes/mode/nginx'), 'nginx') },
  { id: 'docker', name: 'Dockerfile', ends: ['dockerfile'], names: ['dockerfile', 'containerfile'], load: () => old(import('@codemirror/legacy-modes/mode/dockerfile'), 'dockerFile') },
  { id: 'sql', name: 'SQL', ends: ['sql'], load: () => import('@codemirror/lang-sql').then((m) => m.sql()) },
  { id: 'xml', name: 'XML', ends: ['xml', 'svg', 'xsl', 'xsd', 'plist', 'csproj'], load: () => import('@codemirror/lang-xml').then((m) => m.xml()) },
  { id: 'rust', name: 'Rust', ends: ['rs'], load: () => import('@codemirror/lang-rust').then((m) => m.rust()) },
  { id: 'go', name: 'Go', ends: ['go'], load: () => import('@codemirror/lang-go').then((m) => m.go()) },
  { id: 'cpp', name: 'C and C++', ends: ['c', 'h', 'cc', 'cpp', 'cxx', 'hpp', 'hh', 'ino'], load: () => import('@codemirror/lang-cpp').then((m) => m.cpp()) },
  { id: 'java', name: 'Java', ends: ['java'], load: () => import('@codemirror/lang-java').then((m) => m.java()) },
  { id: 'kotlin', name: 'Kotlin', ends: ['kt', 'kts'], load: () => old(import('@codemirror/legacy-modes/mode/clike'), 'kotlin') },
  { id: 'cs', name: 'C#', ends: ['cs'], load: () => old(import('@codemirror/legacy-modes/mode/clike'), 'csharp') },
  { id: 'swift', name: 'Swift', ends: ['swift'], load: () => old(import('@codemirror/legacy-modes/mode/swift'), 'swift') },
  { id: 'php', name: 'PHP', ends: ['php', 'phtml'], load: () => import('@codemirror/lang-php').then((m) => m.php()) },
  { id: 'ruby', name: 'Ruby', ends: ['rb', 'rake', 'gemspec'], names: ['gemfile', 'rakefile'], load: () => old(import('@codemirror/legacy-modes/mode/ruby'), 'ruby') },
  { id: 'lua', name: 'Lua', ends: ['lua'], load: () => old(import('@codemirror/legacy-modes/mode/lua'), 'lua') },
  { id: 'perl', name: 'Perl', ends: ['pl', 'pm'], load: () => old(import('@codemirror/legacy-modes/mode/perl'), 'perl') },
  { id: 'ps', name: 'PowerShell', ends: ['ps1', 'psm1'], load: () => old(import('@codemirror/legacy-modes/mode/powershell'), 'powerShell') },
  { id: 'diff', name: 'Diff', ends: ['diff', 'patch'], load: () => old(import('@codemirror/legacy-modes/mode/diff'), 'diff') },
  { id: 'make', name: 'CMake', ends: ['cmake'], names: ['cmakelists.txt'], load: () => old(import('@codemirror/legacy-modes/mode/cmake'), 'cmake') },
];
const BY_ID = new Map(LANGS.map((l) => [l.id, l]));
export const langById = (id: string | undefined): Lang | undefined => (id ? BY_ID.get(id) : undefined);

/** The language a file's name says. A name the list does not know is plain text. */
export function langOf(name: string): Lang {
  const n = name.toLowerCase(), end = n.includes('.') ? n.slice(n.lastIndexOf('.') + 1) : '';
  return LANGS.find((l) => l.names?.includes(n)) ?? LANGS.find((l) => end !== '' && l.ends.includes(end)) ?? LANGS.find((l) => l.names?.some((x) => n.startsWith(`${x}.`))) ?? LANGS[0];
}
