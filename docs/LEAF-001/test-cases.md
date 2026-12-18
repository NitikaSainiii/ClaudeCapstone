# LEAF-001 Test Cases

Inputs: `requirements.md`, `architecture.md`, `api-design.md`, `design-review.md`, `impl-plan.md` (all approved), `AGENTS.md`, `.claude/rules/testing.md`, `.claude/skills/test-design/SKILL.md`. No source code and no assertions exist yet. Skeleton test files contain only `it.todo` entries named `TC-n: <title>`. Real tests are written in the `development` stage, task by task, from this document.

## 1. Strategy

| Topic | Approach |
|---|---|
| Levels | Unit tests (`__tests__/unit`, run by `npm test`) cover pure logic and modules over the injected fake file system and fixed clock. Integration tests (`__tests__/integration`, run by `npm run test:integration`) use `fs.mkdtemp` directories and `http.createServer` on port 0 bound to `127.0.0.1`, and clean up in `afterEach`. |
| Manual and CI | Checks that Vitest cannot make (browsers, audit, CI matrix, coverage gate, README review) are type `manual`, with the exact command or checklist. Results are recorded in `verification.md` in the testing stage. |
| Determinism | Fake file system with per-call fault injection and delay, fixed clock, no real network, no real timing in retry tests. Shared helpers in `__tests__/fixtures/` (T1.6). |
| Failure paths | Every group has Not Found or missing-field cases, validation limits, oversell, corrupt or missing data file and storage failure where it applies. |
| Boundary data | Boundaries from `api-design.md` 6.3: 80/81, 40/41, 500/501, price `1000.00`/`1000.01`, stock 0/10000/10001, quantity 1/20/0/21, rating 1/5/0/6, body 10,240/10,241 bytes. |
| Receipt content check | `receipt-content.test.ts` places a real order over HTTP and reads `data/receipts/ORD-0001.md` (TC-183 to TC-191). Fixtures avoid the tokens `null`, `undefined`, `NaN`; a separate test uses an item named `null` (DR-22). |
| Path logic | Tests use `path.posix` and `path.win32` explicitly (TC-48). |
| Coverage | At least 90% lines and branches on `src/**`; `server.ts` excluded (NFR-10, TC-198). |
| Rules | No `.only` or `.skip` (TC-195), no snapshots, no secrets, no `any`. |
| Column meaning | "Given / When" is the setup and the action. "Then" is the expected result. Type is `unit`, `integration` or `manual`. |

## 2. Test cases

### 2.1 Wave 1 foundation (unit)

#### `__tests__/unit/errors.test.ts` (T1.2)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-1 | each error has fixed message and reason | FR-19, NFR-6 | unit | Given every typed error class, When constructed with raw input or a cause containing a path | Then `reason` is from the closed list, `message` is the fixed template, `cause` is kept but is not part of the message |
| TC-2 | messages never contain paths or input | NFR-6 | unit | Given an error wrapping `ENOENT /home/x/data/shop.json` and an input `<script>` | Then `message` and serialised form contain neither the path, the input nor a stack trace |

#### `__tests__/unit/error-mapping.test.ts` (T1.2)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-3 | status and reason per error class | FR-19, DR-9, DR-29, DR-31 | unit | Given each error class, When mapped | Then 400 `VALIDATION_FAILED`, `INVALID_JSON`, `UNSUPPORTED_MEDIA_TYPE`; 404 `ITEM_NOT_FOUND`, `ORDER_NOT_FOUND`, `ROUTE_NOT_FOUND`; 409 `DUPLICATE_NAME`, `INSUFFICIENT_STOCK`; 413 `PAYLOAD_TOO_LARGE`; 500 `STORAGE_FAILURE`; body exactly `{ error: { reason, message[, field, rule] } }` |
| TC-4 | validation body has no raw input | FR-19, NFR-6 | unit | Given a validation failure for name `<script>` | Then the body contains only field, rule and the fixed template, and not `<script>` |
| TC-5 | unknown error maps to 500 | FR-19, NFR-6 | unit | Given a plain `Error` with a path in its message | Then 500 `STORAGE_FAILURE`, fixed message, cause not serialised |
| TC-6 | fixed messages for each reason | FR-19, NFR-4 | unit | Given each reason code | Then the message equals the table in `api-design.md` 6.1 (including `The request body is larger than 10 KB.`) |

#### `__tests__/unit/escape.test.ts` (T1.3)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-7 | escapeHtml maps all five characters | NFR-1 | unit | Given `& < > " '` | Then `&amp; &lt; &gt; &quot; &#39;` |
| TC-8 | escapeHtml neutralises an image tag | NFR-1 | unit | Given `<img src=x onerror=alert(1)>` | Then exactly `&lt;img src=x onerror=alert(1)&gt;` |
| TC-9 | escapeMarkdown escapes the special set | FR-13 | unit | Given `**x**`, `a\|b`, backticks, `_`, `[`, `#`, `-`, `.` | Then each is preceded by a backslash per the `api-design.md` 9 set |
| TC-10 | escapeMarkdown leaves plain text alone | FR-13 | unit | Given `Monstera` and an empty string | Then output equals input |

#### `__tests__/unit/money.test.ts` (T1.3)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-11 | parsePriceToCents accepts valid prices | FR-2, DR-8 | unit | Given `0`, `0.00`, `5.10`, `1000`, `1000.00` | Then 0, 0, 510, 100000, 100000 cents, no rounding |
| TC-12 | parsePriceToCents rejects invalid prices | FR-2, DR-8 | unit | Given `1000.01`, `-1`, `1e2`, `1,000`, `$5`, `5.123`, `5.`, `.5`, `abc`, empty, `01000.00`, ` 5`, `5 ` | Then each is rejected |
| TC-13 | formatCents gives dollars and 2 decimals | FR-20 | unit | Given 0, 1250, 100000, 2000000 cents | Then `$0.00`, `$12.50`, `$1000.00`, `$20000.00` (no thousands separator) |
| TC-14 | formatCents handles small amounts | FR-20 | unit | Given 1, 10, 99, 105 cents | Then `$0.01`, `$0.10`, `$0.99`, `$1.05` |

