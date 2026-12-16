# LEAF-001 API Design

Inputs: `requirements.md` (approved; OQ-4 and OQ-7 decided), `architecture.md` (approved), `AGENTS.md`, `.claude/rules/*.md`. This document contains no code. It fixes the route paths and JSON schemas that `architecture.md` left provisional.

Decided answers applied here: 409 for oversell (including stock 0 through the API); items with stock 0 are hidden from search and shown on the Add Item list; one item per order; price 0.00 to 1000.00; stock 0 to 10000; order quantity 1 to 20 and never above stock; average rating shown with 1 decimal place, rounded half up; amounts shown as `$` plus 2 decimals with no thousands separator.

Not decided (do not treat as final): ODP-2, ODP-4, ODP-5, ODP-6, ODP-7, ODP-8. Every detail that depends on one is marked **pending ODP-n**, and the example shown for it is provisional (it follows the recommendation in `architecture.md` section 12).

## 1. Conventions
- Server listens on 127.0.0.1 only; the port is configurable (NFR-3). All paths below are relative to that origin.
- Page routes return HTML. API routes (`/api/...`) accept and return JSON. The receipt route returns plain text on success and JSON on error.
- JSON field names are `camelCase`. Timestamps are ISO 8601 UTC with milliseconds, for example `2026-12-16T09:30:00.000Z`.
- IDs are system generated and validated: items `ITM-` plus at least 4 digits (`ITM-0001`), orders `ORD-` plus at least 4 digits (`ORD-0001`, `ORD-10000`). Order IDs are global and never reused.
- Money in JSON is integer cents (`priceCents`, `totalCents`). A `price` or `total` display string (`$12.50`) is given where a page or a client needs text.
- JSON string values are returned raw (not HTML-escaped). HTML escaping happens only when `pages.ts` renders HTML, and the client script writes with `textContent` (section 8).
- Unknown JSON request fields are ignored and never stored.

## 2. Route table

| # | Method and path | Kind | Purpose | FR / NFR |
|---|---|---|---|---|
| R1 | `GET /` | HTML page | Add Item page: form plus list of all items, newest first | FR-1, FR-4, FR-20, NFR-1, NFR-15 |
| R2 | `GET /search?q=<term>` | HTML page | Search page: search box, results, order form on each result | FR-5, FR-6, FR-7, FR-16, FR-20 |
| R3 | `GET /assets/client.js` | Static script | The one small client script (`script-src 'self'`) | FR-12, NFR-4, NFR-14 |
| R4 | `POST /api/items` | JSON API | Add an item | FR-1, FR-2, FR-3, FR-19 |
| R5 | `POST /api/orders` | JSON API | Place an order for one item | FR-8 to FR-12 |
| R6 | `GET /receipts/{orderId}` | Plain text | View a receipt | FR-13, FR-14, NFR-5 |
| R7 | `POST /api/ratings` | JSON API | Rate an item (stretch). The API route is fixed; **where the UI submits it is pending ODP-7** | FR-15, FR-16 |

Notes:
- There is no order-history route, no edit or delete route, no download or print route (requirements section 5).
- Any other method and path combination returns the uniform 404 `ROUTE_NOT_FOUND` (HTML error page for page-style paths, JSON for paths starting `/api/` or `/receipts/`). No 405 is used; Q23 lists the allowed statuses.
- Query strings on routes other than R2 are ignored.

### Request processing order (R4, R5, R7)
1. Body larger than 10,240 bytes (10 KB): 413 `PAYLOAD_TOO_LARGE`. Checked while streaming, so an oversized body is never fully read.
2. Content type is not `application/json` (parameters such as `; charset=utf-8` allowed): **pending ODP-6**. Provisional: 415 `UNSUPPORTED_MEDIA_TYPE`.
3. Body is not parseable JSON, or is not a JSON object: 400 `INVALID_JSON`.
4. Field validation (section 6): 400 `VALIDATION_FAILED`, first failing field only, in the order listed per route.
5. Existence and state checks: 404, then 409.
6. Mutation runs inside the write queue; storage failure gives 500 `STORAGE_FAILURE`.

A failed request never changes stored data, creates an order, or creates a receipt.

## 3. Page routes

### R1 `GET /` Add Item page
Request: no parameters. Response: 200, `text/html; charset=utf-8`.

