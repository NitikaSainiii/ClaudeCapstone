import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TESTS_DIR = fileURLToPath(new URL('..', import.meta.url));
const CASES_FILE = fileURLToPath(new URL('../../docs/LEAF-001/test-cases.md', import.meta.url));
const FR_COUNT = 20;
const NFR_COUNT = 18;

const BANNED = new RegExp(`\\.(${['on', 'ly'].join('')}|${['sk', 'ip'].join('')})`);

async function listTestFiles(directory: string): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        return await listTestFiles(full);
      }
      return entry.name.endsWith('.ts') ? [full] : [];
    }),
  );
  return nested.flat();
}

function traceabilityRows(text: string): Map<string, string> {
  const start = text.indexOf('## 3. Traceability');
  const end = text.indexOf('## 4.');
  const rows = new Map<string, string>();
  for (const line of text.slice(start, end).split(/\r?\n/)) {
    const cells = line.split('|').map((cell) => cell.trim());
    const id = cells[1] ?? '';
    if (/^(FR|NFR)-[0-9]+$/.test(id)) {
      rows.set(id, cells[3] ?? '');
    }
  }
  return rows;
}

describe('process guards', () => {
  it('TC-195: no only or skip in tests', async () => {
    const files = await listTestFiles(TESTS_DIR);
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const file of files) {
      if (BANNED.test(await fs.readFile(file, 'utf8'))) {
        offenders.push(path.relative(TESTS_DIR, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('TC-196: every requirement has a test case', async () => {
    const rows = traceabilityRows(await fs.readFile(CASES_FILE, 'utf8'));
    const expected = [
      ...Array.from({ length: FR_COUNT }, (_, index) => `FR-${String(index + 1)}`),
      ...Array.from({ length: NFR_COUNT }, (_, index) => `NFR-${String(index + 1)}`),
    ];
    for (const id of expected) {
      expect(rows.get(id) ?? '', id).toMatch(/TC-[0-9]+/);
    }
    expect(rows.size).toBe(expected.length);
  });
});
