// PreToolUse (Bash): gate git commit / git push / gh pr create behind the checks.
import { spawnSync } from 'node:child_process';
import { block, readHookInput, readState, ROOT } from '../../workflow/hook-utils.mjs';

const input = await readHookInput();
const command = input?.tool_input?.command;
if (typeof command !== 'string') process.exit(0);

const at = (re) => new RegExp(`(^|[;&|]\\s*)${re}`).test(command);
const isCommit = at('git\\s+commit\\b');
const isPublish = at('git\\s+push\\b') || at('gh\\s+pr\\s+create\\b');
if (!isCommit && !isPublish) process.exit(0);

if (isPublish) {
  const { state, error } = readState();
  if (error) block(`pre-commit-pr: cannot read workflow state (${error}).`);
  if (!state.approvedStages.includes('testing')) {
    block('pre-commit-pr: push / PR blocked: stage "testing" is not approved yet.');
  }
}

const checks = ['npm test', 'npm audit --audit-level=high'];
if (isPublish) checks.push('npm run test:integration');
for (const check of checks) {
 const cwd = ROOT.replace(/^[a-z]:/, (d) => d.toUpperCase());
const result = spawnSync(check, { cwd, shell: true, encoding: 'utf8' });  if (result.status !== 0) {
    const tail = `${result.stdout ?? ''}${result.stderr ?? ''}`.split('\n').slice(-15).join('\n');
    block(`pre-commit-pr: "${check}" failed (exit ${result.status}); fix it first.\n${tail}`);
  }
}