Content, in order:
1. Heading and a link to `/search`.
2. Status region `<div id="status" role="status">` (written by the client script with `textContent`).
3. Form `id="add-item-form"` with labelled fields (every control has a `<label for>`; NFR-15):

| Field `id` / `name` | Control | Label text |
|---|---|---|
| `name` | text input, `maxlength="80"`, `required` | Name |
| `category` | text input, `maxlength="40"`, `required` | Category |
| `price` | text input (not `number`, so the server judges the value) | Price (0.00 to 1000.00) |
| `stock` | text input | Stock (0 to 10000) |
| `description` | `textarea`, `maxlength="500"` | Description (optional) |

   Plus a submit button "Add item". `maxlength` and `required` are conveniences only; the server is authoritative.
4. Table of all items, newest first (`seq` descending), columns Name, Category, Price, Stock, Description. Stock 0 items are listed. A missing description renders `Not Found`. Empty store: the table is replaced by the text "No plants yet".

Client behaviour: on submit the script sends R4 as JSON. On 201 it reloads the page (the new item appears at the top). On an error it writes the response `message` into `#status` with `textContent`.

Item row example (item named `<b>Fern</b>`, no description):

```html
<tr><td>&lt;b&gt;Fern&lt;/b&gt;</td><td>Indoor</td><td>$9.00</td><td>4</td><td>Not Found</td></tr>
```

### R2 `GET /search?q=<term>` Search page
| Query parameter | Type | Rules |
|---|---|---|
| `q` | string, optional | Trimmed. Missing or empty after trimming lists all items with stock above 0 (Q13). If repeated, the first value is used. |

Matching: items with `stock > 0` whose name or category contains the trimmed term, case-insensitive. Sorted by name A to Z, case-insensitive. Stock 0 items never appear (OQ-7).

Response: 200, `text/html; charset=utf-8`. Content:
1. Search form `method="get" action="/search"` with `<label for="q">Search by name or category</label>` and a text input `id="q" name="q"` whose `value` is the escaped term.
2. Status region `<div id="status" role="status">`.
3. Results table, one row per item showing: name, category, price (`$12.50`), stock, description (or `Not Found`), average rating (`4.5`, or `No ratings yet`), and an order form.
4. No match: the paragraph `No plants found` and no result rows (FR-7).

Order form in each row (labelled; IDs unique per item):

```html
<form class="order-form" data-item-id="ITM-0001">
  <label for="qty-ITM-0001">Quantity</label>
  <input id="qty-ITM-0001" name="quantity" type="text" value="1">
  <button type="submit">Order</button>
</form>
```

Client behaviour: the script sends R5 with `itemId` from `data-item-id` and `quantity` from the input. On 201 it writes into `#status`, using `textContent` for the text "Order ORD-0001 placed." and creating an `<a>` whose `href` is the server-provided `receiptUrl` (`/receipts/ORD-0001`), link text "View receipt" (FR-12). On error it writes the response `message` with `textContent`.

Rating control on each result row: **pending ODP-7**. Provisional (option a, the recommendation): a second per-row form, `<label for="rate-ITM-0001">Rating (1 to 5)</label>`, a text input and a button "Rate", sent to R7. If the human chooses another placement, only `pages.ts` and `client-script.ts` change; R7 is unchanged. Under option (a) stock-0 items cannot be rated from the UI because they are hidden from search; the API itself accepts a rating for any existing item.

Average rating display: 1 decimal place, rounded half up (section 7.3).

### R3 `GET /assets/client.js`
200, `application/javascript; charset=utf-8`, with `X-Content-Type-Options: nosniff`. The script only submits forms as JSON through `fetch` and writes messages with `textContent`; it never uses `innerHTML` or `eval` (NFR-1).

## 4. API routes

### R4 `POST /api/items` Add an item

Request body (`Content-Type: application/json`):

| Field | JSON type | Required | Rules (details in section 6) |
|---|---|---|---|
| `name` | string | yes | trimmed; 1 to 80 characters; no control characters |
| `category` | string | yes | trimmed; 1 to 40 characters; no control characters |
| `price` | string | yes | plain decimal, at most 2 decimal places, 0.00 to 1000.00 |
| `stock` | integer, or string of digits | yes | whole number 0 to 10000 |
| `description` | string or `null` | no | trimmed; at most 500 characters; no control characters; empty or absent is stored as missing |