#### `__tests__/unit/validation.test.ts` (T1.4)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-15 | name is required after trimming | FR-2 | unit | Given name missing, empty, `"   "` | Then rejected with `is_required` |
| TC-16 | name length boundary 80 and 81 | FR-2, DR-20 | unit | Given names of 80 and 81 characters | Then 80 accepted, 81 rejected with `max_80_characters` |
| TC-17 | category required and 40 and 41 boundary | FR-2, DR-20 | unit | Given category missing, whitespace, 40 and 41 characters | Then missing and 41 rejected, 40 accepted |
| TC-18 | description optional with 500 and 501 boundary | FR-2, FR-6, DR-20 | unit | Given description missing, empty, whitespace-only, 500, 501 characters | Then missing, empty and whitespace-only become absent (Not Found later), 500 accepted, 501 rejected |
| TC-19 | control characters rejected on the raw string | FR-2, DR-4 | unit | Given `"Monstera\n"`, `"\tMonstera"`, `"Monstera\u0000"`, U+007F, U+0085 in name, category and description | Then each rejected with `no_control_characters` before trimming |
| TC-20 | lone surrogates rejected | FR-2, DR-19 | unit | Given `"a\uD800"`, `"\uDC00b"` and a valid pair such as an emoji | Then lone surrogates rejected, valid pair accepted |
| TC-21 | printable special characters accepted unchanged | FR-2 | unit | Given `<b>`, `*x*`, `a\|b`, backtick, `&`, quotes | Then accepted and returned unchanged |
| TC-22 | wrong JSON types rejected | FR-2 | unit | Given name as number, `null`, array, object | Then rejected with `must_be_text` |
| TC-23 | price accepted only as a string | FR-2, DR-8 | unit | Given price as JSON number `12.5`, missing, `null`, and string `"12.50"` | Then number, missing and null rejected, string accepted |
| TC-24 | stock whole-number rules | FR-2, DR-8 | unit | Given `0`, `10000`, `"0005"`, and `-1`, `10001`, `2.5`, `abc`, ten digits, a leading space | Then first group accepted (`0005` is 5), second group rejected |
| TC-25 | order quantity whole-number rules | FR-9, DR-8 | unit | Given `1`, `20`, and `0`, `-1`, `1.5`, `21`, `abc`, `null` | Then 1 and 20 accepted, the rest rejected with `must_be_whole_number_1_to_20` |
| TC-26 | rating value rules | FR-15 | unit | Given `1`, `5`, and `0`, `6`, `3.5`, `abc` | Then 1 and 5 accepted, the rest rejected with `must_be_whole_number_1_to_5` |
| TC-27 | only the first failing field is reported | FR-2, FR-19, DR-4 | unit | Given an item with a bad name and a bad price | Then one failure, for the first field in the fixed order, with a closed field and rule |
| TC-28 | order and item ID patterns | NFR-5, DR-8 | unit | Given `ORD-0001`, `ORD-000000000012`, and `ORD-001`, 13 digits, `ord-0001`, `ORD-0001\n`, `../x`, `ORD-0001/..`, same for `ITM-` | Then valid IDs accepted, all others rejected |
| TC-29 | folded key for names and search | FR-3, FR-5, DR-17 | unit | Given ` Monstera `, `monstera`, composed and decomposed `Café`, `İ` | Then trim, NFC, lower case gives equal keys for equal names, independent of locale |
| TC-30 | validated object is built field by field | FR-2, DR-17 | unit | Given a body with `__proto__`, `constructor` and extra keys | Then the result has only known fields and no prototype pollution |

#### `__tests__/unit/headers.test.ts` (T1.5)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-31 | HTML headers have exact CSP and nosniff | NFR-2, DR-3 | unit | Given the HTML header set | Then CSP equals `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` and `X-Content-Type-Options: nosniff` |
| TC-32 | JSON and plain-text header sets | NFR-2, FR-14, FR-19 | unit | Given the JSON and plain-text sets | Then JSON has `application/json; charset=utf-8`, receipts have `text/plain`, both have `nosniff`, no CORS headers |

#### `__tests__/unit/config.test.ts` (T1.5)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-33 | config defaults and valid port | NFR-3 | unit | Given no settings and port `8080` | Then host is `127.0.0.1` only, default port applied, `8080` accepted |
| TC-34 | invalid port rejected | NFR-3, DR-16 | unit | Given `0`, `65536`, `abc`, `1.5`, empty, and `1`, `65535` | Then the first group fails with a fixed config error, `1` and `65535` accepted |
| TC-35 | data directory is absolute | FR-17, DR-16 | unit | Given a relative data directory setting | Then the config holds an absolute path |

### 2.2 Wave 2 storage

#### `__tests__/unit/write-queue.test.ts` (T2.1)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-36 | tasks run strictly in order | FR-10, NFR-18 | unit | Given three tasks with different delays | Then they start and finish in submission order with no overlap |
| TC-37 | a rejected task does not block the next | FR-10 | unit | Given the first task rejects | Then the next runs and the caller of the first gets the error |
| TC-38 | results propagate and queue can drain | NFR-18, DR-16 | unit | Given tasks that return values, When drain is awaited | Then each caller gets its own result and drain resolves after the last task |

#### `__tests__/unit/node-file-system.test.ts` (T2.2, fake low-level operations)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-39 | not found is distinct from other failures | FR-18, DR-1 | unit | Given operations that raise `ENOENT`, `EACCES`, `EISDIR` on read | Then `ENOENT` returns the not-found outcome, the others throw `StorageError` with `{ cause }` |
| TC-40 | rename retries on transient errors | NFR-16, DR-10 | unit | Given rename fails with `EPERM` twice then succeeds | Then it retries a bounded number of times, succeeds, never deletes the target |
| TC-41 | rename gives up after bounded retries | NFR-16, DR-10 | unit | Given rename always fails with `EBUSY` | Then `StorageError` after the maximum retries, target never deleted or truncated |

#### `__tests__/integration/node-file-system.test.ts` (T2.2, mkdtemp)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-42 | real file operations over a temp directory | FR-17 | integration | Given a temp directory, When read, write, rename, copy, mkdir recursive, list and remove run | Then each behaves as specified and a missing file returns the not-found outcome |
| TC-43 | failed rename leaves the target intact | NFR-16 | integration | Given an existing file and a rename that fails | Then the target file is byte-identical and no partial file is left under the target name |

#### `__tests__/unit/database-parse.test.ts` (T2.3)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-44 | valid file parses | FR-18, FR-17 | unit | Given a valid data file text with items, orders, ratings and counters | Then a `Database` with the same values is returned |
| TC-45 | bad JSON, shape or version is corrupt | FR-18 | unit | Given invalid JSON, a wrong shape, an unknown `version`, an empty string | Then `CorruptDataError` for each |
| TC-46 | invalid records are corrupt | FR-18, DR-7, DR-8, DR-17 | unit | Given a bad ID, a control character in a name, a duplicate folded name, a counter not above used IDs, price out of range | Then `CorruptDataError` for each |
| TC-47 | serialise then parse round trip | FR-17 | unit | Given a database with ratings and order counter | Then parse(serialise(db)) equals db |

