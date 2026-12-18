# LEAF-001 Code Review

Stage: code-review. Scope: the working tree (nothing is committed): `src/**`, `__tests__/**`, `.github/workflows/nodejs.yml`, `README.md`, `package.json`. Reviewed against `requirements.md`, `architecture.md`, `api-design.md`, `design-review.md` (DR-1 to DR-36), `impl-plan.md`, `test-cases.md`, `development-report.md` and `.claude/rules/*.md`. No production code or tests were edited.

## 1. Verdict

**APPROVE WITH FIXES.**

The implementation is solid. Every output path is escaped, input validation and caps match the requirements, writes are serialised and atomic, corrupt and missing data files are handled, receipt paths are contained, and no error body leaks input or paths. There are no Critical findings. One High finding (CR-01) means the Node 20 CI job will very likely fail, which breaks NFR-13 and AGENTS.md "CI tests Node 20.x and 22.x". Two Medium findings (CR-02, CR-03) are a deviation from DR-1 and a testing gap hidden by the `server.ts` coverage exclusion. The rest are Low or Info.

**Update: fixes applied.** The human's decisions were implemented (see section 8 and `development-report.md` "Code-review fixes"). Re-run results: lint, prettier:check, check-types and build exit 0; 174 unit and 49 integration tests passed (223 with coverage); 98.85% lines and 98.24% branches; `npm audit` 0 vulnerabilities. The review text below is the original and is unchanged.

Findings by severity: Critical 0, High 1, Medium 2, Low 7, Info 6 (16 total).

Findings that need a human decision (not decided here): CR-01, CR-02, CR-03 (scope), CR-05, CR-06, CR-07.

## 2. Evidence (commands run at review time, Node 26.15.0 locally)

| Check | Result |
|---|---|
| `npm run lint` | exit 0 |
| `npm run prettier:check` | exit 0 |
| `npm run check-types` | exit 0 |
| `npm run build` | exit 0 |
| `npm run test:coverage:all` | 32 files, 219 tests passed; 98.85% lines, 98.24% branches, 98.88% statements (thresholds 90/90 met); measured p95 search 3.2 ms, page 16.2 ms |
| `npm audit --audit-level=high` | 0 vulnerabilities |
| `npm ls --depth=0` | 8 dev dependencies only (`@eslint/js`, `@types/node`, `@vitest/coverage-v8`, `eslint`, `prettier`, `typescript`, `typescript-eslint`, `vitest`); no `dependencies` key in `package.json` |
| `.only` / `.skip` / `.todo` in `__tests__` | none (also enforced by TC-195/TC-196) |
| `console.`, `process.` outside `src/server.ts`, `any`, `eslint-disable`, `@ts-ignore`, `as unknown` in `src` | none (one match is a comment word in `types.ts:72`) |
| Node 20 and 22 | not run locally (only Node 26 is installed); see CR-01 |
| Live hostile-input probe against a running server | not run: the sandbox policy denied starting a server process. Hostile cases were reviewed statically and through the existing tests (TC-172 to TC-178) |

## 3. Checklist (7 areas)

