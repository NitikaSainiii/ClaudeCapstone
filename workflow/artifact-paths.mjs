// Safe path resolution for docs/<ticketId>/. Throws on traversal, absolute paths or unknown names.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_DOC_FILES, TICKET_ID } from './stages.mjs';

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolveArtifactPath(ticketId, fileName, root = PROJECT_ROOT) {
  if (ticketId !== TICKET_ID) throw new Error(`Unknown ticket ID: ${String(ticketId)}`);
  if (typeof fileName !== 'string' || fileName === '') throw new Error('File name is required');
  if (
    path.isAbsolute(fileName) ||
    path.win32.isAbsolute(fileName) ||
    fileName.includes('..') ||
    /[\\/]/.test(fileName)
  ) {
    throw new Error(`Unsafe artifact file name: ${fileName}`);
  }
  if (!ALLOWED_DOC_FILES.includes(fileName)) {
    throw new Error(`Unknown artifact file name: ${fileName}`);
  }
  const dir = path.join(root, 'docs', ticketId);
  const resolved = path.join(dir, fileName);
  if (path.relative(dir, resolved).startsWith('..')) throw new Error('Path escapes docs folder');
  return resolved;
}
