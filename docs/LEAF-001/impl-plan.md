# LEAF-001 Implementation Plan

Inputs: `requirements.md`, `architecture.md`, `api-design.md`, `design-review.md` (all approved), `AGENTS.md`, `.claude/rules/*.md`, `.claude/skills/implementation-planning/SKILL.md`, plus `package.json`, `tsconfig.json`, `__tests__/vitest.config.ts` and `.github/workflows/nodejs.yml` (read only, for DR-23). No code in this document. No scope is added beyond the approved documents; every point that needs a human choice is in section 9 with a recommended default.

Stage rule: no `src/**` or `__tests__/**` is written before `testing-design` is approved. Test files named below are written in the `development` stage from `test-cases.md`. A wave is delivered and approved together.

## 1. Definition of Done

Per task: code matches the cited design sections; unit tests for its module pass; lint, prettier, type check clean; no `any`, no `console.log` in `src/`, no dead or commented-out code; only `server.ts` touches `process`.

Per wave: all tasks done; `npm run lint`, `npm run prettier:check`, `npm run check-types` exit 0; `npm test` passes; `npm run test:integration` passes where the wave adds integration tests; `npm run build` exits 0 once `src/` exists.

Project (AGENTS.md):
- All commands in AGENTS.md exit 0, including `npm run build` and `npm run test:coverage:all`.
- Coverage on `src/**` at least 90% lines and 90% branches (NFR-10); `server.ts` is the only excluded file (`__tests__/vitest.config.ts`).
- `npm audit --audit-level=high` clean, or each finding documented (NFR-7).
- Every FR and NFR traced to at least one test (NFR-12), except NFR-14, which is traced to the manual browser checklist plus automated structural HTML checks (DR-35).
- No `.only` or `.skip`; no secrets; no `dependencies` in `package.json`.
- Tests pass on Node 20 and 22 (CI matrix, NFR-13).

## 2. Dependency graph

```mermaid
flowchart TD
  subgraph W1[Wave 1 foundation]
    T11[T1.1 types]
    T12[T1.2 errors + mapping]
    T13[T1.3 escape + money]
    T14[T1.4 validation]
    T15[T1.5 headers + config]
    T16[T1.6 test fixtures]
  end
  subgraph W2[Wave 2 storage]
    T21[T2.1 write-queue]
    T22[T2.2 node-fs + clock]
    T23[T2.3 database-parse]
    T24[T2.4 receipt-store]
    T25[T2.5 database-store]
  end
  subgraph W3[Wave 3 core domain]
    T31[T3.1 ratings]
    T32[T3.2 items + search]
    T33[T3.3 orders]
  end
  subgraph W4[Wave 4 receipt + service]
    T41[T4.1 receipt renderer]
    T42[T4.2 shop-service]
    T43[T4.3 service integration]
  end
  subgraph W5[Wave 5 HTTP edge]
    T51[T5.1 pages]
    T52[T5.2 client-script]
    T53[T5.3 router]
    T54[T5.4 http-adapter]
    T55[T5.5 handlers]
    T56[T5.6 HTTP integration]
  end
  subgraph W6[Wave 6 entry point + build wiring]
    T61[T6.1 server.ts]
    T62[T6.2 build + start smoke]
    T63[T6.3 CI coverage step]
    T64[T6.4 CI Windows job]
    T65[T6.5 Node 20/22 + types check]
    T66[T6.6 static guards]
    T67[T6.7 README]
  end
  subgraph W7[Wave 7 final integration + handoff]
    T71[T7.1 receipt content quality]
    T72[T7.2 capacity + performance]
    T73[T7.3 full gate run]
    T74[T7.4 manual browser checklist handoff]
  end
  T11 --> T12 & T13 & T14 & T15 & T16
  T12 --> T14
  T11 --> T21 & T22
  T12 --> T22
  T14 --> T23
  T11 --> T24
  T12 --> T24
  T14 --> T24
  T16 --> T24 & T25
  T23 --> T25
  T24 --> T25
  T14 --> T31
  T13 --> T32
  T31 --> T32
  T13 --> T33
  T14 --> T33
  T13 --> T41
  T21 --> T42
  T25 --> T42
  T24 --> T42
  T32 --> T42
  T33 --> T42
  T31 --> T42
  T41 --> T42
  T42 --> T43
  T13 --> T51
  T32 --> T51
  T11 --> T52
  T14 --> T53
  T12 --> T53
  T12 --> T54
  T15 --> T54
  T42 --> T55
  T51 --> T55
  T52 --> T55
  T53 --> T55
  T54 --> T55
  T15 --> T55
  T55 --> T56
  T55 --> T61
  T15 --> T61
  T22 --> T61
  T61 --> T62
  T56 --> T62
  T63 --> T73
  T64 --> T73
  T65 --> T73
  T66 --> T73
  T62 --> T73
  T56 --> T71
  T56 --> T72
  T71 --> T73
  T72 --> T73
  T51 --> T74
  T73 --> T74
  T67 --> T73
```

