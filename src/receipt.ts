import { escapeMarkdown } from './escape.js';
import { formatCents } from './money.js';
import type { Order } from './types.js';

const NOT_FOUND_TEXT = 'Not Found';

export function renderReceipt(order: Order): string {
  const description =
    order.description === undefined ? NOT_FOUND_TEXT : escapeMarkdown(order.description);
  return [
    `# Receipt ${order.id}`,
    '',
    '| Field | Value |',
    '|---|---|',
    `| Order ID | ${order.id} |`,
    `| Date | ${order.createdAt} |`,
    `| Item | ${escapeMarkdown(order.itemName)} |`,
    `| Description | ${description} |`,
    `| Quantity | ${order.quantity} |`,
    `| Unit price | ${formatCents(order.unitPriceCents)} |`,
    `| Total | ${formatCents(order.totalCents)} |`,
    '',
  ].join('\n');
}
