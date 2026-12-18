# LEAF-001 Development Report

## Wave 1 foundation (T1.1 to T1.6)

### Files

| Task | Files |
|---|---|
| T1.1 | `src/types.ts` |
| T1.2 | `src/errors.ts`, `src/error-mapping.ts`, `__tests__/unit/errors.test.ts`, `__tests__/unit/error-mapping.test.ts` |
| T1.3 | `src/escape.ts`, `src/money.ts`, `__tests__/unit/escape.test.ts`, `__tests__/unit/money.test.ts` |
| T1.4 | `src/validation.ts`, `__tests__/unit/validation.test.ts` |
| T1.5 | `src/headers.ts`, `src/config.ts`, `__tests__/unit/headers.test.ts`, `__tests__/unit/config.test.ts` |
| T1.6 | `__tests__/fixtures/fake-file-system.ts`, `__tests__/fixtures/fixed-clock.ts`, `__tests__/fixtures/builders.ts` |

### Test cases implemented

TC-1 to TC-35 (the `it.todo` entries became real tests, TC ids kept in the names; no TC added or removed). T1.6 fixtures have no TC and no test file of their own; they compile under `check-types` and are used from Wave 2.

### Decisions and deviations

| # | Item |
|---|---|
| W1-1 | `FileSystem.readFile` returns `string \| undefined` (`undefined` is the distinct not-found outcome, DR-1). `list` of a missing directory returns an empty list; `remove` of a missing file resolves. Documented in `types.ts`; the Wave 2 adapter must follow this contract. |
| W1-2 | `ErrorReason` holds the ten API reasons. Internal reasons `CORRUPT_DATA` and `INVALID_CONFIG` are a separate `InternalErrorReason`; both map to the fixed 500 `STORAGE_FAILURE` body if they ever reach the mapper. `ConfigError` is an addition for the "fixed config error" in TC-34. |
| W1-3 | `parseConfig(env, cwd)` takes the working directory as a parameter so it stays pure. Environment names follow P-3 default: `PORT` (default 3000) and `LEAF_DATA_DIR` (default `<cwd>/data`). An empty value is rejected for both. `LISTEN_HOST` (`127.0.0.1`) is exported from `config.ts`. Planning P-3 was not yet answered by the human; the recommended default was used. |
| W1-4 | `formatItemId` and `formatOrderId` live in `validation.ts` next to the ID patterns (needed by `database-parse.ts` in Wave 2, which depends only on T1.4). Also exported: `isItemId`, `isOrderId`, `foldName` and the limit constants. |
| W1-5 | `parsePriceToCents` returns `undefined` for a rejected price (no throw); `validation.ts` wraps it in a `ValidationError`. |
| W1-6 | Control characters are detected with a code-unit scan, not a regex, to satisfy the ESLint `no-control-regex` rule. Lone surrogates use a lookahead/lookbehind regex (DR-19; no `isWellFormed`). |
| W1-7 | Fixtures go slightly beyond the plan list: `FakeFileSystem` has an optional `strictDirectories` mode (writes fail when the parent directory is missing, for the DR-12 tests), a `calls` log (for "no file-system call is made", TC-48), and `createRecordingLogger` is in `builders.ts`. |
| W1-8 | `npx prettier --write` was run over `src` and `__tests__`; the untouched skeleton files were already formatted. |

Wave 1 interfaces (`types.ts`, `FileSystem`, `Logger`) are the frozen ones named in schedule risk S-7.

### Results (real output)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no findings |
| `npm run prettier:check` | exit 0, "All matched files use Prettier code style!" |
| `npm run check-types` | exit 0 |
| `npm test` | 7 test files passed, 17 skipped (todo only); 35 tests passed, 115 todo |
| `npm run build` | exit 0 |
| Coverage on Wave 1 modules (unit run) | 97.6% lines, 97.2% branches overall; uncovered: `never` default branches in `error-mapping.ts` and one unreachable `?? character` fallback in `escape.ts` |

`test:integration`, `test:coverage:all` and `npm audit` are not part of this wave's exit check and were not run.

## Wave 2 storage (T2.1 to T2.5)

### Files