| Area | Result | Evidence |
|---|---|---|
| Correctness | Pass, with CR-02 | All 20 FR and 18 NFR trace to code and tests (section 6). Money is integer cents (`money.ts`), total is `price * quantity` (`orders.ts`), average rating is half-up via integer arithmetic (`ratings.ts` `averageRating`, checked: `floor((20*sum+count)/(2*count))` equals round-half-up of 10*average). Oversell check runs inside the queue on the latest snapshot (`shop-service.ts:52-70`). One DR deviation: DR-1 (CR-02). |
| Security | Pass, with CR-04, CR-11 | XSS: every dynamic value in `pages.ts` passes `escapeHtml` (names, categories, descriptions, query echo, title, error message, IDs); numbers use `String()`; JSON and receipts are served with `nosniff` and a non-HTML type; the client script uses `textContent` and a regex-checked `receiptUrl` (`client-script.ts`). CSP matches DR-3 and is on every HTML response including error pages. Host allow-list plus same-origin check on non-GET plus JSON-only content type blocks DNS rebinding and cross-site writes (`http-adapter.ts:70-85`, `handlers.ts:mediaType`). Receipt IDs are matched by `^ORD-[0-9]{4,12}$` before any path is built, then a containment check (`receipt-store.ts`). Bind is fixed to `127.0.0.1` (`config.ts` `LISTEN_HOST`). No secrets; `.env*` not touched. |
| Error Handling | Pass, with CR-02, CR-10 | Single catch-all in the adapter and handler; undecodable path gives 404; unknown errors map to fixed 500 (`error-mapping.ts`); missing data file starts empty with no backup; corrupt file starts empty and is backed up before the first save, with a colon-free timestamped name, and a failed backup aborts the save (`database-store.ts`); receipt first then data file, with best-effort cleanup (`shop-service.ts`); rename retry never deletes the target (`node-file-system.ts`). `unhandledRejection` and `uncaughtException` exit with a fixed message. |
| Test Coverage | Pass, with CR-03, CR-09 | 98.85% lines and 98.24% branches. Happy paths, `Not Found` description (TC-18, TC-69, TC-82, TC-95, TC-124, TC-185), `No ratings yet`, `No plants found`, boundaries, hostile text, 50 simultaneous orders on both fake and real file systems (TC-109, TC-120), corrupt file, failed save, failed receipt write. Gap: `server.ts` is excluded from coverage and its startup and shutdown behaviour is barely tested (CR-03). |
| Code Clarity | Pass | Small pure functions with intention-revealing names; closed unions with `never` defaults; one comment block (`types.ts` `FileSystem` contract). `commit(change, beforeSave, afterFailedSave)` in `shop-service.ts` is the densest spot but is readable. |
| DRY Principle | Pass, with CR-08 | Limits, patterns and ID formatting are single-sourced in `validation.ts`; stored data is re-validated with the same validators (`database-parse.ts`). Small duplicates in CR-08. |
| Dependency Safety | Pass, with CR-01 | `npm audit` clean; no runtime dependencies; no dependency added beyond the scaffold. But the pinned `vitest` 5.1.2 declares `engines.node` `^22.12.0 || ^24.0.0 || >=26.0.0`, which excludes Node 20 (CR-01). |

## 4. Findings

Fix class: `code` = production change; `test` = test change; `config` = toolchain or CI; `doc` = artifact change; `decision` = human must choose first.