#### `__tests__/unit/receipt-store.test.ts` (T2.4)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-48 | unsafe IDs rejected before any path is built | NFR-5, DR-8 | unit | Given `..`, `../x`, `/etc/passwd`, `C:\x`, `%2e%2e`, `ORD-0001/..`, tested with `path.posix` and `path.win32` | Then rejected and no file-system call is made |
| TC-49 | write goes to data/receipts and overwrites | FR-13, DR-12 | unit | Given an order ID, When written twice and the directory does not exist | Then the file `ORD-0001.md` is created inside the receipts directory and the second write replaces the first |
| TC-50 | read returns text or not found | FR-14 | unit | Given an existing and a missing receipt file | Then text is returned for the first and the not-found outcome for the second |
| TC-51 | highest receipt number from names only | FR-8, DR-2 | unit | Given files `ORD-0003.md`, `ORD-0001.md`, `notes.md`, `ORD-3.md`, `ORD-0002.txt` | Then the highest number is 3 and the other names are ignored; an empty directory gives 0 |
| TC-52 | remove is best effort | NFR-17, DR-12 | unit | Given remove fails | Then no error is thrown to the caller |

#### `__tests__/unit/database-store.test.ts` (T2.5, fake file system)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-53 | missing file starts empty without backup | FR-18, DR-27 | unit | Given no data file, When loaded | Then an empty database, no backup, no write on load |
| TC-54 | corrupt file starts empty and is backed up | FR-18, DR-11, DR-27 | unit | Given a corrupt file, When loaded then saved | Then empty database; before the first write a copy named `shop.json.corrupt-<UTC timestamp>` is made with no colon in the name |
| TC-55 | second corrupt start keeps the first backup | FR-18, DR-27 | unit | Given an earlier backup and a new corrupt start at a later clock time | Then the earlier backup is unchanged and a new differently named backup exists |
| TC-56 | failed backup aborts the save | FR-18, DR-11, DR-33 | unit | Given the backup copy fails | Then the save fails with `StorageError`, the data file is not written, the flag stays set, `BACKUP_FAILED` is logged |
| TC-57 | unreadable file is not treated as corrupt | FR-18, DR-1, DR-33 | unit | Given read fails with a non-not-found error | Then `StorageError`, nothing written, `LOAD_UNREADABLE` logged, no backup |
| TC-58 | order counter respects existing receipts | FR-8, DR-2 | unit | Given a missing or corrupt data file and `ORD-0003.md` present | Then `nextOrderSeq` is 4 |
| TC-59 | failed rename leaves the data file identical | NFR-16 | unit | Given rename fails during save | Then the data file content is byte-identical to before, `SAVE_FAILED` logged, error is `StorageError` |
| TC-60 | failed temp write leaves the data file identical | NFR-16 | unit | Given the temp file write fails | Then the data file is unchanged and no rename is attempted |
| TC-61 | directory created before first write | FR-17, DR-12 | unit | Given no data directory | Then `mkdir` recursive runs and the first save succeeds |
| TC-62 | logger receives only closed codes | NFR-6, DR-33 | unit | Given each failure path | Then the logger receives only `SAVE_FAILED`, `LOAD_UNREADABLE` or `BACKUP_FAILED`, never a path or cause |

#### `__tests__/integration/database-store.test.ts` (T2.5, mkdtemp)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-63 | saved data survives a new store instance | FR-17 | integration | Given a saved database, When a new store loads the same directory | Then identical content |
| TC-64 | missing file and absent directory | FR-18, DR-12 | integration | Given an empty temp directory with no `data/` | Then load is empty, no backup exists, the first write creates the file |
| TC-65 | two corrupt starts keep two backups | FR-18, DR-27 | integration | Given a corrupt file, start, write, corrupt again, start, write | Then two distinct colon-free backups exist and the first holds its original bytes |
| TC-66 | failed rename on disk keeps old file | NFR-16 | integration | Given a real save whose rename is made to fail | Then the data file bytes equal the previous content |

### 2.3 Wave 3 core domain (unit)

#### `__tests__/unit/ratings.test.ts` (T3.1)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-67 | addRating appends and repeats are stored | FR-15 | unit | Given an item rated 5 then 4 | Then two ratings exist and the input database is not mutated |
| TC-68 | average display table | FR-16, DR-15 | unit | Given 5,4; 4,4; 5,5,4; 4,4,4,5; single 3 | Then `4.5`, `4.0`, `4.7`, `4.3`, `3.0` (integer math, half up) |
| TC-69 | no ratings shows No ratings yet | FR-6 | unit | Given an item with no ratings | Then the display text is `No ratings yet` |
| TC-70 | single pass summary per item | NFR-8, DR-24 | unit | Given ratings for several items | Then one pass gives the right sum and count per item and ratings are not mixed |
| TC-71 | rating an unknown item fails | FR-15 | unit | Given an unknown item ID | Then `ItemNotFoundError` and the database is unchanged |

#### `__tests__/unit/items.test.ts` (T3.2)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-72 | addItem stores a valid item | FR-1, DR-20 | unit | Given name Monstera, category Indoor, price 12.50, stock 5, no description | Then item stored with 1250 cents, stock 5, description absent, ID `ITM-0001` formatted from `seq`, input database unchanged |
| TC-73 | invalid input changes nothing | FR-2 | unit | Given each invalid field from TC-15 to TC-24 | Then rejection and the database is unchanged |
| TC-74 | zero price and zero stock accepted | FR-2 | unit | Given price `0` and stock `0` | Then the item is stored |
| TC-75 | duplicate name rejected | FR-3, DR-17 | unit | Given Monstera exists, When adding ` monstera `, `MONSTERA`, and composed versus decomposed `Café` | Then `DuplicateNameError` and the item count is unchanged |
| TC-76 | prototype-like names are ordinary | FR-3, DR-17 | unit | Given names `__proto__`, `constructor`, `toString` | Then each is stored once and a second add is a duplicate |
| TC-77 | list is newest first | FR-4 | unit | Given three items added in sequence, and an empty database | Then newest first, including stock 0 items; empty gives an empty list |
| TC-78 | search matches name or category | FR-5 | unit | Given Monstera (Indoor) and Cactus (Desert) in stock, When `mon` and `DESERT` | Then only Monstera and only Cactus |
| TC-79 | stock 0 hidden from search | FR-5, DR-14 | unit | Given Monstera stock 0 and Cactus stock 2, When `mon` and empty query | Then no results, then only Cactus |
| TC-80 | results sorted by folded name | FR-5, DR-18 | unit | Given names with mixed case, accents and equal folded names | Then code-unit order of the folded name, ties by item ID, no `localeCompare` |
| TC-81 | no match returns an empty list | FR-7 | unit | Given a term that matches nothing | Then the result list is empty |
| TC-82 | result carries all fields | FR-6, FR-16 | unit | Given an item with no description and ratings 5 and 4 | Then the row has name, category, price, stock, description absent, average 4.5 |
| TC-83 | correct at 1,000 items | NFR-9, NFR-8 | unit | Given 1,000 generated items | Then list, search and duplicate checks are correct and complete |

