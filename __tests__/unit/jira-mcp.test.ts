import { describe, expect, it } from 'vitest';
import {
  fetchJiraIssue,
  handleRequest,
  normalizeJiraIssue,
  validateIssueKey,
} from '../../mcp/jira-server.mjs';

const ENV = { JIRA_BASE_URL: 'https://jira.example.com', JIRA_ACCESS_TOKEN: 'test-token' };

function okFetch(body: unknown) {
  return async () =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
}

describe('Jira MCP: key validation', () => {
  it('accepts keys and upper-cases them', () => {
    expect(validateIssueKey('proj-123')).toBe('PROJ-123');
    expect(validateIssueKey(' LEAF-1 ')).toBe('LEAF-1');
  });

  it('rejects URLs, zero numbers, bad shapes and non-strings', () => {
    expect(validateIssueKey('https://jira.example.com/browse/PROJ-1')).toBeNull();
    expect(validateIssueKey('PROJ-0')).toBeNull();
    expect(validateIssueKey('INVALID')).toBeNull();
    expect(validateIssueKey('../PROJ-1')).toBeNull();
    expect(validateIssueKey(42)).toBeNull();
  });
});

describe('Jira MCP: normalizeJiraIssue', () => {
  it('maps fields and links', () => {
    const issue = normalizeJiraIssue(
      {
        key: 'PROJ-1',
        fields: {
          summary: 'Story',
          description: 'Body',
          issuetype: { name: 'Story' },
          status: { name: 'Ready' },
          priority: { name: 'Medium' },
          labels: ['leaf'],
          issuelinks: [
            { type: { name: 'Relates' }, outwardIssue: { key: 'PROJ-2' } },
            { type: { name: 'Blocks' }, inwardIssue: { key: 'PROJ-3' } },
            {},
          ],
        },
      },
      'https://jira.example.com',
    );
    expect(issue.url).toBe('https://jira.example.com/browse/PROJ-1');
    expect(issue.title).toBe('Story');
    expect(issue.links.map((link) => link.issueKey)).toEqual(['PROJ-2', 'PROJ-3', '']);
  });

  it('uses empty defaults for missing fields', () => {
    const issue = normalizeJiraIssue({ key: 'PROJ-1', fields: { description: { type: 'doc' } } });
    expect(issue).toMatchObject({ title: '', description: '', labels: [], links: [] });
    expect(normalizeJiraIssue({ key: 'PROJ-1' }).status).toBe('');
  });
});

describe('Jira MCP: fetchJiraIssue', () => {
  it('sends a read-only GET with a bearer token', async () => {
    const fakeFetch = async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://jira.example.com/rest/api/2/issue/PROJ-1?fields=*all');
      expect(init?.method).toBe('GET');
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer test-token');
      return okFetch({ key: 'PROJ-1', fields: { summary: 'S' } })();
    };
    const issue = await fetchJiraIssue('proj-1', fakeFetch, ENV);
    expect(issue.title).toBe('S');
  });

  it('supports basic authentication', async () => {
    const fakeFetch = async (_url: string, init?: RequestInit) => {
      const expected = `Basic ${Buffer.from('me:test-token').toString('base64')}`;
      expect(new Headers(init?.headers).get('authorization')).toBe(expected);
      return okFetch({ key: 'PROJ-1' })();
    };
    const env = { ...ENV, JIRA_AUTH_MODE: 'basic', JIRA_USERNAME: 'me' };
    await fetchJiraIssue('PROJ-1', fakeFetch, env);
  });

  it.each([
    ['invalid key', 'bad', ENV, 'Invalid Jira issue key'],
    ['no base url', 'PROJ-1', { JIRA_ACCESS_TOKEN: 'x' }, 'JIRA_BASE_URL is not configured'],
    ['bad base url', 'PROJ-1', { ...ENV, JIRA_BASE_URL: 'nope' }, 'not a valid URL'],
    [
      'http base url',
      'PROJ-1',
      { ...ENV, JIRA_BASE_URL: 'http://j.example.com' },
      'must use https',
    ],
    ['no token', 'PROJ-1', { JIRA_BASE_URL: ENV.JIRA_BASE_URL }, 'JIRA_ACCESS_TOKEN'],
    ['bad mode', 'PROJ-1', { ...ENV, JIRA_AUTH_MODE: 'x' }, 'JIRA_AUTH_MODE'],
    ['basic without user', 'PROJ-1', { ...ENV, JIRA_AUTH_MODE: 'basic' }, 'JIRA_USERNAME'],
  ])('rejects %s', async (_name, key, env, message) => {
    await expect(fetchJiraIssue(key, okFetch({}), env)).rejects.toThrow(message);
  });

  it('reports the status without the response body on failure', async () => {
    const failing = async () => new Response('secret detail', { status: 404 });
    await expect(fetchJiraIssue('PROJ-1', failing, ENV)).rejects.toThrow(
      'Jira issue lookup failed (404)',
    );
  });
});

describe('Jira MCP: protocol', () => {
  it('answers initialize, tools/list and ignores the initialized notification', async () => {
    const init = await handleRequest({ id: 1, method: 'initialize' });
    expect(JSON.stringify(init)).toContain('leaf-pot-jira-mcp');
    const list = await handleRequest({ id: 2, method: 'tools/list' });
    expect(JSON.stringify(list)).toContain('jira_get_issue');
    expect(await handleRequest({ method: 'notifications/initialized' })).toBeNull();
  });

  it('returns structured content for a call', async () => {
    const response = await handleRequest(
      {
        id: 3,
        method: 'tools/call',
        params: { name: 'jira_get_issue', arguments: { issueKey: 'PROJ-1' } },
      },
      okFetch({ key: 'PROJ-1', fields: { summary: 'S' } }),
      ENV,
    );
    expect(JSON.stringify(response)).toContain('structuredContent');
  });

  it('returns a tool error that hides unexpected failure details', async () => {
    const boom = async () => {
      throw new Error('socket /secret/path');
    };
    const response = await handleRequest(
      {
        id: 4,
        method: 'tools/call',
        params: { name: 'jira_get_issue', arguments: { issueKey: 'PROJ-1' } },
      },
      boom,
      ENV,
    );
    expect(JSON.stringify(response)).toContain('Jira lookup failed');
    expect(JSON.stringify(response)).not.toContain('secret');
  });

  it('keeps known configuration messages and omits the token', async () => {
    const response = await handleRequest(
      {
        id: 5,
        method: 'tools/call',
        params: { name: 'jira_get_issue', arguments: { issueKey: 'bad' } },
      },
      okFetch({}),
      ENV,
    );
    expect(JSON.stringify(response)).toContain('Invalid Jira issue key');
    expect(JSON.stringify(response)).not.toContain('test-token');
  });

  it('rejects unknown tools and methods', async () => {
    const tool = await handleRequest({
      id: 6,
      method: 'tools/call',
      params: { name: 'jira_edit' },
    });
    expect(JSON.stringify(tool)).toContain('Unknown tool');
    const method = await handleRequest({ id: 7, method: 'nope' });
    expect(JSON.stringify(method)).toContain('Method not found');
  });
});
