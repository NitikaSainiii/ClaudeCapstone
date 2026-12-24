# LEAF-001 Requirements

Keywords: MUST = mandatory; SHOULD = expected unless a documented reason exists; MAY = optional.

Sources: `user-story.md` (story), `.claude/skills/requirements-analysis/questions.md` (Q1 to Q29, recorded answers), `AGENTS.md` and `.claude/rules/` (rules). Every requirement cites its source. Anything not covered by those sources is listed in section 6 as an open question and is not part of any requirement.

## 1. Overview
A small plant-shop web app for a single local shop owner. The owner adds plants (name, category, price, stock, optional description) on one page that also lists them, searches by name or category, orders one item per order (which reduces stock), and receives a Markdown receipt for each order. Stretch: rate an item 1 to 5 and show the average on search results. Data is kept in a local JSON file.

Terms: "item" = a plant record. "Validation error" = a request rejected for invalid input. Amounts are shown as `$` plus 2 decimals (for example `$12.50`).

## 2. Clarifications log
| # | Question | Answer | Decider |
|---|---|---|---|
| Q1 | Login or roles? | None, single local owner | default accepted (human) |
| Q2 | Edit or delete items? | Out of scope, add only | default accepted (human) |
| Q3 | Duplicate item names? | Reject, case-insensitive, trimmed | default accepted (human) |
| Q4 | Search scope? | One box matching name or category, partial, case-insensitive | default accepted (human) |
| Q5 | Is an order stored as a record? | Yes, with a sequential ID (`ORD-0001`), global and never reused | default accepted (human) |
| Q6 | Money representation and display? | Integer cents internally, shown with 2 decimals and a `$` prefix | default accepted (human) |
| Q7 | Is rating included? | Yes, optional, whole numbers 1 to 5 (SHOULD) | default accepted (human) |
| Q8 | Concurrent orders for the last item? | Serialise writes; second order rejected with the insufficient-stock message | default accepted (human) |
| Q9 | Maximum lengths? | Name 80, category 40, description 500; name and category required after trimming; empty description counts as missing | default accepted (human) |
| Q10 | Receipt storage? | `data/receipts/<orderId>.md`, git-ignored | default accepted (human) |
| Q11 | Price and quantity caps: confirm or change? | Confirm caps: price 0.00 to 1000.00; stock 0 to 10000; order quantity 1 to 20 and never above stock | human |
| Q12 | Can one item be rated repeatedly? | Yes, average over all ratings | default accepted (human) |
| Q13 | Empty search query? | Empty query: lists all items with stock above 0 (see FR-5, OQ-7) | default accepted (human) |
| Q14 | Are quantity 0 and price 0 allowed when adding an item? | Yes | default accepted (human) |
| Q15 | Is the receipt viewable in the UI? | Confirmation with order ID and a link to view the receipt as plain text; no download or print | default accepted (human) |
| Q16 | Order quantity at least 1? | Yes, whole number | default accepted (human) |
| Q17 | Can one order contain several items, or one item per order? | One item per order | human |
| Q18 | Does the owner need to view order history? | No | default accepted (human) |
| Q19 | Price input format? | Plain decimal, at most 2 decimal places; reject exponents, separators, symbols, extra decimals; no silent rounding | default accepted (human) |
| Q20 | Control characters, HTML or Markdown characters in text fields? | Accept printable text, reject control characters, escape on output, do not strip on input | default accepted (human) |
| Q21 | Timestamp format? | ISO 8601 UTC | default accepted (human) |
| Q22 | Sorting? | Add Item list newest first; search results by name A to Z, case-insensitive | default accepted (human) |
| Q23 | Error body and HTTP statuses? | Uniform JSON with a stable `reason` code and fixed message naming the field and rule, never echoing raw input; 400 validation, 404 unknown item or order, 409 oversell or duplicate name, 500 storage failure | default accepted (human) |
| Q24 | When the data file is corrupt, what happens on the next write? | Keep a .corrupt backup | human |
| Q25 | Network binding? | 127.0.0.1 only, configurable port | default accepted (human) |
| Q26 | Body size and content type? | Max 10 KB (413 otherwise), JSON for API writes; HTML responses carry a Content-Security-Policy and `X-Content-Type-Options: nosniff` | default accepted (human) |
| Q27 | Scale and speed? | Up to 1,000 items and 10,000 orders; search under 200 ms, page load under 500 ms locally | default accepted (human) |
| Q28 | Browsers and accessibility? | Current Chrome, Edge, Firefox; plain accessible HTML with labelled fields; no JS frameworks | default accepted (human) |
| Q29 | Quality thresholds? | 90% line and branch coverage, `npm audit` high clean, Node 20 and 22 in CI, every FR/NFR traced to a test | default accepted (human) |

