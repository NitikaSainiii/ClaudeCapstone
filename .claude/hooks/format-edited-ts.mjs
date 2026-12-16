// PostToolUse: run Prettier on TypeScript files just edited, limited to src/ and __tests__/
// (same scope as `npm run prettier`).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const prettierBin = path.join(root, 'node_modules', 'prettier', 'bin', 'prettier.cjs');

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
let filePath;
try {
  filePath = JSON.parse(raw)?.tool_input?.file_path;
} catch {
  filePath = undefined;
}

if (typeof filePath === 'string' && /\.m?ts$/.test(filePath)) {
  const abs = path.resolve(root, filePath);
  const rel = path.relative(root, abs);
  if (/^(src|__tests__)[\/]/.test(rel) && existsSync(abs) && existsSync(prettierBin)) {
    try {
      execFileSync(process.execPath, [prettierBin, '--write', '--config', '.prettierrc', abs], {
        cwd: root,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
    } catch (error) {
      process.stderr.write(`format-edited-ts: prettier failed: ${String(error)}\n`);
    }
  }
}