#### `__tests__/unit/orders.test.ts` (T3.3)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-84 | order reduces stock and stores total | FR-8 | unit | Given stock 5, price 12.50, quantity 2 and a fixed clock | Then stock 3, total 2500, ID `ORD-0001`, ISO 8601 UTC timestamp, counter advanced |
| TC-85 | total at the maximum | FR-11 | unit | Given price 1000.00, quantity 20 | Then total 2000000 cents |
| TC-86 | quantity above stock rejected | FR-9 | unit | Given stock 3, quantity 4 | Then `InsufficientStockError`, database unchanged |
| TC-87 | stock 0 rejected | FR-9 | unit | Given stock 0, quantity 1 | Then `InsufficientStockError`, no order |
| TC-88 | exactly the stock is accepted | FR-9 | unit | Given stock 3, quantity 3 | Then accepted and stock becomes 0 |
| TC-89 | unknown item rejected | FR-9 | unit | Given an unknown item ID | Then `ItemNotFoundError` |
| TC-90 | order IDs sequential and not reused | FR-8 | unit | Given the persisted counter at 7 | Then IDs `ORD-0007`, `ORD-0008`; a failed order does not advance the counter in the returned database |
| TC-91 | order keeps name and description snapshot | FR-13, DR-34 | unit | Given an item with and without description | Then the order stores both snapshots, absent description stays absent |
| TC-92 | stock never goes below zero | NFR-18 | unit | Given stock 3 and five sequential orders of 1 | Then three succeed, two fail, stock is 0 |

#### `__tests__/unit/receipt.test.ts` (T4.1)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-93 | receipt matches the template | FR-13 | unit | Given ORD-0001, 2 x Monstera at 1250 cents | Then the text equals the `api-design.md` 9 template with `ORD-0001`, `Monstera`, `2`, `$12.50`, `$25.00` and the timestamp, LF endings, one trailing newline |
| TC-94 | Markdown in the name is escaped | FR-13, NFR-1 | unit | Given name `**x** \| <b>Fern</b>` | Then the name cell equals the escaped example in `api-design.md` 9 |
| TC-95 | description row | FR-13, DR-34 | unit | Given no description, and a description with Markdown characters | Then `Not Found`, and the escaped description |
| TC-96 | amounts use money format | FR-20 | unit | Given unit prices 0, 1250, 100000 and total 2000000 | Then `$0.00`, `$12.50`, `$1000.00`, `$20000.00` |
| TC-97 | no paths or secrets | NFR-6 | unit | Given any order | Then the output contains no file-system path and no secret-like text |
| TC-98 | no leaked placeholder tokens | FR-13, DR-22 | unit | Given a fixture avoiding the tokens, and a separate item named `null` | Then template parts have no `undefined`, `NaN`, `[object Object]`, `null`; for the `null` item the name cell equals the escaped name |

### 2.4 Wave 4 application service

#### `__tests__/unit/shop-service.test.ts` (T4.2)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-99 | addItem persists and swaps snapshot | FR-1, FR-17 | unit | Given a valid item | Then the store saved once and the snapshot contains the item only after the save |
| TC-100 | invalid input never reaches the queue | FR-2, DR-21 | unit | Given an invalid item | Then validation fails before the queue and no write happens |
| TC-101 | order writes receipt first then data | FR-8, DR-28 | unit | Given a valid order | Then the call order is receipt write, data save; stock reduced, order stored |
| TC-102 | two orders for the last unit | FR-10 | unit | Given stock 1 and two simultaneous orders for 1 with a slow fake file system | Then one succeeds, one `InsufficientStockError`, stock 0, one order |
| TC-103 | receipt write failure changes nothing | NFR-17 | unit | Given the receipt write fails | Then `StorageError` (500), stock unchanged, no order, no receipt served |
| TC-104 | data save failure after receipt | NFR-17, DR-28, DR-33 | unit | Given the data save fails after the receipt was written | Then the orphan is removed best effort, snapshot unchanged, `SAVE_FAILED` logged, 500 |
| TC-105 | next order overwrites a leftover orphan | NFR-17, DR-12 | unit | Given an orphan `ORD-0001.md` from a failed order | Then the next order gets `ORD-0001` and overwrites the file |
| TC-106 | receipt without an order is 404 | FR-14, DR-5 | unit | Given `ORD-0009.md` exists but no order record | Then `ORDER_NOT_FOUND` |
| TC-107 | missing receipt file is regenerated | FR-14, DR-28 | unit | Given an order record and a deleted receipt file | Then the receipt is regenerated from the order and returned |
| TC-108 | malformed and unknown IDs are the same | FR-14, DR-31 | unit | Given `ORD-1`, `../x` and `ORD-9999` | Then the same `ORDER_NOT_FOUND` error for all |
| TC-109 | 50 simultaneous orders | NFR-18 | unit | Given stock S and 50 orders for 1 with delay injection | Then at most S succeed, the rest `InsufficientStockError`, stock never below 0 |
| TC-110 | reads see a whole snapshot | FR-17 | unit | Given a read during an order commit | Then it sees the old or the new state, never a mix |
| TC-111 | rating persists and shows in search | FR-15, FR-16 | unit | Given ratings 5 and 4 | Then search shows 4.5; unknown item gives `ItemNotFoundError` |
| TC-112 | corrupt file at start does not crash | FR-18 | unit | Given a corrupt data file | Then the service starts with an empty shop |
| TC-113 | failed save keeps snapshot and file | NFR-16 | unit | Given any failing save | Then snapshot and data file are unchanged |
| TC-114 | state check uses the latest snapshot | FR-9, DR-21 | unit | Given order A commits while order B waits | Then B is validated against the stock after A |

#### `__tests__/integration/shop-service.test.ts` (T4.3, mkdtemp)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-115 | restart keeps all data and the counter | FR-17, FR-8 | integration | Given items, an order and a rating, When the service restarts | Then all are present and the next order ID is not reused |
| TC-116 | first write without a data directory | FR-17, DR-12 | integration | Given no `data/` | Then the first add succeeds and creates it |
| TC-117 | missing file no backup, two corrupt starts two backups | FR-18, DR-27 | integration | Given a missing file, then two separate corrupt starts | Then no backup for missing, two distinct backups for corrupt |
| TC-118 | failed rename leaves the old file | NFR-16 | integration | Given a failing rename during an add | Then the data file is unchanged |
| TC-119 | failed order leaves nothing behind | NFR-17, DR-28 | integration | Given a receipt-then-save failure | Then stock, orders and receipts are unchanged and the next order reuses and overwrites the orphan |
| TC-120 | 50 simultaneous orders | NFR-18 | integration | Given stock S and 50 simultaneous orders for 1 | Then at most S succeed, the rest are `INSUFFICIENT_STOCK`, stock never below 0 |
| TC-121 | last unit race | FR-10 | integration | Given stock 1 and two simultaneous orders | Then exactly one order exists and stock is 0 |
| TC-122 | no ID reuse after data file loss | FR-8, DR-2 | integration | Given a corrupt data file and `ORD-0003.md` present | Then the next order is `ORD-0004` |

