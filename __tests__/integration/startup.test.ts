import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import * as fs from 'node:fs/promises';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { call, postJson } from '../fixtures/http-harness.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const TSC = path.join(ROOT, 'node_modules', 'typescript', 'lib', 'tsc.js');
const BUILD_CONFIG = path.join(ROOT, 'tsconfig.build.json');
const READY_ATTEMPTS = 100;
const READY_DELAY_MILLISECONDS = 100;

function run(command: string, args: readonly string[]): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], { cwd: ROOT, stdio: 'ignore' });
    child.once('error', reject);
    child.once('close', resolve);
  });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => {
        resolve(port);
      });
    });
  });
}

function exited(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) {
      resolve();
      return;
    }
    child.once('exit', () => {
      resolve();
    });
  });
}

async function waitUntilReady(port: number): Promise<void> {
  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt += 1) {
    try {
      await call(port, '/');
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, READY_DELAY_MILLISECONDS));
    }
  }
  throw new Error('server did not start');
}

interface ExitResult {
  readonly code: number | null;
  readonly output: string;
}

function runToExit(env: Record<string, string>, cwd: string): Promise<ExitResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(outDirectory(), 'server.js')], {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('server did not exit'));
    }, 30000);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

function occupy(): Promise<{ readonly server: net.Server; readonly port: number }> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      resolve({ server, port });
    });
  });
}

let builtDirectory = '';

function outDirectory(): string {
  return builtDirectory;
}

describe('startup', () => {
  let outDir = '';
  let dataRoot = '';
  const started: ChildProcess[] = [];

  beforeAll(async () => {
    outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-build-'));
    const code = await run(process.execPath, [
      TSC,
      '-p',
      BUILD_CONFIG,
      '--outDir',
      outDir,
      '--sourceMap',
      'false',
    ]);
    expect(code).toBe(0);
    builtDirectory = outDir;
  }, 120000);

  afterEach(async () => {
    for (const child of started.splice(0)) {
      child.kill();
      await exited(child);
    }
    if (dataRoot !== '') {
      await fs.rm(dataRoot, { recursive: true, force: true });
      dataRoot = '';
    }
  });

  afterAll(async () => {
    await fs.rm(outDir, { recursive: true, force: true });
  });

  async function start(dataDir: string): Promise<number> {
    const port = await freePort();
    const child = spawn(process.execPath, [path.join(outDir, 'server.js')], {
      cwd: dataRoot,
      env: { ...process.env, PORT: String(port), LEAF_DATA_DIR: dataDir },
      stdio: 'ignore',
    });
    started.push(child);
    await waitUntilReady(port);
    return port;
  }

  it('TC-179: listens on 127.0.0.1 only', async () => {
    dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-start-'));
    const port = await start(path.join(dataRoot, 'data'));
    const loopback = await call(port, '/');
    expect(loopback.status).toBe(200);
    const addresses = Object.values(os.networkInterfaces())
      .flatMap((list) => list ?? [])
      .filter((entry) => entry.family === 'IPv4' && !entry.internal)
      .map((entry) => entry.address);
    for (const address of addresses) {
      const reachable = await new Promise<boolean>((resolve) => {
        const socket = net.connect({ host: address, port });
        socket.once('connect', () => {
          socket.destroy();
          resolve(true);
        });
        socket.once('error', () => {
          resolve(false);
        });
      });
      expect(reachable).toBe(false);
    }
    const receipts = await fs.stat(path.join(dataRoot, 'data', 'receipts'));
    expect(receipts.isDirectory()).toBe(true);
  }, 60000);

  it('TC-180: restart keeps items', async () => {
    dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-restart-'));
    const dataDir = path.join(dataRoot, 'data');
    const first = await start(dataDir);
    const created = await postJson(first, '/api/items', {
      name: 'Monstera',
      category: 'Indoor',
      price: '12.50',
      stock: 5,
    });
    expect(created.status).toBe(201);
    const child = started.splice(0)[0];
    child?.kill();
    if (child !== undefined) {
      await exited(child);
    }
    const second = await start(dataDir);
    const page = await call(second, '/');
    expect(page.body).toContain('Monstera');
  }, 60000);

  it('TC-206: invalid PORT exits 1 with a fixed message and no input', async () => {
    dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-badport-'));
    const marker = 'abc-secret-9';
    const result = await runToExit({ PORT: marker }, dataRoot);
    expect(result.code).toBe(1);
    expect(result.output).toBe('leaf-and-pot: CONFIG_INVALID\n');
    expect(result.output).not.toContain(marker);
    expect(result.output).not.toContain(dataRoot);
    const outOfRange = await runToExit({ PORT: '70000' }, dataRoot);
    expect(outOfRange.code).toBe(1);
    expect(outOfRange.output).toBe('leaf-and-pot: CONFIG_INVALID\n');
  }, 60000);

  it('TC-207: occupied port exits 1 with a fixed bind-failure message', async () => {
    dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'leaf-busy-'));
    const { server, port } = await occupy();
    try {
      const result = await runToExit(
        { PORT: String(port), LEAF_DATA_DIR: path.join(dataRoot, 'data') },
        dataRoot,
      );
      expect(result.code).toBe(1);
      expect(result.output).toBe('leaf-and-pot: BIND_FAILED\n');
      expect(result.output).not.toContain(dataRoot);
      expect(result.output).not.toContain(String(port));
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    }
  }, 60000);

  it('TC-181: data directory is git-ignored', async () => {
    const ignore = await fs.readFile(path.join(ROOT, '.gitignore'), 'utf8');
    const rules = ignore.split(/\r?\n/).map((line) => line.trim());
    expect(rules).toContain('data/');
  });
});
