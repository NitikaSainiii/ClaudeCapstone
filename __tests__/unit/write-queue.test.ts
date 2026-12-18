import { describe, expect, it } from 'vitest';
import { createWriteQueue } from '../../src/write-queue.js';

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

describe('write queue', () => {
  it('TC-36: tasks run strictly in order', async () => {
    const queue = createWriteQueue();
    const events: string[] = [];
    const task = (name: string, milliseconds: number) => async () => {
      events.push(`start ${name}`);
      await delay(milliseconds);
      events.push(`end ${name}`);
    };
    await Promise.all([
      queue.enqueue(task('a', 30)),
      queue.enqueue(task('b', 5)),
      queue.enqueue(task('c', 15)),
    ]);
    expect(events).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  it('TC-37: a rejected task does not block the next', async () => {
    const queue = createWriteQueue();
    const failure = new Error('boom');
    const first = queue.enqueue(() => Promise.reject(failure));
    const second = queue.enqueue(() => Promise.resolve('next'));
    await expect(first).rejects.toBe(failure);
    await expect(second).resolves.toBe('next');
  });

  it('TC-37: a task that throws synchronously rejects its caller only', async () => {
    const queue = createWriteQueue();
    const first = queue.enqueue(() => {
      throw new Error('sync');
    });
    const second = queue.enqueue(() => Promise.resolve(2));
    await expect(first).rejects.toThrow('sync');
    await expect(second).resolves.toBe(2);
  });

  it('TC-38: results propagate and queue can drain', async () => {
    const queue = createWriteQueue();
    let finished = false;
    const one = queue.enqueue(() => Promise.resolve(1));
    const two = queue.enqueue(async () => {
      await delay(20);
      finished = true;
      return 'two';
    });
    await queue.drain();
    expect(finished).toBe(true);
    await expect(one).resolves.toBe(1);
    await expect(two).resolves.toBe('two');
  });

  it('TC-38: drain on an empty queue resolves and drain survives a failed task', async () => {
    const queue = createWriteQueue();
    await expect(queue.drain()).resolves.toBeUndefined();
    const failed = queue.enqueue(() => Promise.reject(new Error('x')));
    await expect(queue.drain()).resolves.toBeUndefined();
    await expect(failed).rejects.toThrow('x');
  });
});