### 2.5 Wave 5 HTTP edge

#### `__tests__/unit/pages.test.ts` (T5.1)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-123 | Add Item page lists items | FR-4, FR-20 | unit | Given N items, When the page is rendered, and with no items | Then N rows newest first with name, category, `$` price, stock, description or `Not Found`; empty shows `No plants yet` |
| TC-124 | search row shows all details | FR-6 | unit | Given an item with no description and no ratings | Then the row shows name, category, price, stock, `Not Found` and `No ratings yet` |
| TC-125 | no match message | FR-7 | unit | Given an empty result | Then `No plants found` and no result rows |
| TC-126 | average rating with one decimal | FR-16 | unit | Given ratings 5, 5, 4 | Then `4.7` on the row |
| TC-127 | money format in pages | FR-20 | unit | Given prices 0, 1250, 100000 cents | Then `$0.00`, `$12.50`, `$1000.00` |
| TC-128 | user text and IDs are escaped | NFR-1, DR-7 | unit | Given name, category, description, search term `<img src=x onerror=alert(1)>` and a hand-edited ID | Then escaped text in all places, no executable element, IDs escaped |
| TC-129 | every field has a label | NFR-15 | unit | Given both pages | Then every `input`, `select` and `textarea` has a matching `label for` (100%) |
| TC-130 | plain HTML structure | NFR-14, DR-20, DR-32, DR-35 | unit | Given both pages | Then doctype, no inline script or style, script loaded from `/assets/client.js`, `<noscript>` notice, `maxlength` equal to the constants |
| TC-131 | order and rating controls on each row | FR-12, FR-15, DR-30 | unit | Given search results | Then each row has an order form with quantity and a rating control, and a confirmation area exists |
| TC-132 | error page shows only the fixed message | NFR-6 | unit | Given an error page for a request with `<script>` in the path | Then only the escaped fixed message, no path or input |

#### `__tests__/unit/client-script.test.ts` (T5.2, `node:vm` with fakes)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-133 | add form posts JSON | FR-1, NFR-4 | unit | Given a filled Add Item form submitted | Then `fetch` to `/api/items` with `Content-Type: application/json` and a JSON body |
| TC-134 | order confirmation with link | FR-12 | unit | Given a 201 with `receiptUrl` `/receipts/ORD-0001` | Then text with the order ID and a link to that URL |
| TC-135 | unsafe receiptUrl gives no link | FR-12, DR-25 | unit | Given `javascript:alert(1)`, `//evil.test/x`, `/receipts/../x` | Then fixed text and no link |
| TC-136 | text only via textContent | NFR-1, DR-13 | unit | Given an error message and server text with `<b>` | Then set through `textContent`; the script text has no `innerHTML` or `eval` and behaviour confirms it |
| TC-137 | rating posts JSON | FR-15 | unit | Given a rating chosen on a row | Then `fetch` to `/api/ratings` with JSON `{ itemId, value }` |
| TC-138 | failures show fixed messages | NFR-4, FR-19 | unit | Given a 400, 409, 413 response and a rejected `fetch` | Then a fixed message shown through `textContent`, no throw |

#### `__tests__/unit/router.test.ts` (T5.3)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-139 | route table R1 to R7 | FR-19 | unit | Given each method and path of R1 to R7 | Then the matching route with parameters |
| TC-140 | unknown routes and bad encoding | FR-19, DR-9 | unit | Given `DELETE /`, `/nope`, `/receipts/%E0%A4%A` | Then `ROUTE_NOT_FOUND` and no throw |
| TC-141 | receipt IDs follow the same 404 | NFR-5, FR-14, DR-31 | unit | Given `/receipts/..`, `/receipts/%2e%2e`, `/receipts/ORD-1`, `/receipts/ORD-9999` | Then `ORDER_NOT_FOUND` for malformed and unknown alike |
| TC-142 | query parsing | FR-5, DR-9 | unit | Given `?q=mon&q=x`, no `q`, `?q=%` | Then first `q` used, missing gives empty, no throw |

#### `__tests__/unit/http-adapter.test.ts` (T5.4, fake `IncomingMessage`)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-143 | body over 10,240 bytes gives 413 | NFR-4, FR-19 | unit | Given a streamed body of 10,241 bytes | Then 413 `PAYLOAD_TOO_LARGE` and the rest of the stream is not read |
| TC-144 | body of exactly 10,240 bytes accepted | NFR-4 | unit | Given a body of 10,240 bytes | Then it is passed on |
| TC-145 | Host allow-list | NFR-3, DR-6 | unit | Given Host `127.0.0.1:port`, `localhost:port`, `evil.test`, none | Then the first two pass, the others get 404 `ROUTE_NOT_FOUND` |
| TC-146 | foreign Origin rejected on writes | NFR-3, DR-6 | unit | Given R4, R5, R7 with a foreign `Origin`, a same-origin `Origin`, and none | Then foreign gets 404, the others pass; no CORS headers in any response |
| TC-147 | any throw becomes a uniform response | FR-19, DR-9 | unit | Given a handler that throws | Then a fixed uniform error body and the server stays up |

#### `__tests__/unit/handlers.test.ts` (T5.5)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-148 | POST /api/items success | FR-1 | unit | Given a valid JSON item | Then 201 with the item and `$12.50` style fields from known keys only |
| TC-149 | non-JSON content type rejected first | FR-19, NFR-4, DR-29 | unit | Given `text/plain` and form content types on R4, R5, R7 | Then 400 `UNSUPPORTED_MEDIA_TYPE` before any mutation |
| TC-150 | invalid JSON or non-object body | FR-19 | unit | Given `{`, `[]`, `"x"`, `null` | Then 400 `INVALID_JSON` |
| TC-151 | JSON content type with charset accepted | NFR-4 | unit | Given `application/json; charset=utf-8` | Then accepted |
| TC-152 | POST /api/orders success | FR-8, FR-12 | unit | Given a valid order | Then 201 with order ID, quantity, total and `receiptUrl` |
| TC-153 | order failures | FR-9 | unit | Given quantity above stock, stock 0, unknown item, quantity 0 | Then 409, 409, 404, 400 with the right reason and fixed message |
| TC-154 | duplicate item over the handler | FR-3 | unit | Given an existing name | Then 409 `DUPLICATE_NAME` |
| TC-155 | page routes | FR-4, FR-5 | unit | Given `GET /` and `GET /search?q=mon` | Then 200 HTML from `pages.ts` with the right data |
| TC-156 | GET /receipts returns plain text | FR-14, NFR-2 | unit | Given an existing order | Then 200 `text/plain` with `nosniff`, body equals the receipt |
| TC-157 | receipt 404 bodies are identical | FR-14, DR-31 | unit | Given unknown and malformed IDs | Then the same status and the same body |
| TC-158 | POST /api/ratings | FR-15 | unit | Given a valid rating, value 6, unknown item | Then 201, 400, 404 |
| TC-159 | every HTML response has CSP and nosniff | NFR-2, DR-3 | unit | Given each page and each error page | Then the exact CSP and `nosniff` |
| TC-160 | storage failure body is fixed | FR-19, NFR-6 | unit | Given the service throws `StorageError` | Then 500 `STORAGE_FAILURE` with the fixed message |
| TC-161 | script name never echoed | NFR-6, FR-19 | unit | Given a failing request with name `<script>` | Then the response body does not contain `<script>` |

