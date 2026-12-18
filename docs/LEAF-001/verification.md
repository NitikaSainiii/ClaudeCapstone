# LEAF-001 Verification

Stage: testing (stage 10). Date: 2026-12-16. Skill: `verify-plant-shop`, full mode.
Environment: Windows 11, Node 26.15.0 (the only Node installed), working tree of branch `capstone2-claude`, **nothing committed**.
Every result below comes from a command run in this stage. Output is quoted from the saved runs; lines were trimmed only where noted. No production code or test was edited.

## 1. Verdict

**Automated checks: PASS** (every command exits 0, 223 tests pass, coverage 98.85% lines and 98.24% branches against a 90% gate, audit clean, clean-copy run passes, receipt content check passes, live smoke run and hostile-input probes pass).

**Not yet verified (human or CI must do):** Node 20 and 22 and the Windows CI job (NFR-13), the browser checklist TC-201/TC-202 (NFR-14, NFR-15), TC-204 README reading by the human, and graceful SIGINT/SIGTERM shutdown (CR-03). So the stage is **PASS with manual items outstanding**, not a full sign-off. See section 8.

## 2. Gate commands (full mode, working tree)

| # | Command | Exit | Key output |
|---|---|---|---|
| 1 | `npm run lint` | 0 | `eslint src __tests__ --no-error-on-unmatched-pattern`, no findings, no warnings |
| 2 | `npm run prettier:check` | 0 | `All matched files use Prettier code style!` |
| 3 | `npm run check-types` | 0 | `tsc --noEmit`, no output |
| 4 | `npm run build` | 0 | `tsc -p tsconfig.build.json`, no output; `build/server.js` exists |
| 5 | `npm test` (unit) | 0 | `Test Files  24 passed (24)`, `Tests  174 passed (174)` |
| 6 | `npm run test:integration` | 0 | `Test Files  8 passed (8)`, `Tests  49 passed (49)`; `MEASURED p95 search=3.8ms (target 200ms) page=9.8ms (target 500ms)` |
| 7 | `npm run test:coverage:all` | 0 | `Test Files  32 passed (32)`, `Tests  223 passed (223)`; thresholds met (no threshold error) |
| 8 | `npm audit --audit-level=high` | 0 | `found 0 vulnerabilities` |

Unit plus integration = 174 + 49 = 223, equal to the coverage run. No `.todo`, `.only` or `.skip` (also enforced by TC-195/TC-196, which pass inside `npm test`).

## 3. Coverage versus the 90% gate (TC-198, NFR-10)

Real table from `npm run test:coverage:all`:

```
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
All files          |   98.88 |    98.24 |   99.49 |   98.85 |
 database-store.ts |     100 |       90 |     100 |     100 | 48
 error-mapping.ts  |   77.77 |    92.85 |     100 |   77.77 | 27-28,71-72
 escape.ts         |     100 |       50 |     100 |     100 | 13
 handlers.ts       |   95.45 |     91.3 |     100 |   95.45 | 158-159
 shop-service.ts   |   97.36 |      100 |   93.75 |   97.29 | 114
Statements   : 98.88% ( 623/630 )
Branches     : 98.24% ( 335/341 )
Functions    : 99.49% ( 196/197 )
Lines        : 98.85% ( 603/610 )
```

| Metric | Result | Gate | Status |
|---|---|---|---|
| Lines | 98.85% | 90% | Met |
| Branches | 98.24% | 90% | Met |

Configuration (`__tests__/vitest.config.ts`): `include: ['src/**']`, `exclude: ['src/server.ts']`, thresholds lines 90 and branches 90.

**Excluded file: `src/server.ts`.** Reason: it is the only file that touches `process` (signals, exit codes, `process.env`, stderr) and is deliberately thin, as `.claude/rules/testing.md` says ("`src/server.ts` is excluded from coverage; keep it thin and test the handlers it wires"). The figure therefore does not measure `server.ts`. What does cover it indirectly: `startup.test.ts` spawns the compiled entry (TC-179 loopback only, TC-180 restart keeps items, TC-181 `data/` ignored, TC-206 invalid `PORT` exits 1 with `CONFIG_INVALID`, TC-207 occupied port exits 1 with `BIND_FAILED`), plus the live run in section 7. Graceful shutdown is not covered by any automated test (section 8).

Uncovered lines inside the gated files are the `never` default branches of exhaustive switches (`error-mapping.ts`, `escape.ts` fallback), one defensive branch in `handlers.ts`, and `shop-service.ts` `drain` (used only by `server.ts` shutdown). The `drain` gap is the same shutdown gap.