| ID | Area | Severity | Location | Scenario and evidence | Recommended fix | Fix class |
|---|---|---|---|---|---|---|
| CR-01 | Dependency Safety | High | `package.json:6-8,19-27`; `.github/workflows/nodejs.yml:14-16`; AGENTS.md "CI tests Node 20.x and 22.x"; NFR-13 | `vitest@5.1.2` has `engines.node: ^22.12.0 || ^24.0.0 || >=26.0.0` (read from `node_modules/vitest/package.json`). The `build` job runs `npm test` on `20.x`; it will warn on install and is very likely to fail at runtime. `engines.node` in `package.json` says `>=20`, which is therefore false for the test toolchain. Local verification was done on Node 26 only, so this has not been observed directly. `eslint@10` needs `^20.19.0` on the 20 line. | Either pin a vitest version that supports Node 20 and confirm the matrix passes, or drop `20.x` from the matrix and update `engines`, AGENTS.md, NFR-13 and the memory notes. Prove it by running the matrix. | config + decision |
| CR-02 | Correctness / Error Handling | Medium | `src/server.ts:80-89` (`STARTUP_FAILED`); design-review DR-1; architecture 4 `database-store.ts` | DR-1 says an unreadable (not missing, not corrupt) data file leaves "the server stays up, every request that needs the data returns 500 `STORAGE_FAILURE`, nothing is written". The code instead exits the process with code 1 and the fixed line `STARTUP_FAILED`. Data is never overwritten, so it is safe, but it is not the approved behaviour and no test checks either behaviour (`server.ts` is excluded). | Human picks: (a) accept the exit-on-unreadable behaviour and amend DR-1/architecture and `test-cases.md`; or (b) implement DR-1 as written and add a test. Add a startup test for whichever is chosen. | decision |
| CR-03 | Test Coverage | Medium | `__tests__/vitest.config.ts:12` (`exclude: ['src/server.ts']`); `__tests__/integration/startup.test.ts` (TC-179 to TC-181 only); `src/shop-service.ts:114` (`drain`, uncovered) | The 90% gate excludes the one file that holds DR-9 (`unhandledRejection`, `uncaughtException`), DR-16 (invalid `PORT` exit, bind failure exit, SIGINT/SIGTERM drain then exit 0) and DR-33 (log lines). The startup test only checks loopback binding, restart persistence and `.gitignore`. Nothing starts the server with a bad `PORT`, an occupied port or an unreadable data file, or sends a termination signal. On Windows `child.kill()` is a hard kill, so graceful shutdown cannot be tested the same way. The reported 98.85% therefore overstates how well the process wiring is covered. | Add startup tests that spawn the built server with `PORT=abc` and an occupied port and assert exit code 1 and the fixed message. Test shutdown on POSIX or document it as manual in `verification.md`. Keep the exclusion only if the manual coverage is recorded. | test (scope is a decision) |
| CR-04 | Security / Compatibility | Low | `src/http-adapter.ts:79-81` | The Host allow-list is an exact, case-sensitive match on `127.0.0.1:<port>` and `localhost:<port>`. Host names are case-insensitive, so `Host: LOCALHOST:3000` or a trailing-dot form gets the 404 page. The listener is IPv4 only, so `http://localhost:<port>` may try `::1` first on some systems. Not a vulnerability (it fails closed); it is a usability edge. | Lower-case the Host value before comparing; mention in README that `127.0.0.1` is the supported address. | code |
| CR-05 | Error Handling | Low | `src/node-file-system.ts:25` (`writeFile`), `src/database-store.ts:66-67` | The temp file is written and renamed with no `fsync`. NFR-16 (a failed save leaves the file unchanged) holds, but after a power loss some file systems can expose a zero-length `shop.json` after the rename. That is read as corrupt, so the shop starts empty (the earlier content is lost, and only the zero-length file is backed up). | Human decides whether this is acceptable for a local single-owner shop. If not, write through a file handle and `sync()` before the rename. | decision + code |
| CR-06 | Correctness / Usability | Low | `src/validation.ts:51-59,83-91`; `src/pages.ts:36-37` (`<textarea>`) | The Description field is a multi-line `<textarea>`, but a newline is a control character and is rejected, so pressing Enter gives "must not contain control characters". This follows FR-2 and Q20 literally, but it will surprise the owner. A whitespace-only description containing a newline gives the control-character error and not "treated as missing". | Human decides: keep as specified (and use a single-line `<input>`), or allow `\n` in description and escape it in HTML and receipts. | decision |
| CR-07 | Error Handling / Dead code | Low | `src/types.ts:41`, `src/database-store.ts:79-85` | `LoadResult.corrupt` is returned but never read in `src` (only tests read it). A corrupt file is also not logged: only `LOAD_UNREADABLE`, `SAVE_FAILED` and `BACKUP_FAILED` exist (DR-33 closed set), so the owner sees an empty shop with no message on stderr until the first save writes the backup. | Either remove the field, or use it for a new `LOAD_CORRUPT` log code (needs the closed set in DR-33 widened, so the human confirms). | code + decision |
| CR-08 | DRY | Low | `src/receipt.ts:5` and `src/pages.ts:7` (`NOT_FOUND_TEXT` twice); `src/handlers.ts:94-97` (hard-coded script headers, `'nosniff'` literal also in `headers.ts:1`); `src/error-mapping.ts:11-31` and `:56-72` (two parallel switches over the same reasons); `src/http-adapter.ts:55-56` (both branches of the ternary are `Buffer.from(...)`) | Small duplicates. A change to the missing-field text must be made twice; a new asset type would copy the header literals. | Export one `NOT_FOUND_TEXT`; add `scriptHeaders()` to `headers.ts`; simplify the ternary. | code |
| CR-09 | Test Coverage | Low | `__tests__/unit/orders.test.ts:71` (bare `toThrow()`); `__tests__/integration/shop-service.test.ts` TC-120 (`toBeLessThanOrEqual(stock)` followed by `toBe(stock)`); `__tests__/unit/package-guard.test.ts` | Weak assertions: a bare `toThrow()` passes for any error (including a typo); the `<=` check is redundant. These do not hide a bug today. No test sends a lower-case or mixed-case `Host`, and none covers a corrupt-file start followed by a restart without any write. | Tighten to `toThrow(InsufficientStockError)`; drop the redundant line; add the two missing cases with CR-04. | test |
| CR-10 | Error Handling | Low | `src/shop-service.ts:56-60` (`beforeSave` outside the `try`), `src/receipt-store.ts:62-68` | If the receipt write fails part-way, `afterFailedSave` is not called, so a partial `ORD-nnnn.md` can remain. It is harmless (a receipt is served only when the order exists, DR-5; the next order with that ID overwrites it), but `highestNumber()` counts it after a later corrupt or missing data file and skips an ID. The receipt write itself is not atomic. | Optional: call the cleanup for a failed receipt write too, or accept and document. | code (optional) |
| CR-11 | Security | Info | `src/escape.ts:10` | `escapeMarkdown` does not escape `:`, `/`, `@`. Because `.` is escaped, most auto-links break, but a viewer with GFM auto-linking could still turn a name such as `http://localhost` into a link. The receipt is served as `text/plain`, so this applies only if the owner opens the file in a Markdown viewer. | None required; could be noted in README. | doc |
| CR-12 | Performance / Capacity | Info | `src/shop-service.ts`, `src/database-store.ts:66`, `src/router.ts:33` | No cap on items, orders or ratings (D-4 accepted); each write rewrites the whole pretty-printed JSON file (verified at 1,000 items and 10,000 orders by TC-192); the search query has no length cap but is bounded by Node's header-size limit. | None. Revisit if capacity grows. | none |
| CR-13 | Reliability | Info | `src/database-store.ts:19`, `README.md` Limits | Fixed temp file name and no lock: two servers on one data directory can lose writes. Already documented in the README. | None. | none |
| CR-14 | Correctness | Info | `src/validation.ts:109-123` | Whole-number fields accept JSON numbers such as `1e1` (becomes 10) and `2.0`, while `price` accepts only strings. Still range-checked and safe; inconsistent but documented in api-design (price). | None. | none |
| CR-15 | Dependency Safety | Info | `.github/workflows/nodejs.yml:31-43` | The `windows` job runs Node 22 only and omits `prettier:check`, coverage and audit. Meets DR-23(d). | None. | none |
| CR-16 | Review limit | Info | n/a | A live hostile-input probe was blocked by the sandbox policy, so the review of hostile names (`__proto__`, `constructor`, HTML, Markdown, control characters), huge numbers, oversize bodies, foreign Host/Origin and corrupt files rests on static reading and on the existing tests (TC-29, TC-30, TC-75, TC-76, TC-94, TC-128, TC-172 to TC-178, TC-109, TC-120, TC-53 to TC-58, TC-112, TC-117). | `verification.md` should run these against a live server. | none |

