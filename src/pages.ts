import { escapeHtml } from './escape.js';
import { formatCents } from './money.js';
import { formatAverage } from './ratings.js';
import type { Item, SearchResult } from './types.js';
import { CATEGORY_MAX, DESCRIPTION_MAX, NAME_MAX, STOCK_MAX, formatItemId } from './validation.js';

export const NOT_FOUND_TEXT = 'Not Found';
export const NO_PLANTS_YET_TEXT = 'No plants yet';
export const NO_PLANTS_FOUND_TEXT = 'No plants found';
export const ADD_NOSCRIPT_TEXT = 'JavaScript is needed to add items.';
export const SEARCH_NOSCRIPT_TEXT = 'JavaScript is needed to order and rate plants.';

const BRAND = 'Leaf &amp; Pot';

function layout(title: string, body: string, withScript: boolean): string {
  const script = withScript ? '<script src="/assets/client.js"></script>\n' : '';
  return (
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    `<title>${escapeHtml(title)}</title>\n</head>\n<body>\n${body}\n${script}</body>\n</html>\n`
  );
}

function textField(id: string, label: string, extra = ''): string {
  return (
    `<p><label for="${id}">${label}</label> ` +
    `<input id="${id}" name="${id}" type="text"${extra}></p>`
  );
}

function addItemForm(): string {
  return [
    '<form id="add-item-form">',
    textField('name', 'Name', ` maxlength="${NAME_MAX}" required`),
    textField('category', 'Category', ` maxlength="${CATEGORY_MAX}" required`),
    textField('price', 'Price (0.00 to 1000.00)'),
    textField('stock', `Stock (0 to ${STOCK_MAX})`),
    textField('description', 'Description (optional)', ` maxlength="${DESCRIPTION_MAX}"`),
    '<p><button type="submit">Add item</button></p>',
    '</form>',
  ].join('\n');
}

function itemRow(item: Item): string {
  const cells = [
    item.name,
    item.category,
    formatCents(item.priceCents),
    String(item.stock),
    item.description ?? NOT_FOUND_TEXT,
  ];
  return `<tr>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`;
}

export function renderAddItemPage(items: readonly Item[]): string {
  const listing =
    items.length === 0
      ? `<p>${NO_PLANTS_YET_TEXT}</p>`
      : [
          '<table>',
          '<thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th>' +
            '<th>Description</th></tr></thead>',
          '<tbody>',
          ...items.map(itemRow),
          '</tbody>',
          '</table>',
        ].join('\n');
  const body = [
    `<h1>${BRAND}</h1>`,
    '<p><a href="/search">Search plants</a></p>',
    '<div id="status" role="status"></div>',
    `<noscript><p>${ADD_NOSCRIPT_TEXT}</p></noscript>`,
    addItemForm(),
    '<h2>All plants</h2>',
    listing,
  ].join('\n');
  return layout('Add item', body, true);
}

function orderForm(id: string): string {
  return (
    `<form class="order-form" data-item-id="${id}">` +
    `<label for="qty-${id}">Quantity</label> ` +
    `<input id="qty-${id}" name="quantity" type="text" value="1"> ` +
    '<button type="submit">Order</button></form>'
  );
}

function ratingForm(id: string): string {
  return (
    `<form class="rating-form" data-item-id="${id}">` +
    `<label for="rate-${id}">Rating (1 to 5)</label> ` +
    `<input id="rate-${id}" name="value" type="text"> ` +
    '<button type="submit">Rate</button></form>'
  );
}

function resultRow(item: SearchResult): string {
  const id = escapeHtml(formatItemId(item.seq));
  const cells = [
    escapeHtml(item.name),
    escapeHtml(item.category),
    escapeHtml(formatCents(item.priceCents)),
    String(item.stock),
    escapeHtml(item.description ?? NOT_FOUND_TEXT),
    escapeHtml(formatAverage(item.averageRating)),
    orderForm(id),
    ratingForm(id),
  ];
  return `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
}

export function renderSearchPage(query: string, results: readonly SearchResult[]): string {
  const listing =
    results.length === 0
      ? `<p>${NO_PLANTS_FOUND_TEXT}</p>`
      : [
          '<table>',
          '<thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th>' +
            '<th>Description</th><th>Average rating</th><th>Order</th><th>Rate</th></tr></thead>',
          '<tbody>',
          ...results.map(resultRow),
          '</tbody>',
          '</table>',
        ].join('\n');
  const body = [
    `<h1>${BRAND}</h1>`,
    '<p><a href="/">Add item</a></p>',
    '<form method="get" action="/search">',
    '<label for="q">Search by name or category</label> ' +
      `<input id="q" name="q" type="text" value="${escapeHtml(query)}"> ` +
      '<button type="submit">Search</button>',
    '</form>',
    '<div id="status" role="status"></div>',
    `<noscript><p>${SEARCH_NOSCRIPT_TEXT}</p></noscript>`,
    listing,
  ].join('\n');
  return layout('Search plants', body, true);
}

export function renderErrorPage(message: string): string {
  const body = `<h1>${BRAND}</h1>\n<p>${escapeHtml(message)}</p>\n<p><a href="/">Back to the shop</a></p>`;
  return layout('Error', body, false);
}