## 4. Clean-copy CI-equivalent run

Nothing is committed and the pre-commit hook blocks commits, so a true clean clone with `core.autocrlf=false` was not possible. Instead the working tree was copied with `tar`, excluding `node_modules`, `build`, `data`, `coverage`, `.git` and any environment file (no such file was read or copied), into a new directory `C:\Users\C308031\AppData\Local\Temp\claude\s\418881226071\scratchpad\clean-run-1`. Copied top level: `.claude .github .gitignore .prettierrc AGENTS.md CHANGELOG.md CLAUDE.md IMPLEMENTATION_PLAN.md README.md __tests__ docs eslint.config.mjs package-lock.json package.json src tsconfig.build.json tsconfig.json workflow`.

Differences from real CI: files are the working-tree bytes (local `core.autocrlf` is `true`, so no LF normalisation was forced; `prettier:check` passed anyway, so line endings are accepted); Node 26 instead of 20.x and 22.x; Windows instead of ubuntu.

Commands follow `.github/workflows/nodejs.yml` (build job order), run in that directory:

| Step | Exit | Key output |
|---|---|---|
| `npm ci` | 0 | `added 157 packages, and audited 158 packages in 37s`, `found 0 vulnerabilities` |
| `npm run lint` | 0 | no findings |
| `npm run prettier:check` | 0 | `All matched files use Prettier code style!` |
| `npm run check-types` | 0 | no output |
| `npm test` | 0 | `Test Files  24 passed (24)`, `Tests  174 passed (174)` |
| `npm run test:integration` | 0 | `Test Files  8 passed (8)`, `Tests  49 passed (49)`; `MEASURED p95 search=5.4ms (target 200ms) page=7.1ms (target 500ms)` |
| `npm run build` | 0 | `build/server.js` created |
| `npm run test:coverage:all` | 0 | `Test Files  32 passed (32)`, `Tests  223 passed (223)`; All files 98.88 stmts, 98.24 branch, 99.49 funcs, 98.85 lines; `MEASURED p95 search=12.0ms page=12.3ms` |
| `npm audit --audit-level=high` | 0 | `found 0 vulnerabilities` |

Result: identical to the working-tree run, so nothing depends on stale `build/`, `node_modules`, `coverage/` or `data/` in the repo. The Windows CI job steps (install, lint, check-types, test, integration, build) are a subset of the above, run here on Windows.

## 5. Receipt content-quality check (integration)

Command: `npx vitest run -c __tests__/vitest.config.ts __tests__/integration/receipt-content.test.ts __tests__/integration/capacity.test.ts --reporter=verbose`, exit 0:

```
 ✓ receipt content quality > TC-182: receipt has all required fields 69ms
 ✓ receipt content quality > TC-183: total equals unit price times quantity 19ms
 ✓ receipt content quality > TC-184: no placeholder tokens 31ms
 ✓ receipt content quality > TC-185: missing description reads Not Found 25ms
 ✓ receipt content quality > TC-186: special characters are escaped 43ms
 ✓ capacity and performance > TC-192: correct at capacity 258ms
 ✓ receipt content quality > TC-187: no paths or secrets 29ms
 ✓ receipt content quality > TC-188: served receipt equals the file 17ms
 ✓ receipt content quality > TC-189: amounts use money format 30ms
 ✓ receipt content quality > TC-190: receipt files stay inside receipts directory 54ms
 ✓ receipt content quality > TC-191: receipt item description with Markdown 25ms
MEASURED p95 search=4.2ms (target 200ms) page=3.6ms (target 500ms)
 ✓ capacity and performance > TC-193: p95 timing within loose bound 461ms
 Test Files  2 passed (2)   Tests  12 passed (12)
```

| Required check (`testing.md`) | Test | Result |
|---|---|---|
| All required fields (order ID, item, quantity, unit price, total, timestamp) | TC-182 | Pass |
| Total = unit price x quantity (12.50 x 2 = `$25.00`) | TC-183 | Pass |
| No `undefined`, `NaN`, `null`, `[object Object]` (also an item literally named `null`) | TC-184 | Pass |
| Missing optional description reads `Not Found` | TC-185 | Pass |
| Special characters escaped (`**x**`, `a\|b`, `*bold* #1 [x](y)`) | TC-186, TC-191 | Pass |
| No file-system paths or secrets | TC-187, TC-190 | Pass |
| Served receipt equals the file; money format `$1000.00`, `$20000.00` | TC-188, TC-189 | Pass |