### 2.6 Wave 5 and 7 integration (HTTP)

#### `__tests__/integration/api-flows.test.ts` (T5.6)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-162 | add an item and see it listed | FR-1, FR-4, FR-20 | integration | Given Monstera, Indoor, `12.50`, 5, no description over HTTP | Then 201 and `GET /` lists it with `$12.50`, stock 5 and `Not Found` |
| TC-163 | invalid items rejected over HTTP | FR-2, FR-19 | integration | Given each invalid case in the FR-2 tables | Then 400 and the item count is unchanged |
| TC-164 | duplicate name over HTTP | FR-3 | integration | Given Monstera exists, When adding ` monstera ` | Then 409 and the count is unchanged |
| TC-165 | search flows | FR-5, FR-6, FR-7 | integration | Given Monstera (Indoor), Cactus (Desert), a stock 0 plant | Then `mon` finds Monstera, `DESERT` finds Cactus, empty query lists in-stock items A to Z, stock 0 hidden, an unmatched term shows `No plants found` |
| TC-166 | place an order | FR-8, FR-11, FR-12 | integration | Given stock 5, price 12.50, quantity 2 | Then 201, total 2500 cents, ID `ORD-0001`, stock 3, receipt link in the response |
| TC-167 | oversell and bad quantities | FR-9 | integration | Given stock 3, quantity 4; stock 0; unknown item; quantity `0`, `-1`, `1.5`, `21`, `abc`; exactly 3 | Then 409, 409, 404, 400, accepted with stock 0; no order or receipt for the rejected ones |
| TC-168 | simultaneous HTTP orders for the last unit | FR-10 | integration | Given stock 1 and two simultaneous requests | Then one 201 and one 409, stock 0 |
| TC-169 | view a receipt | FR-14 | integration | Given `ORD-0001` | Then plain text; unknown and malformed IDs give identical 404 bodies |
| TC-170 | rating flow | FR-15, FR-16 | integration | Given ratings 5 and 4, then 0, 6, 3.5, abc | Then average 4.5 on search; invalid values 400 and nothing changes |
| TC-171 | money display over HTTP | FR-20 | integration | Given prices `0`, `12.50`, `1000` | Then `$0.00`, `$12.50`, `$1000.00` on pages |

#### `__tests__/integration/http-security.test.ts` (T5.6)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-172 | CSP and nosniff on every HTML response | NFR-2, DR-3 | integration | Given `/`, `/search`, an unknown route and an error page | Then the exact CSP string and `nosniff` on each |
| TC-173 | stored XSS name is escaped | NFR-1 | integration | Given an item named `<img src=x onerror=alert(1)>` | Then the page source has the escaped text and no `<img` element |
| TC-174 | body limit and media type | NFR-4, FR-19 | integration | Given a body over 10 KB and a `text/plain` POST | Then 413 and 400 `UNSUPPORTED_MEDIA_TYPE` |
| TC-175 | no leaks in error bodies | NFR-6, FR-19 | integration | Given a `<script>` name that fails validation and a forced storage failure | Then bodies have no input, path or stack trace |
| TC-176 | foreign Host or Origin rejected | NFR-3, DR-6 | integration | Given foreign `Host` and foreign `Origin` on writes | Then 404 and the item count is unchanged |
| TC-177 | receipt path traversal rejected | NFR-5 | integration | Given `/receipts/..%2f..%2fpackage.json`, `%2e%2e`, `ORD-0001/../x` | Then 404 `ORDER_NOT_FOUND` or `ROUTE_NOT_FOUND`, nothing outside the receipts directory is read |
| TC-178 | uniform error shape everywhere | FR-19 | integration | Given 400, 404, 409, 413 and 500 cases | Then each body has `reason` and a fixed `message`; validation adds closed `field` and `rule` |

#### `__tests__/integration/startup.test.ts` (T6.2)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-179 | listens on 127.0.0.1 only | NFR-3 | integration | Given handlers wired on port 0 | Then the address is `127.0.0.1` and the port is configurable |
| TC-180 | restart keeps items | FR-17 | integration | Given an item added, server stopped, started on the same directory | Then the item is present |
| TC-181 | data directory is git-ignored | FR-13 | integration | Given `.gitignore` | Then it contains a rule for `data/` |

#### `__tests__/integration/receipt-content.test.ts` (T7.1)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-182 | receipt has all required fields | FR-13 | integration | Given a real order placed over HTTP and `data/receipts/ORD-0001.md` read | Then order ID, item name, description, quantity, unit price, total and ISO 8601 UTC timestamp are present |
| TC-183 | total equals unit price times quantity | FR-11, FR-13 | integration | Given price 12.50, quantity 2 | Then the receipt shows `$25.00` |
| TC-184 | no placeholder tokens | FR-13, NFR-6, DR-22 | integration | Given fixtures avoiding the tokens, and a separate item named `null` | Then fixed template parts have no `undefined`, `NaN`, `[object Object]`, `null`; the `null` item name cell equals its escaped name |
| TC-185 | missing description reads Not Found | FR-13, DR-34 | integration | Given an item with no description | Then the receipt Description row is `Not Found` |
| TC-186 | special characters are escaped | FR-13, NFR-1 | integration | Given item names `**x**` and `a\|b` | Then literal text, name cell equals the expected escaped value |
| TC-187 | no paths or secrets | NFR-6 | integration | Given any receipt | Then no file-system path and no secret-like text |
| TC-188 | served receipt equals the file | FR-14 | integration | Given `GET /receipts/ORD-0001` | Then the body equals the file content |
| TC-189 | amounts use money format | FR-20 | integration | Given unit price 1000.00, quantity 20 | Then `$1000.00` and `$20000.00` |
| TC-190 | receipt files stay inside receipts directory | NFR-5 | integration | Given several orders | Then every receipt exists only as `data/receipts/ORD-nnnn.md` |
| TC-191 | receipt item description with Markdown | FR-13, DR-34 | integration | Given description `*bold* #1 [x](y)` | Then the Description row is escaped |

