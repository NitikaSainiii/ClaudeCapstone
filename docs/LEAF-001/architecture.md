# LEAF-001 Architecture

Inputs: `requirements.md` (approved; OQ-4 and OQ-7 decided), `AGENTS.md`, `package.json`, `.claude/rules/*.md`, `.claude/memory/architecture-principles.md`. This document contains no code. Route paths and JSON schemas are fixed in `api-design.md`. Updated after the design review (`design-review.md`); the change log at the end cites each `DR-n`.

## 1. Goals
- G1. Satisfy FR-1 to FR-20 and NFR-1 to NFR-15 with Node 20+ built-ins only (`http`, `fs/promises`, `path`), plain HTML and one JSON data file. No runtime dependencies (NFR-7).
- G2. Keep I/O at the edges. All business rules (validation, search, ordering, totals, rating averages, receipt text, escaping, formatting) are pure functions over plain data and are unit-testable without a disk, a socket or a clock.
- G3. Only `src/server.ts` touches `process` (environment, signals, exit). Every other module receives its collaborators (file system, clock, config) as injected interfaces.
- G4. Writes are serialised and atomic so that concurrent orders cannot oversell (FR-10) and a crash cannot corrupt the data file.
- G5. One uniform error model: typed errors with a `reason`, mapped in one place to one JSON body that never contains paths, raw input or stack traces (FR-19, NFR-6).
- G6. Every FR/NFR maps to a component (section 10) and every component has tests (section 8).

Non-goals (requirements section 5): login, edit or delete of items, multi-item orders, order history page, receipt download or print.

## 2. Component diagram

```mermaid
flowchart LR
  Browser[Browser: plain HTML pages + small client script]
  subgraph Edge[Edge: I/O adapters]
    Server[server.ts: process, env, signals, listen 127.0.0.1]
    Http[http-adapter.ts: IncomingMessage to HttpRequest, HttpResponse to ServerResponse]
    NodeFs[node-file-system.ts: FileSystem over fs/promises]
    SysClock[system-clock.ts: Clock over Date]
    Log[Logger built in server.ts: closed event codes to stderr]
  end
  subgraph App[Application layer: orchestration only]
    Router[router.ts: route table and dispatch]
    Handlers[handlers.ts: request to service call to response]
    Service[shop-service.ts: load, mutate, save under write queue]
    Queue[write-queue.ts: promise-chain mutex]
    Store[database-store.ts: load, parse, atomic save, corrupt backup]
    ReceiptStore[receipt-store.ts: write and read receipt files]
  end
  subgraph Core[Pure core: no I/O]
    Validation[validation.ts]
    Items[items.ts: add, list, search]
    Orders[orders.ts: place order]
    Ratings[ratings.ts]
    Receipt[receipt.ts: render Markdown]
    Money[money.ts]
    Escape[escape.ts: HTML and Markdown]
    Pages[pages.ts: HTML rendering]
    Errors[errors.ts and error-mapping.ts]
    Headers[headers.ts: CSP, nosniff]
    Types[types.ts]
  end
  Browser -->|HTTP 127.0.0.1| Server
  Server --> Http --> Router --> Handlers
  Handlers --> Service
  Handlers --> Pages
  Handlers --> Headers
  Handlers --> Errors
  Service --> Queue
  Service --> Store
  Service --> ReceiptStore
  Service --> Items
  Service --> Orders
  Service --> Ratings
  Items --> Validation
  Orders --> Validation
  Ratings --> Validation
  Orders --> Money
  Pages --> Escape
  Pages --> Money
  Receipt --> Escape
  Receipt --> Money
  ReceiptStore --> Receipt
  Store -. injected FileSystem .-> NodeFs
  ReceiptStore -. injected FileSystem .-> NodeFs
  Service -. injected Clock .-> SysClock
  Service -. injected Logger .-> Log
  Store -. injected Logger .-> Log
```

Dependency rule: Core imports only Core and `types.ts`. Application imports Core and the interfaces in `types.ts`. Only Edge imports `node:*` I/O modules (`node-file-system.ts` imports `fs/promises`; `server.ts` imports `process`, `node:http`).

## 3. Sequence diagrams

### 3.1 Add item (FR-1 to FR-4, FR-17, FR-19)

```mermaid
sequenceDiagram
  actor Owner
  participant Client as Page + client script
  participant Srv as server.ts + http-adapter
  participant H as router + handlers
  participant S as shop-service
  participant Q as write-queue
  participant V as validation + items (pure)
  participant DB as database-store
  participant FS as FileSystem (injected)

  Owner->>Client: submit Add Item form
  Client->>Srv: POST add-item (JSON, Content-Type: application/json)
  Srv->>H: HttpRequest (body bytes capped at 10 KB; Host and Origin checked)
  H->>H: check content type (400 if not JSON), parse JSON
  H->>S: addItem(rawInput)
  S->>V: validateNewItem(rawInput), shape and range, before the queue
  alt invalid
    V-->>S: ValidationError (field, rule)
    S-->>H: error (no write)
    H-->>Client: 400 uniform error body
  else shape valid
    S->>Q: enqueue(mutation)
    Q->>V: state checks on the latest snapshot (duplicate folded name)
    alt duplicate name (folded: trim, NFC, lower case)
      V-->>S: DuplicateNameError
      H-->>Client: 409 uniform error body
    else valid
      V-->>S: new Database value (item appended, nextItemSeq + 1)
      S->>DB: save(newDatabase)
      DB->>FS: create data directory if absent, write temp file, then rename over data file
      DB-->>S: ok
      S->>S: swap in-memory snapshot
      S-->>H: Item
      H-->>Client: 201 with item
      Client->>Srv: reload list (GET Add Item page, newest first)
    end
  end
```

### 3.2 Search (FR-5 to FR-7, FR-16, NFR-1, NFR-8)

```mermaid
sequenceDiagram
  actor Owner
  participant Srv as server.ts + http-adapter
  participant H as router + handlers
  participant S as shop-service
  participant I as items.search + ratings.average (pure)
  participant P as pages.ts (pure)

  Owner->>Srv: GET search page with query q
  Srv->>H: HttpRequest
  H->>S: search(q)
  S->>I: search(snapshot, q)
  Note over I: stock above 0, name or category contains q (folded: trim, NFC, lower case),<br/>sorted by folded name in code-unit order, ties by item ID, empty q returns all in stock,<br/>average ratings from one pass over the ratings (DR-24)
  I-->>S: SearchResult list with averageRating
  S-->>H: results
  H->>P: renderSearchPage(results, q)
  P-->>H: HTML (every user string HTML-escaped, money formatted, average rating with 1 decimal place, order form and rating form on each row, noscript notice, Not Found / No ratings yet / No plants found)
  H-->>Owner: 200 HTML + CSP + nosniff
```