Corroborated by a real receipt fetched from the live server (section 7):

```
# Receipt ORD-0001

| Field | Value |
|---|---|
| Order ID | ORD-0001 |
| Date | 2026-12-16T16:47:25.680Z |
| Item | Monstera |
| Description | Not Found |
| Quantity | 2 |
| Unit price | $12.50 |
| Total | $25.00 |
```

## 6. NFR-8 measured p95 (TC-193, TC-203)

Printed by `capacity.test.ts` (1,000 items, 10,000 orders seeded; 100 searches and 100 page loads). Targets: search under 200 ms, page load under 500 ms. Asserted loose bound: 800 ms and 2,000 ms.

| Run | Search p95 | Page load p95 |
|---|---|---|
| `npm run test:integration` (working tree) | 3.8 ms | 9.8 ms |
| `npm run test:coverage:all` (working tree) | 4.9 ms | 13.8 ms |
| `capacity` + `receipt-content` files only | 4.2 ms | 3.6 ms |
| Clean copy, `npm run test:integration` | 5.4 ms | 7.1 ms |
| Clean copy, `npm run test:coverage:all` | 12.0 ms | 12.3 ms |

All runs meet the local targets by a wide margin (TC-203 evidence). Machine: Windows 11, Node 26.15.0, loopback, local disk; CI machines will differ.

## 7. Live end-to-end smoke run and hostile-input probes

I started the built server (`node build/server.js`) with `PORT=3917` and a temporary data directory under the scratchpad. It printed `leaf-and-pot: LISTENING`. Windows PID 24812 (MSYS pid 1543, port 3917, found by `netstat`). I stopped it only by that PID with `taskkill /PID 24812 /F`; afterwards port 3917 was free. No other process was touched. Data directory contents afterwards: `shop.json` and `receipts/ORD-0001.md`.

### 7.1 Smoke flow (add item, search, order, rating, receipt)

| Step | Request | Real result |
|---|---|---|
| Add item | `POST /api/items` Monstera, Indoor, `12.50`, stock 5 | 201, `"id":"ITM-0001"`, `"price":"$12.50"`, `"stock":5` |
| Duplicate | name ` monstera ` | 409 `DUPLICATE_NAME` |
| Search | `GET /search?q=mon` | row `Monstera / Indoor / $12.50 / 5 / Not Found / No ratings yet` |
| No match | `GET /search?q=zzzz` | `No plants found` |
| Order | `POST /api/orders` ITM-0001 x 2 | 201, `ORD-0001`, `totalCents` 2500, `"total":"$25.00"`, `"receiptUrl":"/receipts/ORD-0001"` |
| Rating | `POST /api/ratings` 5 then 4 | 201 `averageRating` `5.0`, then `4.5` |
| Search again | `GET /search?q=mon` | stock `3`, rating `4.5` |
| Receipt | `GET /receipts/ORD-0001` | 200 `text/plain; charset=utf-8`, `X-Content-Type-Options: nosniff`, body as in section 5 |
| Oversell | quantity 4 with stock 3 | 409 `INSUFFICIENT_STOCK` |
| Quantity 0 | | 400 `VALIDATION_FAILED`, rule `must_be_whole_number_1_to_20` |

### 7.2 Hostile-input probes (CR-11, CR-16)

All were run with `curl` against the live server. Every error body was the fixed uniform shape; none contained the input, a path or a stack trace.

