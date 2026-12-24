import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PORT, LISTEN_HOST, parseConfig } from '../../src/config.js';
import { ConfigError } from '../../src/errors.js';

const CWD = path.resolve(tmpdir(), 'leaf-cwd');

describe('config', () => {
  it('TC-33: config defaults and valid port', () => {
    expect(LISTEN_HOST).toBe('127.0.0.1');
    expect(parseConfig({}, CWD)).toEqual({
      port: DEFAULT_PORT,
      dataDir: path.resolve(CWD, 'data'),
    });
    expect(DEFAULT_PORT).toBe(3000);
    expect(parseConfig({ PORT: '8080' }, CWD).port).toBe(8080);
  });

  it('TC-34: invalid port rejected', () => {
    for (const port of ['0', '65536', 'abc', '1.5', '', '-1', '100000', ' 80']) {
      expect(() => parseConfig({ PORT: port }, CWD), JSON.stringify(port)).toThrow(ConfigError);
    }
    expect(parseConfig({ PORT: '1' }, CWD).port).toBe(1);
    expect(parseConfig({ PORT: '65535' }, CWD).port).toBe(65535);
    expect(() => parseConfig({ PORT: 'abc' }, CWD)).toThrow('The configuration is not valid.');
  });

  it('TC-35: data directory is absolute', () => {
    const relative = parseConfig({ LEAF_DATA_DIR: path.join('var', 'shop') }, CWD);
    expect(path.isAbsolute(relative.dataDir)).toBe(true);
    expect(relative.dataDir).toBe(path.resolve(CWD, 'var', 'shop'));
    const absolute = path.resolve(tmpdir(), 'elsewhere');
    expect(parseConfig({ LEAF_DATA_DIR: absolute }, CWD).dataDir).toBe(absolute);
    expect(() => parseConfig({ LEAF_DATA_DIR: '' }, CWD)).toThrow(ConfigError);
  });
});
