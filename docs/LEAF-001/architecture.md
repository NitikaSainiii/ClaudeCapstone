# LEAF-001 Architecture

Inputs: `requirements.md` (approved; OQ-4 and OQ-7 decided), `AGENTS.md`, `package.json`, `.claude/rules/*.md`, `.claude/memory/architecture-principles.md`. This document contains no code. Route paths and JSON schemas are provisional here and are fixed in `api-design.md`.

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
  Srv->>H: HttpRequest (body bytes capped at 10 KB)
  H->>H: check content type, parse JSON
  H->>S: addItem(rawInput)
  S->>Q: enqueue(mutation)
  Q->>V: validateNewItem(rawInput)
  alt invalid
    V-->>S: ValidationError (field, rule)
    S-->>H: error (no write)
    H-->>Client: 400 uniform error body
  else duplicate name (case-insensitive, trimmed)
    V-->>S: DuplicateNameError
    H-->>Client: 409 uniform error body
  else valid
    V-->>S: new Database value (item appended, nextItemSeq + 1)
    S->>DB: save(newDatabase)
    DB->>FS: write temp file, then rename over data file
    DB-->>S: ok
    S->>S: swap in-memory snapshot
    S-->>H: Item
    H-->>Client: 201 with item
    Client->>Srv: reload list (GET Add Item page, newest first)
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
  Note over I: stock above 0, name or category contains q (case-insensitive),<br/>sorted by name A to Z case-insensitive, empty q returns all in stock
  I-->>S: SearchResult list with averageRating
  S-->>H: results
  H->>P: renderSearchPage(results, q)
  P-->>H: HTML (every user string HTML-escaped, money formatted, average rating with 1 decimal place, Not Found / No ratings yet / No plants found)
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
  S->>Q: enqueue(mutation)
  Note over Q: one mutation at a time, so a second order for the last unit<br/>sees stock already reduced (FR-10)
  Q->>C: now()
  Q->>O: placeOrder(snapshot, input, now)
  alt bad quantity
    O-->>H: ValidationError, 400
  else unknown item
    O-->>H: ItemNotFoundError, 404
  else quantity above stock (including stock 0)
    O-->>H: InsufficientStockError, 409, no order, no receipt
  else ok
    O-->>S: new Database (stock reduced, order appended, nextOrderSeq + 1) and Order
    S->>R: render(order)
    R-->>S: Markdown text
    S->>RS: write(orderId, text)
    RS->>FS: write receipt file inside receipts directory
    S->>DB: save(newDatabase)
    DB->>FS: temp file then rename
    S->>S: swap in-memory snapshot
    S-->>H: Order
    H-->>Client: 201 with order ID and receipt link
  end
  Owner->>H: GET receipt link
  H->>RS: read(orderId) after ID format check
  RS->>FS: read file inside receipts directory
  H-->>Owner: 200 text/plain (or 404)