| Probe | Real result |
|---|---|
| Name `**x** \| <img src=x onerror=alert(1)>`, price `1000.00`, description `*bold* #1 [x](y)` | 201, stored unchanged. Page `/` contains `&lt;img src=x onerror=alert(1)&gt;`; count of `<img` in the page: 0 |
| Names `__proto__` and `constructor` | 201 each; second `__proto__` gives 409 `DUPLICATE_NAME` |
| Body with own `"__proto__":{"admin":true}` key | 201, item stored with known fields only |
| Name with `\u0000`, and with `\n` | 400 `no_control_characters` |
| Price `1000.01`, `1e2`, JSON number `12.5` | 400 `must_be_plain_decimal_0_to_1000` |
| Stock `99999999999999999999` | 400 `must_be_whole_number_0_to_10000` |
| Quantity `99999999999999999999`, `21` | 400 `must_be_whole_number_1_to_20` |
| Unknown item `ITM-9999` | 404 `ITEM_NOT_FOUND` |
| Rating 6 | 400 `must_be_whole_number_1_to_5` |
| Body of about 11,000 bytes | 413 `PAYLOAD_TOO_LARGE` |
| `Content-Type: text/plain` write | 400 `UNSUPPORTED_MEDIA_TYPE` |
| Body `{` | 400 `INVALID_JSON` |
| `Host: evil.test` | 404 error page |
| Write with `Origin: http://evil.test` | 404 `ROUTE_NOT_FOUND`; item not stored |
| `/receipts/..%2f..%2fpackage.json`, `/receipts/%2e%2e`, `/receipts/ORD-0001/../x` | 404 `ORDER_NOT_FOUND` (identical body) |
| `/receipts/%E0%A4%A` | 404 `ROUTE_NOT_FOUND` |
| `/receipts/ORD-9999`, `/receipts/ORD-1` | 404 `ORDER_NOT_FOUND` (identical body) |
| `/nope`, `DELETE /` | 404 HTML error page |
| `/search?q=<script>alert(1)</script>` | count of unescaped `<script>alert` in page: 0 |
| 404 page headers | exact CSP and `X-Content-Type-Options: nosniff` present |
| Rows on `/` after all probes | 6 `<tr>` = header + 5 stored items; no rejected input was stored |

Observation (not a defect): the API item JSON shows `"description":null` for a missing description. The "Not Found" text rule applies to pages and receipts, where it is shown correctly.

### 7.3 Shutdown attempt (recorded, not a pass)

I sent `kill -INT 1543` from Git Bash. The server kept running, port 3917 stayed listening and no `STOPPED` line was written. This is expected: on Windows a signal sent from Git Bash to a native Node process does not run the Node signal handler. It does **not** show that graceful shutdown works or fails. It stays a MANUAL item (section 8). I then stopped the process by PID as above.

An earlier attempt to copy the tree with a combined command containing `rm -rf` was denied by the permission policy; I did not work around it and used a fresh directory name instead.

## 8. Manual items for the human

These were NOT run by me and are NOT marked pass.

### 8.1 Graceful shutdown (CR-03), POSIX or a real console

On Windows `child.kill()` and Git Bash signals are hard kills, so use Linux, macOS, WSL, or a Windows terminal where Ctrl+C reaches the process.

1. `npm run build`
2. Start: `PORT=3917 LEAF_DATA_DIR=./tmp-shutdown-data npm start` (PowerShell: `$env:PORT=3917; $env:LEAF_DATA_DIR='tmp-shutdown-data'; npm start`). Expect `leaf-and-pot: LISTENING`.
3. In another terminal, place a slow batch of orders to have work in flight, for example add an item with stock 20, then fire 20 order requests in parallel.
4. Press Ctrl+C in the server terminal (SIGINT). Or, from another terminal, `kill -TERM <server pid>` (SIGTERM).
5. Expect: `leaf-and-pot: STOPPED`, exit code 0 (`echo $?` or `$LASTEXITCODE`), the port released (new connections refused), and `shop.json` valid JSON with every accepted order present and a matching `receipts/ORD-nnnn.md`.
6. Press Ctrl+C a second time during step 4 (if the process is still draining): it must be ignored, not crash.
7. Restart on the same directory; all items and orders are still there and the next order ID is not reused.
8. Delete the temporary data directory.

### 8.2 Live hostile-input probes (CR-11, CR-16)

Done by me in section 7.2 against a live server. A human may repeat them. With a server on port 3917 and a fresh `LEAF_DATA_DIR`:

```
B=http://127.0.0.1:3917; H='Content-Type: application/json'
curl -i -X POST $B/api/items -H "$H" -d '{"name":"**x** | <img src=x onerror=alert(1)>","category":"Indoor","price":"1000.00","stock":30,"description":"*bold* #1 [x](y)"}'
curl -s $B/ | grep -c "<img"                                  # expect 0
curl -i -X POST $B/api/items -H "$H" -d '{"name":"__proto__","category":"c","price":"1","stock":1}'   # 201, repeat gives 409
curl -i -X POST $B/api/items -H "$H" -d '{"name":"a\u0000b","category":"c","price":"1","stock":1}'    # 400 no_control_characters
curl -i -X POST $B/api/items -H "$H" -d '{"name":"P","category":"c","price":"1000.01","stock":1}'     # 400
curl -i -X POST $B/api/orders -H "$H" -d '{"itemId":"ITM-0001","quantity":99999999999999999999}'      # 400
curl -i -X POST $B/api/items -H 'Content-Type: text/plain' -d '{"name":"x"}'                          # 400 UNSUPPORTED_MEDIA_TYPE
curl -i -X POST $B/api/items -H "$H" --data-binary @big.json                                          # 413 (file over 10,240 bytes)
curl -i -H 'Host: evil.test' $B/                                                                      # 404
curl -i -X POST $B/api/items -H "$H" -H 'Origin: http://evil.test' -d '{"name":"E","category":"c","price":"1","stock":1}'  # 404
curl -i --path-as-is "$B/receipts/..%2f..%2fpackage.json"                                             # 404 ORDER_NOT_FOUND
curl -i --path-as-is "$B/receipts/%2e%2e"                                                             # 404
curl -i "$B/receipts/ORD-9999"                                                                        # 404, same body as ORD-1
curl -s "$B/search?q=%3Cscript%3Ealert(1)%3C/script%3E" | grep -c "<script>alert"                      # expect 0
```

