import type { Clock } from '../../src/types.js';

export const FIXED_TIME = '2026-12-16T09:30:00.000Z';

export interface FixedClock extends Clock {
  set(iso: string): void;
  advance(milliseconds: number): void;
}

export function createFixedClock(iso: string = FIXED_TIME): FixedClock {
  let current = new Date(iso).getTime();
  return {
    now: () => new Date(current),
    set: (next) => {
      current = new Date(next).getTime();
    },
    advance: (milliseconds) => {
      current += milliseconds;
    },
  };
}
