// PreToolUse (Write|Edit): block stray Markdown and unknown file names in docs/LEAF-001/.
import path from 'node:path';
import { resolveArtifactPath } from '../../workflow/artifact-paths.mjs';
import { block, readHookInput, relativeToRoot } from '../../workflow/hook-utils.mjs';
import { TICKET_ID } from '../../workflow/stages.mjs';

const ROOT_MARKDOWN = ['README.md', 'CHANGELOG.md', 'AGENTS.md', 'CLAUDE.md', 'IMPLEMENTATION_PLAN.md'];

const input = await readHookInput();
const rel = relativeToRoot(input?.tool_input?.file_path);
if (!rel) process.exit(0);

const docsPrefix = `docs/${TICKET_ID}/`;
if (rel.startsWith(docsPrefix)) {
  const name = rel.slice(docsPrefix.length);
  try {
    resolveArtifactPath(TICKET_ID, name);
  } catch (error) {
    block(`gate-guard: ${error.message}. See .claude/rules/artifact-routing.md.`);
  }
} else if (path.posix.extname(rel).toLowerCase() === '.md') {
  const allowed = rel.startsWith('.claude/') || ROOT_MARKDOWN.includes(rel);
  if (!allowed) {
    block(`gate-guard: Markdown outside docs/${TICKET_ID}/ is not allowed (${rel}). See .claude/rules/artifact-routing.md.`);
  }
}