Also try (not run by me): corrupt data file start (write `{` into `shop.json`, start, expect empty shop, `CORRUPT_DATA_FILE` on stderr, a `shop.json.corrupt-<timestamp>` backup after the first write); a data file that is a directory or unreadable (expect `STARTUP_FAILED` and exit 1 per the amended DR-1).

### 8.3 TC-197 to TC-204

| TC | Requirement | Status | Evidence or step list |
|---|---|---|---|
| TC-197 | NFR-7 audit | **Run, pass** | `npm audit --audit-level=high`: `found 0 vulnerabilities`, exit 0, in both trees |
| TC-198 | NFR-10 coverage | **Run, pass** | section 3: 98.85% lines, 98.24% branches |
| TC-199 | NFR-11 static checks | **Run, pass** | section 2: lint, prettier:check, check-types, build all exit 0 |
| TC-200 | NFR-13 Node 20 and 22, Windows job | **NOT RUN** (only Node 26.15.0 installed) | Human: push the branch (the workflow runs on `capstone2-claude`) and confirm the `build` job passes on 20.x and 22.x and the `windows` job passes. CR-01 pinned `vitest` 4.1.12 and `engines.node >=20.19.0`; this is unproven until CI runs |
| TC-201 | NFR-14 browsers | **MANUAL, blank** | Steps below |
| TC-202 | NFR-15 labels | **MANUAL, blank** | Steps below |
| TC-203 | NFR-8 p95 | **Run, pass** | section 6 (search max 12.0 ms, page max 13.8 ms vs 200/500 ms) |
| TC-204 | DR-36 README limits | **Read by me, human to confirm** | `README.md` Limits states "One process per data directory" and "There is no restock path". The test case is a human reading; mark it confirmed once read |

TC-201 steps, each of Chrome, Edge, Firefox, after `npm run build && npm start` with a fresh `data/` at `http://127.0.0.1:3000`:
1. Add an item through the form and see it in the list.
2. Search by name and by category.
3. Search for a term with no match; see `No plants found`.
4. Order one item; see the confirmation and the receipt link.
5. Open the receipt link; it shows as plain text.
6. Disable JavaScript; the `<noscript>` notice appears.
7. Open the developer console; no CSP errors.

TC-202: in each browser click each label and confirm focus moves to its field; tab through each form and confirm every field has a label.

Browser results (left blank for the human):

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
| TC-204 README limits confirmed | | | |

## 9. Requirement-to-evidence matrix

"Auto" means the TC ids are tests in the 223-test run that passed (TC ids are in test names; TC-196 confirms every requirement lists at least one TC). "Live" refers to section 7.

