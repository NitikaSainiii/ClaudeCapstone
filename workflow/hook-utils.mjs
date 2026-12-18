// Shared helpers for the hooks (kept here so each hook stays small and DRY).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { PROJECT_ROOT } from './artifact-paths.mjs';

export const ROOT = PROJECT_ROOT;
export const STATE_FILE = path.join(ROOT, 'workflow', 'workflow-state.json');

/** Parsed hook JSON from stdin, or undefined if unreadable. */
export async function readHookInput() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** Project-relative posix path of a tool target, or undefined if it is outside the project. */
export function relativeToRoot(filePath) {
  if (typeof filePath !== 'string' || filePath === '') return undefined;
  const rel = path.relative(ROOT, path.resolve(ROOT, filePath));
  if (rel.startsWith('..') || path.isAbsolute(rel)) return undefined;
  return rel.split(path.sep).join('/');
}

/** Returns { state } or { error }. */
export function readState() {
  try {
    const state = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
    if (!Array.isArray(state.approvedStages)) throw new Error('approvedStages missing');
    return { state };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export function block(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}
