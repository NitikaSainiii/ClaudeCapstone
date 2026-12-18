# LEAF-001 Design Review

Inputs: `requirements.md`, `architecture.md`, `api-design.md` (all approved), `AGENTS.md`, `.claude/rules/*.md`, `.claude/memory/known-risks.md`, `.claude/skills/design-review/SKILL.md`, plus `package.json`, `tsconfig.json`, `.github/workflows/nodejs.yml`, `.gitignore` (read only, for dependency and operability checks).

Status of this document: second pass complete. The human accepted every recommendation in section 5; they are recorded as DR-26 to DR-36 (section 5.1). `architecture.md` and `api-design.md` have been edited for DR-1 to DR-13, DR-16 to DR-25 and DR-26 to DR-36, and each has a change log citing every `DR-n`. `requirements.md` is NOT edited here: DR-14, DR-15 and the three new requirements from DR-28 are routed by the orchestrator. Section 5 is kept as the record of the options considered.

## 1. Verdict

**APPROVE WITH CHANGES.** The architecture is sound: pure core, injected I/O, a promise-chain write queue, snapshot-then-swap persistence and a closed error vocabulary cover the shop-specific risks. There are no critical findings. Three high findings (F-1, F-2, F-3) would each cause data loss, a broken requirement or a non-working UI if built as written, and each has a clear fix that needs no human choice (DR-1 to DR-3). Eleven open choices (section 5) were decided by the human, who accepted every recommendation (DR-26 to DR-36).

Findings by severity: **Critical 0, High 3, Medium 19, Low 16, Info 2 (total 40).**

## 2. Stress matrix (shop-specific risks)

| Risk | Result | Findings |
|---|---|---|
| XSS and injection in item names | Escaping design is sound (single `escapeHtml`, quoted attributes, `textContent`, CSP). Gaps: CSP blocks the client script's `fetch`; data file values re-enter the page unvalidated; prototype-key names. | F-3, F-7, F-25, F-35 |
| Numeric overflow | Integer cents with caps keep totals at most 2,000,000. Gap: digit strings and IDs have no length bound. | F-8, F-32 |
| Oversell under concurrent orders | Queue plus validate-inside-queue is correct. No defect in the core path. Cross-process case is deferred. | F-34 (deferred), F-5 |
| Atomic JSON writes | Temp file then rename is right. Gaps: Windows rename fallback, no fsync, backup failure handling. | F-10, F-11, F-33 |
| Corrupt or missing data file | Gaps: unreadable file treated as corrupt (data loss), order counter reset reuses IDs. | F-1, F-2, F-11 |
| Duplicate names | Rule is clear. Gap: Unicode normalisation and locale-dependent lowercasing. | F-25 |
| Empty store | Pages and search handle it. Gap: directories are never created before the first write. | F-12 |
| Receipt path safety | Strict ID pattern plus containment is correct. Gap: unbounded digits; existence decided by file, not by order record. | F-5, F-8 |

## 3. Findings

Severity: Critical (cannot ship), High (breaks a requirement or loses data), Medium (defect or gap to fix before planning), Low (small or cosmetic), Info (no change).
"Decision" is either a proposed fix `DR-n` (clear defect, no human choice; section 4), a `Decision needed` pointer (section 5), `Accepted` or `Deferred` (section 6).

