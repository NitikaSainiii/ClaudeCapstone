import * as vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CLIENT_SCRIPT } from '../../src/client-script.js';

interface FetchCall {
  readonly url: string;
  readonly init: { method: string; headers: Record<string, string>; body: string };
}

interface FakeResponse {
  readonly ok: boolean;
  json(): Promise<unknown>;
}

type SubmitHandler = (event: { preventDefault(): void }) => void;

class FakeElement {
  textContent = '';
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  private readonly fields = new Map<string, { value: string }>();
  private handler: SubmitHandler | undefined;
  prevented = false;

  constructor(
    fields: Readonly<Record<string, string>> = {},
    attributes: Readonly<Record<string, string>> = {},
  ) {
    for (const [name, value] of Object.entries(fields)) {
      this.fields.set(name, { value });
    }
    for (const [name, value] of Object.entries(attributes)) {
      this.attributes.set(name, value);
    }
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  appendChild(child: FakeElement): void {
    this.children.push(child);
  }

  querySelector(selector: string): { value: string } | null {
    const match = /^\[name="([a-z]+)"\]$/.exec(selector);
    return this.fields.get(match?.[1] ?? '') ?? null;
  }

  addEventListener(name: string, handler: SubmitHandler): void {
    if (name === 'submit') {
      this.handler = handler;
    }
  }

  submit(): void {
    this.handler?.({
      preventDefault: () => {
        this.prevented = true;
      },
    });
  }
}

interface Page {
  readonly status: FakeElement;
  readonly addForm: FakeElement;
  readonly orderForm: FakeElement;
  readonly ratingForm: FakeElement;
  readonly calls: FetchCall[];
  readonly reloads: { count: number };
}

function flush(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

function respond(ok: boolean, data: unknown): Promise<FakeResponse> {
  return Promise.resolve({ ok, json: () => Promise.resolve(data) });
}

function run(answer: () => Promise<FakeResponse>, options: { withStatus?: boolean } = {}): Page {
  const status = new FakeElement();
  const addForm = new FakeElement({
    name: 'Fern',
    category: 'Indoor',
    price: '4.50',
    stock: '5',
    description: '',
  });
  const orderForm = new FakeElement({ quantity: '2' }, { 'data-item-id': 'ITM-0001' });
  const ratingForm = new FakeElement({ value: '4' }, { 'data-item-id': 'ITM-0001' });
  const calls: FetchCall[] = [];
  const reloads = { count: 0 };
  const elements = new Map<string, FakeElement>([
    ['add-item-form', addForm],
    ['status', status],
  ]);
  if (options.withStatus === false) {
    elements.delete('status');
  }
  const document = {
    getElementById: (id: string) => elements.get(id) ?? null,
    querySelectorAll: (selector: string) =>
      selector === '.order-form' ? [orderForm] : selector === '.rating-form' ? [ratingForm] : [],
    createElement: () => new FakeElement(),
  };
  const fetch = (url: string, init: FetchCall['init']): Promise<FakeResponse> => {
    calls.push({ url, init });
    return answer();
  };
  const location = {
    reload: () => {
      reloads.count += 1;
    },
  };
  vm.runInNewContext(CLIENT_SCRIPT, { document, fetch, location });
  return { status, addForm, orderForm, ratingForm, calls, reloads };
}

describe('client script', () => {
  it('TC-133: add form posts JSON', async () => {
    const page = run(() => respond(true, { item: {} }));
    page.addForm.submit();
    await flush();
    expect(page.addForm.prevented).toBe(true);
    expect(page.calls).toHaveLength(1);
    const call = page.calls[0];
    expect(call?.url).toBe('/api/items');
    expect(call?.init.method).toBe('POST');
    expect(call?.init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(call?.init.body ?? '')).toEqual({
      name: 'Fern',
      category: 'Indoor',
      price: '4.50',
      stock: '5',
      description: '',
    });
    expect(page.reloads.count).toBe(1);
  });

  it('TC-134: order confirmation with link', async () => {
    const page = run(() =>
      respond(true, { order: { id: 'ORD-0001' }, receiptUrl: '/receipts/ORD-0001' }),
    );
    page.orderForm.submit();
    await flush();
    expect(page.calls[0]?.url).toBe('/api/orders');
    expect(JSON.parse(page.calls[0]?.init.body ?? '')).toEqual({
      itemId: 'ITM-0001',
      quantity: '2',
    });
    expect(page.status.textContent).toBe('Order ORD-0001 placed. ');
    expect(page.status.children).toHaveLength(1);
    const link = page.status.children[0];
    expect(link?.getAttribute('href')).toBe('/receipts/ORD-0001');
    expect(link?.textContent).toBe('View receipt');
  });

  it('TC-135: unsafe receiptUrl gives no link', async () => {
    for (const receiptUrl of [
      'javascript:alert(1)',
      '//evil.test/x',
      '/receipts/../x',
      '/receipts/ORD-1',
      42,
    ]) {
      const page = run(() => respond(true, { receiptUrl }));
      page.orderForm.submit();
      await flush();
      expect(page.status.textContent).toBe('Order placed.');
      expect(page.status.children).toHaveLength(0);
    }
    const missing = run(() => respond(true, null));
    missing.orderForm.submit();
    await flush();
    expect(missing.status.textContent).toBe('Order placed.');
  });

  it('TC-136: text only via textContent', async () => {
    expect(CLIENT_SCRIPT).not.toContain('innerHTML');
    expect(CLIENT_SCRIPT).not.toContain('eval');
    expect(CLIENT_SCRIPT).not.toContain('document.write');
    const text = '<b>bold</b>';
    const page = run(() => respond(false, { error: { message: text } }));
    page.orderForm.submit();
    await flush();
    expect(page.status.textContent).toBe(text);
    expect(page.status.children).toHaveLength(0);
    const unsafe = run(() => respond(true, { receiptUrl: '/receipts/ORD-0002' }));
    unsafe.orderForm.submit();
    await flush();
    expect(unsafe.status.textContent).toBe('Order ORD-0002 placed. ');
    const quiet = run(() => respond(false, {}), { withStatus: false });
    quiet.orderForm.submit();
    await flush();
    expect(quiet.status.textContent).toBe('');
  });

  it('TC-137: rating posts JSON', async () => {
    const page = run(() => respond(true, { averageRating: '4.5' }));
    page.ratingForm.submit();
    await flush();
    expect(page.calls[0]?.url).toBe('/api/ratings');
    expect(page.calls[0]?.init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(page.calls[0]?.init.body ?? '')).toEqual({ itemId: 'ITM-0001', value: '4' });
    expect(page.status.textContent).toBe('Rating saved. Average rating: 4.5.');
    const bare = run(() => respond(true, {}));
    bare.ratingForm.submit();
    await flush();
    expect(bare.status.textContent).toBe('Rating saved.');
  });

  it('TC-138: failures show fixed messages', async () => {
    const cases: readonly [number, string][] = [
      [400, 'The field price must be a plain decimal.'],
      [409, 'Not enough stock for this order.'],
      [413, 'The request body is larger than 10 KB.'],
    ];
    for (const [, message] of cases) {
      const page = run(() => respond(false, { error: { reason: 'X', message } }));
      page.orderForm.submit();
      await flush();
      expect(page.status.textContent).toBe(message);
    }
    const notJson = run(() =>
      Promise.resolve({ ok: false, json: () => Promise.reject(new Error('bad')) }),
    );
    notJson.addForm.submit();
    await flush();
    expect(notJson.status.textContent).toBe('The request failed.');
    expect(notJson.reloads.count).toBe(0);

    const rejected = run(() => Promise.reject(new Error('down')));
    rejected.ratingForm.submit();
    await flush();
    expect(rejected.status.textContent).toBe('The request could not be sent.');

    const throwing = run(() => {
      throw new Error('sync');
    });
    throwing.orderForm.submit();
    await flush();
    expect(throwing.status.textContent).toBe('The request could not be sent.');
  });
});
