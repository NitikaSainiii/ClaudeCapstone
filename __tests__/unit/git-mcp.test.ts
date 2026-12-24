import { describe, expect, it } from 'vitest';
import { handleRequest, stripCredentials } from '../../mcp/git-server.mjs';

function call(name: string, args?: Record<string, unknown>) {
  return { id: 1, method: 'tools/call', params: { name, arguments: args } };
}

function recorder(output = 'out') {
  const seen: string[][] = [];
  const run = async (args: string[]) => {
    seen.push(args);
    return output;
  };
  return { seen, run };
}

describe('Git MCP', () => {
  it('lists only read-only tools', async () => {
    const response = JSON.stringify(await handleRequest({ id: 1, method: 'tools/list' }, '/repo'));
    for (const name of ['git_status', 'git_diff', 'git_log', 'git_branches', 'git_remotes']) {
      expect(response).toContain(name);
    }
    expect(response).not.toMatch(/git_(commit|push|add|checkout|reset)/);
  });

  it('answers initialize and ignores the initialized notification', async () => {
    expect(JSON.stringify(await handleRequest({ id: 1, method: 'initialize' }, '/repo'))).toContain(
      'leaf-pot-git-mcp',
    );
    expect(await handleRequest({ method: 'notifications/initialized' }, '/repo')).toBeNull();
  });

  it('maps each tool to fixed git arguments', async () => {
    const { seen, run } = recorder();
    await handleRequest(call('git_status'), '/repo', run);
    await handleRequest(call('git_branches'), '/repo', run);
    await handleRequest(call('git_log', { count: 5 }), '/repo', run);
    await handleRequest(call('git_log'), '/repo', run);
    expect(seen[0]).toEqual(['status', '--short', '--branch']);
    expect(seen[1]).toEqual(['branch', '--list', '--no-color']);
    expect(seen[2]).toContain('--max-count=5');
    expect(seen[3]).toContain('--max-count=10');
  });

  it('builds diff arguments for each scope', async () => {
    const { seen, run } = recorder();
    await handleRequest(call('git_diff'), '/repo', run);
    await handleRequest(call('git_diff', { scope: 'staged', contextLines: 0 }), '/repo', run);
    await handleRequest(call('git_diff', { scope: 'all' }), '/repo', run);
    expect(seen[0]).toEqual(['diff', '--no-ext-diff', '--no-textconv', '--unified=3', '--']);
    expect(seen[1]).toContain('--cached');
    expect(seen[2]).toContain('HEAD');
  });

  it.each([
    ['git_diff', { scope: 'evil' }],
    ['git_diff', { contextLines: 99 }],
    ['git_diff', { contextLines: 1.5 }],
    ['git_log', { count: 0 }],
    ['git_log', { count: 51 }],
    ['git_commit', {}],
  ])('rejects invalid input to %s', async (name, args) => {
    const { seen, run } = recorder();
    const response = JSON.stringify(await handleRequest(call(name, args), '/repo', run));
    expect(response).toContain('isError');
    expect(seen).toHaveLength(0);
  });

  it('removes credentials from remote URLs', async () => {
    const { run } = recorder('origin\thttps://user:tok@github.com/a/b.git (fetch)\n');
    const response = JSON.stringify(await handleRequest(call('git_remotes'), '/repo', run));
    expect(response).toContain('https://github.com/a/b.git');
    expect(response).not.toContain('tok');
    expect(stripCredentials('http://x@h/p')).toBe('http://h/p');
  });

  it('returns a placeholder for empty output and a generic error on failure', async () => {
    expect(
      JSON.stringify(await handleRequest(call('git_status'), '/repo', async () => '')),
    ).toContain('(no output)');
    const failing = async () => {
      throw new Error('fatal: /secret/path');
    };
    const response = JSON.stringify(await handleRequest(call('git_status'), '/repo', failing));
    expect(response).toContain('Unable to read Git data.');
    expect(response).not.toContain('secret');
  });

  it('rejects unknown methods', async () => {
    expect(JSON.stringify(await handleRequest({ id: 2, method: 'x' }, '/repo'))).toContain(
      'Method not found',
    );
  });
});