| ID | Lens | Severity | Finding | Decision | Section affected |
|---|---|---|---|---|---|
| F-1 | Error handling | High | `database-store.load()` treats any failure as "corrupt": the `FileSystem` interface surfaces only a generic error, so "file not found" cannot be told from "permission denied", "is a directory" or a transient read error. An unreadable but healthy file would load as empty, then be backed up and overwritten on the next write. Data loss with no corruption. | DR-1 | arch 4 (`database-store.ts`), 5 (`FileSystem`), 11 (R-5) |
| F-2 | Correctness | High | After a missing or corrupt data file the app starts empty and `nextOrderSeq` restarts at 1, while `data/receipts/ORD-0001.md` and later files still exist. New orders reuse old IDs, overwrite old receipts and serve the wrong receipt. This breaks FR-8 ("never reused, including after restart") and FR-13. | DR-2 (see also ODP-4) | arch 3.3, 4 (`database-store.ts`, `receipt-store.ts`), 9; api R5, R6 |
| F-3 | Security | High | CSP `default-src 'none'` with no `connect-src` also blocks `fetch` to the same origin (`connect-src` falls back to `default-src`). The client script could not post items, orders or ratings, so FR-1, FR-8, FR-12, FR-15 would fail in a browser while server tests pass. `form-action` and `base-uri` are already listed, but `frame-ancestors` is missing. | DR-3 | arch 4 (`headers.ts`), api 8 item 7 |
| F-4 | Correctness | Medium | `no_control_characters` is checked "after trimming". JS `trim()` strips tab, CR and LF at the ends, so `"Monstera\n"` would be accepted and stored as `Monstera`. FR-2 says text containing control characters MUST be rejected. | DR-4 | api 6.2, 6.3 (rules common to fields); arch 4 (`validation.ts`) |
| F-5 | Correctness | Medium | R6 decides "unknown order" by whether a file exists. A receipt written for an order whose data save then failed (orphan, ODP-5 option a) is served for an order that does not exist; a hand-added file matching the ID pattern is also served. | DR-5 (the missing-file case stays ODP-5) | api R6; arch 3.3, 4 (`receipt-store.ts`, `shop-service.ts`) |
| F-6 | Security | Medium | The server is unauthenticated on 127.0.0.1. Any web page the owner visits can send requests to it (cross-site POST) or, through DNS rebinding, read from it as same-origin. `application/json` forces a CORS preflight that the server never answers, which blocks cross-site JSON writes, but only if the content-type check runs before any mutation and rejects `text/plain` and form types. No `Host` check exists. | DR-6 | arch 4 (`http-adapter.ts`, `handlers.ts`), 11 (new risk); api 2 (processing order) |
| F-7 | Security | Medium | `parseDatabase` is described as checking "types and ranges" (R-10) only. A hand-edited or old data file could carry control characters, bad IDs (`data-item-id` and `receiptUrl` are built from IDs) or duplicate names, and these would re-enter pages unvalidated. Escaping of system IDs is also described as unnecessary ("validated system IDs"). | DR-7 | arch 4 (`database-parse.ts`), 11 (R-10); api 8 items 3-4 |
| F-8 | Correctness | Medium | Numeric text has no length bound or leading-zero rule: `stock: "0000000000000000000000005"`, a 5,000-digit `quantity`, or a price such as `0001000.00` leave boundary behaviour undefined and untestable. Order and item ID patterns allow "4 or more digits" with no upper limit. | DR-8 | api 6.3, 4 (R5, R6, R7), 6.2; arch 4 (`validation.ts`, `money.ts`) |
| F-9 | Error handling | Medium | A malformed percent-encoded path (`/receipts/%E0%A4%A`) makes `decodeURIComponent` throw. Nothing says the router, adapter and handler are wrapped so any throw becomes a fixed response; an uncaught exception or unhandled rejection would stop the process. | DR-9 | arch 4 (`router.ts`, `handlers.ts`, `http-adapter.ts`, `server.ts`), 6 |
| F-10 | Error handling | Medium | R-9 allows "a rename retry or fallback" for Windows. A fallback of delete-then-rename is not atomic and would reopen the corruption risk the design exists to close. | DR-10 | arch 4 (`node-file-system.ts`), 11 (R-4, R-9) |
| F-11 | Error handling | Medium | Backup behaviour is under-specified: (a) a failed backup copy must abort the save, not continue and overwrite; (b) a timestamped name (ODP-4 option d) must not contain `:` (invalid on Windows); (c) "first save after a corrupt load" needs a once-per-process flag cleared only after the copy succeeds. | DR-11 (policy itself is ODP-4) | arch 4 (`database-store.ts`), 9 (file layout) |
| F-12 | Error handling | Medium | Receipt and data directories are never created: `mkdir` is in the interface but no step calls it, so the first write on an empty store (no `data/`) fails with 500. The receipt write must also overwrite (not exclusive-create) so an orphan left by a failed order does not block the next order with the same ID; orphan removal is best effort. | DR-12 | arch 3.3, 4 (`server.ts`, `database-store.ts`, `receipt-store.ts`), 9 |
| F-13 | Testability | Medium | `client-script.ts` is a string constant: it is not type-checked, linted or covered, and the plan only tests it for forbidden words. FR-12 (confirmation with link) and the NFR-1 client path then have no behavioural test. | DR-13 | arch 4 (`client-script.ts`), 8, 11 (R-11) |
| F-14 | Correctness | Medium | Contradiction in `requirements.md`: the Q13 log row says an empty query "lists all items"; FR-5 (OQ-7) lists only items with stock above 0. Architecture and API design already follow FR-5; only the requirements log row is stale and misleads test authors. | DR-14 (requirements erratum via orchestrator) | requirements 2 (Q13 row); api R2 (cites Q13) |
| F-15 | Correctness | Low | `requirements.md` section 6 still lists OQ-1 (average precision) and OQ-3 (thousands separator) as not decided, but `architecture.md` section 12 records them as decided by the human (ODP-1, ODP-3) and the API applies them. FR-16 and FR-20 do not state the formats, so a test cannot be traced to a requirement. | DR-15 (requirements erratum via orchestrator) | requirements 3 (FR-16, FR-20), 6 |
| F-16 | Correctness | Medium | ODP-6 recommendation (415) conflicts with FR-19 and Q23, which list the allowed statuses as 400, 404, 409, 413 and 500 only. `api-design.md` itself rejects 405 on the grounds that "Q23 lists the allowed statuses". 415 would violate FR-19 unless it is amended. | Decision needed: ODP-6 (recommendation revised) | api 2, 5, 10.9; arch 6 |
| F-17 | Correctness | Medium | `architecture.md` section 13 assumes the client script is allowed by "plain HTML, no JavaScript framework" (Q28, NFR-14). The wording "plain accessible HTML" can be read as no script at all. Without script the forms do nothing (JSON-only writes, NFR-4). | Decision needed: NDP-1 | arch 7, 13; api 3 |
| F-18 | Correctness | Low | Stock-0 rating gap: with rating on search rows (ODP-7 a), a sold-out item cannot be rated through the UI. Because items cannot be edited (Q2), stock never rises again, so a stock-0 item is hidden from search forever and its average is never displayed. The gap has no visible effect. | Decision needed: ODP-7 | api 3 (R2), 11 |
| F-19 | Correctness | Medium | There is no way to restock. Q2 forbids edit, FR-3 forbids re-adding the same name, OQ-7 hides stock-0 items from search. A sold-out plant is permanently unavailable and its name stays reserved. This follows from approved answers but is a real usability trap the owner has not been shown. | Decision needed: NDP-5 | requirements 5; api R2 |
| F-20 | Testability | Medium | `plant-shop.md` and FR-13 require `Not Found` for missing optional fields in receipts, but the receipt contains only required fields (api 9: "Not Found appears only if a stored record is incomplete"). The rule cannot be exercised through the public flow and the `Order` type forbids an incomplete record, so the content-quality check on it is vacuous. | Decision needed: NDP-3 | api 9; arch 4 (`receipt.ts`), 8 |
| F-21 | Testability | Medium | NFR-14 (current Chrome, Edge, Firefox) cannot be verified by Vitest. Without a stated method it is untestable and NFR-12 (every NFR traced to a test) cannot be satisfied. | Decision needed: NDP-4 | arch 8, 10; requirements 7 |
| F-22 | Testability | Low | NFR-8 has no measurement method, and a hard timing assertion on a shared CI runner is flaky. | Decision needed: ODP-2 | arch 8 |
| F-23 | Operability | Medium | "No logging in `src/`" (R-12) leaves nothing to diagnose a 500 `STORAGE_FAILURE` (permission, disk full, rename failure): the original error is dropped. The owner and the verification stage cannot tell why a write failed. | Decision needed: NDP-2 | arch 4 (`server.ts`), 6, 11 (R-12) |
| F-24 | Operability | Low | Startup and shutdown are unspecified: bind failure (`EADDRINUSE`, invalid port) behaviour; draining the write queue on SIGINT/SIGTERM before exit; the default `dataDir` depends on the current directory, so `npm start` from another folder creates a second, empty shop. | DR-16 | arch 4 (`server.ts`, `config.ts`) |
| F-25 | Correctness | Low | Duplicate-name key is "trimmed, case-insensitive" only. `toLocaleLowerCase` varies by locale (Turkish dotted I) and composed versus decomposed accents (`é`) compare unequal. Any name-keyed plain object breaks on names such as `__proto__` or `constructor`; spreading or merging request JSON risks prototype pollution. | DR-17 | api 6.3; arch 4 (`items.ts`, `validation.ts`) |
| F-26 | Correctness | Low | "Name A to Z, case-insensitive" does not say how to compare. `localeCompare` results depend on the ICU build, so Node 20 and 22 (and Windows) could order accented names differently and make tests flaky. | DR-18 | api R2; arch 4 (`items.ts`) |
| F-27 | Security | Low | Unicode edge cases in text fields: lone surrogates (valid to `JSON.parse`) are written as U+FFFD and break round-trip equality; a name made only of zero-width characters passes "required"; bidirectional override characters can spoof text in pages and receipts. Q20 only requires rejecting control characters (category Cc). | DR-19 (lone surrogates); invisible and bidi characters deferred (D-3) | api 6.3 |
| F-28 | Simplicity | Low | Duplicated state: `Item.id` (`ITM-nnnn`) and `Item.seq` carry the same number; `maxlength` values (80, 40, 500) appear as literals in `pages.ts` HTML, in rule codes and in validators. | DR-20 | arch 5 (`Item`), 4 (`pages.ts`, `validation.ts`); api 3 (R1), 6.2 |
| F-29 | Simplicity | Low | Validation placement differs: architecture 3.1 validates inside the queue; api-design processing order validates before the queue and runs only the duplicate/stock checks inside. Two designs for one rule. | DR-21 | arch 3.1, 3.3; api 2 |
| F-30 | Testability | Low | The receipt content check forbids `undefined`, `null`, `NaN`, `[object Object]` anywhere in the file. A legitimate item named `null` or `NaN` would fail it. | DR-22 | arch 8 (receipt content check) |
| F-31 | Dependency safety | Medium | (a) `tsconfig` uses `@types/node` 26 and the local runtime is Node 26, while `engines` and CI target Node 20 and 22: type-check passes for APIs missing in Node 20. (b) `lib: ES2022` does not type `isWellFormed`, `toSorted` and similar, so the design must not assume them. (c) CI runs `npm test`, `test:integration`, build and audit but not `test:coverage:all`, so the 90% gate (NFR-10) is not enforced there. (d) CI runs on `ubuntu-latest` only, but R-9 (Windows rename) and the owner's platform are Windows. | DR-23 | arch 7, 11 (R-9), 8; toolchain note for planning |
| F-32 | Correctness | Low | Rating averages: computing each item's average by scanning all ratings is O(items x ratings) per search. Ratings are unbounded (each stored, Q12), so a long-lived shop slows search and grows the file. | DR-24 | arch 4 (`ratings.ts`, `items.ts`), 3.2 |
| F-33 | Error handling | Low | Temp-then-rename without `fsync` survives a process crash but not necessarily a power loss on every file system. | Deferred D-1 | arch 11 (R-4) |
| F-34 | Operability | Low | Two instances on different ports sharing one data directory have separate snapshots and a separate queue: lost updates and oversell across processes. The design rejects lock files. | Deferred D-2 (document single instance) | arch 7, 11 |
| F-35 | Security | Low | The client script builds an `<a href>` from the server-supplied `receiptUrl` without checking it. Safe today (server-built from a validated ID), but it is the one place text becomes a URL. | DR-25 | api 8 item 6; arch 4 (`client-script.ts`) |
| F-36 | Correctness | Low | Escaping `.`, `-`, `(`, `)`, `#`, `+` in receipts is safe but makes the plain-text view show backslashes (`Spider\-plant`, `Mr\. Fern`), because FR-14 serves the raw Markdown as plain text. | Accepted A-3 | api 9 |
| F-37 | Correctness | Low | After a successful order the client script does not refresh the row, so the displayed stock is stale until reload. A second order is still rejected correctly (409). | Accepted A-4 | api 3 (R2) |
| F-38 | Error handling | Medium | No requirement covers atomic writes, behaviour on a storage failure mid-order, or integrity under many simultaneous requests (OQ-10). The design implements them, but they are not testable against a requirement. | Decision needed: ODP-5 | requirements 3/4 (new NFRs), arch 3.3, 11 (R-3) |
| F-39 | Dependency safety | Info | No `dependencies` in `package.json`; devDependencies only; audit runs in CI; a unit test guards `dependencies`. Matches NFR-7. | Accepted A-1 | none |
| F-40 | Simplicity | Info | 25 small modules for a small app is more than minimal, but each is single-purpose, pure or an adapter, and maps to a requirement. No module is dead code. | Accepted A-2 | none |