#### `__tests__/integration/capacity.test.ts` (T7.2)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-192 | correct at capacity | NFR-9 | integration | Given a seeded file with 1,000 items and 10,000 orders | Then search, order and restart load are correct |
| TC-193 | p95 timing within loose bound | NFR-8, DR-26 | integration | Given the seeded data, 100 searches and 100 page loads | Then p95 under 800 ms and 2,000 ms; measured p95 printed |

### 2.7 Guards (unit)

#### `__tests__/unit/package-guard.test.ts` (T6.6)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-194 | package has no runtime dependencies | NFR-7 | unit | Given `package.json` | Then there is no `dependencies` key |

#### `__tests__/unit/no-only-skip.test.ts` (T6.6)
| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-195 | no only or skip in tests | NFR-12 | unit | Given all files under `__tests__` | Then none contains `.only` or `.skip` |
| TC-196 | every requirement has a test case | NFR-12 | unit | Given `test-cases.md` | Then FR-1 to FR-20 and NFR-1 to NFR-18 each appear in the traceability table with at least one TC |

### 2.8 Manual and CI checks (no skeleton file)

| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-197 | audit is clean | NFR-7 | manual | Run `npm audit --audit-level=high` | Exit 0, or each finding documented in `verification.md` |
| TC-198 | coverage gate | NFR-10 | manual | Run `npm run test:coverage:all` | Exit 0, at least 90% lines and 90% branches on `src/**` |
| TC-199 | static checks | NFR-11, DR-23 | manual | Run `npm run lint`, `prettier:check`, `check-types`, `build` | Each exits 0 |
| TC-200 | Node 20 and 22 | NFR-13, DR-23 | manual | CI matrix on Node 20.x and 22.x (and the Windows job if P-1 adds it) | Install, checks, tests and coverage pass on each |
| TC-201 | browser checklist | NFR-14, DR-35 | manual | In current Chrome, Edge and Firefox: add an item, search by name and category, order one item, open the receipt, see the no-match message and the `<noscript>` notice | Each step passes; no CSP console errors; results recorded in `verification.md` |
| TC-202 | labels in a real browser | NFR-15 | manual | In each browser, click each label and tab through each form | Focus moves to the matching field; every field is labelled |
| TC-203 | measured p95 recorded | NFR-8, DR-26 | manual | Run `capacity.test.ts` and read the printed p95 | Search under 200 ms and page load under 500 ms locally, or the miss is documented in `verification.md` |
| TC-204 | README limits documented | DR-36, D-2 | manual | Read `README.md` | It states one process per data directory and no restock path |

### 2.9 Code-review additions (CR-03, CR-06, CR-07)

| TC | Title | Requirement | Type | Given / When | Then |
|---|---|---|---|---|---|
| TC-205 | corrupt data file logs a closed code at load | FR-18, NFR-6, DR-33 | unit | Given a corrupt data file, a valid file and a missing file, when the store loads | Then only the corrupt file logs `CORRUPT_DATA_FILE`, with no path or content; the others log nothing |
| TC-206 | invalid PORT exits 1 | NFR-3, DR-16 | integration | Given the built server with `PORT` not a number or out of range | Then exit code 1 and the fixed line `CONFIG_INVALID`; no path or input in the output |
| TC-207 | occupied port exits 1 | NFR-3, DR-16 | integration | Given the built server and a port already in use | Then exit code 1 and the fixed line `BIND_FAILED`; no path or port in the output |

## 3. Traceability: requirement to test cases

| Req | Requirement | Test cases |
|---|---|---|
| FR-1 | Add an item | TC-72, TC-99, TC-133, TC-148, TC-162, TC-180 |
| FR-2 | Validate item input | TC-11, TC-12, TC-15 to TC-24, TC-27, TC-30, TC-73, TC-74, TC-100, TC-163 |
| FR-3 | Reject duplicate names | TC-29, TC-75, TC-76, TC-154, TC-164 |
| FR-4 | List items on Add Item page | TC-77, TC-123, TC-155, TC-162 |
| FR-5 | Search by name or category | TC-29, TC-78, TC-79, TC-80, TC-142, TC-155, TC-165 |
| FR-6 | Show all details and missing fields | TC-18, TC-69, TC-82, TC-124, TC-165 |
| FR-7 | No match message | TC-81, TC-125, TC-165 |
| FR-8 | Place an order | TC-51, TC-58, TC-84, TC-90, TC-101, TC-115, TC-122, TC-152, TC-166 |
| FR-9 | Validate quantity, reject oversell | TC-25, TC-86 to TC-89, TC-114, TC-153, TC-167 |
| FR-10 | Serialise concurrent orders | TC-36, TC-37, TC-102, TC-121, TC-168 |
| FR-11 | Order total | TC-85, TC-166, TC-183 |
| FR-12 | Order confirmation | TC-131, TC-134, TC-135, TC-152, TC-166 |
| FR-13 | Generate a receipt | TC-9, TC-10, TC-49, TC-91, TC-93 to TC-95, TC-98, TC-181, TC-182 to TC-186, TC-191 |
| FR-14 | View a receipt | TC-50, TC-106 to TC-108, TC-141, TC-156, TC-157, TC-169, TC-188 |
| FR-15 | Rate an item | TC-26, TC-67, TC-71, TC-111, TC-131, TC-137, TC-158, TC-170 |
| FR-16 | Show the average rating | TC-68, TC-82, TC-111, TC-126, TC-170 |
| FR-17 | Persist in a JSON file | TC-35, TC-42, TC-44, TC-47, TC-61, TC-63, TC-99, TC-110, TC-115, TC-116, TC-180 |
| FR-18 | Missing or corrupt data file | TC-39, TC-44 to TC-46, TC-53 to TC-58, TC-64, TC-65, TC-112, TC-117, TC-205 |
| FR-19 | Uniform error responses | TC-1, TC-3 to TC-6, TC-27, TC-32, TC-139, TC-140, TC-147, TC-149, TC-150, TC-160, TC-161, TC-163, TC-174, TC-175, TC-178 |
| FR-20 | Money display | TC-13, TC-14, TC-96, TC-123, TC-127, TC-162, TC-171, TC-189 |
| NFR-1 | Output escaping | TC-7, TC-8, TC-94, TC-128, TC-136, TC-173, TC-186 |
| NFR-2 | Response headers | TC-31, TC-32, TC-156, TC-159, TC-172 |
| NFR-3 | Local binding | TC-33, TC-34, TC-145, TC-146, TC-176, TC-179, TC-206, TC-207 |
| NFR-4 | Request limits | TC-6, TC-133, TC-138, TC-143, TC-144, TC-149, TC-151, TC-174 |
| NFR-5 | Path safety | TC-28, TC-48, TC-141, TC-177, TC-190 |
| NFR-6 | No leaks | TC-1, TC-2, TC-4, TC-5, TC-62, TC-97, TC-132, TC-160, TC-161, TC-175, TC-184, TC-187, TC-205 |
| NFR-7 | No runtime deps, clean audit | TC-194, TC-197 |
| NFR-8 | Response time | TC-70, TC-83, TC-193, TC-203 |
| NFR-9 | Capacity | TC-83, TC-192 |
| NFR-10 | Coverage | TC-198 |
| NFR-11 | Static checks | TC-199 |
| NFR-12 | Traceability | TC-195, TC-196 |
| NFR-13 | Runtime Node 20 and 22 | TC-200 |
| NFR-14 | Browsers | TC-130, TC-201 |
| NFR-15 | Accessibility | TC-129, TC-202 |
| NFR-16 | No partial data file | TC-40, TC-41, TC-43, TC-59, TC-60, TC-66, TC-113, TC-118 |
| NFR-17 | Failed order changes nothing | TC-52, TC-103 to TC-105, TC-119 |
| NFR-18 | No negative stock | TC-36, TC-38, TC-92, TC-109, TC-120 |

