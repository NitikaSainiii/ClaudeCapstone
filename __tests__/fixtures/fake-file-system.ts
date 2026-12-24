import type { FileSystem } from '../../src/types.js';

export type FsOperation = 'read' | 'write' | 'rename' | 'copy' | 'mkdir' | 'list' | 'remove';

export interface FaultOptions {
  readonly error?: Error;
  readonly times?: number;
  readonly pathIncludes?: string;
}

interface Fault {
  remaining: number;
  readonly error: Error;
  readonly pathIncludes: string | undefined;
}

export interface FakeFileSystemOptions {
  readonly strictDirectories?: boolean;
}

export function errorWithCode(code: string): Error {
  return Object.assign(new Error(code), { code });
}

function parentOf(path: string): string {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return index <= 0 ? '' : path.slice(0, index);
}

function baseNameOf(path: string): string {
  return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
}

export class FakeFileSystem implements FileSystem {
  readonly calls: string[] = [];
  private readonly files = new Map<string, string>();
  private readonly directories = new Set<string>();
  private readonly faults = new Map<FsOperation, Fault[]>();
  private delayMilliseconds = 0;
  private readonly strictDirectories: boolean;

  constructor(options: FakeFileSystemOptions = {}) {
    this.strictDirectories = options.strictDirectories ?? false;
  }

  setDelay(milliseconds: number): void {
    this.delayMilliseconds = milliseconds;
  }

  injectFault(operation: FsOperation, options: FaultOptions = {}): void {
    const queue = this.faults.get(operation) ?? [];
    queue.push({
      remaining: options.times ?? 1,
      error: options.error ?? new Error('injected fault'),
      pathIncludes: options.pathIncludes,
    });
    this.faults.set(operation, queue);
  }

  seedFile(path: string, content: string): void {
    this.directories.add(parentOf(path));
    this.files.set(path, content);
  }

  seedDirectory(path: string): void {
    this.directories.add(path);
  }

  getFile(path: string): string | undefined {
    return this.files.get(path);
  }

  hasFile(path: string): boolean {
    return this.files.has(path);
  }

  hasDirectory(path: string): boolean {
    return this.directories.has(path);
  }

  filePaths(): string[] {
    return [...this.files.keys()].sort();
  }

  async readFile(path: string): Promise<string | undefined> {
    await this.begin('read', path);
    return this.files.get(path);
  }

  async writeFile(path: string, data: string): Promise<void> {
    await this.begin('write', path);
    this.requireParent(path);
    this.files.set(path, data);
  }

  async rename(from: string, to: string): Promise<void> {
    await this.begin('rename', from, to);
    const content = this.files.get(from);
    if (content === undefined) {
      throw errorWithCode('ENOENT');
    }
    this.requireParent(to);
    this.files.delete(from);
    this.files.set(to, content);
  }

  async copyFile(from: string, to: string): Promise<void> {
    await this.begin('copy', from, to);
    const content = this.files.get(from);
    if (content === undefined) {
      throw errorWithCode('ENOENT');
    }
    this.requireParent(to);
    this.files.set(to, content);
  }

  async mkdir(path: string): Promise<void> {
    await this.begin('mkdir', path);
    this.directories.add(path);
  }

  async list(directory: string): Promise<readonly string[]> {
    await this.begin('list', directory);
    return [...this.files.keys()]
      .filter((path) => parentOf(path) === directory)
      .map(baseNameOf)
      .sort();
  }

  async remove(path: string): Promise<void> {
    await this.begin('remove', path);
    this.files.delete(path);
  }

  private requireParent(path: string): void {
    if (this.strictDirectories && !this.directories.has(parentOf(path))) {
      throw errorWithCode('ENOENT');
    }
  }

  private async begin(operation: FsOperation, ...paths: string[]): Promise<void> {
    this.calls.push(`${operation}:${paths.join('>')}`);
    if (this.delayMilliseconds > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, this.delayMilliseconds));
    }
    const queue = this.faults.get(operation) ?? [];
    const fault = queue.find(
      (candidate) =>
        candidate.remaining > 0 &&
        (candidate.pathIncludes === undefined ||
          paths.some((path) => path.includes(candidate.pathIncludes ?? ''))),
    );
    if (fault !== undefined) {
      fault.remaining -= 1;
      throw fault.error;
    }
  }
}