Validation order: `name`, `category`, `price`, `stock`, `description`. Then the duplicate check (trimmed, case-insensitive) runs against the latest data inside the write queue.

Success: **201 Created**, `application/json`:

| Field | Type | Notes |
|---|---|---|
| `item.id` | string | `ITM-0001` form |
| `item.name`, `item.category` | string | trimmed values, otherwise unchanged |
| `item.priceCents` | integer | 0 to 100000 |
| `item.price` | string | display form, `$12.50` |
| `item.stock` | integer | |
| `item.description` | string or `null` | `null` when missing |
| `item.createdAt` | string | ISO 8601 UTC |

Errors: 400 `VALIDATION_FAILED`, 400 `INVALID_JSON`, 409 `DUPLICATE_NAME`, 413 `PAYLOAD_TOO_LARGE`, 500 `STORAGE_FAILURE`, plus the content-type error (pending ODP-6).

### R5 `POST /api/orders` Place an order (one item per order)

Request body:

| Field | JSON type | Required | Rules |
|---|---|---|---|
| `itemId` | string | yes | must be text; an item with this ID must exist |
| `quantity` | integer, or string of digits | yes | whole number 1 to 20, and not above the item's stock |

Check order: `itemId` is text (400), `quantity` is valid (400), item exists (404), `quantity <= stock` (409). A stock-0 item sent directly through the API gives 409 `INSUFFICIENT_STOCK` (OQ-7). A string `itemId` that matches no item, including a malformed one, gives 404 `ITEM_NOT_FOUND`.

Success: **201 Created**:

| Field | Type | Notes |
|---|---|---|
| `order.id` | string | `ORD-0001`, sequential, never reused |
| `order.itemId` | string | |
| `order.itemName` | string | snapshot of the name at order time |
| `order.quantity` | integer | |
| `order.unitPriceCents` | integer | |
| `order.totalCents` | integer | `unitPriceCents * quantity`, integer math (at most 2000000) |
| `order.total` | string | display form, `$25.00` |
| `order.createdAt` | string | ISO 8601 UTC |
| `receiptUrl` | string | `/receipts/ORD-0001` |

Effects: item stock is reduced by `quantity`, the order is stored, the receipt is written to `data/receipts/ORD-0001.md`. All of it happens in one serialised mutation; two simultaneous orders for the last unit give one 201 and one 409 (FR-10).

Errors: 400 `VALIDATION_FAILED` / `INVALID_JSON`, 404 `ITEM_NOT_FOUND`, 409 `INSUFFICIENT_STOCK`, 413, 500 `STORAGE_FAILURE`, plus the content-type error (pending ODP-6). On a 500 no order is reported as placed and the response body is the fixed storage body. How the receipt file and data file are ordered internally, and what is cleaned up after a mid-order failure, is **pending ODP-5**; it is not part of this API contract.

### R6 `GET /receipts/{orderId}` View a receipt

| Path part | Rules |
|---|---|
| `{orderId}` | strict pattern `ORD-` followed by 4 or more digits, checked before any file path is built (NFR-5) |

Success: **200 OK**, `Content-Type: text/plain; charset=utf-8`, `X-Content-Type-Options: nosniff`. The body is the stored Markdown receipt, shown as plain text (FR-14). No download header (`Content-Disposition` is not set).

