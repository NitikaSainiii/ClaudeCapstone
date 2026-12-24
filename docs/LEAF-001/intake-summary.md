# LEAF-001 Intake Summary

## Restated story
A shop owner wants a simple web app, replacing a spreadsheet, to manage plant stock and sales. The owner adds plants (name, category, price, quantity in stock, optional short description) on one page that also lists them. A search page finds plants by partial, case-insensitive name or category, shows all details, shows "No plants found" when nothing matches, and shows "Not Found" for any missing optional field. From a result the owner orders a quantity. The order is saved (item, quantity, total price, timestamp) and stock is reduced. Orders above available stock are rejected with a clear message. Each order produces a Markdown receipt (order ID, item, quantity, unit price, total, timestamp). Stretch: rate an item 1 to 5 and show the average on search results. Constraints: validate all input; store data in a local JSON file that starts empty (without crashing) if missing or corrupt; error messages never reveal file paths or secrets.

## Actors
| Actor | Role |
|---|---|
| Shop owner | Sole human user: adds items, searches, orders, optionally rates |
| System (web app and JSON store) | Validates, persists, generates receipts |

## Goals
| # | Goal |
|---|---|
| G1 | Add and list plants (AC1) |
| G2 | Search by name or category with clear empty and missing-field output (AC2) |
| G3 | Place orders that reduce stock and reject oversell (AC3) |
| G4 | Generate a Markdown receipt per order (AC4) |
| G5 | (Stretch) Rate items and show the average (AC5) |
| G6 | Robust, validated, leak-free operation (Constraints) |

## Assumptions
- Single local owner; no authentication or roles.
- Tech stack per AGENTS.md: Node built-in `http`, plain HTML, JSON file, no runtime dependencies.
- "Missing optional field" means the description, and the average rating when no ratings exist.
- Order IDs follow `ORD-0001` style (conventions.md).
- Prices and totals are held as integer cents and displayed with 2 decimals.
- Receipts are Markdown files generated on the server.

## Open questions
Each has a recommended default (from IMPLEMENTATION_PLAN.md section 12); the defaults apply unless the human changes them.

| # | Question | Recommended default |
|---|---|---|
| Q1 | Login or roles? | None; single owner |
| Q2 | Edit or delete items? | Out of scope (add only) |
| Q3 | Duplicate item names? | Reject (case-insensitive) |
| Q4 | Search scope? | One box matching name or category |
| Q5 | Is an order stored as a record? | Yes, with a sequential ID |
| Q6 | Money representation? | Integer cents internally, 2 decimals shown |
| Q7 | Is rating included? | Yes, optional, whole numbers 1 to 5 |
| Q8 | Concurrent orders for the last item? | Serialise writes; second order rejected |
| Q9 | Maximum lengths? | Name 80, category 40, description 500 characters |
| Q10 | Receipt storage? | `data/receipts/<orderId>.md`, never committed |

Further gaps the story does not answer (no seed default; flagged for the human):
| # | Question | Suggested default |
|---|---|---|
| Q11 | Upper caps on price and quantity? | Set sensible caps in requirements (to be confirmed) |
| Q12 | Can one item be rated multiple times, and is there any per-user limit? | Allow repeated ratings; average over all |
| Q13 | Behaviour on empty search query? | List all items |
| Q14 | Is a quantity of 0 allowed when adding an item, and a price of 0? | Quantity 0 and price 0 allowed (story says price >= 0) |
| Q15 | Must the receipt be viewable or downloadable in the UI, or only saved to disk? | Show a link/confirmation; file saved on disk |
| Q16 | Order quantity must be at least 1? | Yes, whole number >= 1 |

## Risk flags
| Area | Risk |
|---|---|
| Security | XSS and injection via item names, descriptions and receipt text; Markdown special characters in receipts |
| Security | Receipt path traversal via order ID |
| Security | Error messages leaking paths, secrets or raw input |
| Data | Float error and numeric overflow in price and total |
| Data | Corrupt or missing JSON file; non-atomic writes corrupting data |
| Data | Duplicate item names differing only by case |
| Concurrency | Oversell when two orders arrive at once; interleaved writes to the JSON file |
| Process | Subagents cannot ask the human; open questions are relayed by the orchestrator |

## Readiness verdict
**Ready**, conditional on the human accepting or changing the recommended defaults for Q1 to Q16. None of the open questions blocks requirements writing; each has a default that can be adopted and recorded as an assumption.