## 3. Waves

| Wave | Theme | Tasks | Exit check |
|---|---|---|---|
| W1 | Types, errors, validation, pure helpers, fixtures | T1.1 to T1.6 | unit tests green; lint, prettier, types clean |
| W2 | Storage with injected file system | T2.1 to T2.5 | atomic save, corrupt and missing file, receipt files proven against the fake file system and a temp directory |
| W3 | Core domain: ratings, items and search, orders and stock rules | T3.1 to T3.3 | pure logic unit tests green |
| W4 | Receipt renderer and the application service | T4.1 to T4.3 | oversell race, failed-order and restart integration tests green |
| W5 | HTTP edge: pages, client script, router, adapter, handlers | T5.1 to T5.6 | full request flows over `http.createServer` on port 0 |
| W6 | Entry point and build or CI wiring (incl. DR-23) | T6.1 to T6.7 | `npm run build`, `npm start` smoke, CI file updated |
| W7 | Final integration and handoff | T7.1 to T7.4 | all commands exit 0, coverage at least 90%, checklist handed off |

## 4. Task table

Size: S under half a day, M about a day, L up to two days. "Tests" are written in the development stage from `test-cases.md`.

### Wave 1 foundation

| ID | Title | Files | FR / NFR / DR | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| T1.1 | Shared types | `src/types.ts` | all (types); DR-1, DR-2 (`FileSystem` with distinct not-found, `list`, `copyFile`, `mkdir`); DR-20 (`Item.seq`, no stored id); DR-33 (`Logger` closed union); DR-34 (`Order.description`) | none | M | Types only, no runtime code; contains `Item`, `Order`, `Rating`, `Database`, `LoadResult`, `FileSystem`, `Clock`, `Logger`, `Config`, `HttpRequest`, `HttpResponse`, `ErrorReason`, `ErrorBody`; type check clean under strict and `noUncheckedIndexedAccess` |
| T1.2 | Typed errors and error mapping | `src/errors.ts`, `src/error-mapping.ts`, `__tests__/unit/errors.test.ts`, `__tests__/unit/error-mapping.test.ts` | FR-19, NFR-6, NFR-4 (413, INVALID_JSON); DR-29 (400 `UNSUPPORTED_MEDIA_TYPE`), DR-31 and DR-5 (`ORDER_NOT_FOUND`), DR-9 (`ROUTE_NOT_FOUND`), DR-1 (`StorageError`) | T1.1 | M | Every class in architecture section 6 with fixed message; `{ cause }` kept and never serialised; mapping exhaustive with `never` default; unknown error gives 500 `STORAGE_FAILURE`; body for a `<script>` validation failure contains only field, rule and template |
| T1.3 | Escape and money | `src/escape.ts`, `src/money.ts`, tests | FR-20, FR-11, FR-2 (price), NFR-1, FR-13 (Markdown escape); DR-8 (price pattern) | T1.1 | M | `escapeHtml` maps all five characters; `escapeMarkdown` escapes the api-design 9 set; `parsePriceToCents` accepts `0`, `5.10`, `1000`, rejects `1000.01`, `1e2`, `1,000`, `$5`, `5.123`, `5.`, `.5`, 5 integer digits, padded values; `formatCents` gives `$0.00`, `$12.50`, `$1000.00`, `$20000.00` |
| T1.4 | Validation and constants | `src/validation.ts`, `__tests__/unit/validation.test.ts` | FR-2, FR-9, FR-15, NFR-5, NFR-6; DR-4 (control characters on raw string first), DR-8 (`[0-9]{1,9}`, ID patterns), DR-17 (fold: trim, NFC, lower case), DR-19 (lone surrogates via regex, no `isWellFormed`), DR-20 (`NAME_MAX`, `CATEGORY_MAX`, `DESCRIPTION_MAX`) | T1.1, T1.2, T1.3 | L | Boundary tables 80/81, 40/41, 500/501; `"Monstera\n"`, `"\tMonstera"`, `"Monstera\u0000"` rejected with `no_control_characters`; stock 0 and 10000 accepted, 10001 and `2.5` rejected; quantity 1 and 20 accepted, 0 and 21 rejected; rating 1 to 5; price only as a JSON string; first failing field only; `<`, `>`, `*`, `\|`, backtick accepted unchanged |
| T1.5 | Headers and config | `src/headers.ts`, `src/config.ts`, tests | NFR-2, NFR-3, NFR-4; DR-3 (exact CSP with `connect-src 'self'`, `frame-ancestors 'none'`), DR-16 (port 1 to 65535) | T1.1 | S | HTML header set has the exact CSP string and `nosniff`; JSON and plain-text sets; `parseConfig` rejects port 0, 65536, `abc`, `1.5`; absolute `dataDir` default handled by caller input |
| T1.6 | Test fixtures | `__tests__/fixtures/fake-file-system.ts`, `__tests__/fixtures/fixed-clock.ts`, `__tests__/fixtures/builders.ts` | NFR-10, NFR-12 (enablers); DR-1, DR-10, DR-12 (fault and delay injection) | T1.1 | M | In-memory `FileSystem` with not-found distinct from other failures, per-call fault injection (read, write, rename, copy), artificial delay; fixed `Clock`; item, order and database builders avoiding the tokens `null`, `undefined`, `NaN`; no `.only` or `.skip` |