## 3. Functional requirements

### Add Item
**FR-1 Add an item (MUST).** The system MUST let the owner add an item with name, category, price, stock quantity and an optional description. Source: story AC1.
- Given the Add Item page, When the owner submits name "Monstera", category "Indoor", price "12.50", stock "5" and no description, Then the item is saved and appears in the list on the same page with price `$12.50` and stock 5.
- Given a saved item, When the app is restarted, Then the item is still present with identical values.

**FR-2 Validate item input (MUST).** The system MUST validate every field before any write and reject invalid input without changing stored data. Source: story Constraints, Q9, Q11, Q14, Q19, Q20, `plant-shop.md`, `security.md`.
- Name: required after trimming; at most 80 characters. Category: required after trimming; at most 40 characters. Description: optional; at most 500 characters; an empty description counts as missing.
- Price: plain decimal, at most 2 decimal places, 0.00 to 1000.00 inclusive. Given "1000.01", "-1", "1e2", "1,000", "$5", "5.123" or "abc", Then the request is rejected and nothing is saved. Given "0" or "5.10", Then it is accepted with no rounding.
- Stock: whole number 0 to 10000 inclusive. Given "2.5", "-1", "10001" or "abc", Then the request is rejected. Given "0", Then it is accepted.
- Text fields containing control characters MUST be rejected. Printable text including `<`, `>`, `*`, `|` and backticks MUST be accepted and stored unchanged.
- Given a name of 81 characters, Then it is rejected; given 80, Then it is accepted (same boundary rule for category 40/41 and description 500/501).

**FR-3 Reject duplicate names (MUST).** Source: Q3, Q23. Given an item named "Monstera" exists, When the owner adds " monstera " (any case, surrounding spaces), Then the request is rejected with the duplicate-name error (409) and the item count is unchanged.

**FR-4 List items on the Add Item page (MUST).** Source: story AC1, Q22. Given N saved items, When the Add Item page loads, Then all N items are listed newest first, each showing name, category, price, stock and description (or `Not Found` if missing).

### Search
**FR-5 Search by name or category (MUST).** Source: story AC2, Q4, Q13, Q22, OQ-7 (decided by human). Given items exist, When the owner searches for a term, Then the results contain exactly the items with stock above 0 whose name or category contains the term, ignoring case, ordered by name A to Z, case-insensitive.
- Given items "Monstera" (Indoor) and "Cactus" (Desert), both with stock above 0, When searching "mon", Then only Monstera is returned. When searching "DESERT", Then only Cactus is returned.
- Given an empty query, Then all items with stock above 0 are listed.
- Items with stock 0 MUST NOT appear in search results (they still appear on the Add Item list, FR-4). Given "Monstera" with stock 0 and "Cactus" with stock 2, When searching "mon", Then no results are returned and the "No plants found" message is shown (FR-7); When searching with an empty query, Then only Cactus is returned.

**FR-6 Show all details and missing fields (MUST).** Source: story AC2, `plant-shop.md`. Each search result MUST show name, category, price, stock, description and average rating. Given an item with no description, Then the description is shown as `Not Found`. Given an item with no ratings, Then the average rating is shown as `No ratings yet`.

**FR-7 No match message (MUST).** Source: story AC2, `plant-shop.md`. Given no item matches the query, When the search runs, Then the page shows the text "No plants found" and no result rows.

### Orders
**FR-8 Place an order (MUST).** Source: story AC3, Q5, Q17, Q21. From a search result the owner MUST be able to order a quantity of that one item (one item per order).
- Given an item with stock 5 and price 12.50, When the owner orders quantity 2, Then an order is stored with item, quantity 2, unit price, total 2500 cents, an ISO 8601 UTC timestamp and a sequential ID of the form `ORD-0001`, and the item's stock becomes 3.
- Order IDs MUST be unique and MUST NOT be reused, including after restart.