| Task | Files |
|---|---|
| T2.1 | `src/write-queue.ts`, `__tests__/unit/write-queue.test.ts` |
| T2.2 | `src/node-file-system.ts`, `src/system-clock.ts`, `__tests__/unit/node-file-system.test.ts` (includes the system clock test), `__tests__/integration/node-file-system.test.ts` |
| T2.3 | `src/database-parse.ts`, `__tests__/unit/database-parse.test.ts` |
| T2.4 | `src/receipt-store.ts`, `__tests__/unit/receipt-store.test.ts` |
| T2.5 | `src/database-store.ts`, `__tests__/unit/database-store.test.ts`, `__tests__/integration/database-store.test.ts` |

### Test cases implemented

TC-36 to TC-38, TC-39 to TC-41, TC-42 and TC-43, TC-44 to TC-47, TC-48 to TC-52, TC-53 to TC-62, TC-63 to TC-66. The `it.todo` entries became real tests with TC ids in the names; no TC added or removed. Extra tests carry the id of the TC they extend.

### Decisions and deviations

| # | Item |
|---|---|
| W2-1 | Public shapes: `createWriteQueue()` gives `enqueue` and `drain`; `createNodeFileSystem({ operations, sleep, maxRenameAttempts })` (X-3 seam, `LowLevelOperations`); `createSystemClock()`; `parseDatabase`, `parseDatabaseText`, `serialiseDatabase`, `emptyDatabase(nextOrderSeq)`; `createReceiptStore(fileSystem, receiptsDir, pathApi)` with `write`, `read`, `remove`, `highestNumber`; `createDatabaseStore({ fileSystem, clock, logger, receiptStore, dataDir })` with `load`, `save`. |
| W2-2 | Wave 1 `FileSystem` contract honoured: `readFile` gives `undefined` only for `ENOENT`, `list` of a missing directory gives `[]`, `remove` uses `rm` with `force`. Everything else is `StorageError` with `{ cause }`. |
| W2-3 | Rename retry (DR-10): up to 5 attempts, delay 25 ms times the attempt number, only for `EPERM`, `EBUSY`, `EACCES`; the target is never removed. |
| W2-4 | `receipt-store` takes an optional `PathApi` (default `node:path`) so TC-48 can run with `path.posix` and `path.win32`. A malformed or escaping ID throws `OrderNotFoundError` (DR-31: same as unknown). `isContained` is exported and tested directly. `remove` swallows any failure, but still rejects an unsafe ID. |
| W2-5 | `database-parse` is stricter than the plan lists, all as `CorruptDataError`: stored names, categories and descriptions must equal their trimmed validated form; `createdAt` must be an ISO UTC timestamp; order `totalCents` must equal unit price times quantity; item `seq` and order IDs must be unique; every rating must refer to an existing item. The last rule is my addition (items are never deleted, so valid data satisfies it); flag if you want it removed. |
| W2-6 | Fixed names: data file `shop.json`, temp file `shop.json.tmp`, backup `shop.json.corrupt-<yyyyMMddTHHmmssSSSZ>` from the injected clock. Two corrupt starts in the same millisecond would share a name; not guarded (clock resolution). |
| W2-7 | `load()` on a corrupt file sets a once-per-store flag; `save()` copies the corrupt file first, clears the flag only after a successful copy. A failing receipts listing during load is logged as `LOAD_UNREADABLE` and rejects with `StorageError`. |
| W2-8 | No separate TC exists for `system-clock.ts`; it is tested inside `node-file-system.test.ts` without a TC id. |
| W2-9 | `startup.test.ts` (TC-179 to TC-181) is Wave 6 and was left as todo. |