## 5. Attempted breakages (static and test-based)

| Attack | Outcome | Basis |
|---|---|---|
| Item name `<img src=x onerror=alert(1)>`, `**x**`, `a\|b` | Escaped in HTML (`escapeHtml`) and receipt (`escapeMarkdown`, includes `\|`); stored unchanged | `pages.ts`, `receipt.ts`, TC-94, TC-173, TC-186 |
| Name `__proto__`, `constructor`, JSON body with own `__proto__` key | Read with `Object.hasOwn`; duplicate lookup uses folded strings, not object keys | `validation.ts` `ownValue`, TC-29, TC-30 |
| Price `1000.01`, `1e2`, `5.123`, `$5`, JSON number | Rejected by `^[0-9]{1,4}(\.[0-9]{1,2})?$` and the 100000-cent cap | `money.ts`, TC-11, TC-12 |
| Quantity `99999999999999999999`, `21`, `1.5` | Rejected (9-digit pattern then range) | `validation.ts` `parseWholeNumber`, TC-25, TC-86 to TC-89 |
| 50 simultaneous orders for stock 10 | Exactly 10 succeed, final stock 0, 10 receipts, rest get 409 | `write-queue.ts`, TC-109, TC-120 |
| Receipt IDs `../x`, `%2e%2e`, `%E0%A4%A`, `ORD-1` | Same 404 body; path built only from a pattern-checked ID and contained | `router.ts`, `receipt-store.ts`, TC-141, TC-177, TC-190 |
| Corrupt data file; zero-byte file; unknown version; duplicate item names in file | Treated as corrupt, start empty, backup on first save, order IDs continue after the highest receipt | `database-parse.ts`, TC-53 to TC-58, TC-122 |
| Body over 10 KB (declared and chunked); `text/plain`; foreign `Origin` or `Host` | 413 (with `Connection: close`), 400 `UNSUPPORTED_MEDIA_TYPE`, 404 | `http-adapter.ts`, `handlers.ts`, TC-174, TC-176 |
| Error bodies | Fixed templates; validation messages name the field and rule only | `errors.ts`, `error-mapping.ts`, TC-175 |