## 4. Proposed fixes (DR-n)

These are clear defects with one reasonable fix. They need no human choice, but they go through the normal gate with the rest of this document. Applied to `architecture.md` and `api-design.md` in the second pass.

| DR | Fixes | Decision | Sections to change |
|---|---|---|---|
| DR-1 | F-1 | `FileSystem.readFile` returns a distinct outcome for "not found" (for example a typed `FileNotFoundError` or `undefined`) versus any other failure. `load()` maps only not-found to "missing, start empty". A file that parses badly or has the wrong shape or unknown `version` is "corrupt, start empty, backup before write". Any other read failure (permission, directory, I/O) is a `StorageError`: the server stays up, every request that needs the data returns 500 `STORAGE_FAILURE`, and nothing is written. Add the read-failure case to the tests. **Amended (code review CR-02):** an unreadable (non-not-found read error) data file makes the server log `LOAD_UNREADABLE`, exit with code 1 and a fixed start-up failure line; it overwrites nothing and creates no backup, and it does not stay up returning 500. | arch 4, 5, 6, 8, 11 (R-5) |
| DR-2 | F-2 | When the data file is missing or corrupt and `data/receipts/` already holds `ORD-nnnn.md` files, `nextOrderSeq` starts at the highest receipt number plus 1 (add `list(directory)` to `FileSystem`). Receipt writes never silently replace a receipt that belongs to a committed order. Test: corrupt file plus existing `ORD-0003.md` gives next order `ORD-0004`. Keeps FR-8 "never reused". Interacts with ODP-4 only for naming. | arch 3.3, 4, 5, 8; api R5, 9 |
| DR-3 | F-3 | CSP becomes `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`. Add a header test that asserts `connect-src 'self'`, and an integration check that the exact CSP string appears on every HTML response, including error pages. | arch 4 (`headers.ts`), 8; api 8 item 7 |
| DR-4 | F-4 | Check control characters (Cc) on the raw submitted string first, then trim, then required/length/duplicate checks. Boundary tests: `"Monstera\n"`, `"\tMonstera"`, `"Monstera\u0000"` all rejected with `no_control_characters`. | api 6.3 (common rules), 6.2; arch 4 |
| DR-5 | F-5 | `getReceipt` first looks the order up in the in-memory snapshot. No order record gives 404 `ORDER_NOT_FOUND`, whatever files exist. Only then is the file read. Order exists but file is unreadable or missing is ODP-5. | api R6; arch 3.3, 4 |
| DR-6 | F-6 | The adapter allows a request only when `Host` is `127.0.0.1:<port>` or `localhost:<port>` (rejects others with the uniform 404 `ROUTE_NOT_FOUND`, so no new status). For R4, R5 and R7, when an `Origin` header is present it must be the same origin, else the same 404. The content-type check stays before any mutation and accepts only `application/json`. No CORS headers are ever sent. Tests: foreign `Host`, foreign `Origin`, `text/plain` POST. | arch 4, 8, 11 (new risk R-13); api 2 |
| DR-7 | F-7 | `parseDatabase` reuses the same validators and patterns as input (name, category, description rules; `ITM-`/`ORD-` ID patterns; integer ranges; no duplicate folded names; counters greater than every used ID). Any failure is "corrupt". Also, `pages.ts` passes every interpolated value through `escapeHtml`, including system IDs, as defence in depth. | arch 4 (`database-parse.ts`, `pages.ts`), 11 (R-10); api 8 items 3-4 |
| DR-8 | F-8 | Whole numbers: `^[0-9]{1,9}$` then range check (leading zeros allowed, value range-checked; JSON numbers must be safe integers). Price: `^[0-9]{1,4}(\.[0-9]{1,2})?$` then at most 100000 cents; no trimming of numeric strings (a leading or trailing space is rejected, as the whole-number rules already say). Order and item IDs: `^ORD-[0-9]{4,12}$`, `^ITM-[0-9]{4,12}$`. Add `[0-9]`, not `\d`, in the spec. Add boundary tests for each. | api 6.2, 6.3, 4, R6; arch 4 (`validation.ts`, `money.ts`) |
| DR-9 | F-9 | One catch-all around the whole request path (router, handler, adapter) maps any throw to a fixed uniform response. A path that cannot be decoded is treated as an unknown route (404 `ROUTE_NOT_FOUND`). Query parsing uses `URLSearchParams` (never throws). `server.ts` installs `unhandledRejection` and `uncaughtException` handlers that return to a safe state or exit non-zero with a fixed message. Test: `GET /receipts/%E0%A4%A` returns 404, process alive. | arch 4, 6, 8; api 2 (notes) |
| DR-10 | F-10 | `node-file-system.ts` may retry `rename` a bounded number of times with a short delay on `EPERM`/`EBUSY`/`EACCES`. It never deletes or truncates the target as a fallback. After the retries it fails with `StorageError`. | arch 4, 11 (R-4, R-9) |
| DR-11 | F-11 | Backup rules: (a) a failed backup copy aborts the save with `StorageError`; (b) backup name is filesystem-safe, for example `shop.json.corrupt` or `shop.json.corrupt-20261216T093000000Z` (no colons), time from the injected `Clock`; (c) the `corrupt` flag is cleared only after the copy succeeds; (d) backup is created once per corrupt start, and the temp file name is fixed and overwritten. Which name scheme is ODP-4. | arch 4 (`database-store.ts`), 9 |
| DR-12 | F-12 | `server.ts` (through the store and receipt store) creates the data directory and `receipts/` at startup (`mkdir` recursive), and again before a write. Receipt writes overwrite. An orphan receipt (data save failed) is removed best effort; a leftover orphan is harmless because of DR-5 and is overwritten by the next order with the same ID. Add tests: first write on an empty store with no `data/`; save failure after receipt write. | arch 3.3, 4, 8, 9 |
| DR-13 | F-13 | Keep the script tiny and test its behaviour: unit tests load its text into `node:vm` with a fake `document` and `fetch` (no new dependencies), covering add, order confirmation with link, error message through `textContent`, and absence of `innerHTML`/`eval`. It counts toward the behavioural test of FR-12, not just a text scan. | arch 4, 8, 11 (R-11) |
| DR-14 | F-14 | Orchestrator corrects `requirements.md` Q13 row to: "Empty query: lists all items with stock above 0 (see FR-5, OQ-7)". Not edited by this review (outside the allowed files). | requirements 2 |
| DR-15 | F-15 | Orchestrator records OQ-1 and OQ-3 as decided (1 decimal place, half up; no thousands separator) in `requirements.md` section 6 and FR-16/FR-20, and logs both in `.claude/memory/decisions.md`. Not edited by this review. | requirements 3, 6 |
| DR-16 | F-24 | `server.ts`: resolve `dataDir` to an absolute path once (default `<cwd>/data`, overridable by environment); a bind failure prints a fixed message to stderr and exits non-zero; SIGINT/SIGTERM stop accepting connections, wait for the write queue to drain, then exit 0. Port must be an integer 1 to 65535, else a fixed config error. | arch 4 (`server.ts`, `config.ts`) |
| DR-17 | F-25 | Duplicate and search key: `trim()`, `normalize('NFC')`, then `toLowerCase()` (locale-independent). Name-keyed lookups use `Map` or `Set`, never plain objects. Handlers build validated objects field by field from known keys; request JSON is never spread, assigned or merged. Tests: names `__proto__`, `constructor`, `toString`; `Café` composed versus decomposed. Stored text stays unchanged (D5). | api 6.3, 12; arch 4 (`items.ts`, `validation.ts`) |
| DR-18 | F-26 | Sort by the folded key (DR-17) compared by code-unit order, ties broken by item ID. No `localeCompare`. | api R2; arch 4 (`items.ts`) |
| DR-19 | F-27 | Reject strings with lone surrogates (implemented with a regex, not `isWellFormed`, because `lib: ES2022`) using rule `no_control_characters` (message wording "must not contain control characters" stays; the rule is documented as covering unpaired surrogates). Invisible-only names deferred (D-3). | api 6.2, 6.3 |
| DR-20 | F-28 | Keep one numeric `seq` per item and format the ID from it (`ITM-` plus padded `seq`), store no separate `id`; or store `id` and derive order from it. One source. Define `NAME_MAX`, `CATEGORY_MAX`, `DESCRIPTION_MAX` constants (`UPPER_SNAKE`) used by validators and `pages.ts` for `maxlength`. | arch 5, 4; api 3 (R1), 6.2 |
| DR-21 | F-29 | One rule everywhere: shape and range validation run before the queue; state checks (duplicate name, item exists, quantity not above stock, ID allocation) run inside the queue on the latest snapshot. Fix architecture 3.1 and 3.3 diagrams to match api 2. | arch 3.1, 3.3 |
| DR-22 | F-30 | The receipt content check scans the fixed template parts and compares item-name cells to the escaped expected name; it uses fixtures that avoid the tokens `null`, `undefined`, `NaN`. Add one separate test for an item named `null`. | arch 8 |
| DR-23 | F-31 | (a) Planning to list Node-20-safe API use and run the integration suite on both Node versions (already in CI matrix); (b) no ES2023+ methods; (c) add `npm run test:coverage:all` to CI (toolchain change, listed for planning, not made here); (d) add a Windows job or document the platform risk for R-9. Version pins in `package.json` are not changed by this review. | arch 7, 8, 11 (R-9); planning |
| DR-24 | F-32 | Build one pass `Map<itemId, {sum, count}>` per search and per page render. Cap the number of stored ratings per item to a documented limit only if the human asks (not proposed). | arch 3.2, 4 (`ratings.ts`) |
| DR-25 | F-35 | The client script writes the link only when `receiptUrl` matches `^/receipts/ORD-[0-9]{4,12}$`; otherwise it shows a fixed text. | api 8 item 6, R2; arch 4 |

