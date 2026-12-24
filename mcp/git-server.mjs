import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);
const PROTOCOL_VERSION = '2024-11-05';
const MAX_DIFF_CONTEXT = 20;
const MAX_LOG_COUNT = 50;

async function runGit(args, repositoryPath) {
  const { stdout } = await execFileAsync('git', args, {
    cwd: repositoryPath,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
}

export function stripCredentials(text) {
  return text.replace(/(https?:\/\/)[^/@\s]+@/g, '$1');
}

function toolDefinitions() {
  const none = { type: 'object', properties: {}, additionalProperties: false };
  return [
    {
      name: 'git_status',
      description: 'Read the status and current branch of the configured repository.',
      inputSchema: none,
    },
    {
      name: 'git_diff',
      description: 'Read unstaged, staged, or all tracked changes.',
      inputSchema: {
        type: 'object',
        properties: {
          scope: { type: 'string', enum: ['unstaged', 'staged', 'all'] },
          contextLines: { type: 'integer', minimum: 0, maximum: MAX_DIFF_CONTEXT },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'git_log',
      description: 'Read recent commit summaries.',
      inputSchema: {
        type: 'object',
        properties: { count: { type: 'integer', minimum: 1, maximum: MAX_LOG_COUNT } },
        additionalProperties: false,
      },
    },
    { name: 'git_branches', description: 'List local branches.', inputSchema: none },
    {
      name: 'git_remotes',
      description: 'List configured remotes (credentials removed).',
      inputSchema: none,
    },
  ];
}

function errorResponse(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function toolError(message) {
  return { content: [{ type: 'text', text: message }], isError: true };
}

function buildGitArgs(name, args) {
  if (name === 'git_status') return { gitArgs: ['status', '--short', '--branch'] };
  if (name === 'git_branches') return { gitArgs: ['branch', '--list', '--no-color'] };
  if (name === 'git_remotes') return { gitArgs: ['remote', '-v'], sanitize: true };
  if (name === 'git_diff') {
    const scope = args.scope ?? 'unstaged';
    const contextLines = args.contextLines ?? 3;
    if (!['unstaged', 'staged', 'all'].includes(scope)) return { error: 'Invalid diff scope.' };
    if (!Number.isInteger(contextLines) || contextLines < 0 || contextLines > MAX_DIFF_CONTEXT) {
      return { error: 'Invalid diff context line count.' };
    }
    const prefix = scope === 'staged' ? ['diff', '--cached'] : ['diff'];
    if (scope === 'all') prefix.push('HEAD');
    return {
      gitArgs: [...prefix, '--no-ext-diff', '--no-textconv', `--unified=${contextLines}`, '--'],
    };
  }
  if (name === 'git_log') {
    const count = args.count ?? 10;
    if (!Number.isInteger(count) || count < 1 || count > MAX_LOG_COUNT) {
      return { error: 'Invalid commit count.' };
    }
    return {
      gitArgs: [
        'log',
        `--max-count=${count}`,
        '--date=iso-strict',
        '--pretty=format:%h%x09%ad%x09%s',
      ],
    };
  }
  return { error: 'Unknown read-only Git tool.' };
}

export async function handleRequest(request, repositoryPath, runGitLike = runGit) {
  const id = request?.id;
  const method = request?.method;
  const params = request?.params;

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'leaf-pot-git-mcp', version: '1.0.0' },
      },
    };
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: toolDefinitions() } };
  }
  if (method !== 'tools/call') return errorResponse(id, -32601, 'Method not found');

  const { gitArgs, sanitize, error } = buildGitArgs(params?.name, params?.arguments ?? {});
  if (error) return { jsonrpc: '2.0', id, result: toolError(error) };

  try {
    const output = await runGitLike(gitArgs, repositoryPath);
    const text = output ? (sanitize ? stripCredentials(output) : output) : '(no output)';
    return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } };
  } catch {
    return { jsonrpc: '2.0', id, result: toolError('Unable to read Git data.') };
  }
}

async function processLines(repositoryPath) {
  const decoder = new TextDecoder();
  let buffer = '';

  async function processLine(line) {
    if (!line.trim()) return;
    let response;
    try {
      response = await handleRequest(JSON.parse(line), repositoryPath);
    } catch {
      response = errorResponse(null, -32700, 'Parse error');
    }
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  }

  for await (const chunk of process.stdin) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      await processLine(line);
      newline = buffer.indexOf('\n');
    }
  }
  await processLine(buffer + decoder.decode());
}

async function start() {
  const requestedPath = resolve(process.argv[2] ?? process.cwd());
  const repositoryPath = (await runGit(['rev-parse', '--show-toplevel'], requestedPath)).trim();
  await processLines(repositoryPath);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await start().catch(() => {
    process.stderr.write('Git MCP could not open the configured repository.\n');
    process.exitCode = 1;
  });
}
