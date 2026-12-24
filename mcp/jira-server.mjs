import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PROTOCOL_VERSION = '2024-11-05';
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9]*-[1-9][0-9]*$/;
const REQUEST_TIMEOUT_MS = 15000;

export function validateIssueKey(value) {
  if (typeof value !== 'string') return null;
  const key = value.trim().toUpperCase();
  return ISSUE_KEY_PATTERN.test(key) ? key : null;
}

function readConfig(env) {
  const raw = env.JIRA_BASE_URL;
  if (!raw) throw new Error('JIRA_BASE_URL is not configured');
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('JIRA_BASE_URL is not a valid URL');
  }
  if (url.protocol !== 'https:') throw new Error('JIRA_BASE_URL must use https');
  const token = env.JIRA_ACCESS_TOKEN;
  if (!token) throw new Error('JIRA_ACCESS_TOKEN is not configured');
  const mode = (env.JIRA_AUTH_MODE ?? 'bearer').toLowerCase();
  if (mode !== 'bearer' && mode !== 'basic') {
    throw new Error('JIRA_AUTH_MODE must be bearer or basic');
  }
  let authorization = `Bearer ${token}`;
  if (mode === 'basic') {
    const username = env.JIRA_USERNAME;
    if (!username) throw new Error('JIRA_USERNAME is required for basic authentication');
    authorization = `Basic ${Buffer.from(`${username}:${token}`).toString('base64')}`;
  }
  return { baseUrl: url.origin + url.pathname.replace(/\/$/, ''), authorization };
}

export function normalizeJiraIssue(issue, baseUrl = '') {
  const fields = issue.fields ?? {};
  return {
    key: issue.key,
    url: `${baseUrl}/browse/${issue.key}`,
    title: fields.summary ?? '',
    description: typeof fields.description === 'string' ? fields.description : '',
    issueType: fields.issuetype?.name ?? '',
    status: fields.status?.name ?? '',
    priority: fields.priority?.name ?? '',
    labels: Array.isArray(fields.labels) ? fields.labels : [],
    links: Array.isArray(fields.issuelinks)
      ? fields.issuelinks.map((link) => ({
          type: link.type?.name ?? '',
          issueKey: link.outwardIssue?.key ?? link.inwardIssue?.key ?? '',
        }))
      : [],
  };
}

export async function fetchJiraIssue(issueKey, fetchLike = fetch, env = process.env) {
  const key = validateIssueKey(issueKey);
  if (!key) throw new Error('Invalid Jira issue key');
  const { baseUrl, authorization } = readConfig(env);

  const response = await fetchLike(
    `${baseUrl}/rest/api/2/issue/${encodeURIComponent(key)}?fields=*all`,
    {
      method: 'GET',
      headers: { accept: 'application/json', authorization },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );
  if (!response.ok) throw new Error(`Jira issue lookup failed (${response.status})`);
  return normalizeJiraIssue(await response.json(), baseUrl);
}

function toolDefinitions() {
  return [
    {
      name: 'jira_get_issue',
      description: 'Read one Jira issue (the user story). No Jira write operations exist.',
      inputSchema: {
        type: 'object',
        properties: {
          issueKey: {
            type: 'string',
            pattern: '^[A-Z][A-Z0-9]*-[1-9][0-9]*$',
            description: 'Jira issue key, for example PROJ-123',
          },
        },
        required: ['issueKey'],
        additionalProperties: false,
      },
    },
  ];
}

function errorResponse(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

export async function handleRequest(request, fetchLike = fetch, env = process.env) {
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
        serverInfo: { name: 'leaf-pot-jira-mcp', version: '1.0.0' },
      },
    };
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: toolDefinitions() } };
  }
  if (method !== 'tools/call') return errorResponse(id, -32601, 'Method not found');
  if (params?.name !== 'jira_get_issue') return errorResponse(id, -32601, 'Unknown tool');

  try {
    const issue = await fetchJiraIssue(params.arguments?.issueKey, fetchLike, env);
    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(issue, null, 2) }],
        structuredContent: issue,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const known = /^(Invalid Jira|JIRA_|Jira issue lookup failed)/.test(message);
    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: known ? message : 'Jira lookup failed' }],
        isError: true,
      },
    };
  }
}

async function processLines() {
  const decoder = new TextDecoder();
  let buffer = '';

  async function processLine(line) {
    if (!line.trim()) return;
    let response;
    try {
      response = await handleRequest(JSON.parse(line));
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

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await processLines();
}