## 5. Decision needed (human)

Each item is the human's decision. Do not apply any of them until decided. When decided, each becomes a `DR-n` (reserved numbers shown). The requirements open questions map as: OQ-2 to ODP-2; OQ-5 and OQ-6 to ODP-4; OQ-8 to ODP-7; OQ-9 to ODP-6; OQ-10 to ODP-5; OQ-11 to ODP-8. OQ-1, OQ-3, OQ-4 and OQ-7 are already decided. NDP items are new, found in this review.

### 5.1 Decisions recorded (human accepted all recommendations)

| DR | Item | Decision | Status | Applied to |
|---|---|---|---|---|
| DR-26 | ODP-2 (OQ-2) | NFR-8 is measured as p95 over 100 requests on the seeded dataset (1,000 items, 10,000 orders). CI asserts correctness at capacity (NFR-9) and a loose timing bound (for example 4 times the NFR-8 target); the measured p95 is recorded in `verification.md`. | Decided | arch 8, 12 |
| DR-27 | ODP-4 (OQ-5, OQ-6) | Missing data file: start empty, no backup, file created on first write. Corrupt data file: keep a timestamped, colon-free backup on each corrupt start (name from the injected `Clock`, for example `shop.json.corrupt-20261216T093000000Z`). Never overwrite an earlier backup. | Decided | arch 4, 9, 11, 12 |
| DR-28 | ODP-5 (OQ-10) | Order commit writes the receipt first, then the data file; the orphan receipt is removed best effort (with DR-5 and DR-12 it is harmless). A missing receipt file for a committed order is regenerated from the order record when viewed (no 500). Three new testable requirements are routed to the orchestrator for `requirements.md`: (1) no partial data file (a failed save leaves the previous file); (2) a failed order changes no stock, order or receipt; (3) no negative stock under simultaneous requests. | Decided; requirement numbers assigned by the orchestrator | arch 3.3, 4, 8, 10, 11, 12; api R5, R6 |
| DR-29 | ODP-6 (OQ-9) | A non-JSON API write returns 400 with reason `UNSUPPORTED_MEDIA_TYPE` (not 415), so FR-19 and Q23 stay unchanged. | Decided | arch 6; api 2, 5, 6.1, 10.9 |
| DR-30 | ODP-7 (OQ-8) | The rating control sits on each search result row. R7 is unchanged. | Decided | arch 3.2, 4; api R2 |
| DR-31 | ODP-8 (OQ-11) | A malformed and an unknown receipt ID both return 404 `ORDER_NOT_FOUND` with the same body. | Decided | arch 6; api R6, 5, 10.11 |
| DR-32 | NDP-1 | One small same-origin vanilla client script is allowed (`script-src 'self'`, `textContent` only), plus a `<noscript>` notice on both pages. | Decided | arch 4, 7, 13; api R1, R2 |
| DR-33 | NDP-2 | An injected `Logger` takes only a closed set of event codes (`SAVE_FAILED`, `LOAD_UNREADABLE`, `BACKUP_FAILED`, and, added by code review CR-07, `CORRUPT_DATA_FILE`, logged when the data file is found corrupt at start); `server.ts` writes them to stderr. Never paths, input or causes. | Decided | arch 2, 4, 5, 6, 11 |
| DR-34 | NDP-3 | The item description (escaped, `Not Found` when absent) is added to the receipt; `Order` stores a description snapshot. | Decided | arch 4, 5, 8; api 7.4, 9, 10.10 |
| DR-35 | NDP-4 | NFR-14 is verified by a manual browser checklist (add, search, order, view receipt in Chrome, Edge, Firefox) recorded in `verification.md`, plus automated structural HTML checks. No new dependency. | Decided | arch 8, 10 |
| DR-36 | NDP-5 | No restock path. Accepted and documented: a sold-out plant stays on the Add Item list only and its name stays reserved. | Decided | arch 11, 13; api 12 |