Errors, **pending ODP-8**. Provisional (option a, recommended): a malformed ID and an unknown ID both return **404** `ORDER_NOT_FOUND` with the identical body, so the ID-format check is not revealed. If the human chooses option (b), a malformed ID would instead return 400 `VALIDATION_FAILED` (field `orderId`, rule `must_match_order_id_format`); that rule is not in the closed list of section 6 until ODP-8 is decided. Any path-like value (`..`, `/`, `\`, absolute path, encoded forms) fails the ID pattern and is treated as malformed. If the receipt cannot be read for another reason: 500 `STORAGE_FAILURE`. The case "order exists but its receipt file is missing" is tied to ODP-5 and is **pending ODP-5**.

### R7 `POST /api/ratings` Rate an item (stretch, SHOULD)

Request body:

| Field | JSON type | Required | Rules |
|---|---|---|---|
| `itemId` | string | yes | must be text; an item with this ID must exist |
| `value` | integer, or string of digits | yes | whole number 1 to 5 |

Check order: `itemId` text (400), `value` valid (400), item exists (404). Repeat ratings of the same item are allowed and each is stored (Q12). A rating is stored with the item ID, the value and the timestamp.

Success: **201 Created**:

| Field | Type | Notes |
|---|---|---|
| `rating.itemId` | string | |
| `rating.value` | integer | 1 to 5 |
| `rating.createdAt` | string | ISO 8601 UTC |
| `averageRating` | string | new average over all ratings of the item, 1 decimal place, half up (`4.5`) |

Errors: 400 `VALIDATION_FAILED` / `INVALID_JSON`, 404 `ITEM_NOT_FOUND`, 413, 500 `STORAGE_FAILURE`, plus the content-type error (pending ODP-6). The UI placement of the control that calls this route is **pending ODP-7** (section 3, R2).

## 5. Status codes

| Status | When | `reason` |
|---|---|---|
| 200 | Page, script or receipt returned | n/a |
| 201 | Item added, order placed, rating stored | n/a |
| 400 | Field validation failed | `VALIDATION_FAILED` |
| 400 | Body is not valid JSON or not a JSON object | `INVALID_JSON` |
| 404 | Unknown item | `ITEM_NOT_FOUND` |
| 404 | Unknown order (and malformed receipt ID, provisional, pending ODP-8) | `ORDER_NOT_FOUND` |
| 404 | Unknown route or method | `ROUTE_NOT_FOUND` |
| 409 | Name already exists (trimmed, case-insensitive) | `DUPLICATE_NAME` |
| 409 | Quantity above stock, including stock 0 | `INSUFFICIENT_STOCK` |
| 413 | Body over 10,240 bytes | `PAYLOAD_TOO_LARGE` |
| 415 (provisional, **pending ODP-6**; alternative 400) | API write without a JSON content type | `UNSUPPORTED_MEDIA_TYPE` |
| 500 | Data file or receipt could not be written or read, or any unexpected error | `STORAGE_FAILURE` |

## 6. Uniform error body and validation

### 6.1 Error body
Every API error, and the JSON error from R6, has exactly this shape and `Content-Type: application/json; charset=utf-8`:

```json
{ "error": { "reason": "VALIDATION_FAILED", "message": "The field price must be a plain decimal with at most 2 decimal places between 0.00 and 1000.00.", "field": "price", "rule": "must_be_plain_decimal_0_to_1000" } }
```

| Key | Type | Presence |
|---|---|---|
| `error.reason` | string from the closed list below | always |
| `error.message` | string, fixed template | always |
| `error.field` | string from the closed field list | only for `VALIDATION_FAILED` |
| `error.rule` | string from the closed rule list | only for `VALIDATION_FAILED` |

Reason codes: `VALIDATION_FAILED`, `INVALID_JSON`, `UNSUPPORTED_MEDIA_TYPE` (status pending ODP-6), `ITEM_NOT_FOUND`, `ORDER_NOT_FOUND`, `ROUTE_NOT_FOUND`, `DUPLICATE_NAME`, `INSUFFICIENT_STOCK`, `PAYLOAD_TOO_LARGE`, `STORAGE_FAILURE`.

Fixed messages (the only text ever sent as `message`):

| `reason` | `message` |
|---|---|
| `INVALID_JSON` | The request body must be valid JSON. |
| `UNSUPPORTED_MEDIA_TYPE` | API writes must use JSON. |
| `ITEM_NOT_FOUND` | The item was not found. |
| `ORDER_NOT_FOUND` | The order was not found. |
| `ROUTE_NOT_FOUND` | The page was not found. |
| `DUPLICATE_NAME` | An item with this name already exists. |
| `INSUFFICIENT_STOCK` | Not enough stock for this order. |
| `PAYLOAD_TOO_LARGE` | The request body is larger than 10 KB. |
| `STORAGE_FAILURE` | The data could not be saved. |
| `VALIDATION_FAILED` | The field {field} {rule phrase}. (table 6.2) |

Leak rules (FR-19, NFR-6): the body never contains raw user input, file paths, stack traces, secrets, stock levels, or internal error text. `field` and `rule` come from closed lists, so the body is built only from fixed strings. Causes are wrapped with `{ cause }` and never serialised. Unknown errors map to `STORAGE_FAILURE`. HTML pages that hit an error show the same fixed `message` inside a minimal HTML error page (escaped, same security headers, same status).

### 6.2 Closed lists for `VALIDATION_FAILED`

Fields: `name`, `category`, `description`, `price`, `stock`, `itemId`, `quantity`, `value`.

| `rule` code | Phrase used in the message | Used for field |
|---|---|---|
| `is_required` | is required | `name`, `category` (missing, or empty after trimming) |
| `must_be_text` | must be text | `name`, `category`, `description`, `itemId` (wrong JSON type) |
| `max_80_characters` | must be at most 80 characters | `name` |
| `max_40_characters` | must be at most 40 characters | `category` |
| `max_500_characters` | must be at most 500 characters | `description` |
| `no_control_characters` | must not contain control characters | `name`, `category`, `description` |
| `must_be_plain_decimal_0_to_1000` | must be a plain decimal with at most 2 decimal places between 0.00 and 1000.00 | `price` (missing, wrong type, or bad value) |
| `must_be_whole_number_0_to_10000` | must be a whole number from 0 to 10000 | `stock` |
| `must_be_whole_number_1_to_20` | must be a whole number from 1 to 20 | `quantity` |
| `must_be_whole_number_1_to_5` | must be a whole number from 1 to 5 | `value` |

### 6.3 Validation limits

| Input | Limit | Boundary behaviour |
|---|---|---|
| Name | required after trimming; at most 80 characters | 80 accepted, 81 rejected |
| Category | required after trimming; at most 40 characters | 40 accepted, 41 rejected |
| Description | optional; at most 500 characters; empty or whitespace-only counts as missing | 500 accepted, 501 rejected |
| Price | plain decimal string, `digits` or `digits.d` or `digits.dd`, 0.00 to 1000.00 inclusive | `0`, `0.00`, `5.10`, `1000`, `1000.00` accepted; `1000.01`, `-1`, `1e2`, `1,000`, `$5`, `5.123`, `5.`, `.5`, `abc`, empty rejected; no rounding; no sign |
| Stock | whole number 0 to 10000 inclusive | `0`, `10000` accepted; `-1`, `10001`, `2.5`, `abc` rejected |
| Order quantity | whole number 1 to 20 inclusive and not above stock | `1`, `20` accepted; `0`, `-1`, `1.5`, `21`, `abc` rejected with 400; above stock rejected with 409 |
| Rating value | whole number 1 to 5 inclusive | `0`, `6`, `3.5`, `abc` rejected |
| Request body | at most 10,240 bytes | larger gives 413 |
| Search term `q` | trimmed; no separate length limit (see assumption D2) | never an error |
| Order ID in receipt URL | `ORD-` plus 4 or more digits | otherwise treated per ODP-8 |

Rules common to the fields:
- Whole-number fields (`stock`, `quantity`, `value`) accept a JSON integer or a string of ASCII digits only. Any other type or text (decimal point, sign, exponent, spaces, separators, `null`) is rejected. Values must be safe integers.
- `price` accepts only a JSON string. A JSON number is rejected, which avoids float parsing and silent rounding. It is converted to integer cents by string handling.
- Text fields are trimmed (leading and trailing whitespace) before the required check, length check, duplicate check and storage. Inner characters are never changed. Length counts Unicode code points (see assumption D1).
- Control characters (Unicode category Cc: U+0000 to U+001F and U+007F to U+009F, including tab and newline) are rejected after trimming. Printable text including `<`, `>`, `*`, `|`, `&`, quotes and backticks is accepted and stored unchanged.
- Duplicate names compare the trimmed value, case-insensitive.

## 7. Output formats

### 7.1 Money (FR-20)
`$` followed by dollars, a `.`, and exactly 2 digits, from integer cents. No thousands separator. Examples: 0 cents is `$0.00`, 1250 is `$12.50`, 100000 is `$1000.00`, 2000000 is `$20000.00`. Used in pages, `price` and `total` display fields, and receipts.

### 7.2 Timestamps
ISO 8601 UTC with milliseconds, from the injected clock: `2026-12-16T09:30:00.000Z`.

### 7.3 Average rating
Average of all ratings of an item, displayed with 1 decimal place, rounded half up, computed from the integer sum and count (no float rounding surprises).

| Ratings | Exact average | Displayed |
|---|---|---|
| 5, 4 | 4.5 | `4.5` |
| 4, 4 | 4 | `4.0` |
| 5, 5, 4 | 4.666... | `4.7` |
| 4, 4, 4, 5 | 4.25 | `4.3` (half up) |
| none | n/a | `No ratings yet` |

### 7.4 Missing values
A missing description renders `Not Found` in pages. In JSON it is `null`. An item with no ratings renders `No ratings yet`. An empty search renders `No plants found`.

## 8. HTML-escaping rules

1. Every user-supplied string rendered into HTML is escaped by one function (`escapeHtml`) at the single rendering layer (`pages.ts`). Strings are stored raw (Q20) and never escaped or stripped on input.
2. Mapping, applied to all five characters in every context (text and attribute values):

| Character | Output |
|---|---|
| `&` | `&amp;` |
| `<` | `&lt;` |
| `>` | `&gt;` |
| `"` | `&quot;` |
| `'` | `&#39;` |

3. Escaped user strings: item name, category, description, the echoed search term (in the `value` attribute and anywhere else shown), order item name, and any other text that originated from a request.
4. All HTML attributes are written with double quotes. User text is never placed in an unquoted attribute, in an event-handler attribute, in a `style` attribute, in a `<script>` block, or in a URL. Links are built only from validated system IDs (`ITM-nnnn`, `ORD-nnnn`).
5. Error pages show only the fixed `message` (still passed through `escapeHtml`) and never echo the request path or input.
6. The client script writes server text with `textContent` only. The one link it creates uses `receiptUrl` from the server, set through `setAttribute` or the `href` property.
7. Pages carry `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; form-action 'self'; base-uri 'none'` and `X-Content-Type-Options: nosniff` (NFR-2). No inline script or style is used. Pages need no styles beyond what is allowed; any stylesheet is not required by the requirements and is not defined here.
8. Example: name `<img src=x onerror=alert(1)>` is rendered as `&lt;img src=x onerror=alert(1)&gt;`. No executable element is created (NFR-1).
9. JSON responses carry `Content-Type: application/json; charset=utf-8` and `nosniff`, and are not HTML-escaped. The receipt route returns `text/plain` with `nosniff`, so a browser never interprets it as HTML.

## 9. Receipt format

File: `data/receipts/<orderId>.md` (for example `data/receipts/ORD-0001.md`), UTF-8, LF line endings, one trailing newline. Served unchanged by R6 as plain text.

Template:

```markdown
# Receipt ORD-0001

| Field | Value |
|---|---|
| Order ID | ORD-0001 |
| Date | 2026-12-16T09:30:00.000Z |
| Item | Monstera |
| Quantity | 2 |
| Unit price | $12.50 |
| Total | $25.00 |
```

Rules:
- Required content (FR-13): order ID, item name, quantity, unit price, total, timestamp. Nothing else is added.
- Unit price and total use the money format in 7.1. Total equals unit price times quantity in integer cents (FR-11).
- Only user-supplied text (the item name) is Markdown-escaped. System values (order ID, timestamp, quantity, money) come from validated data and are written as is.
- Markdown escaping: a backslash is placed before each of these characters: `\` `` ` `` `*` `_` `{` `}` `[` `]` `(` `)` `<` `>` `#` `+` `-` `.` `!` `|` `~` `&`. Control characters cannot occur because input rejects them, so a value can never break out of its table cell.
- Any value that is absent renders as `Not Found`. The receipt never contains `undefined`, `null`, `NaN` or `[object Object]`. With the current fields every value is required, so `Not Found` appears only if a stored record is incomplete.
- The receipt never contains file paths or secrets.

Example with an item named `**x** | <b>Fern</b>`, quantity 1, price 1000.00, order ORD-0002:

```markdown
# Receipt ORD-0002

| Field | Value |
|---|---|
| Order ID | ORD-0002 |
| Date | 2026-12-16T10:05:30.000Z |
| Item | \*\*x\*\* \| \<b\>Fern\</b\> |
| Quantity | 1 |
| Unit price | $1000.00 |
| Total | $1000.00 |
```

## 10. Examples

### 10.1 Add an item (201)
```http
POST /api/items HTTP/1.1
Content-Type: application/json

{ "name": "Monstera", "category": "Indoor", "price": "12.50", "stock": 5 }
```
```http
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8

{ "item": { "id": "ITM-0001", "name": "Monstera", "category": "Indoor", "priceCents": 1250, "price": "$12.50", "stock": 5, "description": null, "createdAt": "2026-12-16T09:00:00.000Z" } }
```

### 10.2 Validation failure (400), input not echoed
```http
POST /api/items HTTP/1.1
Content-Type: application/json

{ "name": "<script>", "category": "Indoor", "price": "1e2", "stock": 5 }
```
```http
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{ "error": { "reason": "VALIDATION_FAILED", "message": "The field price must be a plain decimal with at most 2 decimal places between 0.00 and 1000.00.", "field": "price", "rule": "must_be_plain_decimal_0_to_1000" } }
```

### 10.3 Duplicate name (409)
Adding `" monstera "` after example 10.1:
```http
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8

{ "error": { "reason": "DUPLICATE_NAME", "message": "An item with this name already exists." } }
```

### 10.4 Place an order (201)
```http
POST /api/orders HTTP/1.1
Content-Type: application/json

{ "itemId": "ITM-0001", "quantity": 2 }
```
```http
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8

{ "order": { "id": "ORD-0001", "itemId": "ITM-0001", "itemName": "Monstera", "quantity": 2, "unitPriceCents": 1250, "totalCents": 2500, "total": "$25.00", "createdAt": "2026-12-16T09:30:00.000Z" }, "receiptUrl": "/receipts/ORD-0001" }
```
Stock of ITM-0001 becomes 3.

### 10.5 Oversell (409)
Stock 3, quantity 4 (or stock 0, quantity 1). Stock and data are unchanged, no order, no receipt:
```http
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8

{ "error": { "reason": "INSUFFICIENT_STOCK", "message": "Not enough stock for this order." } }
```

### 10.6 Bad quantity (400) and unknown item (404)
Quantity `21`:
```json
{ "error": { "reason": "VALIDATION_FAILED", "message": "The field quantity must be a whole number from 1 to 20.", "field": "quantity", "rule": "must_be_whole_number_1_to_20" } }
```
Unknown `itemId` with a valid quantity, status 404:
```json
{ "error": { "reason": "ITEM_NOT_FOUND", "message": "The item was not found." } }
```

### 10.7 Body too large (413)
A body of 10,241 bytes or more:
```http
HTTP/1.1 413 Payload Too Large
Content-Type: application/json; charset=utf-8

{ "error": { "reason": "PAYLOAD_TOO_LARGE", "message": "The request body is larger than 10 KB." } }
```

### 10.8 Invalid JSON (400)
Body `{ "name": ` with `Content-Type: application/json`:
```json
{ "error": { "reason": "INVALID_JSON", "message": "The request body must be valid JSON." } }
```

### 10.9 Non-JSON write (provisional, pending ODP-6)
`POST /api/items` with `Content-Type: application/x-www-form-urlencoded`. Provisional status 415 (alternative 400); the reason code and message are fixed either way:
```http
HTTP/1.1 415 Unsupported Media Type
Content-Type: application/json; charset=utf-8

{ "error": { "reason": "UNSUPPORTED_MEDIA_TYPE", "message": "API writes must use JSON." } }
```

### 10.10 View a receipt (200)
```http
GET /receipts/ORD-0001 HTTP/1.1
```
```http
HTTP/1.1 200 OK
Content-Type: text/plain; charset=utf-8
X-Content-Type-Options: nosniff

# Receipt ORD-0001

| Field | Value |
|---|---|
| Order ID | ORD-0001 |
| Date | 2026-12-16T09:30:00.000Z |
| Item | Monstera |
| Quantity | 2 |
| Unit price | $12.50 |
| Total | $25.00 |
```

### 10.11 Unknown or malformed receipt ID (provisional, pending ODP-8)
`GET /receipts/ORD-9999` (unknown) and `GET /receipts/..%2Fshop.json` (malformed) both return, under the recommended option (a):
```http
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{ "error": { "reason": "ORDER_NOT_FOUND", "message": "The order was not found." } }
```

### 10.12 Rate an item (201; route fixed, UI placement pending ODP-7)
Existing ratings 5, request value 4:
```http
POST /api/ratings HTTP/1.1
Content-Type: application/json

{ "itemId": "ITM-0001", "value": 4 }
```
```http
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8

{ "rating": { "itemId": "ITM-0001", "value": 4, "createdAt": "2026-12-16T09:45:00.000Z" }, "averageRating": "4.5" }
```
Value `6` gives 400 `VALIDATION_FAILED` with field `value` and rule `must_be_whole_number_1_to_5`.

### 10.13 Search (HTML)
`GET /search?q=mon` with Monstera (Indoor, stock 3, rating 5 and 4) and Cactus (Desert, stock 2): one result row, Monstera, with `$12.50`, stock 3, `Not Found` for the description and `4.5` for the average. `GET /search?q=DESERT` returns only Cactus. `GET /search` returns both, Cactus first (A to Z). If Monstera had stock 0, `GET /search?q=mon` would show `No plants found` and no rows.

### 10.14 Storage failure (500)
```http
HTTP/1.1 500 Internal Server Error
Content-Type: application/json; charset=utf-8

{ "error": { "reason": "STORAGE_FAILURE", "message": "The data could not be saved." } }
```

## 11. Pending details

| Detail | Pending | Provisional shown above |
|---|---|---|
| Status for a non-JSON API write (R4, R5, R7) | ODP-6 | 415 `UNSUPPORTED_MEDIA_TYPE` (alternative 400) |
| Malformed or unknown receipt ID (R6) | ODP-8 | both 404 `ORDER_NOT_FOUND`, same body |
| Where rating is submitted in the UI (R2 row control; R7 route itself is fixed) | ODP-7 | a per-row control on search results |
| Mid-order failure handling and a missing receipt file for an existing order (R5, R6) | ODP-5 | 500 `STORAGE_FAILURE`; internal write order not part of the contract |

ODP-2 (how NFR-8 is measured) and ODP-4 (missing file and `.corrupt` backup policy) do not change any route, schema or status in this document.

## 12. Assumptions made by this design (not requirements)
- D1. "Characters" for length limits are counted as Unicode code points after trimming.
- D2. The search term `q` has no length limit in the requirements; it is bounded only by the HTTP header size limit of the Node server, and an unmatched long term just returns `No plants found`.
- D3. "10 KB" is 10,240 bytes.
- D4. Whole-number fields accept a JSON integer or a digit string (the form values the requirements use as examples); `price` accepts a string only.
- D5. Stored names, categories and descriptions are the trimmed values.
- D6. Item IDs are visible in JSON and in page markup (`data-item-id`); the order form posts the item ID (architecture section 13).
- D7. Only one validation error (the first failing field) is returned per request.
- D8. `ROUTE_NOT_FOUND` also covers a known path with an unsupported method; no 405 is used.
- D9. `GET /assets/client.js` is the script path; `architecture.md` left the path open.

## 13. Route-to-requirement traceability

| Requirement | Route(s) |
|---|---|
| FR-1, FR-2, FR-3 | R4 (and the R1 form) |
| FR-4 | R1 |
| FR-5, FR-6, FR-7 | R2 |
| FR-8, FR-9, FR-10, FR-11 | R5 |
| FR-12 | R2 and R3 (confirmation from the R5 response) |
| FR-13, FR-14 | R5 (creates), R6 (serves) |
| FR-15, FR-16 | R7, R2 (average shown) |
| FR-17, FR-18 | no route; storage behaviour (architecture) |
| FR-19 | all routes (section 6) |
| FR-20 | R1, R2, R4/R5 display fields, receipt |
| NFR-1 | section 8, R1, R2, R3 |
| NFR-2 | section 8 item 7 (all HTML responses) |
| NFR-3 | server binding (all routes) |
| NFR-4 | R4, R5, R7 (413 and JSON-only writes) |
| NFR-5 | R6 (ID pattern before any path is built) |
| NFR-6 | section 6.1 leak rules |
| NFR-14, NFR-15 | R1, R2 (plain HTML, labelled fields) |