### Results (real output)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no findings |
| `npm run prettier:check` | exit 0, all files formatted |
| `npm run check-types` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` | 12 test files passed, 12 skipped (todo only); 81 tests passed, 90 todo |
| `npm run test:integration` | 2 test files passed, 6 skipped (todo only); 7 tests passed, 40 todo |
| Coverage (unit plus integration, vitest `--coverage`) | all `src` files 98.7% lines, 97.6% branches before a last simplification of `database-store.ts` (removed one unreachable rethrow branch) |

Final results after the last edit are listed in the orchestrator reply. `test:coverage:all` and `npm audit` are not part of this wave's exit check.

## Wave 3 core domain (T3.1 to T3.3)

### Files

| Task | Files |
|---|---|
| T3.1 | `src/ratings.ts`, `__tests__/unit/ratings.test.ts` |
| T3.2 | `src/items.ts`, `__tests__/unit/items.test.ts` |
| T3.3 | `src/orders.ts`, `__tests__/unit/orders.test.ts` |

### Test cases implemented

TC-67 to TC-71 (ratings), TC-72 to TC-83 (items), TC-84 to TC-92 (orders). `it.todo` entries became real tests with TC ids kept; no TC added or removed. One extra test carries TC-71 (`findItemById`).

### Decisions and deviations

| # | Item |
|---|---|
| W3-1 | Public shapes (all pure, no I/O): `addRating(db, ValidRating, clock)`, `summarizeRatings`, `averageRating(summary)` (integer math, half up, returns tenths / 10), `formatAverage(average)` (`4.5`, or `No ratings yet`); `addItem(db, ValidItem, clock)` returns `{ database, item }`; `listItems`, `searchItems(db, query)`; `placeOrder(db, ValidOrderRequest, clock)` returns `{ database, order }`. Timestamps use `clock.now().toISOString()`. |
| W3-2 | `findItemById` is exported from `ratings.ts` and reused by `orders.ts`, to avoid a duplicate helper and a circular import (`items.ts` imports `ratings.ts`). It matches by `formatItemId(seq) === itemId`, so non-canonical IDs do not match. `orders.ts` therefore depends on `ratings.ts`, not listed in the plan graph. |
| W3-3 | `addItem` and `placeOrder` take already validated input (`ValidItem`, `ValidOrderRequest`); shape validation stays in `validation.ts` and the service (DR-21). TC-73 therefore runs `validateNewItem` then `addItem` and asserts rejection and an unchanged database. |
| W3-4 | `searchItems` query is folded with `foldName` (trim, NFC, lower case); name and category matched by substring. Sort is code-unit order of the folded name, ties by `seq`; no `localeCompare`. `listItems` is newest first by `seq`, includes stock 0. |
| W3-5 | Rating and order lookups do not use object keys, so `__proto__`-style names and IDs are ordinary. |

### Results (real output)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no findings |
| `npm run prettier:check` | exit 0 |
| `npm run check-types` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` | 15 test files passed, 9 skipped (todo only); 108 tests passed, 64 todo |
| `npm run test:integration` | 2 test files passed, 6 skipped (todo only); 7 tests passed, 40 todo |