**FR-9 Validate order quantity and reject oversell (MUST).** Source: story AC3, Q11, Q16, Q23, OQ-4 and OQ-7 (decided by human). Quantity MUST be a whole number from 1 to 20 and MUST NOT exceed the item's available stock.
- Given stock 3, When ordering 4 (in range 1 to 20 but above stock), Then the order is rejected with HTTP 409 and a clear insufficient-stock message, stock stays 3 and no order or receipt is created.
- Given quantity "0", "-1", "1.5", "21" or "abc", Then the request is rejected and nothing changes.
- Given an item with stock 0, When an order for quantity 1 is sent directly through the API, Then it is rejected with HTTP 409 and the insufficient-stock message, and no order or receipt is created.
- Given an unknown item ID, Then the response is 404.
- Given stock 3, When ordering exactly 3, Then it is accepted and stock becomes 0.

**FR-10 Serialise concurrent orders (MUST).** Source: Q8, `plant-shop.md`. Given an item with stock 1, When two order requests for quantity 1 arrive at the same time, Then exactly one succeeds, the other is rejected with the insufficient-stock message, stock is 0 and exactly one order exists.

**FR-11 Order total (MUST).** Source: story AC3, Q6, Q11. The total MUST equal unit price in cents times quantity, computed in integer cents. Given price 1000.00 and quantity 20, Then the total is 2000000 cents.

**FR-12 Order confirmation (MUST).** Source: Q15, Q18. After a successful order the UI MUST show a confirmation containing the order ID and a link to view the receipt. There is no order-history page.

### Receipts
**FR-13 Generate a receipt (MUST).** Source: story AC4, Q10, `plant-shop.md`, NDP-3 (decided by human). Each successful order MUST produce a Markdown receipt stored at `data/receipts/<orderId>.md` containing order ID, item name, item description, quantity, unit price, total and timestamp.
- Given order ORD-0001 for 2 x Monstera at `$12.50`, Then the receipt contains `ORD-0001`, `Monstera`, `2`, `$12.50`, `$25.00` and the ISO 8601 UTC timestamp.
- Markdown special characters in user-supplied text MUST be escaped (rule: `plant-shop.md`, `security.md`). Given an item named `**x**`, Then the receipt shows it as literal text, not bold.
- Missing optional fields in a receipt MUST render as `Not Found` (rule: `plant-shop.md`). Given an item with no description, Then the receipt shows the description as `Not Found`. Given an item with a description, Then the receipt shows it with Markdown special characters escaped.

**FR-14 View a receipt (MUST).** Source: Q15, OQ-11 (decided by human). Given an existing order, When the owner opens the receipt link, Then the receipt is returned as plain text. There is no download or print feature. Given a malformed order ID or an order ID that does not exist, Then the response is 404 with the same uniform error body for both cases.

### Ratings (stretch)
**FR-15 Rate an item (SHOULD).** Source: story AC5, Q7, Q12, OQ-8 (decided by human). The system SHOULD let the owner rate an item with a whole number from 1 to 5 inclusive, using a rating control on each search result row. Given rating "0", "6", "3.5" or "abc", Then it is rejected and nothing changes. Repeat ratings of the same item are allowed and each is stored.

**FR-16 Show the average rating (SHOULD).** Source: story AC5, Q12, OQ-1 (decided by human). Given an item with ratings 5 and 4, When it appears in search results, Then it shows an average of 4.5. The average is over all ratings of the item and MUST be shown with exactly 1 decimal place, rounded half up. Given ratings 5, 5 and 4, Then it shows 4.7. Given a single rating 3, Then it shows 3.0.

### Storage and errors
**FR-17 Persist data in a local JSON file (MUST).** Source: story Constraints. Items, orders, ratings and the order sequence MUST persist in a local JSON file across restarts.

**FR-18 Missing or corrupt data file (MUST).** Source: story Constraints, Q24, `plant-shop.md`, OQ-5 and OQ-6 (decided by human).
- Given no data file exists or the data file is corrupt, When the app starts, Then it starts empty and does not crash.
- Given no data file exists, When the app starts, Then no backup file is created.
- Given a corrupt data file, When the next write happens, Then a `.corrupt` backup of the corrupt file is kept. The backup name MUST include a timestamp and MUST NOT contain a colon.
- Given a second corrupt start after an earlier one, Then the earlier backup is kept unchanged and a new backup with a different timestamped name is created.

