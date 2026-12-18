import { describe, expect, it } from 'vitest';
import { renderAddItemPage, renderErrorPage, renderSearchPage } from '../../src/pages.js';
import { CATEGORY_MAX, DESCRIPTION_MAX, NAME_MAX } from '../../src/validation.js';
import { buildItem } from '../fixtures/builders.js';
import type { SearchResult } from '../../src/types.js';

const XSS = '<img src=x onerror=alert(1)>';

function result(overrides: Partial<SearchResult> = {}): SearchResult {
  return buildItem(overrides);
}

function labelsAndControls(html: string): { ids: string[]; labelFor: string[] } {
  const ids = [...html.matchAll(/<(?:input|select|textarea)\b[^>]*\bid="([^"]*)"/g)].map(
    (match) => match[1] ?? '',
  );
  const labelFor = [...html.matchAll(/<label for="([^"]*)">/g)].map((match) => match[1] ?? '');
  return { ids, labelFor };
}

describe('pages', () => {
  it('TC-123: Add Item page lists items', () => {
    const older = buildItem({ seq: 1, name: 'Fern', priceCents: 900, stock: 4 });
    const newer = buildItem({ seq: 2, name: 'Cactus', description: 'Spiky', stock: 0 });
    const html = renderAddItemPage([newer, older]);
    expect(html).toContain(
      '<tr><td>Fern</td><td>Indoor</td><td>$9.00</td><td>4</td><td>Not Found</td></tr>',
    );
    expect(html).toContain(
      '<tr><td>Cactus</td><td>Indoor</td><td>$12.50</td><td>0</td><td>Spiky</td></tr>',
    );
    expect(html.indexOf('Cactus')).toBeLessThan(html.indexOf('>Fern<'));
    expect(html).not.toContain('No plants yet');
    expect(renderAddItemPage([])).toContain('No plants yet');
    expect(renderAddItemPage([])).not.toContain('<table>');
  });

  it('TC-124: search row shows all details', () => {
    const html = renderSearchPage('', [result({ name: 'Monstera' })]);
    expect(html).toContain('<td>Monstera</td><td>Indoor</td><td>$12.50</td><td>5</td>');
    expect(html).toContain('<td>Not Found</td><td>No ratings yet</td>');
  });

  it('TC-125: no match message', () => {
    const html = renderSearchPage('zzz', []);
    expect(html).toContain('<p>No plants found</p>');
    expect(html).not.toContain('<tbody>');
    expect(html).not.toContain('order-form');
  });

  it('TC-126: average rating with one decimal', () => {
    const html = renderSearchPage('', [
      result({ averageRating: 4.7 }),
      result({ seq: 2, averageRating: 4 }),
    ]);
    expect(html).toContain('<td>4.7</td>');
    expect(html).toContain('<td>4.0</td>');
  });

  it('TC-127: money format in pages', () => {
    const items = [
      buildItem({ seq: 1, name: 'A', priceCents: 0 }),
      buildItem({ seq: 2, name: 'B', priceCents: 1250 }),
      buildItem({ seq: 3, name: 'C', priceCents: 100000 }),
    ];
    const add = renderAddItemPage(items);
    const search = renderSearchPage('', items);
    for (const page of [add, search]) {
      expect(page).toContain('$0.00');
      expect(page).toContain('$12.50');
      expect(page).toContain('$1000.00');
    }
  });

  it('TC-128: user text and IDs are escaped', () => {
    const escaped = '&lt;img src=x onerror=alert(1)&gt;';
    const item = buildItem({ name: XSS, category: XSS, description: XSS });
    const pages = [renderAddItemPage([item]), renderSearchPage(XSS, [item])];
    for (const page of pages) {
      expect(page).not.toContain('<img');
      expect(page).toContain(`<td>${escaped}</td>`);
    }
    expect(pages[1]).toContain(`value="${escaped}"`);
    expect(pages[1]).toContain('<td>' + escaped + '</td><td>' + escaped + '</td>');
    const quoted = renderSearchPage('"><b>', []);
    expect(quoted).toContain('value="&quot;&gt;&lt;b&gt;"');
    const handEdited = renderSearchPage('', [buildItem({ seq: 12345 })]);
    expect(handEdited).toContain('data-item-id="ITM-12345"');
  });

  it('TC-129: every field has a label', () => {
    const pages = [renderAddItemPage([]), renderSearchPage('', [result(), result({ seq: 2 })])];
    for (const page of pages) {
      const { ids, labelFor } = labelsAndControls(page);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        expect(labelFor.filter((candidate) => candidate === id)).toHaveLength(1);
      }
    }
    expect(labelsAndControls(pages[0] ?? '').ids).toEqual([
      'name',
      'category',
      'price',
      'stock',
      'description',
    ]);
  });

  it('TC-130: plain HTML structure', () => {
    const pages = [renderAddItemPage([]), renderSearchPage('', [])];
    for (const page of pages) {
      expect(page.startsWith('<!DOCTYPE html>')).toBe(true);
      expect(page).toContain('<script src="/assets/client.js"></script>');
      expect(page).not.toMatch(/<script(?![^>]*\bsrc=)/);
      expect(page).not.toContain('<style');
      expect(page).not.toMatch(/\sstyle=/);
      expect(page).not.toMatch(/\son[a-z]+=/);
      expect(page).toMatch(/<noscript><p>JavaScript is needed[^<]*<\/p><\/noscript>/);
      expect(page).toContain('<div id="status" role="status"></div>');
    }
    const add = pages[0] ?? '';
    expect(add).toContain(`id="name" name="name" type="text" maxlength="${NAME_MAX}" required`);
    expect(add).toContain(`maxlength="${CATEGORY_MAX}" required`);
    expect(add).toContain(
      `<input id="description" name="description" type="text" maxlength="${DESCRIPTION_MAX}">`,
    );
    expect(add).not.toContain('<textarea');
    expect(add).toContain('id="add-item-form"');
    expect(pages[1]).toContain('<form method="get" action="/search">');
  });

  it('TC-131: order and rating controls on each row', () => {
    const html = renderSearchPage('', [result({ seq: 1 }), result({ seq: 2, name: 'Fern' })]);
    for (const id of ['ITM-0001', 'ITM-0002']) {
      expect(html).toContain(`<form class="order-form" data-item-id="${id}">`);
      expect(html).toContain(`<label for="qty-${id}">Quantity</label>`);
      expect(html).toContain(`<input id="qty-${id}" name="quantity" type="text" value="1">`);
      expect(html).toContain(`<form class="rating-form" data-item-id="${id}">`);
      expect(html).toContain(`<label for="rate-${id}">Rating (1 to 5)</label>`);
      expect(html).toContain(`<input id="rate-${id}" name="value" type="text">`);
    }
    expect(html).toContain('<button type="submit">Order</button>');
    expect(html).toContain('<button type="submit">Rate</button>');
    expect(html).toContain('<div id="status" role="status"></div>');
  });

  it('TC-132: error page shows only the fixed message', () => {
    const html = renderErrorPage('The page was not found.');
    expect(html).toContain('<p>The page was not found.</p>');
    expect(html).not.toContain('script src');
    expect(renderErrorPage(XSS)).not.toContain('<img');
    expect(html).not.toContain('<script');
  });
});
