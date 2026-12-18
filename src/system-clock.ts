import type { Clock } from './types.js';

export function createSystemClock(): Clock {
  return { now: () => new Date() };
}