## 6. Design-review items not fully implemented

| DR | Status |
|---|---|
| DR-1 | Partly: unreadable data file exits the process instead of serving 500 (CR-02) |
| DR-16 | Implemented in `server.ts` (absolute data dir, bind failure exit 1, SIGINT/SIGTERM drain). Config part tested (TC-33 to TC-35); bind failure and shutdown not tested (CR-03) |
| DR-23(a) | Not met: the toolchain does not support Node 20 (CR-01) |
| DR-35 | Manual browser checklist (TC-201) is for the testing stage |
| All others (DR-2 to DR-15, DR-17 to DR-22, DR-24 to DR-34, DR-36) | Implemented; each has at least one test (see `test-cases.md` section 4) |

## 7. Traceability: requirement to code and tests

Tests are `TC-n` ids from `test-cases.md`; every id except TC-197 to TC-204 appears in a test name under `__tests__/`. TC-197 to TC-204 are command, CI or manual checks. The same test list is in the "Test(s)" column of `requirements.md` section 7.

| Req | Code | Tests |
|---|---|---|
| FR-1 | `validation.ts` `validateNewItem`, `items.ts` `addItem`, `shop-service.ts` `addItem`, `handlers.ts` `handleCreateItem`, `client-script.ts` | TC-72, TC-99, TC-133, TC-148, TC-162, TC-180 |
| FR-2 | `validation.ts`, `money.ts` `parsePriceToCents` | TC-11, TC-12, TC-15 to TC-24, TC-27, TC-30, TC-73, TC-74, TC-100, TC-163 |
| FR-3 | `items.ts` `addItem`, `validation.ts` `foldName`, `errors.ts` `DuplicateNameError` | TC-29, TC-75, TC-76, TC-154, TC-164 |
| FR-4 | `items.ts` `listItems`, `pages.ts` `renderAddItemPage` | TC-77, TC-123, TC-155, TC-162 |
| FR-5 | `items.ts` `searchItems` | TC-29, TC-78, TC-79, TC-80, TC-142, TC-155, TC-165 |
| FR-6 | `pages.ts` `resultRow`, `ratings.ts` `formatAverage` | TC-18, TC-69, TC-82, TC-124, TC-165 |
| FR-7 | `pages.ts` `renderSearchPage` | TC-81, TC-125, TC-165 |
| FR-8 | `orders.ts` `placeOrder`, `validation.ts` `formatOrderId`, `shop-service.ts` | TC-51, TC-58, TC-84, TC-90, TC-101, TC-115, TC-122, TC-152, TC-166 |
| FR-9 | `validation.ts` `validateQuantity`, `orders.ts` | TC-25, TC-86 to TC-89, TC-114, TC-153, TC-167 |
| FR-10 | `write-queue.ts`, `shop-service.ts` `commit` | TC-36, TC-37, TC-102, TC-121, TC-168 |
| FR-11 | `orders.ts` | TC-85, TC-166, TC-183 |
| FR-12 | `client-script.ts` `showOrderPlaced`, `handlers.ts` `handleCreateOrder` | TC-131, TC-134, TC-135, TC-152, TC-166 |
| FR-13 | `receipt.ts`, `receipt-store.ts`, `escape.ts` | TC-9, TC-10, TC-49, TC-91, TC-93 to TC-95, TC-98, TC-181, TC-182 to TC-186, TC-191 |
| FR-14 | `router.ts`, `shop-service.ts` `getReceipt`, `handlers.ts` `handleReceipt` | TC-50, TC-106 to TC-108, TC-141, TC-156, TC-157, TC-169, TC-188 |
| FR-15 | `ratings.ts` `addRating`, `validation.ts` `validateRatingInput` | TC-26, TC-67, TC-71, TC-111, TC-131, TC-137, TC-158, TC-170 |
| FR-16 | `ratings.ts` `averageRating`, `formatAverage` | TC-68, TC-82, TC-111, TC-126, TC-170 |
| FR-17 | `database-store.ts`, `database-parse.ts`, `node-file-system.ts` | TC-35, TC-42, TC-44, TC-47, TC-61, TC-63, TC-99, TC-110, TC-115, TC-116, TC-180 |
| FR-18 | `database-store.ts` `load`, `backupCorruptFile`; `receipt-store.ts` `highestNumber` | TC-39, TC-44 to TC-46, TC-53 to TC-58, TC-64, TC-65, TC-112, TC-117 |
| FR-19 | `errors.ts`, `error-mapping.ts`, `http-adapter.ts` `toHttpErrorResponse` | TC-1, TC-3 to TC-6, TC-27, TC-32, TC-139, TC-140, TC-147, TC-149, TC-150, TC-160, TC-161, TC-163, TC-174, TC-175, TC-178 |
| FR-20 | `money.ts` `formatCents` | TC-13, TC-14, TC-96, TC-123, TC-127, TC-162, TC-171, TC-189 |
| NFR-1 | `escape.ts`, `pages.ts`, `client-script.ts` | TC-7, TC-8, TC-94, TC-128, TC-136, TC-173, TC-186 |
| NFR-2 | `headers.ts` | TC-31, TC-32, TC-156, TC-159, TC-172 |
| NFR-3 | `config.ts` `LISTEN_HOST`, `server.ts`, `http-adapter.ts` `isAllowedRequest` | TC-33, TC-34, TC-145, TC-146, TC-176, TC-179 |
| NFR-4 | `http-adapter.ts` `readBody`, `handlers.ts` `parseJsonObject` | TC-6, TC-133, TC-138, TC-143, TC-144, TC-149, TC-151, TC-174 |
| NFR-5 | `receipt-store.ts` `receiptPath`, `isContained`; `validation.ts` `isOrderId` | TC-28, TC-48, TC-141, TC-177, TC-190 |
| NFR-6 | `errors.ts`, `error-mapping.ts`, fixed server messages | TC-1, TC-2, TC-4, TC-5, TC-62, TC-97, TC-132, TC-160, TC-161, TC-175, TC-184, TC-187 |
| NFR-7 | `package.json` | TC-194; TC-197 (audit clean at review) |
| NFR-8 | `ratings.ts` (one pass), `items.ts` | TC-70, TC-83, TC-193; TC-203 manual |
| NFR-9 | whole app | TC-83, TC-192 |
| NFR-10 | `__tests__/vitest.config.ts` | TC-198 (98.85% / 98.24% at review; see CR-03 on the `server.ts` exclusion) |
| NFR-11 | `package.json` scripts | TC-199 (all exit 0 at review) |
| NFR-12 | `__tests__/unit/no-only-skip.test.ts` | TC-195, TC-196 |
| NFR-13 | `.github/workflows/nodejs.yml` | TC-200 (at risk, CR-01) |
| NFR-14 | `pages.ts`, `client-script.ts` | TC-130; TC-201 manual (testing stage) |
| NFR-15 | `pages.ts` labels | TC-129; TC-202 manual (testing stage) |
| NFR-16 | `database-store.ts` `writeAtomically`, `node-file-system.ts` `renameWithRetry` | TC-40, TC-41, TC-43, TC-59, TC-60, TC-66, TC-113, TC-118 |
| NFR-17 | `shop-service.ts` `commit` | TC-52, TC-103 to TC-105, TC-119 |
| NFR-18 | `write-queue.ts`, `orders.ts` | TC-36, TC-38, TC-92, TC-109, TC-120 |

## 8. Finding status

Original status at review time: all findings open. Resolutions below were recorded after the human's decisions; the findings text in section 4 is unchanged.

| ID | Status | Resolution |
|---|---|---|
| CR-01 | Resolved | `vitest` and `@vitest/coverage-v8` pinned to 4.1.12 (engines accept Node 20, 22, 24+); `package.json` engines set to `>=20.19.0` (real toolchain floor). Node 20 was not run locally; the CI matrix is the proof. |
| CR-02 | Resolved | DR-1 and architecture amended to match the code (unreadable data file exits with code 1, nothing overwritten). |
| CR-03 | Partly resolved | TC-206 (invalid `PORT`) and TC-207 (occupied port) added. Graceful shutdown stays a manual check for `verification.md`. |
| CR-04 | Open, accepted | No change required. |
| CR-05 | Accepted | No `fsync`; accepted and documented in README. |
| CR-06 | Resolved | Description is now a single-line input. |
| CR-07 | Resolved | `CORRUPT_DATA_FILE` log event added (TC-205). |
| CR-08 | Open, accepted | No change required. |
| CR-09 | Open, accepted | No change required. |
| CR-10 | Open, accepted | No change required. |
| CR-11 to CR-16 (Info) | Open, accepted | No change required. |