### ODP-2 (OQ-2): how NFR-8 is measured. Reserved DR-26
Affects: performance test in `__tests__/integration` (architecture 8).
- (a) p95 over 100 requests on the seeded dataset (1,000 items, 10,000 orders).
- (b) single-request maximum.
- (c) median over a set of requests.
Recommendation: (a). Because NFR-8 is SHOULD and CI runners are noisy, assert correctness at capacity (NFR-9) in CI, assert timing against a generous bound (for example 4 times the target), and record the measured p95 in `verification.md`.

### ODP-4 (OQ-5, OQ-6): missing file and `.corrupt` backup policy. Reserved DR-27
Affects: `database-store.ts` (architecture 4, 9). Consider DR-2 and DR-11 together.
- Missing file: (a) start empty, no backup, file created on first write; (b) start empty and create the file immediately.
- Backup on later corrupt starts: (c) overwrite one `shop.json.corrupt`; (d) keep each, with a timestamp name (colon-free, from `Clock`); (e) keep the first and skip new ones.
Recommendation: (a) and (d). Overwriting (c) can destroy the only copy of earlier data. Cost of (d): one extra file per corrupt start, which is negligible.

### ODP-5 (OQ-10): mid-order storage failure, atomic writes, integrity. Reserved DR-28
Affects: `shop-service.ts`, `database-store.ts`, `receipt-store.ts`, requirements (new NFRs).
- (a) Receipt first, then data file; orphan removed best effort (current design).
- (b) Data file first, then receipt; on receipt failure return 500 although the order is committed.
- (c) Data file first, then receipt; a missing receipt is regenerated from the order record when viewed.
Recommendation: (a), with DR-5 (receipt served only for committed orders) and DR-12 (overwrite semantics), so an orphan is harmless and no committed order lacks a receipt. For a committed order whose file was later deleted by hand, regenerate from the order record on view (a small addition from option c, since `renderReceipt` is pure) instead of returning 500. Whichever is chosen, add testable requirements through the orchestrator: (1) the data file is never partially written (a failed save leaves the old file); (2) a failed order changes no stock, order or receipt; (3) simultaneous requests never produce a negative stock. `architecture-principles.md` is not a requirements source, so this needs the human's confirmation.

