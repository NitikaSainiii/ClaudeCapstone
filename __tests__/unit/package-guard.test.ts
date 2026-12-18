import * as fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const PACKAGE_FILE = fileURLToPath(new URL('../../package.json', import.meta.url));

describe('package guard', () => {
  it('TC-194: package has no runtime dependencies', async () => {
    const manifest = JSON.parse(await fs.readFile(PACKAGE_FILE, 'utf8')) as Record<string, unknown>;
    expect('dependencies' in manifest).toBe(false);
    expect(typeof manifest['devDependencies']).toBe('object');
  });
});