| Req | Evidence (TC ids) | Result |
|---|---|---|
| FR-1 Add item | TC-72, 99, 133, 148, 162, 180; live add | Pass |
| FR-2 Validate item | TC-11, 12, 15-24, 27, 30, 73, 74, 100, 163; live probes | Pass |
| FR-3 Duplicate names | TC-29, 75, 76, 154, 164; live 409 | Pass |
| FR-4 List items | TC-77, 123, 155, 162 | Pass |
| FR-5 Search | TC-29, 78-80, 142, 155, 165; live search | Pass |
| FR-6 Details and missing fields | TC-18, 69, 82, 124, 165; live row | Pass |
| FR-7 No match | TC-81, 125, 165; live | Pass |
| FR-8 Place order | TC-51, 58, 84, 90, 101, 115, 122, 152, 166; live order | Pass |
| FR-9 Quantity, oversell | TC-25, 86-89, 114, 153, 167; live 409/400 | Pass |
| FR-10 Concurrent orders | TC-36, 37, 102, 121, 168 | Pass |
| FR-11 Order total | TC-85, 166, 183; live `$25.00` | Pass |
| FR-12 Confirmation | TC-131, 134, 135, 152, 166; live `receiptUrl` | Pass (browser display is manual, TC-201 step 4) |
| FR-13 Receipt | TC-9, 10, 49, 91, 93-95, 98, 181-186, 191; live receipt | Pass |
| FR-14 View receipt | TC-50, 106-108, 141, 156, 157, 169, 188; live | Pass |
| FR-15 Rate item | TC-26, 67, 71, 111, 131, 137, 158, 170; live | Pass |
| FR-16 Average rating | TC-68, 82, 111, 126, 170; live `4.5` | Pass |
| FR-17 JSON persistence | TC-35, 42, 44, 47, 61, 63, 99, 110, 115, 116, 180; live `shop.json` | Pass |
| FR-18 Missing/corrupt file | TC-39, 44-46, 53-58, 64, 65, 112, 117, 205 | Pass (live corrupt-file start is in 8.2, not run) |
| FR-19 Uniform errors | TC-1, 3-6, 27, 32, 139, 140, 147, 149, 150, 160, 161, 163, 174, 175, 178; live probes | Pass |
| FR-20 Money display | TC-13, 14, 96, 123, 127, 162, 171, 189; live | Pass |
| NFR-1 Escaping | TC-7, 8, 94, 128, 136, 173, 186; live XSS probes | Pass |
| NFR-2 Headers | TC-31, 32, 156, 159, 172; live CSP and nosniff | Pass |
| NFR-3 Local binding | TC-33, 34, 145, 146, 176, 179, 206, 207; live foreign Host/Origin | Pass |
| NFR-4 Request limits | TC-6, 133, 138, 143, 144, 149, 151, 174; live 413/400 | Pass |
| NFR-5 Path safety | TC-28, 48, 141, 177, 190; live traversal probes | Pass |
| NFR-6 No leaks | TC-1, 2, 4, 5, 62, 97, 132, 160, 161, 175, 184, 187, 205; live | Pass |
| NFR-7 No runtime deps, audit | TC-194 (auto), TC-197 (run) | Pass |
| NFR-8 Response time | TC-70, 83, 193 (auto), TC-203 (run, section 6) | Pass |
| NFR-9 Capacity | TC-83, 192 | Pass |
| NFR-10 Coverage | TC-198 (run) | Pass, `server.ts` excluded by design |
| NFR-11 Static checks | TC-199 (run) | Pass |
| NFR-12 Traceability | TC-195, 196 | Pass |
| NFR-13 Node 20 and 22 | TC-200 | **NOT RUN, manual/CI** |
| NFR-14 Browsers | TC-130 (auto, pass), TC-201 | Automated part pass; **browser part MANUAL, blank** |
| NFR-15 Accessibility | TC-129 (auto, pass), TC-202 | Automated part pass; **browser part MANUAL, blank** |
| NFR-16 No partial data file | TC-40, 41, 43, 59, 60, 66, 113, 118 | Pass |
| NFR-17 Failed order changes nothing | TC-52, 103-105, 119 | Pass |
| NFR-18 No negative stock | TC-36, 38, 92, 109, 120 | Pass |
| DR-36 / D-2 README limits | TC-204 | Read, human to confirm |
| CR-03 Graceful shutdown | none automated | **MANUAL, not run** (8.1) |

## 10. Known limits

- Node 20.x, Node 22.x and the `windows-latest` CI job were not run. Only Node 26.15.0 is installed. `@types/node` 26 type-checks APIs Node 20 lacks, so the matrix is the real safeguard (development-report W6-3, code-review CR-01).
- Nothing is committed, so CI itself has not run on this code and a clean `git clone` with `core.autocrlf=false` was not possible. The clean-copy run in section 4 is the substitute, on Windows with the local line-ending setting.
- Coverage excludes `src/server.ts`; graceful SIGINT/SIGTERM shutdown has no automated test and no manual result yet.
- No real browser was used: NFR-14 and NFR-15 browser results are blank.
- p95 numbers come from one local machine and are not a guarantee on CI hardware.
- Accepted review items still open and unchanged: CR-04 (Host check is case-sensitive, fails closed), CR-05 (no `fsync`, documented in README), CR-08 to CR-10, CR-12 to CR-15 (see `code-review.md` section 8).
- Single process per data directory and no restock path are documented product limits (README).