Reads use the immutable in-memory snapshot and do not enter the write queue.

### 3.3 Place order (FR-8 to FR-14, FR-10, NFR-5)

```mermaid
sequenceDiagram
  actor Owner
  participant Client as Page + client script
  participant H as router + handlers
  participant S as shop-service
  participant Q as write-queue
  participant O as orders.placeOrder (pure)
  participant R as receipt.render (pure)
  participant RS as receipt-store
  participant DB as database-store
  participant FS as FileSystem (injected)
  participant C as Clock (injected)

  Owner->>Client: enter quantity on a search result, submit
  Client->>H: POST order (JSON: item ID, quantity)
  H->>S: placeOrder(rawInput)
  S->>O: validateOrderInput(rawInput), shape and range, before the queue
  alt bad quantity or item ID
    O-->>H: ValidationError, 400
  else shape valid
    S->>Q: enqueue(mutation)
    Note over Q: one mutation at a time, so a second order for the last unit<br/>sees stock already reduced (FR-10)
    Q->>C: now()
    Q->>O: placeOrder(snapshot, input, now), state checks on the latest snapshot
    alt unknown item
      O-->>H: ItemNotFoundError, 404
    else quantity above stock (including stock 0)
      O-->>H: InsufficientStockError, 409, no order, no receipt
    else ok
      O-->>S: new Database (stock reduced, order appended with name and description snapshot, nextOrderSeq + 1) and Order
      S->>R: render(order)
      R-->>S: Markdown text
      S->>RS: write(orderId, text)
      RS->>FS: create receipts directory if absent, write (overwrite) receipt file inside it
      S->>DB: save(newDatabase)
      DB->>FS: temp file then rename
      S->>S: swap in-memory snapshot
      S-->>H: Order
      H-->>Client: 201 with order ID and receipt link
    end
  end
  Owner->>H: GET receipt link
  H->>S: getReceipt(orderId) after ID format check
  S->>S: look the order up in the snapshot (no order record: 404)
  S->>RS: read(orderId)
  RS->>FS: read file inside receipts directory
  Note over S: file missing for an existing order: regenerate with renderReceipt(order)
  H-->>Owner: 200 text/plain (or 404)
```

Write order inside one order: receipt file first, data file second (decided, DR-28; see risk R-3). The data and receipts directories are created if absent (DR-12) and the receipt write overwrites. If the data save fails, the snapshot is not swapped, the orphan receipt is removed on a best-effort basis, the `Logger` receives `SAVE_FAILED`, and the response is 500; stock, orders and receipts are unchanged. An orphan that is not removed is harmless: a receipt is served only for an order that has a record (DR-5), and the next order with the same ID (the counter did not advance) overwrites it.

## 4. Component table