### ODP-6 (OQ-9): non-JSON API write. Reserved DR-29
Affects: `handlers.ts`, `errors.ts`, `error-mapping.ts`, api 2, 5, 10.9.
- (a) 415 `UNSUPPORTED_MEDIA_TYPE` (needs FR-19 and Q23 amended to allow 415).
- (b) 400 with reason `UNSUPPORTED_MEDIA_TYPE` (keeps FR-19's closed status list).
- (c) accept form encoding too (weakens NFR-4 and the CSRF defence in DR-6).
Recommendation changed from `architecture.md`: (b), because FR-19 and Q23 list the allowed statuses and 415 is not among them (F-16). Choose (a) only if the human is willing to amend FR-19. Not (c).

### ODP-7 (OQ-8): where rating is submitted. Reserved DR-30
Affects: `pages.ts`, `client-script.ts` (api R2); R7 is unchanged.
- (a) a rating control on each search result row.
- (b) on the Add Item list rows.
- (c) a separate rating page.
- (d) both (a) and (b).
Recommendation: (a). Stock-0 items cannot be rated from search, but they never come back (no edit, F-19) and their average is never shown, so the gap has no visible effect (F-18). The API still accepts a rating for any existing item.

### ODP-8 (OQ-11): malformed or unknown receipt ID. Reserved DR-31
Affects: `validation.ts`, `receipt-store.ts`, `router.ts`, api R6.
- (a) malformed and unknown both 404 with the same body.
- (b) malformed 400, unknown 404.
Recommendation: (a). Same body, nothing revealed about the pattern, and the check runs before any path is built (NFR-5). With DR-5, unknown also means "no order record".

### NDP-1: confirm the client script (F-17). Reserved DR-32
Affects: architecture 7, 13; api 3; NFR-14 reading.
- (a) One small same-origin vanilla script (`script-src 'self'`, `textContent` only), plus a `<noscript>` notice (current design).
- (b) No script: forms post `application/x-www-form-urlencoded` to server-rendered handlers. Needs NFR-4 narrowed and OQ-9 option (c), and weakens CSRF defence.
- (c) Inline script. Rejected, needs `unsafe-inline`.
Recommendation: (a). A vanilla script is not a framework, and this keeps JSON-only writes. Confirm that "plain accessible HTML, no JS frameworks" (Q28) allows it.

### NDP-2: diagnostics for storage failures (F-23). Reserved DR-33
Affects: `server.ts`, a new injected `Logger` type, architecture 6, 11 (R-12).
- (a) No logging at all (current design).
- (b) An injected `Logger` with one method taking only a closed set of event codes (for example `SAVE_FAILED`, `LOAD_UNREADABLE`, `BACKUP_FAILED`), written by `server.ts` to stderr; never paths, input or causes.
- (c) Log the cause text to stderr. Rejected, can contain paths.
Recommendation: (b). It respects `coding.md` (no `console.log` in `src/`) and `security.md` (no paths or input), and gives the owner something to act on.

### NDP-3: `Not Found` in receipts (F-20). Reserved DR-34
Affects: `receipt.ts`, `types.ts` (`Order`), api 9.
- (a) Add the item description (optional) to the receipt, escaped, with `Not Found` when absent. `Order` stores a description snapshot. Adds one row, still within FR-13 ("containing").
- (b) Keep the receipt as is; render values through a helper `valueOrNotFound` and unit-test the helper only.
- (c) Declare the rule not applicable to receipts, documented here.
Recommendation: (a), because it makes the rule real and testable end to end; the escaping path is the same one already tested. If the human prefers a minimal receipt, (b).

### NDP-4: how NFR-14 is verified (F-21). Reserved DR-35
Affects: requirements traceability (NFR-12), `verification.md`, test plan.
- (a) A manual smoke checklist (add, search, order, view receipt) run in Chrome, Edge and Firefox, with results in `verification.md`, plus automated structural HTML checks.
- (b) Add a browser automation dev dependency (large download, wider audit surface).
Recommendation: (a). The traceability row for NFR-14 then cites the checklist, which NFR-12 needs to allow.

### NDP-5: no restock path (F-19). Reserved DR-36
Affects: requirements 5, api R2; documentation only.
- (a) Accept and document the limitation: a sold-out plant stays on the Add Item list only; its name stays reserved.
- (b) Allow re-adding a sold-out name as a restock (changes FR-3).
- (c) Add edit or restock (reverses Q2, scope change).
Recommendation: (a). It follows the human's earlier answers (Q2, Q3, OQ-7). The point is that the owner should confirm it knowingly.

## 6. Accepted and deferred

### Accepted
- A-1 (F-39): no runtime dependencies; dev dependencies only; audit in CI. No change.
- A-2 (F-40): module count is acceptable; each module is single-purpose and traced.
- A-3 (F-36): receipts escape the full Markdown punctuation set, so the plain-text view shows backslashes before characters such as `-` and `.`. Safe over pretty.
- A-4 (F-37): the search row does not refresh stock after an order; the server remains authoritative (409).
- A-5: reads use the immutable snapshot outside the queue, so a read during an order sees the old or new state, never a mix. Correct.
- A-6: the write queue plus validation inside the queue is sufficient for FR-10; no defect found in the core oversell path.
- A-7: whole-file rewrite is adequate for 1,000 items and 10,000 orders (a few MB), reads served from memory.
- A-8: error body construction from closed field and rule lists is sufficient for FR-19 and NFR-6. Test with names `<script>` and with a 10 KB input.

### Deferred
- D-1 (F-33): `fsync` of the temp file and directory before rename. Process-crash safety is enough for a single-owner local app; revisit if the data file is ever on removable storage.
- D-2 (F-34): single process per data directory. Document in the README (planning). A lock file is rejected for now (stale lock failure modes, architecture 7).
- D-3 (F-27): invisible-only names (zero-width characters) and bidirectional override characters are not rejected. Q20 requires control characters only; revisit if the owner wants stricter names.
- D-4: no cap on the number of ratings (Q12 says each is stored); DR-24 removes the performance cost.
- D-5: search term `q` has no separate length limit (api D2). Bounded by Node's header limit; harmless.

## 7. Contradiction and untestable-requirement check (summary)

| Item | Result |
|---|---|
| Q13 "empty query lists all" vs FR-5 | Contradiction in the requirements log; design already follows FR-5 (F-14, DR-14) |
| Client script vs Q28 / NFR-14 | Not a contradiction if "framework" means a framework; needs human confirmation (F-17, NDP-1) |
| Stock-0 rating gap | No visible effect (F-18, ODP-7) |
| 415 vs FR-19 closed status list | Contradiction (F-16, ODP-6) |
| OQ-1 and OQ-3 decided in architecture but listed open in requirements | Stale requirements (F-15, DR-15) |
| Validation inside or outside the queue | Two descriptions of one rule (F-29, DR-21) |
| FR-13/`plant-shop.md` `Not Found` in receipts | Vacuous, untestable as designed (F-20, NDP-3) |
| NFR-14 browsers | Untestable by Vitest (F-21, NDP-4) |
| NFR-8 timing | Method open; flaky if hard (F-22, ODP-2) |
| NFR-10 coverage and NFR-13 matrix | Enforced only partly in CI (F-31, DR-23) |
| FR-18 "corrupt backup" vs unreadable file | Not equivalent; fixed by DR-1 (F-1) |
| Sold-out items cannot be restocked | Consequence of Q2, Q3 and OQ-7 (F-19, NDP-5) |

## 8. Next step

1. Done: the orchestrator relayed section 5 and the human accepted every recommendation (DR-26 to DR-36).
2. Done: `architecture.md` and `api-design.md` updated for DR-1 to DR-13, DR-16 to DR-25 and DR-26 to DR-36, each with a change log citing each `DR-n`.
3. Requirements errata DR-14 and DR-15, and the new NFRs from ODP-5, are for the orchestrator to apply to `requirements.md`; this review does not edit that file.
4. Toolchain items in DR-23 (coverage in CI, Windows job) go to `impl-plan.md`.