`test:coverage:all` and `npm audit` were not run (not part of this wave's exit check). Nothing committed.

## Wave 4 receipt renderer and shop service (T4.1 to T4.3)

### Files

| Task | Files |
|---|---|
| T4.1 | `src/receipt.ts`, `__tests__/unit/receipt.test.ts` |
| T4.2 | `src/shop-service.ts`, `__tests__/unit/shop-service.test.ts` |
| T4.3 | `__tests__/integration/shop-service.test.ts` |

### Test cases implemented

TC-93 to TC-98 (receipt), TC-99 to TC-114 (service, fake file system), TC-115 to TC-122 (service over `mkdtemp`, cleaned in `afterEach`). `it.todo` entries became real tests with TC ids kept; no TC added or removed; no `.only` or `.skip`.

### Decisions and deviations

| # | Item |
|---|---|
| W4-1 | `renderReceipt(order)` returns the api-design section 9 template (LF, one trailing newline). Only the item name and description are Markdown-escaped; a missing description gives `Not Found`. |
| W4-2 | `createShopService({ databaseStore, receiptStore, clock, queue? })` is async: it loads the database once and holds an immutable snapshot. Methods: `addItem`, `placeOrder`, `addRating` (async, queued), `listItems`, `searchItems` (sync reads of the snapshot), `getReceipt`, `drain`. |
| W4-3 | DR-21: shape validation runs before the queue; duplicate, item, stock and ID allocation checks run inside it on the latest snapshot. |
| W4-4 | Order commit (DR-28): receipt written, then data saved, snapshot swapped only after the save. On a failed save the receipt is removed best effort and the error is rethrown (`SAVE_FAILED` is logged by the database store). A failed receipt write throws before any save. The counter is not advanced, so the next order reuses and overwrites an orphan. |
| W4-5 | `getReceipt` first looks up the order record (DR-5); no record gives `OrderNotFoundError` for unknown and malformed IDs alike. A missing file is regenerated and served, not written back. |
| W4-6 | A shared internal `commit` helper serves all three mutations; no change to Wave 1 to 3 files. |
| W4-7 | Unit tests use `nodePath.join` for fake file system paths (as in Wave 2) so they run on Windows and POSIX. |

### Results (real output)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no findings |
| `npm run prettier:check` | exit 0 |
| `npm run check-types` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` | 17 test files passed, 7 skipped (todo only); 130 tests passed, 42 todo |
| `npm run test:integration` | 3 test files passed, 5 skipped (todo only); 15 tests passed, 32 todo |

`test:coverage:all` and `npm audit` were not run (not part of this wave's exit check). Nothing committed.

## Wave 5 HTTP edge (T5.1 to T5.6)

### Files

| Task | Files |
|---|---|
| T5.1 | `src/pages.ts`, `__tests__/unit/pages.test.ts` |
| T5.2 | `src/client-script.ts`, `__tests__/unit/client-script.test.ts` (runs the script in `node:vm` with a fake `document`, `fetch` and `location`) |
| T5.3 | `src/router.ts`, `__tests__/unit/router.test.ts` |
| T5.4 | `src/http-adapter.ts`, `__tests__/unit/http-adapter.test.ts` |
| T5.5 | `src/handlers.ts`, `__tests__/unit/handlers.test.ts` |
| T5.6 | `__tests__/integration/api-flows.test.ts`, `__tests__/integration/http-security.test.ts` |
| support (new, not in the plan) | `__tests__/fixtures/http-harness.ts` |

### Test cases implemented

TC-123 to TC-132 (pages), TC-133 to TC-138 (client script), TC-139 to TC-142 (router), TC-143 to TC-147 (adapter), TC-148 to TC-161 (handlers), TC-162 to TC-171 (API flows), TC-172 to TC-178 (HTTP security). The `it.todo` entries became real tests with TC ids kept; no TC added or removed; no `.only` or `.skip`. Integration tests use `fs.mkdtemp` with cleanup in `afterEach`, and `127.0.0.1` with port 0.

### Decisions and deviations

| # | Item |
|---|---|
| W5-1 | OPEN, needs a decision. `POST /api/ratings` must return `rating.createdAt` and the new `averageRating` of the item, but `ShopService.addRating` (Wave 4, not a Wave 5 file) returns `void`. I did not change `shop-service.ts`. Interim in `handlers.ts`: `createdAt` comes from the injected clock at response time (equal to the stored value only with a fixed clock), and the average is read from `service.searchItems('')`. For an item with stock 0 (hidden from search) the average cannot be read, so the body shows `No ratings yet` even though ratings exist. Rating a stock-0 item is possible only by calling the API directly, since the UI never shows such items. Proposed fix: `addRating` returns `{ rating, averageRating }` (a few lines in `shop-service.ts`, existing tests unaffected); then `HandlerDependencies.clock` can be removed. No test covers the stock-0 gap, because a test would pin the wrong behaviour. |
| W5-2 | `createHandler({ service, clock })` returns a `RequestHandler`; the `RequestHandler`, `IncomingLike` and `OutgoingLike` types are exported from `http-adapter.ts` (`types.ts` is frozen). `createRequestListener(handle)` is what `server.ts` passes to `http.createServer` in Wave 6; it takes the local port from `request.socket.localPort`, so port 0 works. |
| W5-3 | Host allow-list is `127.0.0.1:<port>` and `localhost:<port>`. The Origin check applies to every non-GET request (a superset of R4, R5, R7; other POST paths are 404 anyway). A present Origin must equal `http://<Host>`. Foreign values give the uniform 404 `ROUTE_NOT_FOUND`. No CORS headers are ever set. |
| W5-4 | Body cap 10,240 bytes: a `Content-Length` above the cap is rejected before reading, and otherwise chunks are pulled one by one and reading stops at the first chunk that crosses the cap (the stream is not destroyed, so the 413 can still be sent). The 413 carries `Connection: close`. |
| W5-5 | `toHttpErrorResponse(error, path)` (in `http-adapter.ts`, used by the handlers too) gives JSON for paths starting `/api/` or `/receipts/` and a fixed-message HTML error page (with the exact CSP) for all others. The catch-all fallback if sending itself throws is a fixed 500 JSON body. |
| W5-6 | `router.ts` exports `parseTarget` (splits path and `URLSearchParams`) and `resolveRoute`. The path is decoded once; an undecodable path is `route-not-found`; a malformed receipt ID is `order-not-found` (same 404 as an unknown ID); `/receipts/` with an empty ID is `route-not-found`. `HttpRequest.path` is the raw path (still encoded). |
| W5-7 | Pages: no stylesheet, `<script src="/assets/client.js">` only, `<noscript>` texts are `JavaScript is needed to add items.` and `JavaScript is needed to order and rate plants.` (fixed wording chosen here; the design leaves it open). Add form has no action or method (script submits it). The order form default quantity is `1`; the rating input starts empty. |
| W5-8 | Client script: on error it shows the server `error.message` through `textContent` if it is a string, else `The request failed.`; on a rejected `fetch` it shows `The request could not be sent.`. A receipt link is created only for `^/receipts/ORD-[0-9]{4,12}$`; the order ID in the text is taken from that validated URL. Add form success reloads the page. |
| W5-9 | New fixture `__tests__/fixtures/http-harness.ts` (shared service and server helpers for unit handler tests and both integration files, per `testing.md`). No existing fixture was changed. |
| W5-10 | TC-175 forces a storage failure over real files by replacing the not-yet-created data directory with a regular file, so `mkdir` fails. |

### Results (real output)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no findings |
| `npm run prettier:check` | exit 0, "All matched files use Prettier code style!" |
| `npm run check-types` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` | 22 test files passed, 2 skipped (todo only); 169 tests passed, 3 todo |
| `npm run test:integration` | 5 test files passed, 3 skipped (todo only); 32 tests passed, 15 todo |
| `npm run test:coverage:all` (informational) | 201 tests passed, 18 todo; all files 98.89% lines, 98.24% branches |

`npm audit` was not run (not part of this wave's exit check). Remaining todos are Wave 6 and 7 skeletons (`startup`, `receipt-content`, `capacity`, `package-guard`, `no-only-skip`). `src/server.ts` is Wave 6 and was not written. Nothing committed.

### W5-1 resolution

Applied the human-approved fix. `ShopService.addRating` (`src/shop-service.ts`) now returns `{ rating, averageRating }`: the stored rating (with its own `createdAt`) and the item's new average, both computed inside the write from the same database snapshot, so stock-0 items (hidden from search) get the real average. `handleCreateRating` in `src/handlers.ts` uses that result; `HandlerDependencies.clock` and the `searchItems('')` lookup are removed, and `__tests__/fixtures/http-harness.ts` now calls `createHandler({ service })`. TC-158 (R7 / FR-16) in `__tests__/unit/handlers.test.ts` gained a stock-0 case: a rating on a hidden item returns 201 with `averageRating` `5.0` and the stored `createdAt`. No TC added or removed; no `.only`/`.skip`; `ratings.ts` unchanged. Existing `shop-service` tests still pass unchanged.

| Command | Result |
|---|---|
| `npm run lint`, `prettier:check`, `check-types`, `build` | exit 0 |
| `npm test` | 22 files passed, 2 skipped; 169 tests passed, 3 todo |
| `npm run test:integration` | 5 files passed, 3 skipped; 32 tests passed, 15 todo |
| `npm run test:coverage:all` | all files 98.88% statements, 98.24% branches, 98.85% lines |

Nothing committed.

## Wave 6: entry point and build wiring (T6.1 to T6.7)

### Files

| File | Task | Change |
|---|---|---|
| `src/server.ts` | T6.1 | New. Only file that touches `process`. Excluded from coverage. |
| `__tests__/integration/startup.test.ts` | T6.2 | TC-179, TC-180, TC-181 now real tests |
| `.github/workflows/nodejs.yml` | T6.3, T6.4 | Added `npm run test:coverage:all` to the 20.x/22.x matrix job; added `windows` job (windows-latest, Node 22: install, lint, type check, tests, integration, build) |
| `__tests__/unit/package-guard.test.ts` | T6.6 | TC-194 |
| `__tests__/unit/no-only-skip.test.ts` | T6.6 | TC-195, TC-196 |
| `README.md` | T6.7 | New, minimal |

### Behaviour of `server.ts`

- Reads `PORT` and `LEAF_DATA_DIR` through `parseConfig(process.env, process.cwd())` (absolute `dataDir`); creates `data/` and `data/receipts/` (DR-12), builds the service with `await createShopService`, binds to `LISTEN_HOST` (127.0.0.1).
- Fixed stderr lines only, prefix `leaf-and-pot: `: `CONFIG_INVALID`, `STARTUP_FAILED`, `BIND_FAILED`, `UNEXPECTED_ERROR` (each exits 1), plus `LISTENING` and `STOPPED`. The injected `Logger` writes the existing `LogEvent` codes (DR-33) to stderr. No paths, input or causes are printed.
- SIGINT and SIGTERM: stop accepting, close idle connections, wait for `service.drain()`, exit 0. A second signal is ignored. `unhandledRejection` and `uncaughtException` print `UNEXPECTED_ERROR` and exit 1.

### Smoke test (T6.2)

`startup.test.ts` compiles `src` with the repo's `tsc` and `tsconfig.build.json` into a temp `--outDir` (so it does not depend on a prior `npm run build`), then spawns that `server.js` with a free port and a temp `LEAF_DATA_DIR`. TC-179: loopback request returns 200, no non-loopback IPv4 address of the machine accepts a connection, `receipts/` was created. TC-180: add an item, kill the process, start a new one on the same directory, the item is on the page. TC-181: `.gitignore` has a `data/` rule. Only the child processes the test spawned are stopped (`child.kill()` on its own handle, in `afterEach`). On Windows `kill()` ends the process without running the signal handler, so graceful shutdown is not covered by a test (server.ts is excluded from coverage; verified by reading only).

### Deviations and notes

| # | Item |
|---|---|
| W6-1 | T6.2 says "starts the wired handlers on port 0". I spawned the real compiled entry instead, which tests `server.ts` itself. Port 0 is invalid under `parseConfig` (1 to 65535), so a free port is found by binding and releasing port 0; a tiny race with other programs is possible. |
| W6-2 | `LogEvent` in `types.ts` is a closed set of three storage codes and `types.ts` was not in this wave's files, so startup and shutdown messages are plain fixed strings inside `server.ts`, not `LogEvent` members. |
| W6-3 | T6.5 (P-2, pin kept): `package.json` unchanged (`@types/node` ^26, `lib` ES2022, `target` ES2022). Node-20-safe API check: grep of `src/` for `toSorted`, `toReversed`, `toSpliced`, `.with(`, `findLast`, `Object.groupBy`, `Map.groupBy`, `Promise.withResolvers`, `isWellFormed`, `Array.fromAsync`, `import.meta.dirname/filename`, `node:sqlite`, `styleText`, import attributes: no matches. Known risk: `@types/node` 26 type-checks APIs Node 20 lacks, so the 20.x and 22.x CI matrix (unit, integration, coverage) is the safeguard. Node 20 and 22 were NOT run locally (only Node 26.15.0 is installed). |
| W6-4 | T6.4 (P-1): Windows job added; the Windows rename risk (R-9) is also noted in the README. It could not be run here (needs CI). The Windows job omits `prettier:check` and `audit` as the plan lists only install, lint, type check, tests, integration, build. |
| W6-5 | TC-195 builds its search pattern from fragments, so the test file does not contain the banned strings. The pattern matches `.` followed by `only` or `skip`, so it also catches `skipIf`. TC-196 reads section 3 of `test-cases.md` and checks FR-1 to FR-20 and NFR-1 to NFR-18 each list a `TC-n`, and that there are exactly 38 rows. |
| W6-6 | The README names the receipt escape example and the single-process and no-restock limits (TC-204 is a manual check; not run as a test). |
| W6-7 | Not done: manual run of `npm start` with SIGINT; CI runs. Remaining `it.todo` entries (12) are Wave 7 (`receipt-content`, `capacity`). |

### Results (real output)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no findings |
| `npm run prettier:check` | exit 0 |
| `npm run check-types` | exit 0 |
| `npm run build` | exit 0 (`build/server.js` exists) |
| `npm test` | 24 files passed; 172 tests passed |
| `npm run test:integration` | 6 files passed, 2 skipped (todo only); 35 tests passed, 12 todo |
| `npm run test:coverage:all` | 30 files passed, 2 skipped; 207 tests passed, 12 todo; all files 98.88% statements, 98.24% branches, 98.85% lines (server.ts excluded) |
| `npm audit --audit-level=high` | found 0 vulnerabilities, exit 0 |

Nothing committed.

## Wave 7: final integration and handoff (T7.1 to T7.4)

### Files

| File | Task | Change |
|---|---|---|
| `__tests__/integration/receipt-content.test.ts` | T7.1 | TC-182 to TC-191 now real tests (10) |
| `__tests__/integration/capacity.test.ts` | T7.2 | TC-192, TC-193 now real tests (2) |
| `docs/LEAF-001/development-report.md` | T7.3, T7.4 | This section |

No `src/` change. No TC added or removed; no `.only`/`.skip`; no `it.todo` left in `__tests__`.

### T7.1 receipt content

Real orders are placed over HTTP against a real temp directory (`fs.mkdtemp`, removed in `afterEach`); receipts are read from `data/receipts/ORD-nnnn.md`. Covered: all fields and ISO 8601 timestamp (TC-182); `$25.00` for 12.50 x 2 (TC-183); no `undefined`, `NaN`, `[object Object]`, `null`, plus a separate item named `null` whose Item cell equals `null` while the rest of the receipt stays clean (TC-184); missing description reads `Not Found` (TC-185); `**x**` becomes `\*\*x\*\*` and `a|b` becomes `a\|b` (TC-186); no temp root, drive path, system directory, `shop.json`, or secret-like words (TC-187); served body equals the file (TC-188); `$1000.00` and `$20000.00` (TC-189); only `ORD-nnnn.md` files in `receipts/`, nothing written outside `data/` even for an item named `../../evil` (TC-190); `*bold* #1 [x](y)` description escaped (TC-191).

### T7.2 capacity and performance

A `shop.json` with 1,000 items and 10,000 orders is written with the fixture builders and the real `serialiseDatabase`, then loaded by the real stack. TC-192: search by name finds one item, empty search lists all 1,000, a new order is `ORD-10001` with a readable receipt, after restart stock is 9998 and the next order is `ORD-10002`, and the file holds 1,000 items and 10,002 orders. TC-193: p95 over 100 searches and 100 page loads asserted below 800 ms and 2,000 ms, and printed.

Measured p95 (Node 26.15.0, Windows 11, loopback, local disk):

| Run | Search p95 | Page load p95 | Target |
|---|---|---|---|
| `capacity.test.ts` alone | 1.5 ms | 2.7 ms | 200 ms / 500 ms |
| `npm run test:integration` (parallel files) | 7.9 ms | 11.7 ms | 200 ms / 500 ms |

Both meet the local targets (TC-203). The value from the coverage run was not captured.

### T7.3 full gate run (real results, Node 26.15.0 only)

| Command | Result |
|---|---|
| `npm run lint` | exit 0, no findings |
| `npm run prettier:check` | exit 0 |
| `npm run check-types` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` | 24 files, 172 tests passed |
| `npm run test:integration` | 8 files, 47 tests passed, no todo |
| `npm run test:coverage:all` | 219 tests passed; 98.88% statements, 98.24% branches, 98.85% lines (gate 90%) |
| `npm audit --audit-level=high` | found 0 vulnerabilities, exit 0 |

Not done: Node 20 and 22 were not run locally (only Node 26.15.0 installed); that is for the CI matrix. The FR/NFR-to-test completeness is held by TC-196 (passes) and the traceability table in `test-cases.md`; no separate table was written.

### T7.4 manual browser checklist (handed off, NOT run)

For the human in the testing stage, in current Chrome, Edge and Firefox, after `npm run build && npm start` with a fresh `data/` directory, at `http://127.0.0.1:3000`. Record results in `verification.md`; the table below is intentionally blank.

TC-201 steps (each browser):
1. Add an item through the form and see it in the list.
2. Search by name and by category.
3. Search for a term with no match and see `No plants found`.
4. Order one item; see the confirmation and the receipt link.
5. Open the receipt link; it shows as plain text.
6. Disable JavaScript; the `<noscript>` notice appears.
7. Open the developer console; no CSP errors.

TC-202: click each label and confirm focus moves to its field; tab through each form and confirm every field has a label.
TC-203: compare the measured p95 above with the targets and note any miss.
TC-204: read `README.md`; it must state one process per data directory and no restock path.

| Step | Chrome | Edge | Firefox |
|---|---|---|---|
| TC-201 add item | | | |
| TC-201 search name and category | | | |
| TC-201 no-match message | | | |
| TC-201 order and receipt link | | | |
| TC-201 receipt as plain text | | | |
| TC-201 noscript notice | | | |
| TC-201 no CSP console errors | | | |
| TC-202 labels and tab order | | | |
| TC-204 README limits | | | |

### Deviations and notes

| # | Item |
|---|---|
| W7-1 | Receipt tests run through an in-process real HTTP server and real files, as T7.1 describes. |
| W7-2 | My first write of the receipt test was blocked by the secrets hook because a secret-scan regex contained a dotenv-style fragment. I removed that fragment; no environment file was read or touched. |
| W7-3 | TC-193 prints the p95 with `process.stdout.write` in the test (the process rule applies to `src/`). |
| W7-4 | No defects found in `src/`. |

Nothing committed.

## Code-review fixes

Scope: human-approved fixes for CR-01, CR-03, CR-05, CR-06, CR-07. CR-02 is a docs amendment handled elsewhere; `server.ts` exit behaviour is unchanged.

| Finding | Change | Files |
|---|---|---|
| CR-01 | `vitest` and `@vitest/coverage-v8` pinned to exact `4.1.12` (engines `^20.0.0 \|\| ^22.0.0 \|\| >=24.0.0`; vite `^6 \|\| ^7 \|\| ^8`). Installed with `npm install --save-dev --save-exact`. Every package in `package-lock.json` with an `engines.node` range (127 of them) was checked with the `semver` package against Node 20.0.0, 20.19.0, 20.19.5, 22.0.0 and 22.12.0. All ranges accept 20.19.0 and later, so the effective floor of the toolchain is Node 20.19.0 (eslint 10, vite and rolldown need `^20.19.0`; typescript-eslint needs `^20.9.0`). `engines.node` in `package.json` changed from `>=20` to `>=20.19.0` to say so. Node 20 itself was not run locally (only Node 26 is installed); the CI matrix (`20.x` resolves to the latest 20.x, above 20.19) is the proof. | `package.json`, `package-lock.json` |
| CR-03 | Added TC-206 (invalid `PORT`: exit 1, exactly `leaf-and-pot: CONFIG_INVALID`, no input or path) and TC-207 (occupied port: exit 1, exactly `leaf-and-pot: BIND_FAILED`). The occupying listener is started and closed by the test. Added section 2.9 to `test-cases.md`, plus traceability rows (FR-18, NFR-3, NFR-6, DR-16, DR-33), skeleton table and counts; the section 3 table format is unchanged. Graceful shutdown is still untested on Windows (CR-03 note). | `__tests__/integration/startup.test.ts`, `docs/LEAF-001/test-cases.md` |
| CR-05 | README sentence added to Limits; no code change. | `README.md` |
| CR-06 | Description is now a single-line `<input type="text">` with the same label, name and `maxlength` (reuses `textField`). FR-2 control-character rule unchanged. Page test updated; asserts no `<textarea>`. | `src/pages.ts`, `__tests__/unit/pages.test.ts` |
| CR-07 | New closed `LogEvent` code `CORRUPT_DATA_FILE`, logged through the injected `Logger` in `database-store.ts` `load()` when the data file is corrupt. Added TC-205. Updated TC-56 (events now `CORRUPT_DATA_FILE`, `BACKUP_FAILED`) and TC-62 (allowed set widened, scenarios assert at least one event). The code-review/DR-33 closed set is now four codes. | `src/types.ts`, `src/database-store.ts`, `__tests__/unit/database-store.test.ts` |

Results (Node 26.15.0): lint, prettier:check, check-types, build exit 0; `npm test` 24 files, 174 tests passed; `npm run test:integration` 8 files, 49 tests passed; `npm run test:coverage:all` 32 files, 223 tests passed, 98.85% lines, 98.24% branches, exit 0; `npm audit --audit-level=high` 0 vulnerabilities.

Deviations: `engines.node` changed to `>=20.19.0` (not requested explicitly). `LoadResult.corrupt` remains in use by tests and now the log is emitted next to it. DR-33's closed set is widened by one code as the human decided. Nothing committed.