**FR-19 Uniform error responses (MUST).** Source: Q23, Q26, `security.md`, OQ-9 (decided by human). Every API error MUST be JSON containing a stable `reason` code and a fixed message template that names the field and rule. Statuses: 400 validation, 404 unknown item or order, 409 oversell or duplicate name, 413 body over 10 KB, 500 storage failure. Messages MUST NOT contain raw user input, file paths, stack traces or secrets. Given a request with name `<script>` that fails validation, Then the response body does not contain `<script>`. Given an API write whose content type is not JSON, Then the response is 400 with reason `UNSUPPORTED_MEDIA_TYPE`.

**FR-20 Money display (MUST).** Source: Q6, `AGENTS.md`, OQ-3 (decided by human). All amounts shown in the UI and receipts MUST be formatted as `$` followed by the value with exactly 2 decimals and no thousands separator (for example `$0.00`, `$12.50`, `$1000.00`).

## 4. Non-functional requirements

### Security
**NFR-1 Output escaping (MUST).** Source: Q20, `security.md`. Every user-supplied string rendered in HTML MUST be HTML-escaped. Given an item name `<img src=x onerror=alert(1)>`, When listed or searched, Then the page source contains the escaped text and no executable element is created.

**NFR-2 Response headers (MUST).** Source: Q26. Every HTML response MUST include a `Content-Security-Policy` header and `X-Content-Type-Options: nosniff`.

**NFR-3 Local binding (MUST).** Source: Q25. The server MUST listen on 127.0.0.1 only; the port MUST be configurable.

**NFR-4 Request limits (MUST).** Source: Q26. Request bodies over 10 KB MUST be rejected with 413. API write requests MUST use JSON.

**NFR-5 Path safety (MUST).** Source: `security.md`. File paths MUST resolve only inside their intended directory (receipts inside `data/receipts/`); `..` and absolute paths MUST be rejected.

**NFR-6 No leaks (MUST).** Source: story Constraints, `security.md`. Messages shown to users MUST NOT contain file paths, stack traces, secrets or raw input.

**NFR-7 No runtime dependencies and clean audit (MUST).** Source: `AGENTS.md`, `security.md`, Q29. `package.json` MUST have no `dependencies`; `npm audit --audit-level=high` MUST report no high or critical findings, or each is documented.

### Reliability
**NFR-16 No partial data file (MUST).** Source: OQ-10 (decided by human, ODP-5). The data file MUST never be left partially written. Given a save that fails part-way, Then the data file on disk is byte-identical to its content before the save.

**NFR-17 Failed order changes nothing (MUST).** Source: OQ-10 (decided by human, ODP-5). A receipt MUST be written first and the data file second. Given an order whose receipt write or data save fails, Then the response is 500, item stock is unchanged, no order record exists and no receipt is served for that order ID.

**NFR-18 No negative stock (MUST).** Source: OQ-10 (decided by human, ODP-5). Given an item with stock S and 50 simultaneous order requests for quantity 1, Then at most S succeed, the rest are rejected with 409, and the final stock is never below 0.

### Performance
**NFR-8 Response time (SHOULD).** Source: Q27, OQ-2 (decided by human). With 1,000 items and 10,000 orders on a local machine, search SHOULD respond in under 200 ms and page load SHOULD take under 500 ms, measured as the 95th percentile (p95) over 100 requests.

**NFR-9 Capacity (MUST).** Source: Q27. The system MUST operate correctly with up to 1,000 items and 10,000 orders.

### Maintainability
**NFR-10 Coverage (MUST).** Source: Q29, `AGENTS.md`. Tests MUST reach at least 90% line and 90% branch coverage on `src/**`.

**NFR-11 Static checks (MUST).** Source: `AGENTS.md`. `npm run lint`, `npm run prettier:check`, `npm run check-types` and `npm run build` MUST each exit 0.

**NFR-12 Traceability (MUST).** Source: Q29, `AGENTS.md`. Every FR and NFR MUST map to at least one test; no `.only` or `.skip` in tests.