All 20 FR and 18 NFR rows have at least one test case. Requirements verified only partly by an automated test: NFR-14 (automated structural check TC-130 plus manual TC-201), NFR-15 (TC-129 plus TC-202), NFR-8 (loose bound TC-193 plus manual TC-203). NFR-7, NFR-10, NFR-11 and NFR-13 are verified by CI or command checks (manual type), not by Vitest.

## 4. Traceability: design review decisions to test cases

| DR | Test cases | DR | Test cases |
|---|---|---|---|
| DR-1 | TC-39, TC-57 | DR-19 | TC-20 |
| DR-2 | TC-51, TC-58, TC-122 | DR-20 | TC-16 to TC-18, TC-72, TC-130 |
| DR-3 | TC-31, TC-159, TC-172 | DR-21 | TC-100, TC-114 |
| DR-4 | TC-19, TC-27 | DR-22 | TC-98, TC-184 |
| DR-5 | TC-106 | DR-23 | TC-199, TC-200 |
| DR-6 | TC-145, TC-146, TC-176 | DR-24 | TC-70 |
| DR-7 | TC-46, TC-128 | DR-25 | TC-135 |
| DR-8 | TC-11, TC-12, TC-24, TC-25, TC-28, TC-141, TC-48 | DR-26 | TC-193, TC-203 |
| DR-9 | TC-3, TC-140, TC-142, TC-147 | DR-27 | TC-53, TC-54, TC-55, TC-65, TC-117 |
| DR-10 | TC-40, TC-41 | DR-28 | TC-101, TC-104, TC-107, TC-119 |
| DR-11 | TC-54, TC-56 | DR-29 | TC-3, TC-149 |
| DR-12 | TC-49, TC-52, TC-61, TC-64, TC-105, TC-116 | DR-30 | TC-131 |
| DR-13 | TC-133 to TC-138 | DR-31 | TC-3, TC-108, TC-141, TC-157 |
| DR-14 | TC-79, TC-165 | DR-32 | TC-130 |
| DR-15 | TC-68, TC-126 | DR-33 | TC-56, TC-57, TC-62, TC-104, TC-205 |
| DR-16 | TC-34, TC-35, TC-38, TC-206, TC-207 | DR-34 | TC-91, TC-95, TC-185, TC-191 |
| DR-17 | TC-29, TC-30, TC-75, TC-76 | DR-35 | TC-130, TC-201 |
| DR-18 | TC-80 | DR-36 | TC-204 |

## 5. Skeleton files

All files contain only `import { describe, it } from 'vitest'`, one `describe`, and `it.todo('TC-n: title')` entries. No assertions, no `src` imports, no `.only` or `.skip`.

| File | Task | TCs |
|---|---|---|
| `__tests__/unit/errors.test.ts` | T1.2 | 1 to 2 |
| `__tests__/unit/error-mapping.test.ts` | T1.2 | 3 to 6 |
| `__tests__/unit/escape.test.ts` | T1.3 | 7 to 10 |
| `__tests__/unit/money.test.ts` | T1.3 | 11 to 14 |
| `__tests__/unit/validation.test.ts` | T1.4 | 15 to 30 |
| `__tests__/unit/headers.test.ts` | T1.5 | 31 to 32 |
| `__tests__/unit/config.test.ts` | T1.5 | 33 to 35 |
| `__tests__/unit/write-queue.test.ts` | T2.1 | 36 to 38 |
| `__tests__/unit/node-file-system.test.ts` | T2.2 | 39 to 41 |
| `__tests__/integration/node-file-system.test.ts` | T2.2 | 42 to 43 |
| `__tests__/unit/database-parse.test.ts` | T2.3 | 44 to 47 |
| `__tests__/unit/receipt-store.test.ts` | T2.4 | 48 to 52 |
| `__tests__/unit/database-store.test.ts` | T2.5 | 53 to 62, 205 |
| `__tests__/integration/database-store.test.ts` | T2.5 | 63 to 66 |
| `__tests__/unit/ratings.test.ts` | T3.1 | 67 to 71 |
| `__tests__/unit/items.test.ts` | T3.2 | 72 to 83 |
| `__tests__/unit/orders.test.ts` | T3.3 | 84 to 92 |
| `__tests__/unit/receipt.test.ts` | T4.1 | 93 to 98 |
| `__tests__/unit/shop-service.test.ts` | T4.2 | 99 to 114 |
| `__tests__/integration/shop-service.test.ts` | T4.3 | 115 to 122 |
| `__tests__/unit/pages.test.ts` | T5.1 | 123 to 132 |
| `__tests__/unit/client-script.test.ts` | T5.2 | 133 to 138 |
| `__tests__/unit/router.test.ts` | T5.3 | 139 to 142 |
| `__tests__/unit/http-adapter.test.ts` | T5.4 | 143 to 147 |
| `__tests__/unit/handlers.test.ts` | T5.5 | 148 to 161 |
| `__tests__/integration/api-flows.test.ts` | T5.6 | 162 to 171 |
| `__tests__/integration/http-security.test.ts` | T5.6 | 172 to 178 |
| `__tests__/integration/startup.test.ts` | T6.2 | 179 to 181, 206 to 207 |
| `__tests__/integration/receipt-content.test.ts` | T7.1 | 182 to 191 |
| `__tests__/integration/capacity.test.ts` | T7.2 | 192 to 193 |
| `__tests__/unit/package-guard.test.ts` | T6.6 | 194 |
| `__tests__/unit/no-only-skip.test.ts` | T6.6 | 195 to 196 |

TC-197 to TC-204 are manual or CI checks and have no skeleton file; they are run in the testing stage.

## 6. Notes for development

- `TC-196` reads this file; keep the traceability table in section 3 in the same format.
- Fixtures for tests are T1.6 (`__tests__/fixtures/`); they are not test files and are not created in this stage.
- Counts: 207 test cases (199 automated skeleton entries in 32 files, 8 manual or CI), 38 of 38 FR and NFR traced, 36 of 36 DR traced.
