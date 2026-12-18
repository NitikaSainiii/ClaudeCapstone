// PostToolUse (Edit|Write): type-check edited src files; confirm edited JSON still parses.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { block, readHookInput, relativeToRoot, ROOT } from '../../workflow/hook-utils.mjs';

const input = await readHookInput();
const filePath = input?.tool_input?.file_path;
const rel = relativeToRoot(filePath);
if (!rel) process.exit(0);

if (rel.endsWith('.json')) {
  try {
    JSON.parse(readFileSync(path.resolve(ROOT, rel), 'utf8'));
  } catch (error) {
    block(`post-edit-check: ${rel} is not valid JSON: ${error.message}`);
  }
}

if (rel.startsWith('src/') && rel.endsWith('.ts')) {
  const result = spawnSync('npm run check-types', { cwd: ROOT, shell: true, encoding: 'utf8' });
  if (result.status !== 0) {
    block(`post-edit-check: type errors after editing ${rel}:\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  }
}