### Compatibility
**NFR-13 Runtime (MUST).** Source: Q29. The app MUST build and pass tests on Node 20 and 22 (CI).

**NFR-14 Browsers (MUST).** Source: Q28, NDP-4 (decided by human). Pages MUST work in current Chrome, Edge and Firefox using plain HTML with no JavaScript framework. This is verified by a manual browser checklist (add, search, order, view receipt) run in each browser, with results recorded in `verification.md`.

**NFR-15 Accessibility (MUST).** Source: Q28. Every form field MUST have an associated label (100% of fields).

## 5. Out of scope
- Login, roles, authentication (Q1).
- Edit or delete of items (Q2).
- Multi-item orders (Q17); order-history page (Q18).
- Receipt download or print (Q15).

## 6. Assumptions and open questions

### Assumptions
- A1: "Missing optional field" means the item description (story AC2). An item with no ratings shows `No ratings yet` per `plant-shop.md`.

### Decided
- OQ-1: decided by human (ODP-1). Average rating is shown with 1 decimal place, rounded half up. Applied in FR-16.
- OQ-2: decided by human (ODP-2). NFR-8 is measured as p95 over 100 requests. Applied in NFR-8.
- OQ-3: decided by human (ODP-3). Amounts have no thousands separator (`$1000.00`). Applied in FR-20.
- OQ-4: decided by human. An order quantity in range (1 to 20) but above available stock is rejected with HTTP 409 and the insufficient-stock message (consistent with Q23). Applied in FR-9.
- OQ-5: decided by human (ODP-4). A missing data file starts empty with no backup. Applied in FR-18.
- OQ-6: decided by human (ODP-4). Each corrupt start keeps its own timestamped, colon-free backup; earlier backups are never overwritten. Applied in FR-18.
- OQ-7: decided by human. An item with stock 0 does not appear in search results (hidden); it still appears on the Add Item list. An order request for a stock-0 item made directly through the API is still rejected with 409 and the insufficient-stock message. Applied in FR-5 and FR-9.
- OQ-8: decided by human (ODP-7). The rating control is on each search result row. Applied in FR-15.
- OQ-9: decided by human (ODP-6). A non-JSON API write returns 400 with reason `UNSUPPORTED_MEDIA_TYPE`. Applied in FR-19.
- OQ-10: decided by human (ODP-5). The receipt is written first, then the data file; three NFRs added (no partial data file, a failed order changes nothing, no negative stock). Applied in NFR-16, NFR-17, NFR-18.
- OQ-11: decided by human (ODP-8). A bad or unknown receipt ID returns 404. Applied in FR-14.
- NDP-3: decided by human. The receipt includes the item description. Applied in FR-13.
- NDP-4: decided by human. NFR-14 is verified by a manual browser checklist. Applied in NFR-14.

### Open questions (not decided: for the human)
None.