| Module (`src/`) | Responsibility | FR / NFR | Side effects |
|---|---|---|---|
| `server.ts` | Entry point. Reads `process.env` and `process.argv` into a `Config`, builds adapters and wires dependencies, starts `http.createServer` bound to `127.0.0.1`. Builds the `Logger` (closed event codes to stderr, DR-33), resolves `dataDir` to an absolute path once (default `<cwd>/data`, overridable by environment) and creates `data/` and `data/receipts/` at startup (DR-12, DR-16). A bind failure prints a fixed message to stderr and exits non-zero; SIGINT and SIGTERM stop accepting connections, wait for the write queue to drain, then exit 0 (DR-16). Installs `unhandledRejection` and `uncaughtException` handlers that return to a safe state or exit non-zero with a fixed message (DR-9). Thin, excluded from coverage. | NFR-3, FR-17 (wiring) | Touches `process`; opens a socket |
| `config.ts` | Pure `parseConfig(env: Record<string, string \| undefined>)` returning `Config` (port, data directory). Validates the port as an integer 1 to 65535, otherwise a fixed config error (DR-16). | NFR-3 | None |
| `http-adapter.ts` | Converts `IncomingMessage` to `HttpRequest` (method, path, query, headers, body bytes); enforces the 10 KB cap while streaming; allows a request only when `Host` is `127.0.0.1:<port>` or `localhost:<port>` and, for R4, R5 and R7, a present `Origin` is the same origin, otherwise the uniform 404 `ROUTE_NOT_FOUND`; never sends CORS headers (DR-6); wraps the whole request path in one catch-all that maps any throw to a fixed uniform response (DR-9); writes `HttpResponse` to `ServerResponse`. | NFR-4, FR-19 (413) | Reads and writes sockets |
| `router.ts` | Route table: method and path pattern to handler; unknown route yields a uniform 404. A path that cannot be percent-decoded is an unknown route, never a throw, and queries are parsed with `URLSearchParams` (DR-9). Receipt IDs are matched by the strict pattern `^ORD-[0-9]{4,12}$` (DR-8); a malformed ID returns the same 404 `ORDER_NOT_FOUND` as an unknown one (DR-31). | FR-19, NFR-5 | None |
| `handlers.ts` | One function per route: parse body, call the service, render a page or JSON, attach headers; catches errors and delegates to `error-mapping.ts`. Checks for `Content-Type: application/json` before any mutation and rejects anything else (including `text/plain` and form types) with 400 `UNSUPPORTED_MEDIA_TYPE` (DR-6, DR-29). Builds validated objects field by field from known keys; request JSON is never spread, assigned or merged (DR-17). One catch-all maps any throw to a fixed uniform response (DR-9). | FR-1, FR-4, FR-5, FR-8, FR-12, FR-14, FR-15, FR-19, NFR-4 | None (calls injected service) |
| `shop-service.ts` | Application service: `addItem`, `listItems`, `search`, `placeOrder`, `getReceipt`, `rate`. Holds the in-memory snapshot. Shape and range validation runs before the queue; state checks (duplicate folded name, item exists, quantity not above stock, ID allocation) run inside the queue on the latest snapshot, then persist, then swap (DR-21). `getReceipt` looks the order up in the snapshot first (no order record gives 404 `ORDER_NOT_FOUND` whatever files exist, DR-5), then reads the file; if the file is missing it regenerates the text from the order record with `renderReceipt` instead of returning 500 (DR-28). Reports failures to the injected `Logger` by event code (DR-33). | FR-1, FR-8, FR-10, FR-14, FR-17, FR-18, NFR-9 | Calls store, receipt store, clock, logger |
| `write-queue.ts` | Promise-chain mutex: tasks run strictly one after another; a failed task does not block the next. | FR-10 | None |
| `database-store.ts` | `load()` returns a `Database` plus a status. `FileSystem.readFile` reports "not found" distinctly from any other failure (DR-1). Not found: start empty, no backup, the file is created on the first write (DR-27). Bad JSON, wrong shape or unknown `version` (checked by `database-parse.ts`): start empty with `corrupt` set. Any other read failure (permission, directory, I/O) is a `StorageError` at start-up: the server logs `LOAD_UNREADABLE`, prints a fixed start-up failure line and exits with code 1; nothing is overwritten and no backup is created, and it does not stay up returning 500 (DR-1 amendment, code review CR-02). A corrupt file logs `CORRUPT_DATA_FILE` at start (CR-07). When the file is missing or corrupt and `data/receipts/` already holds `ORD-nnnn.md` files, `nextOrderSeq` starts at the highest receipt number plus 1 (through `FileSystem.list`), so order IDs are never reused (DR-2). `save()` creates the data directory if absent (DR-12), writes a fixed-name temp file (overwritten each time) then renames. Before the first save after a corrupt load it copies the corrupt file to a timestamped, colon-free backup (`shop.json.corrupt-<UTC timestamp from the Clock>`), one new backup per corrupt start and never overwriting an earlier one (DR-11, DR-27); a failed copy aborts the save with `StorageError`, and the once-per-corrupt-start flag is cleared only after the copy succeeds. Maps filesystem failures to `StorageError` and reports them to the `Logger`. | FR-17, FR-18, NFR-9 | File reads, writes, rename via injected `FileSystem` |
| `database-parse.ts` | Pure `parseDatabase(unknown): Database` structural check of the JSON file; throws `CorruptDataError` on any mismatch. Reuses the input validators and patterns (name, category and description rules; `^ITM-[0-9]{4,12}$` and `^ORD-[0-9]{4,12}$`; integer ranges; no duplicate folded names; counters greater than every used ID); any failure is "corrupt" (DR-7). | FR-18 | None |
| `receipt-store.ts` | Resolves `<receiptsDir>/<orderId>.md` after validating the ID and checking containment; `write` (creates `receipts/` if absent and overwrites an existing file, DR-12), `read`, `remove` (best effort), and the highest existing receipt number used by DR-2. | FR-13, FR-14, NFR-5 | File I/O via injected `FileSystem` |
| `receipt.ts` | Pure `renderReceipt(order): string` Markdown with escaped user text, `$` amounts, ISO 8601 UTC timestamp, and a Description row (escaped user text; `Not Found` when the order's description snapshot is absent, DR-34). | FR-13, FR-20, NFR-1 (Markdown escaping), NFR-6 | None |
| `validation.ts` | Pure field validators: name, category, description (control characters and unpaired surrogates checked on the raw string first, then trim, then required and length, DR-4, DR-19), price string to cents, stock, quantity, rating, order ID format. Whole numbers match `^[0-9]{1,9}$` then a range check; price matches `^[0-9]{1,4}(\.[0-9]{1,2})?$` then at most 100000 cents; numeric strings are never trimmed (DR-8). Defines `NAME_MAX`, `CATEGORY_MAX`, `DESCRIPTION_MAX` (DR-20) and the folding function used for duplicate and search keys: `trim()`, `normalize('NFC')`, `toLowerCase()` (DR-17). Returns typed results or throws `ValidationError` with field and rule. | FR-2, FR-9, FR-15, NFR-5, NFR-6 | None |
| `items.ts` | Pure: `addItem(db, input)` (duplicate check, sequence), `listNewestFirst(db)`, `search(db, query)` (stock above 0, substring on the folded name or category, sorted by folded name in code-unit order with ties broken by item ID, no `localeCompare`, DR-17, DR-18). The item ID is formatted from `seq` (DR-20). Name-keyed lookups use `Map` or `Set`, never plain objects (DR-17). Average ratings come from one `Map` built per search (DR-24). | FR-1 to FR-7, FR-16, NFR-8, NFR-9 | None |
| `orders.ts` | Pure: `placeOrder(db, input, now)` validates quantity 1 to 20 and not above stock, computes total in integer cents, reduces stock, stores an item name and description snapshot (DR-34), assigns `ORD-nnnn` from the persisted counter. | FR-8, FR-9, FR-10, FR-11 | None |
| `ratings.ts` | Pure: `addRating(db, input, now)`, `averageRating(db, itemId)`, a single-pass `Map<itemId, {sum, count}>` builder used per search and per page render (DR-24), and `formatAverage(number)`, which shows the average with 1 decimal place, rounded half up (4.5, 4.0). | FR-15, FR-16 | None |
| `money.ts` | Pure: `parsePriceToCents(string)`, `formatCents(number)` giving `$12.50` and `$1000.00` (2 decimals, no thousands separator). Integer math only. | FR-2, FR-11, FR-20 | None |
| `escape.ts` | Pure: `escapeHtml`, `escapeMarkdown`. | NFR-1, FR-13 | None |
| `pages.ts` | Pure HTML rendering: Add Item page with list, search page with results (average rating shown with 1 decimal place) and an order form and a rating form on each result row (DR-30), a `<noscript>` notice on both pages (DR-32), labelled fields, `Not Found`, `No ratings yet`, `No plants found`, order confirmation fragment. Every interpolated value, including system IDs, passes through `escapeHtml` (DR-7); `maxlength` values come from `NAME_MAX`, `CATEGORY_MAX`, `DESCRIPTION_MAX` (DR-20). | FR-4, FR-6, FR-7, FR-12, FR-16, FR-20, NFR-1, NFR-14, NFR-15 | None |
| `client-script.ts` | Exports the text of one small vanilla script served as a static asset; submits forms as JSON with `fetch` and writes server messages with `textContent` only. Allowed by Q28 and NFR-14 (DR-32). Writes the receipt link only when `receiptUrl` matches `^/receipts/ORD-[0-9]{4,12}$`, otherwise a fixed text (DR-25). Its behaviour is unit-tested through `node:vm` with a fake `document` and `fetch` (DR-13). | FR-12, NFR-4, NFR-14 | None (served by a handler) |
| `headers.ts` | Pure header sets: HTML (CSP `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`, `nosniff`; DR-3), JSON, plain text. | NFR-2 | None |
| `errors.ts` | Error classes with `reason`, fixed message templates, optional `field` and `rule`. | FR-19, NFR-6 | None |
| `error-mapping.ts` | Pure `toErrorResponse(error): { status, body }`; unknown errors become the 500 storage or internal template. | FR-19, NFR-6 | None |
| `node-file-system.ts` | Adapter: `FileSystem` over `fs/promises` (`readFile` with a distinct not-found outcome, `writeFile`, `rename`, `copyFile`, `mkdir` recursive, `list`, `remove`; DR-1, DR-2). `rename` may be retried a bounded number of times with a short delay on `EPERM`, `EBUSY` or `EACCES`; it never deletes or truncates the target as a fallback and fails with `StorageError` after the retries (DR-10). | FR-17, FR-18 | Disk I/O |
| `system-clock.ts` | Adapter: `Clock` returning `new Date()`. | FR-8 | Reads system time |
| `types.ts` | Types and interfaces only. | all | None |
| `package.json` and CI workflow (toolchain, not `src/`) | `dependencies` absent, audit step, lint, prettier, type check, build, coverage threshold, Node 20 and 22 matrix. | NFR-7, NFR-10, NFR-11, NFR-13 | None |
| `__tests__/` (test suite, not `src/`) | Unit, integration, traceability and receipt content checks. | NFR-8, NFR-10, NFR-12 | Test temp files only |

## 5. Key types (`types.ts`, types only)

Descriptions, not code.

- `Cents`: number alias, always a non-negative safe integer.
- `Item`: `seq` (number; the single source for both the ID and newest-first order; the ID `ITM-` plus `seq` padded to at least 4 digits is derived, not stored, DR-20), `name`, `category`, `priceCents`, `stock`, `description` (string or absent), `createdAt` (ISO 8601 UTC string).
- `Order`: `id` (`ORD-nnnn`), `itemId`, `itemName` (snapshot), `description` (snapshot, string or absent, DR-34), `quantity`, `unitPriceCents`, `totalCents`, `createdAt`.
- `Rating`: `itemId`, `value` (1 to 5), `createdAt`.
- `Database`: `version`, `nextItemSeq`, `nextOrderSeq`, `items`, `orders`, `ratings`. Treated as immutable; core functions return a new value.
- `LoadResult`: `database` and `corrupt` (boolean; true when the file existed but failed parsing, or had the wrong shape or an unknown `version`). A not-found file is "missing" (not corrupt). Any other read failure is thrown as `StorageError` and never becomes a `LoadResult`; at start-up it makes the server exit with code 1 (DR-1, amended by CR-02).
- `NewItemInput`, `OrderInput`, `RatingInput`: raw, untrusted shapes (`unknown` fields) before validation.
- `ValidItem`, `ValidOrderRequest`, `ValidRating`: validated results.
- `SearchResult`: `Item` plus `averageRating` (number or absent; displayed with 1 decimal place, rounded half up).
- `FileSystem`: `readFile(path)` (a distinct not-found outcome, for example a typed `FileNotFoundError`, versus any other failure), `writeFile(path, data)`, `rename(from, to)`, `copyFile(from, to)`, `mkdir(path)` (recursive), `list(directory)`, `remove(path)`, all returning promises; other failures are surfaced as a generic error that the store wraps (DR-1, DR-2).
- `Clock`: `now(): Date`.
- `Logger`: one method taking only a member of a closed union of event codes (`SAVE_FAILED`, `LOAD_UNREADABLE`, `BACKUP_FAILED`, `CORRUPT_DATA_FILE`; the last is logged when the data file is found corrupt at start, CR-07); it never carries paths, input or causes. `server.ts` writes the code to stderr (DR-33).
- `Config`: `port`, `dataDir`.
- `HttpRequest`: `method`, `path`, `query`, `headers`, `body` (bytes). `HttpResponse`: `status`, `headers`, `body` (string).
- `ErrorReason`: union of stable reason codes (section 6). `ErrorBody`: `{ error: { reason, message, field?, rule? } }`.

## 6. Error model

Every failure is an instance of a typed class extending a base `AppError` with a `reason` and a fixed message template. Causes are wrapped with `{ cause }` and are never serialised. `error-mapping.ts` is the only place that turns an error into a status and body.

| Class | `reason` | HTTP | Message template (fixed; names the field and rule, never echoes input) | FR / NFR |
|---|---|---|---|---|
| `ValidationError` | `VALIDATION_FAILED` with `field` and `rule` from fixed enumerations | 400 | "The field {field} {rule}." for example "The field price must be a plain decimal with at most 2 decimal places between 0.00 and 1000.00." | FR-2, FR-9, FR-15, FR-19 |
| `DuplicateNameError` | `DUPLICATE_NAME` | 409 | "An item with this name already exists." | FR-3 |
| `InsufficientStockError` | `INSUFFICIENT_STOCK` | 409 | "Not enough stock for this order." | FR-9, FR-10 |
| `ItemNotFoundError` | `ITEM_NOT_FOUND` | 404 | "The item was not found." | FR-9 |
| `OrderNotFoundError` | `ORDER_NOT_FOUND` | 404 | "The order was not found." (also returned for malformed receipt IDs, DR-31, and for any ID with no order record, DR-5) | FR-14, NFR-5 |
| `PayloadTooLargeError` | `PAYLOAD_TOO_LARGE` | 413 | "The request body is larger than 10 KB." | NFR-4, FR-19 |
| `InvalidBodyError` | `INVALID_JSON` | 400 | "The request body must be valid JSON." | NFR-4 |
| `UnsupportedMediaError` | `UNSUPPORTED_MEDIA_TYPE` | 400 (not 415, so FR-19's status list is unchanged; DR-29) | "API writes must use JSON." | NFR-4, FR-19 |
| `RouteNotFoundError` | `ROUTE_NOT_FOUND` | 404 | "The page was not found." (also for a foreign `Host` or `Origin`, DR-6, and a path that cannot be decoded, DR-9) | FR-19 |
| `StorageError` | `STORAGE_FAILURE` | 500 | "The data could not be saved." (a data file unreadable at start-up exits the process with code 1 instead, DR-1 amendment, CR-02) | FR-19, NFR-6 |
| `CorruptDataError` | internal only (handled at load; never reaches a client) | n/a | n/a | FR-18 |

Rules:
- `field` and `rule` come from closed unions (for example field `price`, rule `must_be_plain_decimal_0_to_1000`), so the body never contains user text. A name of `<script>` that fails validation produces a body containing only field and rule codes and the template (FR-19).
- Unknown or unexpected errors map to `STORAGE_FAILURE`-style 500 with the same fixed body; the original error is never serialised. The injected `Logger` receives only a closed event code, which `server.ts` writes to stderr; no paths, input or causes are logged and `src/` has no `console.log` (DR-33).
- One catch-all around the whole request path (router, handler, adapter) maps any throw to a fixed uniform response, so a request error never stops the process (DR-9).
- A failed mutation leaves the in-memory snapshot and the data file unchanged (snapshot swap happens only after a successful save).
- `exhaustive switch` with a `never` default is used in `error-mapping.ts` over `ErrorReason`.
- HTML pages that hit an error render the same fixed message inside a minimal HTML error page (escaped, with the same security headers).

## 7. Technology choices and alternatives

| Choice | Alternatives | Why not the alternatives |
|---|---|---|
| Node built-in `http` server | Express, Fastify, Koa | Runtime dependency, forbidden (NFR-7). Needed features (a route table, body cap, headers) are small. |
| Small hand-written router (method + path pattern table) | `URLPattern` global; regex chain inside the server callback | `URLPattern` availability on Node 20 is not guaranteed in CI (Node 20 and 22), so it is a portability risk. A plain table is simplest to test. |
| Server-rendered plain HTML via template functions in `pages.ts` | Client-rendered SPA; a template engine (Handlebars, EJS) | SPA needs a framework or much more client code and weakens escaping control (NFR-14 forbids frameworks). Template engines are runtime dependencies. |
| One small vanilla client script served from `/` (same origin, `script-src 'self'`) to post JSON via `fetch` | Plain `application/x-www-form-urlencoded` form posts with no JavaScript; inline script | Form posts conflict with NFR-4 (API writes must be JSON) and raise OQ-9. Inline script would require `unsafe-inline` in the CSP. The script uses `textContent` only, so it adds no injection path. A vanilla script is not a framework, so it is allowed by Q28 and NFR-14; both pages carry a `<noscript>` notice (DR-32). |
| Single JSON file, whole-file rewrite, atomic temp-and-rename | SQLite (`node:sqlite`); append-only JSON Lines; one file per entity | `node:sqlite` is experimental or absent on Node 20 (NFR-13). JSON Lines complicates the sequence counter, corrupt detection and the "starts empty" rule. One file per entity breaks atomic multi-entity updates (order plus stock). Story constraint is one JSON file (FR-17). Whole-file rewrite is adequate for 1,000 items and 10,000 orders (NFR-9; a few MB). |
| In-memory snapshot plus promise-chain write queue | Per-request read-modify-write with a lock file; OS file locking; worker thread | Single Node process owns the file, so an in-process queue is sufficient and deterministic to test. Lock files add stale-lock failure modes. |
| Integer cents with a string-based price parser | `Number`/`parseFloat` then `Math.round`; `BigInt`; decimal library | Float parse silently rounds and accepts exponents (violates FR-2). `BigInt` is unnecessary since max total is 2,000,000 cents. Libraries are runtime dependencies. |
| Receipts rendered by a pure function and stored as `.md` files under `data/receipts/` | Render on demand from the order record only; store receipts inside the JSON file | Q10 requires files at `data/receipts/<orderId>.md`. Pure rendering keeps the content check testable. |
| Sequential IDs from counters stored in the data file (`ORD-0001`, `ITM-0001`) | `crypto.randomUUID`; derive from array length | Q5 requires sequential never-reused order IDs; array length can reuse IDs if ever pruned. Counters need no injected id generator and keep tests deterministic. |
| Injected `FileSystem` and `Clock` interfaces | Mock `fs` with `vi.mock`; real temp directories in every test | Interface injection satisfies the process-boundary rule and makes unit tests fast and deterministic. Real temp directories are used only in integration tests (`testing.md`). |
| Vitest with v8 coverage (existing toolchain) | Jest, node:test | Already installed and configured; no reason to change. |

## 8. Testing strategy

- Unit (`__tests__/unit`, `npm test`): all Core modules plus `write-queue`, `database-store` and `receipt-store` with an in-memory fake `FileSystem` and a fixed `Clock` from `__tests__/fixtures/`. Boundary tables for FR-2 (80/81, 40/41, 500/501, price and stock edges), FR-9 (1, 20, 21, stock equality), FR-11 (1000.00 x 20 = 2000000 cents), FR-20 (`$0.00`, `$12.50`, `$1000.00` with no thousands separator), FR-16 (average shown with 1 decimal place, rounded half up: 4.5, 4.0), escaping cases (`<img onerror>`, `**x**`), path safety using `path.posix` and `path.win32` explicitly. Race test for FR-10: two `placeOrder` calls started together against stock 1 through the real queue and a fake file system with an artificial delay. Added by the design review: control-character boundaries (`"Monstera\n"`, `"\tMonstera"`, `"Monstera\u0000"` rejected with `no_control_characters`) and lone surrogates (DR-4, DR-19); numeric boundaries for digit length, leading zeros, price format and the ID patterns (DR-8); names `__proto__`, `constructor`, `toString` and `Café` composed versus decomposed (DR-17); sort order by code unit (DR-18); system IDs pass through `escapeHtml` in `pages.ts` (DR-7); `parseDatabase` rejects bad IDs, control characters and duplicate folded names (DR-7); a read failure other than not-found gives `StorageError`, no write and no backup, and start-up exits with code 1 (DR-1, CR-02); a corrupt file plus an existing `ORD-0003.md` gives next order `ORD-0004` (DR-2); a failed backup copy aborts the save and backup names contain no colon (DR-11); the rename retry never deletes the target (DR-10); `getReceipt` with no order record is 404 even if a matching file exists, and a missing file for an existing order is regenerated (DR-5, DR-28); client script behaviour through `node:vm` with a fake `document` and `fetch`, covering add, order confirmation with link, error message through `textContent`, no `innerHTML` or `eval` (DR-13), and the link only for a matching `receiptUrl` (DR-25); config port range and the `Logger` event codes (DR-16, DR-33).
- Integration (`__tests__/integration`, `npm run test:integration`): start the real handlers (and `http.createServer` on port 0, 127.0.0.1) over a `mkdtemp` directory, cleaned in `afterEach`. Cover add, list, search, order, receipt, rating flows; restart persistence (new service over the same directory, FR-1, FR-8, FR-17); missing file (starts empty, no backup) and corrupt file (a new timestamped, colon-free backup on the next write, each corrupt start) (FR-18, DR-27); 413 over 10 KB; response headers on every HTML response (NFR-2); binding address (NFR-3); simultaneous HTTP orders for the last unit (FR-10); atomic save leaves no partial file when a rename fails (fault-injecting `FileSystem`). Added by the design review: first write on an empty store with no `data/` directory (DR-12); a save failure after the receipt write leaves stock, orders and receipts unchanged, and the next order with that ID overwrites the orphan (DR-12, DR-28); the exact CSP string on every HTML response including error pages, and a header test for `connect-src 'self'` (DR-3); foreign `Host`, foreign `Origin` and `text/plain` or form-type POSTs are rejected before any mutation (DR-6, DR-29); `GET /receipts/%E0%A4%A` returns 404 with the process alive (DR-9); malformed and unknown receipt IDs return an identical 404 body (DR-31); no negative stock under simultaneous orders (DR-28).
- Receipt content check (integration, per `testing.md`): place a real order, read the file, assert all required fields, total equals unit price times quantity, the Description row (escaped; `Not Found` when the item has no description, DR-34); the check scans the fixed template parts and compares the item-name and description cells to the escaped expected values, with fixtures that avoid the tokens `null`, `undefined`, `NaN` and `[object Object]`, plus one separate test for an item named `null` (DR-22), escaped special characters, no paths or secrets.
- Performance (NFR-8, NFR-9): an integration test seeds 1,000 items and 10,000 orders and checks correctness at capacity (NFR-9) and asserts the p95 over 100 requests against a loose bound (for example 4 times the NFR-8 target) so CI is not flaky; the measured p95 is recorded in `verification.md` (DR-26).
- Accessibility (NFR-15): a unit test over `pages.ts` output asserts every `input` and `select` has a matching `label for`.
- Browsers (NFR-14): a manual smoke checklist (add, search, order, view receipt) run in current Chrome, Edge and Firefox, with results recorded in `verification.md`, plus automated structural HTML checks. No browser-automation dependency (DR-35).
- Static and process checks (NFR-7, NFR-10 to NFR-13): CI runs lint, prettier check, type check, build, coverage with 90% thresholds, `npm audit --audit-level=high`, and Node 20 and 22 matrix. A unit test reads `package.json` and asserts no `dependencies`; a test script scans `__tests__` for `.only` and `.skip`; the traceability table in `requirements.md` section 7 is filled by `test-cases.md`. Per DR-23: no ES2023+ methods (`lib: ES2022`), Node-20-safe API use is listed in planning, and the integration suite runs on both Node versions; adding `npm run test:coverage:all` to CI and a Windows job (or a documented platform risk for R-9) are listed for `impl-plan.md`; `package.json` pins are not changed by the review.
- `server.ts` is excluded from coverage and contains only wiring; everything it wires is tested.

## 9. File layout

```
src/
  server.ts              entry point, only file touching process
  config.ts
  http-adapter.ts
  router.ts
  handlers.ts
  shop-service.ts
  write-queue.ts
  database-store.ts
  database-parse.ts
  receipt-store.ts
  receipt.ts
  validation.ts
  items.ts
  orders.ts
  ratings.ts
  money.ts
  escape.ts
  pages.ts
  client-script.ts
  headers.ts
  errors.ts
  error-mapping.ts
  node-file-system.ts
  system-clock.ts
  types.ts               types and interfaces only
__tests__/
  unit/                  one *.test.ts per module
  integration/           api flows, persistence, receipts, limits
  fixtures/              fake FileSystem, fixed Clock, builders
  vitest.config.ts
data/                    runtime only, git-ignored
  shop.json              data file (created on first write; a fixed-name temp file sits beside it during a save)
  shop.json.corrupt-<UTC timestamp>   one backup per corrupt start, colon-free, e.g. shop.json.corrupt-20261216T093000000Z
  receipts/              ORD-0001.md ... (data/ and receipts/ are created at startup and again before a write)
docs/LEAF-001/           artifacts
```

## 10. FR/NFR-to-component traceability

| ID | Component(s) |
|---|---|
| FR-1 | `items.ts`, `validation.ts`, `shop-service.ts`, `handlers.ts`, `database-store.ts`, `pages.ts` |
| FR-2 | `validation.ts`, `money.ts` |
| FR-3 | `items.ts` (duplicate check), `errors.ts` |
| FR-4 | `items.ts` (`listNewestFirst`), `pages.ts`, `handlers.ts` |
| FR-5 | `items.ts` (`search`), `handlers.ts` |
| FR-6 | `pages.ts`, `ratings.ts`, `items.ts` |
| FR-7 | `pages.ts` |
| FR-8 | `orders.ts`, `shop-service.ts`, `system-clock.ts`, `handlers.ts`, `database-store.ts` and `receipt-store.ts` (next number after a lost data file, DR-2) |
| FR-9 | `orders.ts`, `validation.ts`, `errors.ts`, `error-mapping.ts` |
| FR-10 | `write-queue.ts`, `shop-service.ts`, `orders.ts` |
| FR-11 | `orders.ts`, `money.ts` |
| FR-12 | `pages.ts`, `client-script.ts`, `handlers.ts` |
| FR-13 | `receipt.ts`, `receipt-store.ts`, `escape.ts`, `money.ts` |
| FR-14 | `receipt-store.ts`, `shop-service.ts` (order lookup, regeneration of a missing file, DR-5, DR-28), `handlers.ts`, `headers.ts` (plain text) |
| FR-15 | `ratings.ts`, `validation.ts`, `handlers.ts` |
| FR-16 | `ratings.ts` (`averageRating`), `pages.ts` |
| FR-17 | `database-store.ts`, `node-file-system.ts`, `shop-service.ts` |
| FR-18 | `database-store.ts`, `database-parse.ts`, `node-file-system.ts` (not-found versus other failures, DR-1) |
| FR-19 | `errors.ts`, `error-mapping.ts`, `handlers.ts`, `http-adapter.ts` (413) |
| FR-20 | `money.ts`, `pages.ts`, `receipt.ts` |
| NFR-1 | `escape.ts`, `pages.ts`, `client-script.ts` (`textContent` only) |
| NFR-2 | `headers.ts`, `handlers.ts` |
| NFR-3 | `server.ts`, `config.ts` |
| NFR-4 | `http-adapter.ts` (size cap), `handlers.ts` (JSON content type, parse), `client-script.ts` |
| NFR-5 | `receipt-store.ts`, `validation.ts` (order ID format), `router.ts` |
| NFR-6 | `errors.ts`, `error-mapping.ts`, `receipt.ts` |
| NFR-7 | `package.json` and CI (toolchain); enforced by a unit test |
| NFR-8 | `items.ts` and `shop-service.ts` (in-memory snapshot, linear scan); verified by the performance test (p95 over 100 requests, loose CI bound, measured value in `verification.md`, DR-26) |
| NFR-9 | `database-store.ts`, `shop-service.ts`, `items.ts`; verified by the capacity test |
| NFR-10 | Test suite and Vitest coverage config |
| NFR-11 | Toolchain scripts and CI |
| NFR-12 | Test suite and `test-cases.md` traceability table; `.only`/`.skip` scan |
| NFR-13 | CI matrix; Node-20-safe APIs only (see technology choices) |
| NFR-14 | `pages.ts`, `client-script.ts` (plain HTML and vanilla script, no framework); verified by the manual browser checklist in `verification.md` and structural HTML checks (DR-35) |
| NFR-15 | `pages.ts` (label for every field), accessibility unit test |
| NFR-16 (no partial data file), NFR-17 (failed order changes nothing), NFR-18 (no negative stock), from DR-28 | `database-store.ts`, `node-file-system.ts` (atomic save); `shop-service.ts`, `receipt-store.ts` (failed order); `write-queue.ts`, `orders.ts` (no negative stock) |

## 11. Risks

| # | Risk | Mitigation in this design |
|---|---|---|
| R-1 | XSS and injection through names, descriptions, receipt text | `escapeHtml` at the single rendering layer (`pages.ts`); client script uses `textContent`; CSP without `unsafe-inline`; `escapeMarkdown` in `receipt.ts`; control characters rejected on input, not stripped. |
| R-2 | Oversell on simultaneous orders | Write queue plus validate-against-latest-snapshot inside the queue; race test. |
| R-3 | Two-file order commit (receipt file and data file) can diverge on a failure | Decided (DR-28): receipt written first, data saved second, orphan removed best effort. An orphan is harmless: a receipt is served only for an order that has a record (DR-5) and the next order with that ID overwrites the file (DR-12). A committed order whose file was later deleted is regenerated from the order record on view. |
| R-4 | Non-atomic write corrupts the data file | Temp file then rename, same directory; fault-injection test. The rename never falls back to delete-then-rename (DR-10). `fsync` is deferred (D-1): the design protects against a process crash, not a power loss. |
| R-5 | Corrupt or missing data file | Only a missing file or a parse, shape or version failure starts empty. A missing file creates no backup; a corrupt file is copied to a new timestamped, colon-free backup before the next write, and a failed copy aborts the save (DR-11, DR-27). Any other read failure at start-up logs `LOAD_UNREADABLE` and exits with code 1, with no write and no backup (DR-1 amendment, CR-02). `nextOrderSeq` continues after the highest existing receipt (DR-2). Never crashes. |
| R-6 | Float error or overflow in money | Price parsed from string to integer cents; caps keep totals at most 2,000,000 cents. |
| R-7 | Receipt path traversal through order ID | Strict ID pattern, join, then containment check; unknown or malformed IDs return 404. |
| R-8 | Large file rewrite cost at 10,000 orders slows writes | Reads served from memory; write cost is a few MB; performance test. If it proves too slow, the store interface allows swapping the persistence strategy without touching Core. |
| R-9 | `fs.rename` over an existing file behaves differently on Windows | Integration tests run on the dev platform and CI; a bounded rename retry (never delete-then-rename) is kept inside `node-file-system.ts` (DR-10). CI runs on Linux only, so a Windows job or a documented platform risk goes to planning (DR-23). |
| R-10 | Data file edited by hand into a valid shape with bad values | `parseDatabase` reuses the input validators (text rules, ID patterns, ranges, no duplicate folded names, counters above every used ID); failure is treated as corrupt. `pages.ts` also escapes system IDs as defence in depth (DR-7). |
| R-11 | Client script is browser-side logic outside coverage | Kept to a few lines of submit and display; its behaviour is unit-tested through `node:vm` with a fake `document` and `fetch`, including absence of `innerHTML` and `eval` and the `receiptUrl` pattern check (DR-13, DR-25); server-side validation is authoritative. |
| R-12 | The new `.corrupt` file or receipts hold user text; leaks through error output | Errors never serialise causes. The injected `Logger` accepts only closed event codes, written to stderr by `server.ts`; never paths, input or causes (DR-33). |
| R-13 | Cross-site requests or DNS rebinding against the unauthenticated 127.0.0.1 server | `Host` allow-list and same-origin `Origin` check in `http-adapter.ts`, rejected with the uniform 404; JSON-only writes with the content-type check before any mutation (a form or `text/plain` POST never reaches a handler action); no CORS headers (DR-6). |
| R-14 | A sold-out plant can never be restocked and its name stays reserved (no edit, no re-add, hidden from search) | Accepted and documented (DR-36); follows Q2, Q3 and OQ-7. The plant stays on the Add Item list. |

## 12. Design decisions made by the human

All open design points are decided. ODP-2 and ODP-4 to ODP-8 were settled at the design review, where the human accepted every recommendation (`design-review.md` section 5.1).

| ID | Source | Decision | Recorded as |
|---|---|---|---|
| ODP-1 | OQ-1 | The average rating is displayed with 1 decimal place, rounded half up (4.5, 4.0). | approved with architecture |
| ODP-2 | OQ-2 | NFR-8 measured as p95 over 100 requests on the seeded dataset; loose CI bound; measured value in `verification.md`. | DR-26 |
| ODP-3 | OQ-3 | Amounts are shown with no thousands separator (`$1000.00`). | approved with architecture |
| ODP-4 | OQ-5, OQ-6 | Missing file: start empty, no backup, file created on first write. Corrupt file: a timestamped, colon-free backup on each corrupt start. | DR-27 |
| ODP-5 | OQ-10 | Receipt first, then data file; orphan removed best effort; a missing receipt is regenerated on view; three new testable requirements (no partial data file, a failed order changes nothing, no negative stock). | DR-28 |
| ODP-6 | OQ-9 | A non-JSON API write returns 400 with reason `UNSUPPORTED_MEDIA_TYPE`, not 415. | DR-29 |
| ODP-7 | OQ-8 | The rating control is on each search result row. | DR-30 |
| ODP-8 | OQ-11 | Malformed and unknown receipt IDs both return 404 with the same body. | DR-31 |
| NDP-1 | design review | A small vanilla client script is allowed, plus a `<noscript>` notice. | DR-32 |
| NDP-2 | design review | Injected `Logger` with closed event codes, written to stderr by `server.ts`. | DR-33 |
| NDP-3 | design review | The item description is added to the receipt (`Not Found` when absent). | DR-34 |
| NDP-4 | design review | NFR-14 verified by a manual browser checklist in `verification.md`; no new dependency. | DR-35 |
| NDP-5 | design review | No restock path; accepted and documented. | DR-36 |

OQ-4 and OQ-7 are decided and applied (`orders.ts` returns 409 for quantity above stock including stock 0 via the API; `items.search` filters stock above 0 while `listNewestFirst` does not).

## 13. Assumptions made by this design (not requirements)
- The client script (`client-script.ts`) is part of the plain-HTML approach and is allowed by NFR-14 ("no JavaScript framework"). Confirmed by the human, with a `<noscript>` notice (DR-32).
- One process per data directory. Two instances sharing a directory would have separate snapshots and queues; a lock file is rejected, and the README (planning) documents this (design review D-2).
- There is no restock path: a sold-out plant stays on the Add Item list only and its name stays reserved (DR-36).
- Item IDs (`ITM-nnnn`) are internal; the UI order form posts the item ID.
- Order records store a snapshot of the item name so receipts remain correct whatever happens to the item later.
- Route paths and schemas are fixed in `api-design.md`.

## 14. Change log (design review)

Source: `design-review.md`. Every `DR-n` is cited once below.

| DR | Change in this document |
|---|---|
| DR-1 | `FileSystem.readFile` distinguishes not-found; `database-store.ts` load rules; `LoadResult`; read failure is `StorageError`; risks R-5; tests (sections 4, 5, 6, 8, 11) |
| DR-2 | `nextOrderSeq` continues after the highest existing receipt via `FileSystem.list`; FR-8 and FR-18 traceability; test (sections 4, 5, 8, 10, 11) |
| DR-3 | CSP now includes `connect-src 'self'` and `frame-ancestors 'none'`; header tests (sections 4, 8) |
| DR-4 | Control characters checked on the raw string before trimming; boundary tests (sections 4, 8) |
| DR-5 | `getReceipt` looks up the order record first; 404 without one; error table; R-3 (sections 3.3, 4, 6, 11) |
| DR-6 | `Host` allow-list and same-origin `Origin` check in the adapter; JSON-only content-type check before mutation; new risk R-13; tests (sections 4, 6, 8, 11) |
| DR-7 | `parseDatabase` reuses the input validators; `pages.ts` escapes system IDs; R-10; tests (sections 4, 8, 11) |
| DR-8 | Digit-length-bounded numeric patterns and ID patterns `[0-9]{4,12}`; boundary tests (sections 4, 8) |
| DR-9 | One catch-all on the request path; undecodable path is 404; `URLSearchParams`; process-level handlers in `server.ts`; test (sections 4, 6, 8) |
| DR-10 | Bounded rename retry, never delete-then-rename; R-4, R-9 (sections 4, 8, 11) |
| DR-11 | Backup rules: failed copy aborts save, colon-free names, flag cleared after success, fixed temp name (sections 4, 9) |
| DR-12 | Directories created at startup and before writes; receipt write overwrites; orphan handling; tests (sections 3.1, 3.3, 4, 8, 9) |
| DR-13 | Client script behaviour tested through `node:vm`; R-11 (sections 4, 8, 11) |
| DR-14 | No change here; `requirements.md` erratum routed by the orchestrator |
| DR-15 | No change here; `requirements.md` erratum routed by the orchestrator (section 12 already records ODP-1 and ODP-3) |
| DR-16 | `server.ts` absolute `dataDir`, bind failure, graceful shutdown; `config.ts` port 1 to 65535 (section 4) |
| DR-17 | Folded duplicate and search key (`trim`, NFC, `toLowerCase`); `Map` or `Set`; field-by-field object building; tests (sections 3.1, 3.2, 4, 8) |
| DR-18 | Sort by folded key in code-unit order, ties by item ID; no `localeCompare` (sections 3.2, 4, 8) |
| DR-19 | Lone surrogates rejected under `no_control_characters` (sections 4, 8) |
| DR-20 | One source for item identity (`seq`; ID derived, not stored) and shared `NAME_MAX`, `CATEGORY_MAX`, `DESCRIPTION_MAX` constants. DR-20 allowed either option; the first (numeric `seq`, ID formatted from it) is applied (sections 4, 5) |
| DR-21 | Shape validation before the queue, state checks inside it; sequence diagrams and `shop-service.ts` aligned with `api-design.md` section 2 (sections 3.1, 3.3, 4) |
| DR-22 | Receipt content check scans fixed template parts; separate test for an item named `null` (section 8) |
| DR-23 | No ES2023+ methods; Node-20-safe API list, coverage in CI and a Windows job go to `impl-plan.md`; R-9 (sections 8, 11) |
| DR-24 | Single-pass rating `Map` per search and render (sections 3.2, 4) |
| DR-25 | Client script writes the link only for a matching `receiptUrl` (sections 4, 8, 11) |
| DR-26 | Performance test method: p95 over 100 requests, loose bound, value in `verification.md` (sections 8, 10, 12) |
| DR-27 | Missing file: start empty, no backup. Corrupt: new timestamped colon-free backup each time (sections 4, 9, 11, 12) |
| DR-28 | Receipt first then data file; orphan harmless; missing receipt regenerated on view; three new requirements traced; R-3 (sections 3.3, 4, 10, 11, 12) |
| DR-29 | `UNSUPPORTED_MEDIA_TYPE` is 400, not 415 (sections 4, 6) |
| DR-30 | Rating form on each search result row (sections 3.2, 4) |
| DR-31 | Malformed and unknown receipt IDs share one 404 body (sections 4, 6) |
| DR-32 | Client script allowed, `<noscript>` notice (sections 4, 7, 13) |
| DR-33 | Injected `Logger` with closed event codes to stderr; R-12 (sections 2, 4, 5, 6, 11) |
| DR-34 | Description row in the receipt; `Order` stores a description snapshot (sections 4, 5, 8) |
| DR-35 | NFR-14 verified by a manual browser checklist in `verification.md` (sections 8, 10) |
| DR-36 | No restock path accepted and documented; new risk R-14 (sections 11, 13) |
| DR-1 amendment (code review CR-02) | Unreadable data file: log `LOAD_UNREADABLE`, exit code 1, fixed start-up failure line, no overwrite, no backup; does not stay up returning 500 (sections 4, 5, 6, 8, 11) |
| CR-06 | Add Item description is a single-line text input, not a textarea (section 8 accessibility test) |
| CR-07 | `Logger` closed set gains `CORRUPT_DATA_FILE`, logged when the data file is found corrupt at start (sections 4, 5) |