```

Write order inside one order: receipt file first, data file second (see open design point ODP-5 and risk R-3). If the data save fails, the snapshot is not swapped, the orphan receipt is removed on a best-effort basis, and the response is 500.

## 4. Component table

| Module (`src/`) | Responsibility | FR / NFR | Side effects |
|---|---|---|---|
| `server.ts` | Entry point. Reads `process.env` and `process.argv` into a `Config`, builds adapters and wires dependencies, starts `http.createServer` bound to `127.0.0.1`, handles shutdown signals. Thin, excluded from coverage. | NFR-3, FR-17 (wiring) | Touches `process`; opens a socket |
| `config.ts` | Pure `parseConfig(env: Record<string, string \| undefined>)` returning `Config` (port, data directory). Validates the port range. | NFR-3 | None |
| `http-adapter.ts` | Converts `IncomingMessage` to `HttpRequest` (method, path, query, headers, body bytes); enforces the 10 KB cap while streaming; writes `HttpResponse` to `ServerResponse`. | NFR-4, FR-19 (413) | Reads and writes sockets |
| `router.ts` | Route table: method and path pattern to handler; unknown route yields a uniform 404. Receipt IDs are matched by strict pattern. | FR-19, NFR-5 | None |
| `handlers.ts` | One function per route: parse body, call the service, render a page or JSON, attach headers; catches errors and delegates to `error-mapping.ts`. | FR-1, FR-4, FR-5, FR-8, FR-12, FR-14, FR-15, FR-19, NFR-4 | None (calls injected service) |
| `shop-service.ts` | Application service: `addItem`, `listItems`, `search`, `placeOrder`, `getReceipt`, `rate`. Holds the in-memory snapshot, runs each mutation through the write queue, then persist, then swap. | FR-1, FR-8, FR-10, FR-17, FR-18, NFR-9 | Calls store, receipt store, clock |
| `write-queue.ts` | Promise-chain mutex: tasks run strictly one after another; a failed task does not block the next. | FR-10 | None |
| `database-store.ts` | `load()` returns a `Database` (empty on missing or corrupt, with a `corrupt` flag). `save()` writes a temp file then renames; before the first save after a corrupt load, copies the corrupt file to a `.corrupt` backup. Maps filesystem failures to `StorageError`. | FR-17, FR-18, NFR-9 | File reads, writes, rename via injected `FileSystem` |
| `database-parse.ts` | Pure `parseDatabase(unknown): Database` structural check of the JSON file; throws `CorruptDataError` on any mismatch. | FR-18 | None |
| `receipt-store.ts` | Resolves `<receiptsDir>/<orderId>.md` after validating the ID and checking containment; `write`, `read`, `remove`. | FR-13, FR-14, NFR-5 | File I/O via injected `FileSystem` |
| `receipt.ts` | Pure `renderReceipt(order): string` Markdown with escaped user text, `$` amounts, ISO 8601 UTC timestamp, `Not Found` for missing optional fields. | FR-13, FR-20, NFR-1 (Markdown escaping), NFR-6 | None |
| `validation.ts` | Pure field validators: name, category, description (control characters, trim, length), price string to cents, stock, quantity, rating, order ID format. Returns typed results or throws `ValidationError` with field and rule. | FR-2, FR-9, FR-15, NFR-5, NFR-6 | None |
| `items.ts` | Pure: `addItem(db, input)` (duplicate check, sequence), `listNewestFirst(db)`, `search(db, query)` (stock above 0, case-insensitive substring on name or category, name A to Z). | FR-1 to FR-7, FR-16, NFR-8, NFR-9 | None |
| `orders.ts` | Pure: `placeOrder(db, input, now)` validates quantity 1 to 20 and not above stock, computes total in integer cents, reduces stock, assigns `ORD-nnnn` from the persisted counter. | FR-8, FR-9, FR-10, FR-11 | None |
| `ratings.ts` | Pure: `addRating(db, input, now)`, `averageRating(db, itemId)` and `formatAverage(number)`, which shows the average with 1 decimal place, rounded half up (4.5, 4.0). | FR-15, FR-16 | None |
| `money.ts` | Pure: `parsePriceToCents(string)`, `formatCents(number)` giving `$12.50` and `$1000.00` (2 decimals, no thousands separator). Integer math only. | FR-2, FR-11, FR-20 | None |
| `escape.ts` | Pure: `escapeHtml`, `escapeMarkdown`. | NFR-1, FR-13 | None |
| `pages.ts` | Pure HTML rendering: Add Item page with list, search page with results (average rating shown with 1 decimal place) and order forms, labelled fields, `Not Found`, `No ratings yet`, `No plants found`, order confirmation fragment. | FR-4, FR-6, FR-7, FR-12, FR-16, FR-20, NFR-1, NFR-14, NFR-15 | None |
| `client-script.ts` | Exports the text of one small vanilla script served as a static asset; submits forms as JSON with `fetch` and writes server messages with `textContent` only. | FR-12, NFR-4, NFR-14 | None (served by a handler) |
| `headers.ts` | Pure header sets: HTML (CSP `default-src 'none'; script-src 'self'; style-src 'self'; form-action 'self'; base-uri 'none'`, `nosniff`), JSON, plain text. | NFR-2 | None |
| `errors.ts` | Error classes with `reason`, fixed message templates, optional `field` and `rule`. | FR-19, NFR-6 | None |
| `error-mapping.ts` | Pure `toErrorResponse(error): { status, body }`; unknown errors become the 500 storage or internal template. | FR-19, NFR-6 | None |
| `node-file-system.ts` | Adapter: `FileSystem` over `fs/promises` (`readFile`, `writeFile`, `rename`, `copyFile`, `mkdir`, `remove`). | FR-17, FR-18 | Disk I/O |
| `system-clock.ts` | Adapter: `Clock` returning `new Date()`. | FR-8 | Reads system time |
| `types.ts` | Types and interfaces only. | all | None |
| `package.json` and CI workflow (toolchain, not `src/`) | `dependencies` absent, audit step, lint, prettier, type check, build, coverage threshold, Node 20 and 22 matrix. | NFR-7, NFR-10, NFR-11, NFR-13 | None |
| `__tests__/` (test suite, not `src/`) | Unit, integration, traceability and receipt content checks. | NFR-8, NFR-10, NFR-12 | Test temp files only |

## 5. Key types (`types.ts`, types only)

Descriptions, not code.

- `Cents`: number alias, always a non-negative safe integer.
- `Item`: `id` (string `ITM-nnnn`), `seq` (number, for newest-first order), `name`, `category`, `priceCents`, `stock`, `description` (string or absent), `createdAt` (ISO 8601 UTC string).
- `Order`: `id` (`ORD-nnnn`), `itemId`, `itemName` (snapshot), `quantity`, `unitPriceCents`, `totalCents`, `createdAt`.
- `Rating`: `itemId`, `value` (1 to 5), `createdAt`.
- `Database`: `version`, `nextItemSeq`, `nextOrderSeq`, `items`, `orders`, `ratings`. Treated as immutable; core functions return a new value.
- `LoadResult`: `database` and `corrupt` (boolean; true when the file existed but failed parsing).
- `NewItemInput`, `OrderInput`, `RatingInput`: raw, untrusted shapes (`unknown` fields) before validation.
- `ValidItem`, `ValidOrderRequest`, `ValidRating`: validated results.
- `SearchResult`: `Item` plus `averageRating` (number or absent; displayed with 1 decimal place, rounded half up).
- `FileSystem`: `readFile(path)`, `writeFile(path, data)`, `rename(from, to)`, `copyFile(from, to)`, `mkdir(path)`, `remove(path)`, all returning promises; failures are surfaced as a generic error that the store wraps.
- `Clock`: `now(): Date`.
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
| `OrderNotFoundError` | `ORDER_NOT_FOUND` | 404 | "The order was not found." (also returned for malformed receipt IDs; see ODP-8) | FR-14, NFR-5 |
| `PayloadTooLargeError` | `PAYLOAD_TOO_LARGE` | 413 | "The request body is larger than 10 KB." | NFR-4, FR-19 |
| `InvalidBodyError` | `INVALID_JSON` | 400 | "The request body must be valid JSON." | NFR-4 |
| `UnsupportedMediaError` | `UNSUPPORTED_MEDIA_TYPE` | pending ODP-6 (400 or 415) | "API writes must use JSON." | NFR-4 |
| `RouteNotFoundError` | `ROUTE_NOT_FOUND` | 404 | "The page was not found." | FR-19 |
| `StorageError` | `STORAGE_FAILURE` | 500 | "The data could not be saved." | FR-19, NFR-6 |
| `CorruptDataError` | internal only (handled at load; never reaches a client) | n/a | n/a | FR-18 |

Rules:
- `field` and `rule` come from closed unions (for example field `price`, rule `must_be_plain_decimal_0_to_1000`), so the body never contains user text. A name of `<script>` that fails validation produces a body containing only field and rule codes and the template (FR-19).
- Unknown or unexpected errors map to `STORAGE_FAILURE`-style 500 with the same fixed body; the original error is dropped, not logged with paths (no `console.log` in `src/`).
- A failed mutation leaves the in-memory snapshot and the data file unchanged (snapshot swap happens only after a successful save).
- `exhaustive switch` with a `never` default is used in `error-mapping.ts` over `ErrorReason`.
- HTML pages that hit an error render the same fixed message inside a minimal HTML error page (escaped, with the same security headers).

## 7. Technology choices and alternatives

| Choice | Alternatives | Why not the alternatives |
|---|---|---|
| Node built-in `http` server | Express, Fastify, Koa | Runtime dependency, forbidden (NFR-7). Needed features (a route table, body cap, headers) are small. |
| Small hand-written router (method + path pattern table) | `URLPattern` global; regex chain inside the server callback | `URLPattern` availability on Node 20 is not guaranteed in CI (Node 20 and 22), so it is a portability risk. A plain table is simplest to test. |
| Server-rendered plain HTML via template functions in `pages.ts` | Client-rendered SPA; a template engine (Handlebars, EJS) | SPA needs a framework or much more client code and weakens escaping control (NFR-14 forbids frameworks). Template engines are runtime dependencies. |
| One small vanilla client script served from `/` (same origin, `script-src 'self'`) to post JSON via `fetch` | Plain `application/x-www-form-urlencoded` form posts with no JavaScript; inline script | Form posts conflict with NFR-4 (API writes must be JSON) and raise OQ-9. Inline script would require `unsafe-inline` in the CSP. The script uses `textContent` only, so it adds no injection path. |
| Single JSON file, whole-file rewrite, atomic temp-and-rename | SQLite (`node:sqlite`); append-only JSON Lines; one file per entity | `node:sqlite` is experimental or absent on Node 20 (NFR-13). JSON Lines complicates the sequence counter, corrupt detection and the "starts empty" rule. One file per entity breaks atomic multi-entity updates (order plus stock). Story constraint is one JSON file (FR-17). Whole-file rewrite is adequate for 1,000 items and 10,000 orders (NFR-9; a few MB). |
| In-memory snapshot plus promise-chain write queue | Per-request read-modify-write with a lock file; OS file locking; worker thread | Single Node process owns the file, so an in-process queue is sufficient and deterministic to test. Lock files add stale-lock failure modes. |
| Integer cents with a string-based price parser | `Number`/`parseFloat` then `Math.round`; `BigInt`; decimal library | Float parse silently rounds and accepts exponents (violates FR-2). `BigInt` is unnecessary since max total is 2,000,000 cents. Libraries are runtime dependencies. |
| Receipts rendered by a pure function and stored as `.md` files under `data/receipts/` | Render on demand from the order record only; store receipts inside the JSON file | Q10 requires files at `data/receipts/<orderId>.md`. Pure rendering keeps the content check testable. |
| Sequential IDs from counters stored in the data file (`ORD-0001`, `ITM-0001`) | `crypto.randomUUID`; derive from array length | Q5 requires sequential never-reused order IDs; array length can reuse IDs if ever pruned. Counters need no injected id generator and keep tests deterministic. |
| Injected `FileSystem` and `Clock` interfaces | Mock `fs` with `vi.mock`; real temp directories in every test | Interface injection satisfies the process-boundary rule and makes unit tests fast and deterministic. Real temp directories are used only in integration tests (`testing.md`). |
| Vitest with v8 coverage (existing toolchain) | Jest, node:test | Already installed and configured; no reason to change. |

## 8. Testing strategy

- Unit (`__tests__/unit`, `npm test`): all Core modules plus `write-queue`, `database-store` and `receipt-store` with an in-memory fake `FileSystem` and a fixed `Clock` from `__tests__/fixtures/`. Boundary tables for FR-2 (80/81, 40/41, 500/501, price and stock edges), FR-9 (1, 20, 21, stock equality), FR-11 (1000.00 x 20 = 2000000 cents), FR-20 (`$0.00`, `$12.50`, `$1000.00` with no thousands separator), FR-16 (average shown with 1 decimal place, rounded half up: 4.5, 4.0), escaping cases (`<img onerror>`, `**x**`), path safety using `path.posix` and `path.win32` explicitly. Race test for FR-10: two `placeOrder` calls started together against stock 1 through the real queue and a fake file system with an artificial delay.
- Integration (`__tests__/integration`, `npm run test:integration`): start the real handlers (and `http.createServer` on port 0, 127.0.0.1) over a `mkdtemp` directory, cleaned in `afterEach`. Cover add, list, search, order, receipt, rating flows; restart persistence (new service over the same directory, FR-1, FR-8, FR-17); missing file and corrupt file with `.corrupt` backup on the next write (FR-18); 413 over 10 KB; response headers on every HTML response (NFR-2); binding address (NFR-3); simultaneous HTTP orders for the last unit (FR-10); atomic save leaves no partial file when a rename fails (fault-injecting `FileSystem`).
- Receipt content check (integration, per `testing.md`): place a real order, read the file, assert all required fields, total equals unit price times quantity, no `undefined`, `NaN`, `null` or `[object Object]`, `Not Found` for missing optional fields, escaped special characters, no paths or secrets.
- Performance (NFR-8, NFR-9): an integration test seeds 1,000 items and 10,000 orders and checks correctness plus a timing assertion with generous margin. The measurement method is open (ODP-2).
- Accessibility (NFR-15): a unit test over `pages.ts` output asserts every `input`, `select` and `textarea` has a matching `label for`.
- Static and process checks (NFR-7, NFR-10 to NFR-13): CI runs lint, prettier check, type check, build, coverage with 90% thresholds, `npm audit --audit-level=high`, and Node 20 and 22 matrix. A unit test reads `package.json` and asserts no `dependencies`; a test script scans `__tests__` for `.only` and `.skip`; the traceability table in `requirements.md` section 7 is filled by `test-cases.md`.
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
  shop.json              data file (name provisional)
  shop.json.corrupt      backup kept on write after a corrupt load (naming: ODP-4)
  receipts/              ORD-0001.md ...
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
| FR-8 | `orders.ts`, `shop-service.ts`, `system-clock.ts`, `handlers.ts` |
| FR-9 | `orders.ts`, `validation.ts`, `errors.ts`, `error-mapping.ts` |
| FR-10 | `write-queue.ts`, `shop-service.ts`, `orders.ts` |
| FR-11 | `orders.ts`, `money.ts` |
| FR-12 | `pages.ts`, `client-script.ts`, `handlers.ts` |
| FR-13 | `receipt.ts`, `receipt-store.ts`, `escape.ts`, `money.ts` |
| FR-14 | `receipt-store.ts`, `handlers.ts`, `headers.ts` (plain text) |
| FR-15 | `ratings.ts`, `validation.ts`, `handlers.ts` |
| FR-16 | `ratings.ts` (`averageRating`), `pages.ts` |
| FR-17 | `database-store.ts`, `node-file-system.ts`, `shop-service.ts` |
| FR-18 | `database-store.ts`, `database-parse.ts` |
| FR-19 | `errors.ts`, `error-mapping.ts`, `handlers.ts`, `http-adapter.ts` (413) |
| FR-20 | `money.ts`, `pages.ts`, `receipt.ts` |
| NFR-1 | `escape.ts`, `pages.ts`, `client-script.ts` (`textContent` only) |
| NFR-2 | `headers.ts`, `handlers.ts` |
| NFR-3 | `server.ts`, `config.ts` |
| NFR-4 | `http-adapter.ts` (size cap), `handlers.ts` (JSON content type, parse), `client-script.ts` |
| NFR-5 | `receipt-store.ts`, `validation.ts` (order ID format), `router.ts` |
| NFR-6 | `errors.ts`, `error-mapping.ts`, `receipt.ts` |
| NFR-7 | `package.json` and CI (toolchain); enforced by a unit test |
| NFR-8 | `items.ts` and `shop-service.ts` (in-memory snapshot, linear scan); verified by the performance test |
| NFR-9 | `database-store.ts`, `shop-service.ts`, `items.ts`; verified by the capacity test |
| NFR-10 | Test suite and Vitest coverage config |
| NFR-11 | Toolchain scripts and CI |
| NFR-12 | Test suite and `test-cases.md` traceability table; `.only`/`.skip` scan |
| NFR-13 | CI matrix; Node-20-safe APIs only (see technology choices) |
| NFR-14 | `pages.ts`, `client-script.ts` (plain HTML and vanilla script, no framework) |
| NFR-15 | `pages.ts` (label for every field), accessibility unit test |

## 11. Risks

| # | Risk | Mitigation in this design |
|---|---|---|
| R-1 | XSS and injection through names, descriptions, receipt text | `escapeHtml` at the single rendering layer (`pages.ts`); client script uses `textContent`; CSP without `unsafe-inline`; `escapeMarkdown` in `receipt.ts`; control characters rejected on input, not stripped. |
| R-2 | Oversell on simultaneous orders | Write queue plus validate-against-latest-snapshot inside the queue; race test. |
| R-3 | Two-file order commit (receipt file and data file) can diverge on a failure | Receipt written first, data saved second, orphan removed best effort. A failure between steps leaves at most an unreferenced receipt file whose ID is not committed. Residual risk covered by ODP-5. |
| R-4 | Non-atomic write corrupts the data file | Temp file then rename, same directory; fault-injection test. |
| R-5 | Corrupt or missing data file | Parse failure yields an empty database and a `corrupt` flag; backup before first overwrite; never crashes. Residual: the next write replaces the data file after backup, so the corrupt content is only preserved in the backup (ODP-4). |
| R-6 | Float error or overflow in money | Price parsed from string to integer cents; caps keep totals at most 2,000,000 cents. |
| R-7 | Receipt path traversal through order ID | Strict ID pattern, join, then containment check; unknown or malformed IDs return 404. |
| R-8 | Large file rewrite cost at 10,000 orders slows writes | Reads served from memory; write cost is a few MB; performance test. If it proves too slow, the store interface allows swapping the persistence strategy without touching Core. |
| R-9 | `fs.rename` over an existing file behaves differently on Windows | Integration tests run on the dev platform and CI; the rename retry or fallback is kept inside `node-file-system.ts` and `database-store.ts` only. |
| R-10 | Data file edited by hand into a valid shape with bad values | `parseDatabase` checks types and ranges; failure is treated as corrupt. |
| R-11 | Client script is browser-side logic outside coverage | Kept to a few lines of submit and display; its text is unit-tested for forbidden constructs (`innerHTML`, `eval`); server-side validation is authoritative. |
| R-12 | The new `.corrupt` file or receipts hold user text; leaks through error output | Errors never serialise causes; no logging in `src/`. |

## 12. Open design points for the human

Decided by the human:
- ODP-1 (OQ-1): the average rating is displayed with 1 decimal place, rounded half up (4.5, 4.0).
- ODP-3 (OQ-3): amounts are shown with no thousands separator (`$1000.00`).

These requirement questions are not decided. The design is built so each can be settled later with a change confined to the named module. Each lists options and a recommendation only.

| ID | Source | Affects | Options | Recommendation |
|---|---|---|---|---|
| ODP-2 | OQ-2 how NFR-8 is measured | performance test in `__tests__/integration` | (a) p95 over 100 requests on the seeded dataset; (b) single-request maximum; (c) median | (a). Stable and ignores warm-up outliers. The test keeps generous margins so CI is not flaky. |
| ODP-4 | OQ-5 and OQ-6 missing file and `.corrupt` backup policy | `database-store.ts` | Missing file: (a) start empty, no backup; (b) start empty and create the file immediately. Backup on a later corrupt start: (c) overwrite a single `.corrupt` file; (d) keep every earlier backup using a timestamped name; (e) keep the first one, skip new backups | Missing: (a), the file is created on the first write. Backup: (d), because overwriting can destroy the only copy of earlier data. Timestamp comes from the injected `Clock`. |
| ODP-5 | OQ-10 storage failure mid-order, atomic writes, integrity under many requests | `shop-service.ts`, `database-store.ts`, `receipt-store.ts` | (a) receipt first, then data file, orphan removed on failure (current design); (b) data file first, then receipt; on receipt failure return 500 although the order is committed; (c) data file first, and regenerate a missing receipt on view from the order record | The design already uses atomic temp-and-rename and a write queue because `architecture-principles.md` requires it; that file is not a requirements source, so please confirm. For ordering, (a) is the current design. Option (c) is the most robust but changes FR-14 behaviour ("stored at the path") and needs a decision. Whichever is chosen, add requirements for it. |
| ODP-6 | OQ-9 non-JSON API write | `handlers.ts`, `errors.ts`, `error-mapping.ts` | (a) 415 `UNSUPPORTED_MEDIA_TYPE`; (b) 400 `VALIDATION_FAILED`-style; (c) accept form encoding as well | (a), the standard status and a distinct reason code. Not (c), which weakens NFR-4. |
| ODP-7 | OQ-8 where rating is submitted | `pages.ts`, `client-script.ts`, `handlers.ts` (rating route) | (a) a rating control on each search result row; (b) on the Add Item list rows; (c) a separate rating page | (a). Ratings are shown on search results (FR-16) so rating there is the shortest path, and it reuses the per-row form pattern from ordering. Stock-0 items are hidden from search (OQ-7), so they could not be rated under (a); the owner may accept this or choose (b). |
| ODP-8 | OQ-11 malformed or unknown receipt IDs | `validation.ts`, `receipt-store.ts`, `router.ts` | (a) malformed and unknown IDs both return 404 with the same body; (b) malformed returns 400, unknown 404 | (a). Same body avoids revealing the ID format check, and NFR-5 is met by rejecting before any path is built. |

Not affecting the design and left alone: none of OQ-1 to OQ-11 other than those above exist; OQ-4 and OQ-7 are decided and applied (`orders.ts` returns 409 for quantity above stock including stock 0 via the API; `items.search` filters stock above 0 while `listNewestFirst` does not).

## 13. Assumptions made by this design (not requirements)
- The client script (`client-script.ts`) is part of the plain-HTML approach and is allowed by NFR-14 ("no JavaScript framework").
- Item IDs (`ITM-nnnn`) are internal; the UI order form posts the item ID.
- Order records store a snapshot of the item name so receipts remain correct whatever happens to the item later.
- Route paths are provisional until `api-design.md`.
