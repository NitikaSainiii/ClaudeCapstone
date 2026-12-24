// PreToolUse: block tool calls whose input references a `.env` / `.env.*` file (secrets policy).
// Claude Code passes the tool call as JSON on stdin (`tool_input`); exit code 2 blocks the call.
import process from 'node:process';

const ENV_FILE = /(^|[\s"'`=/\\])\.env(\.[\w.-]+)?(?=$|[\s"'`/\\;|&])/;

function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value !== null && typeof value === 'object')
    Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
let input;
try {
  input = JSON.parse(raw);
} catch {
  process.stderr.write('deny-env-access: unreadable hook input; allowing\n');
}
if (input && collectStrings(input.tool_input).some((s) => ENV_FILE.test(s))) {
  process.stderr.write('Access to .env files is blocked (secrets policy).\n');
  process.exit(2);
}