## 7. Traceability
| ID | Requirement | Test(s) |
|---|---|---|
| FR-1 | Add an item | TC-72, TC-99, TC-133, TC-148, TC-162, TC-180 |
| FR-2 | Validate item input | TC-11, TC-12, TC-15 to TC-24, TC-27, TC-30, TC-73, TC-74, TC-100, TC-163 |
| FR-3 | Reject duplicate names | TC-29, TC-75, TC-76, TC-154, TC-164 |
| FR-4 | List items on Add Item page | TC-77, TC-123, TC-155, TC-162 |
| FR-5 | Search by name or category | TC-29, TC-78, TC-79, TC-80, TC-142, TC-155, TC-165 |
| FR-6 | Show all details and missing fields | TC-18, TC-69, TC-82, TC-124, TC-165 |
| FR-7 | No match message | TC-81, TC-125, TC-165 |
| FR-8 | Place an order | TC-51, TC-58, TC-84, TC-90, TC-101, TC-115, TC-122, TC-152, TC-166 |
| FR-9 | Validate order quantity, reject oversell | TC-25, TC-86 to TC-89, TC-114, TC-153, TC-167 |
| FR-10 | Serialise concurrent orders | TC-36, TC-37, TC-102, TC-121, TC-168 |
| FR-11 | Order total | TC-85, TC-166, TC-183 |
| FR-12 | Order confirmation | TC-131, TC-134, TC-135, TC-152, TC-166 |
| FR-13 | Generate a receipt | TC-9, TC-10, TC-49, TC-91, TC-93 to TC-95, TC-98, TC-181, TC-182 to TC-186, TC-191 |
| FR-14 | View a receipt | TC-50, TC-106 to TC-108, TC-141, TC-156, TC-157, TC-169, TC-188 |
| FR-15 | Rate an item | TC-26, TC-67, TC-71, TC-111, TC-131, TC-137, TC-158, TC-170 |
| FR-16 | Show average rating | TC-68, TC-82, TC-111, TC-126, TC-170 |
| FR-17 | Persist data in JSON file | TC-35, TC-42, TC-44, TC-47, TC-61, TC-63, TC-99, TC-110, TC-115, TC-116, TC-180 |
| FR-18 | Missing or corrupt data file | TC-39, TC-44 to TC-46, TC-53 to TC-58, TC-64, TC-65, TC-112, TC-117 |
| FR-19 | Uniform error responses | TC-1, TC-3 to TC-6, TC-27, TC-32, TC-139, TC-140, TC-147, TC-149, TC-150, TC-160, TC-161, TC-163, TC-174, TC-175, TC-178 |
| FR-20 | Money display | TC-13, TC-14, TC-96, TC-123, TC-127, TC-162, TC-171, TC-189 |
| NFR-1 | Output escaping | TC-7, TC-8, TC-94, TC-128, TC-136, TC-173, TC-186 |
| NFR-2 | Response headers | TC-31, TC-32, TC-156, TC-159, TC-172 |
| NFR-3 | Local binding | TC-33, TC-34, TC-145, TC-146, TC-176, TC-179 |
| NFR-4 | Request limits | TC-6, TC-133, TC-138, TC-143, TC-144, TC-149, TC-151, TC-174 |
| NFR-5 | Path safety | TC-28, TC-48, TC-141, TC-177, TC-190 |
| NFR-6 | No leaks | TC-1, TC-2, TC-4, TC-5, TC-62, TC-97, TC-132, TC-160, TC-161, TC-175, TC-184, TC-187 |
| NFR-7 | No runtime deps, clean audit | TC-194 (automated); TC-197 (`npm audit`, command check; clean at review, see code-review.md) |
| NFR-8 | Response time | TC-70, TC-83, TC-193 (automated, loose bound); TC-203 (manual p95, for `verification.md`) |
| NFR-9 | Capacity | TC-83, TC-192 |
| NFR-10 | Coverage | TC-198 (command check: `npm run test:coverage:all`; 98.85% lines, 98.24% branches at review) |
| NFR-11 | Static checks | TC-199 (command check; all four exit 0 at review) |
| NFR-12 | Traceability | TC-195, TC-196 |
| NFR-13 | Runtime | TC-200 (CI matrix; not verifiable locally, see code-review.md finding CR-01) |
| NFR-14 | Browsers | TC-130 (automated structure); TC-201 (manual checklist, for `verification.md`) |
| NFR-15 | Accessibility | TC-129 (automated); TC-202 (manual, for `verification.md`) |
| NFR-16 | No partial data file | TC-40, TC-41, TC-43, TC-59, TC-60, TC-66, TC-113, TC-118 |
| NFR-17 | Failed order changes nothing | TC-52, TC-103 to TC-105, TC-119 |
| NFR-18 | No negative stock | TC-36, TC-38, TC-92, TC-109, TC-120 |

## 8. Change log
| Date | Change | Source |
|---|---|---|
| 2026-12-16 | Q13 row corrected to match FR-5 (empty query lists items with stock above 0). | DR-14 |
| 2026-12-16 | OQ-1 and OQ-3 recorded as decided; formats stated in FR-16 and FR-20. | DR-15 |
| 2026-12-16 | OQ-2, OQ-5, OQ-6, OQ-8, OQ-9, OQ-11, NDP-3 and NDP-4 recorded as decided and applied in NFR-8, FR-18, FR-15, FR-19, FR-14, FR-13 and NFR-14. | DR-26, DR-27, DR-29, DR-30, DR-31, DR-34, DR-35 |
| 2026-12-16 | OQ-10 decided; NFR-16, NFR-17, NFR-18 added; traceability extended. | DR-28 |
