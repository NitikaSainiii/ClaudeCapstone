import path from 'node:path';
import { ConfigError } from './errors.js';
import type { Config } from './types.js';

export const LISTEN_HOST = '127.0.0.1';
export const DEFAULT_PORT = 3000;
export const DEFAULT_DATA_DIR = 'data';

const PORT_PATTERN = /^[0-9]{1,5}$/;
const MIN_PORT = 1;
const MAX_PORT = 65535;

function parsePort(text: string | undefined): number {
  if (text === undefined) {
    return DEFAULT_PORT;
  }
  if (!PORT_PATTERN.test(text)) {
    throw new ConfigError();
  }
  const port = Number(text);
  if (port < MIN_PORT || port > MAX_PORT) {
    throw new ConfigError();
  }
  return port;
}

function parseDataDir(text: string | undefined, cwd: string): string {
  if (text === '') {
    throw new ConfigError();
  }
  return path.resolve(cwd, text ?? DEFAULT_DATA_DIR);
}

export function parseConfig(
  env: Readonly<Record<string, string | undefined>>,
  cwd: string,
): Config {
  return {
    port: parsePort(env['PORT']),
    dataDir: parseDataDir(env['LEAF_DATA_DIR'], cwd),
  };
}