### Wave 2 storage

| ID | Title | Files | FR / NFR / DR | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| T2.1 | Write queue | `src/write-queue.ts`, test | FR-10, NFR-18 | T1.1 | S | Tasks run strictly in order; a rejected task does not block the next; result and error propagate to the caller |
| T2.2 | Node file system and system clock adapters | `src/node-file-system.ts`, `src/system-clock.ts`, tests (unit for retry, integration over `mkdtemp`) | FR-17, FR-18, NFR-16; DR-1 (not-found distinct), DR-2 (`list`), DR-10 (bounded rename retry on `EPERM`, `EBUSY`, `EACCES`; never deletes the target) | T1.1, T1.2 | M | Real read, write, rename, copy, mkdir recursive, list, remove over a temp directory; missing file returns the distinct not-found outcome; other failures wrapped in `StorageError` with `{ cause }`; retry count bounded and final failure is `StorageError`; target never deleted or truncated on failure |
| T2.3 | Database parser | `src/database-parse.ts`, test | FR-18; DR-7 (reuses validators, ID patterns, no duplicate folded names, counters above used IDs), DR-8, DR-17 | T1.4 | M | Valid file parses; bad JSON shape, unknown `version`, bad ID, control character in a name, duplicate folded name, counter not above used IDs: each throws `CorruptDataError` |
| T2.4 | Receipt store | `src/receipt-store.ts`, test | FR-13, FR-14, NFR-5; DR-2 (highest receipt number), DR-5 (no order record is the service's check, store only reads files), DR-12 (creates directory, overwrites) | T1.1, T1.2, T1.4, T1.6 | M | ID checked with `^ORD-[0-9]{4,12}$` before any path is built; containment check using `path.posix` and `path.win32` cases (`..`, absolute, encoded forms) rejected; write overwrites; `remove` is best effort; highest number computed from `ORD-nnnn.md` names only |
| T2.5 | Database store | `src/database-store.ts`, test (fake file system), integration over `mkdtemp` | FR-17, FR-18, NFR-9, NFR-16; DR-1, DR-2, DR-11, DR-12, DR-27, DR-33 | T2.3, T2.4, T1.6 | L | Missing file: empty database, no backup, file created on first write; corrupt file: empty, a new `shop.json.corrupt-<UTC timestamp>` with no colon before the first write, each corrupt start gets its own backup, earlier backups untouched; failed backup copy aborts the save and the flag stays set; read failure other than not-found gives `StorageError` and no write; a corrupt file plus `ORD-0003.md` gives `nextOrderSeq` 4; save writes a fixed-name temp file then renames, failed rename leaves the data file byte-identical; directory created if absent; `Logger` receives only `SAVE_FAILED`, `LOAD_UNREADABLE`, `BACKUP_FAILED` |

### Wave 3 core domain

| ID | Title | Files | FR / NFR / DR | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| T3.1 | Ratings | `src/ratings.ts`, test | FR-15, FR-16; DR-24 (single-pass `Map<itemId, {sum, count}>`) | T1.4 | S | `addRating` appends and never mutates the input database; repeat ratings stored; `formatAverage` integer math: 5,4 gives `4.5`; 4,4 gives `4.0`; 5,5,4 gives `4.7`; 4,4,4,5 gives `4.3`; single 3 gives `3.0`; no ratings gives `No ratings yet` at the display layer |
| T3.2 | Items, list and search | `src/items.ts`, test | FR-1, FR-2, FR-3, FR-4, FR-5, FR-6, FR-7, FR-16, NFR-8, NFR-9; DR-14 (empty query lists stock above 0, errata already applied in `requirements.md`), DR-17, DR-18, DR-20, DR-24 | T1.3, T1.4, T3.1 | L | Duplicate by folded name rejected (`" monstera "`; `Café` composed vs decomposed); `__proto__`, `constructor`, `toString` are ordinary names; list newest first by `seq`; search matches name or category, partial, case-insensitive, stock above 0 only, sorted by folded name in code-unit order with ties by item ID, empty query lists all in stock; no `localeCompare`; item ID formatted from `seq` |
| T3.3 | Orders and stock rules | `src/orders.ts`, test | FR-8, FR-9, FR-11, NFR-18; DR-20, DR-34 | T1.3, T1.4 | M | Stock 5, qty 2 gives stock 3, total 2500; price 1000.00 x 20 gives 2000000; qty above stock or stock 0 gives `InsufficientStockError`; exactly stock accepted and stock becomes 0; unknown item `ItemNotFoundError`; `ORD-nnnn` from persisted counter, counter advances; order stores name and description snapshots; input database unchanged on failure |

### Wave 4 receipt and application service

| ID | Title | Files | FR / NFR / DR | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| T4.1 | Receipt renderer | `src/receipt.ts`, test | FR-13, FR-20, NFR-1 (Markdown escape), NFR-6; DR-22, DR-34 | T1.3 | S | Output matches api-design section 9 template exactly (LF, one trailing newline); name `**x** \| <b>Fern</b>` rendered as in the api-design example; description row escaped or `Not Found`; money via `formatCents`; no paths or secrets |
| T4.2 | Shop service | `src/shop-service.ts`, test | FR-1, FR-8, FR-10, FR-14, FR-17, FR-18, NFR-9, NFR-16, NFR-17, NFR-18; DR-5, DR-12, DR-21, DR-28, DR-33 | T2.1, T2.4, T2.5, T3.1, T3.2, T3.3, T4.1 | L | Shape validation before the queue, state checks inside it on the latest snapshot; order commit: receipt first, data file second, orphan removed best effort, snapshot swapped only after save; failed save leaves stock, orders and receipts unchanged and logs `SAVE_FAILED`; `getReceipt` returns 404 without an order record even when a file exists, regenerates a missing file for an existing order; two simultaneous orders for stock 1 give one success and one `InsufficientStockError` |
| T4.3 | Service integration tests | `__tests__/integration/shop-service.test.ts` | FR-1, FR-8, FR-10, FR-17, FR-18, NFR-16, NFR-17, NFR-18; DR-1, DR-2, DR-11, DR-12, DR-27, DR-28 | T4.2 | M | Over `mkdtemp`, cleaned in `afterEach`: restart persistence; first write with no `data/`; missing file no backup; two corrupt starts give two distinct backups; failed rename leaves old file; receipt-then-save failure leaves nothing and the next order reuses and overwrites the orphan; 50 simultaneous orders against stock S give at most S successes, rest 409, stock never below 0 |

### Wave 5 HTTP edge

| ID | Title | Files | FR / NFR / DR | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| T5.1 | Pages | `src/pages.ts`, test | FR-4, FR-6, FR-7, FR-12 (confirmation markup), FR-16, FR-20, NFR-1, NFR-14 (structural checks), NFR-15; DR-7 (system IDs escaped), DR-20 (`maxlength` from constants), DR-30 (order and rating form per row), DR-32 (`<noscript>`), DR-35 | T1.3, T3.2 | L | Add Item page and search page match api-design sections 3 R1 and R2; `<img src=x onerror=alert(1)>` appears escaped, no executable element; `Not Found`, `No ratings yet`, `No plants found`, `No plants yet`; every `input`, `select`, `textarea` has a matching `label for` (100%); no inline script or style; error page shows only the fixed message |
| T5.2 | Client script | `src/client-script.ts`, test via `node:vm` with fake `document` and `fetch` | FR-12, FR-15, NFR-1, NFR-4, NFR-14; DR-13, DR-25, DR-30, DR-32 | T1.1 | M | Add, order and rating submit JSON with `Content-Type: application/json`; confirmation text plus link only when `receiptUrl` matches `^/receipts/ORD-[0-9]{4,12}$`, otherwise fixed text; error messages via `textContent`; script text contains no `innerHTML` or `eval`; verified by behaviour, not only a text scan |
| T5.3 | Router | `src/router.ts`, test | FR-19, NFR-5; DR-8, DR-9, DR-31 | T1.2, T1.4 | S | Route table R1 to R7; unknown method or path gives `ROUTE_NOT_FOUND`; `/receipts/%E0%A4%A` is an unknown route, no throw; malformed receipt ID gives the same `ORDER_NOT_FOUND` as an unknown one; queries parsed with `URLSearchParams`; first `q` value used |
| T5.4 | HTTP adapter | `src/http-adapter.ts`, test | NFR-3 (Host allow-list), NFR-4 (10,240 byte cap while streaming), FR-19 (413); DR-6 (Host and Origin checks, no CORS), DR-9 (catch-all) | T1.2, T1.5 | M | Body over 10,240 bytes gives 413 without reading all of it; foreign `Host` and foreign `Origin` (R4, R5, R7) give uniform 404; no CORS headers; any throw becomes a fixed uniform response and the server stays up |
| T5.5 | Handlers | `src/handlers.ts`, test | FR-1, FR-4, FR-5, FR-8, FR-12, FR-14, FR-15, FR-19, NFR-1, NFR-2, NFR-4; DR-6, DR-9, DR-17 (fields built one by one, no spread), DR-29, DR-31 | T1.5, T4.2, T5.1, T5.2, T5.3, T5.4 | L | One function per route R1 to R7; content type checked before any mutation (`text/plain` and form types give 400 `UNSUPPORTED_MEDIA_TYPE`); not-JSON-object gives `INVALID_JSON`; success statuses per api-design; receipt returned as `text/plain` with `nosniff`; every HTML response (including error pages) has the exact CSP |
| T5.6 | HTTP integration tests | `__tests__/integration/api-flows.test.ts`, `__tests__/integration/http-security.test.ts` | FR-1 to FR-16, FR-19, FR-20, NFR-1 to NFR-6; DR-3, DR-6, DR-9, DR-29, DR-31 | T5.5 | L | `http.createServer` on port 0, `127.0.0.1`, temp data directory; add, list, search, order, receipt, rating flows; 413; exact CSP on every HTML response; foreign Host or Origin rejected before mutation; non-JSON POST rejected; `<script>` name never echoed in an error body; unknown and malformed receipt IDs give an identical 404 body; simultaneous HTTP orders for the last unit give 201 and 409 |

### Wave 6 entry point and build wiring

| ID | Title | Files | FR / NFR / DR | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| T6.1 | Entry point | `src/server.ts` | NFR-3, FR-17 (wiring); DR-9 (`unhandledRejection`, `uncaughtException`), DR-12 (create `data/` and `data/receipts/` at startup), DR-16 (absolute `dataDir`, bind failure message and non-zero exit, graceful SIGINT and SIGTERM after queue drain), DR-33 (Logger to stderr) | T1.5, T2.2, T5.5 | M | Only file that touches `process`; listens on `127.0.0.1` only; thin wiring, excluded from coverage; no `console.log` (stderr via `process.stderr.write` for fixed event codes) |
| T6.2 | Build and start smoke | `tsconfig.build.json` (check only), `__tests__/integration/startup.test.ts` | NFR-3, NFR-11, FR-17 | T6.1, T5.6 | S | `npm run build` produces `build/server.js`; test starts the wired handlers on port 0 bound to `127.0.0.1` and checks the address; restart over the same directory keeps items; `data/` is git-ignored (verify `.gitignore`, no change if already present) |
| T6.3 | CI coverage step (DR-23 c) | `.github/workflows/nodejs.yml` | NFR-10, NFR-13; DR-23 | none (can be done early in W6) | S | Workflow runs `npm run test:coverage:all` on the Node 20.x and 22.x matrix in addition to existing steps; 90% thresholds enforced by `vitest.config.ts` |
| T6.4 | CI Windows job (DR-23 d) | `.github/workflows/nodejs.yml`, README risk note (T6.7) | NFR-13, NFR-16; DR-10, DR-23, risk R-9 | decision P-1 | S | Per P-1: either a `windows-latest` job running install, lint, type check, tests, integration tests and build, or R-9 documented in the README as an untested platform risk |
| T6.5 | Node 20/22 safety and `@types/node` 26 (DR-23 a, b) | this plan section 7 (list), `development-report.md` note; `package.json` only if P-2 says so | NFR-13; DR-23 | decision P-2 (only for any pin change) | S | Node-20-safe API list (section 7) followed in all code; no ES2023+ methods (`lib` stays ES2022); integration suite runs on both Node versions in CI (matrix); the `@types/node` 26 versus Node 20 gap is recorded as a known risk; default is no `package.json` change |
| T6.6 | Static and process guards | `__tests__/unit/package-guard.test.ts`, `__tests__/unit/no-only-skip.test.ts` | NFR-7, NFR-11, NFR-12 | T1.1 | S | Test asserts `package.json` has no `dependencies`; test scans `__tests__` for `.only` and `.skip`; `npm audit --audit-level=high` step stays in CI |
| T6.7 | README (single process, no restock) | `README.md` | DR-36, D-2 (design review), NFR-3 | decision P-4 | S | States: one process per data directory, no restock path (sold-out plant stays on the Add Item list, name reserved), run commands, port and data directory settings (names per P-3), receipts shown with backslashes before punctuation (A-3), and the R-9 note if P-1 chose documentation |

### Wave 7 final integration and handoff

| ID | Title | Files | FR / NFR / DR | Depends on | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| T7.1 | Receipt content-quality integration test | `__tests__/integration/receipt-content.test.ts` | FR-11, FR-13, FR-14, FR-20, NFR-1, NFR-5, NFR-6; DR-22, DR-34 | T5.6 | M | Places a real order over HTTP, reads `data/receipts/ORD-0001.md`; asserts order ID, item name, description, quantity, unit price, total and ISO 8601 UTC timestamp; total equals unit price times quantity; fixed template parts scanned for `undefined`, `NaN`, `[object Object]` and `null` using fixtures that avoid those tokens; separate test for an item named `null`; no description reads `Not Found`; item named `**x**` and `\|` escaped and name cell equals the expected escaped value; no file-system paths or secrets; receipt served by `GET /receipts/ORD-0001` equals the file |
| T7.2 | Capacity and performance | `__tests__/integration/capacity.test.ts` | NFR-8, NFR-9; DR-26 | T5.6 | M | Seeds 1,000 items and 10,000 orders; correctness at capacity (search, order, restart load); p95 over 100 search requests and 100 page loads asserted against a loose bound (4 times the targets: 800 ms search, 2,000 ms page); measured p95 printed for `verification.md` |
| T7.3 | Full gate run | `docs/LEAF-001/development-report.md` (report only) | NFR-7, NFR-10, NFR-11, NFR-12, NFR-13; DR-23 | T6.2, T6.3, T6.4, T6.5, T6.6, T6.7, T7.1, T7.2 | S | `lint`, `prettier:check`, `check-types`, `build`, `test`, `test:integration`, `test:coverage:all` (at least 90% lines and branches), `npm audit --audit-level=high` all recorded as exit 0; FR/NFR-to-test table complete; Node 20 and 22 results recorded; no `.only`, `.skip` or secrets |
| T7.4 | Manual browser checklist handoff | `docs/LEAF-001/development-report.md` (checklist section) | NFR-14, NFR-15; DR-35 | T5.1, T7.3 | S | Checklist for Chrome, Edge and Firefox: add an item, search by name and category, order one item and see the confirmation and receipt link, open the receipt as plain text, no-match message, `<noscript>` notice; pass or fail table left blank for `verification.md`; handed to the orchestrator for the human to run in the testing stage |

## 5. Blocked tasks and blockers

| Task | Blocked by | Notes |
|---|---|---|
| All tasks that write `src/**` or `__tests__/**` (T1.1 to T7.2) | `testing-design` stage approval, then `development` stage start | Rule in `sdlc-workflow.md`. Planning does not unblock them. |
| T1.2 to T1.6 | T1.1 | Dependency |
| T2.x | Wave 1 (T1.1, T1.2, T1.4, T1.6 as listed) | Dependency |
| T3.x | T1.3, T1.4 | Dependency |
| T4.2 | T2.1, T2.4, T2.5, T3.1 to T3.3, T4.1 | Largest fan-in; critical path |
| T5.5 | T4.2, T5.1 to T5.4 | Fan-in |
| T6.1 | T5.5 | Only file that wires everything |
| T6.4 (Windows job) | P-1 human decision | Also needs CI access to run once |
| T6.5 (any `package.json` pin change) | P-2 human decision | Default needs no change, so only the pin variant is blocked |
| T6.7 (README) | P-4 human decision on scope; P-3 for names | |
| T7.4 (running the checklist) | Testing stage and the human with three browsers | This plan delivers only the checklist; results go to `verification.md` |

## 6. Deviations from the default order and from the design documents

| # | Deviation | Reason |
|---|---|---|
| X-1 | `receipt.ts` is built in Wave 4, not before storage. The architecture diagram draws `receipt-store` to `receipt`, but the component table gives `receipt-store` no rendering; it stores and reads text. Only `shop-service` calls `renderReceipt`. | Keeps the default order (receipt renderer after order service rules) with no dependency lost. |
| X-2 | The write queue (T2.1) and the file system adapter (T2.2) sit in the storage wave although the queue belongs to the application layer. | Both are needed by T4.2 and have no later dependency. |
| X-3 | `node-file-system.ts` may take an optional low-level operations parameter that defaults to `fs/promises`, so the DR-10 retry branches are testable. | The file is inside the 90% coverage scope; only `server.ts` is excluded. This is an implementation detail, not new scope. |
| X-4 | DR-14 and DR-15 (requirements errata) need no task: `requirements.md` section 8 shows both applied. They are covered by tests in T1.3, T3.1 and T3.2. | Already done by the orchestrator. |
| X-5 | A README task (T6.7) is included. | Design review D-2 and DR-36 say the README documents the single-process limit and the missing restock path. Root `README.md` is an allowed location. Confirm in P-4. |
| X-6 | Integration tests are delivered inside the wave that makes them possible (T4.3, T5.6) rather than only at the end; Wave 7 holds the cross-cutting ones. | Faster feedback; `testing.md` allows it. |
| X-7 | The `development-report.md` carries the full gate run and the checklist because artifact routing has no separate home for them. | `verification.md` is written in the testing stage, not here. |

## 7. Node-20-safe API list (DR-23)

Applied in every task:
- `lib` stays `ES2022`; do not use `isWellFormed`, `toSorted`, `toReversed`, `findLast`, `Array.prototype.with`, `Object.groupBy` or `Promise.withResolvers`.
- Use only `node:http`, `node:fs/promises`, `node:path`, `node:url`, `node:vm` and global `URL` / `URLSearchParams`; no `node:sqlite`, no `URLPattern`, no `fs.glob`, no `import.meta.dirname`, no `process.loadEnvFile`.
- Use `structuredClone` only if needed (available on Node 17+); avoid it where a plain copy suffices.
- Vitest 5 runs on Node 20 and 22 in CI; any test that behaves differently on a version is a defect.
- `@types/node` 26 type-checks APIs that Node 20 lacks, so the type check cannot catch Node-20 misuse. The CI matrix (T6.3) running unit, integration and coverage on 20.x and 22.x is the safeguard.

## 8. Coverage of requirements and design decisions

### 8.1 FR and NFR

| ID | Task(s) |
|---|---|
| FR-1 | T3.2, T4.2, T5.5, T5.6 |
| FR-2 | T1.3, T1.4, T3.2 |
| FR-3 | T3.2, T5.6 |
| FR-4 | T3.2, T5.1, T5.5 |
| FR-5 | T3.2, T5.5 |
| FR-6 | T3.2, T5.1 |
| FR-7 | T5.1 |
| FR-8 | T3.3, T4.2, T4.3, T2.4, T2.5 |
| FR-9 | T1.4, T3.3, T5.6 |
| FR-10 | T2.1, T4.2, T4.3, T5.6 |
| FR-11 | T1.3, T3.3, T7.1 |
| FR-12 | T5.1, T5.2, T5.5 |
| FR-13 | T4.1, T2.4, T7.1 |
| FR-14 | T2.4, T4.2, T5.5, T7.1 |
| FR-15 | T1.4, T3.1, T5.2, T5.5 |
| FR-16 | T3.1, T3.2, T5.1 |
| FR-17 | T2.2, T2.5, T4.3, T6.2 |
| FR-18 | T2.3, T2.5, T4.3 |
| FR-19 | T1.2, T5.3, T5.4, T5.5, T5.6 |
| FR-20 | T1.3, T4.1, T5.1 |
| NFR-1 | T1.3, T5.1, T5.2, T7.1 |
| NFR-2 | T1.5, T5.5, T5.6 |
| NFR-3 | T1.5, T5.4, T6.1, T6.2 |
| NFR-4 | T5.2, T5.4, T5.5, T5.6 |
| NFR-5 | T1.4, T2.4, T5.3, T7.1 |
| NFR-6 | T1.2, T4.1, T5.6, T7.1 |
| NFR-7 | T6.6, T7.3 |
| NFR-8 | T3.2, T7.2 |
| NFR-9 | T2.5, T7.2 |
| NFR-10 | T6.3, T7.3 |
| NFR-11 | T6.2, T7.3 |
| NFR-12 | T6.6, T7.3 |
| NFR-13 | T6.3, T6.4, T6.5 |
| NFR-14 | T5.1, T5.2, T7.4 |
| NFR-15 | T5.1, T7.4 |
| NFR-16 | T2.2, T2.5, T4.3 |
| NFR-17 | T4.2, T4.3 |
| NFR-18 | T2.1, T3.3, T4.3 |

### 8.2 Design review decisions

| DR | Task(s) | DR | Task(s) |
|---|---|---|---|
| DR-1 | T1.1, T2.2, T2.5 | DR-19 | T1.4 |
| DR-2 | T2.4, T2.5, T4.3 | DR-20 | T1.1, T1.4, T3.2, T5.1 |
| DR-3 | T1.5, T5.6 | DR-21 | T4.2 |
| DR-4 | T1.4 | DR-22 | T7.1 |
| DR-5 | T4.2 | DR-23 | T6.3, T6.4, T6.5 |
| DR-6 | T5.4, T5.5, T5.6 | DR-24 | T3.1, T3.2 |
| DR-7 | T2.3, T5.1 | DR-25 | T5.2 |
| DR-8 | T1.3, T1.4, T5.3 | DR-26 | T7.2 |
| DR-9 | T5.3, T5.4, T6.1 | DR-27 | T2.5, T4.3 |
| DR-10 | T2.2 | DR-28 | T4.2, T4.3 |
| DR-11 | T2.5 | DR-29 | T1.2, T5.5 |
| DR-12 | T2.4, T2.5, T6.1 | DR-30 | T5.1, T5.2 |
| DR-13 | T5.2 | DR-31 | T1.2, T5.3, T5.5 |
| DR-14 | T3.2 (already applied in requirements, X-4) | DR-32 | T5.1, T5.2 |
| DR-15 | T1.3, T3.1 (already applied, X-4) | DR-33 | T1.1, T2.5, T6.1 |
| DR-16 | T1.5, T6.1 | DR-34 | T1.1, T3.3, T4.1 |
| DR-17 | T1.4, T3.2, T5.5 | DR-35 | T5.1, T7.4 |
| DR-18 | T3.2 | DR-36 | T6.7 |

## 9. Open questions for the human (recommended defaults, not decided)

| # | Question | Recommended default | Affects |
|---|---|---|---|
| P-1 | DR-23 d: add a Windows CI job, or document the Windows rename risk (R-9) only? | Add a `windows-latest` job on Node 22 (install, lint, type check, tests, integration, build). The owner's platform is Windows and R-9 is a Windows behaviour; the cost is one extra CI job. Also note R-9 in the README. | T6.4, T6.7 |
| P-2 | DR-23 a: `@types/node` is 26 while CI targets Node 20 and 22. Keep the pin, or pin `@types/node` to 20 as a dev dependency? | Keep `package.json` unchanged (the design review kept the pins), follow the Node-20-safe API list in section 7 and rely on the 20.x and 22.x CI matrix. Pinning to 20 would change `package.json` and the lockfile and may conflict with the local Node 26 toolchain. | T6.5 |
| P-3 | Names and defaults for the port and data directory settings (the design says only "configurable" and "overridable by environment"). | Environment variables `PORT` (default 3000) and `LEAF_DATA_DIR` (default `<cwd>/data`, resolved to an absolute path). | T1.5, T6.1, T6.7 |
| P-4 | Is a minimal root `README.md` in scope? It carries the single-process note (D-2) and the no-restock note (DR-36). | Yes, minimal README (no extra features documented). | T6.7 |
| P-5 | Who runs the manual browser checklist, and when? | The human runs it in Chrome, Edge and Firefox during the testing stage; results go into `verification.md`. NFR-14 stays unverified until then. | T7.4 |

## 10. Schedule risks

| # | Risk | Effect | Mitigation |
|---|---|---|---|
| S-1 | `shop-service.ts` (T4.2) has the widest fan-in and is on the critical path; a design gap here delays Waves 5 to 7. | Delay of up to 2 days | Deliver T2.x and T3.x with complete fake-file-system tests first; build the service against the fixtures before the HTTP edge starts. |
| S-2 | Coverage at least 90% branches includes `node-file-system.ts`, `http-adapter.ts` and `system-clock.ts`; error branches (rename retry, stream cap, throws) are hard to reach. | NFR-10 miss at the last step | Test seam in X-3; stream tests with a fake `IncomingMessage`; track coverage per wave, not only in T7.3. |
| S-3 | DR-10 rename retry and R-9 behave differently on Windows and Linux; the owner develops on Windows, CI is Linux. | Passing locally, failing in CI or the reverse | P-1 default adds the Windows job; retry tests use the fake operations, not real timing. |
| S-4 | The 10,000-order capacity test writes a multi-MB file on every order in setup. | Slow or flaky test | Seed the data file directly (valid `Database`), then run a few real orders; loose timing bound per DR-26. |
| S-5 | The client script is only checked through `node:vm` with fakes; browser-only issues (CSP blocking `fetch`, DR-3) can appear only in a real browser. | NFR-14 or FR-1 fail at manual verification | The exact CSP is asserted in T5.6; T7.4 checklist makes CSP console errors an explicit failure item; run the checklist as early as the testing stage allows. |
| S-6 | Vitest 5, TypeScript 6 and ESLint 10 are recent; rule or type surprises (`noUncheckedIndexedAccess`, flat config) can cost time in Wave 1. | Small delay | Start T1.1 and a tiny test first to prove the toolchain end to end; run lint and type check after every task. |
| S-7 | Waves require human approval at each end; a change request on a lower wave invalidates higher ones. | Rework | Keep Wave 1 and 2 interfaces (`types.ts`, `FileSystem`, `Logger`) frozen after approval; list any change in `development-report.md`. |
| S-8 | Manual browser checklist depends on the human having Chrome, Edge and Firefox available. | NFR-14 cannot close | Raised in P-5; record any missing browser as a documented limitation. |
