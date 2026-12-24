# Canonical clarifying questions for LEAF-001

Use this wording and these options exactly, every time the question round runs. Do not reword, reorder, renumber or add questions. Anything not covered here is not asked; if the story leaves a gap, list it under "open questions" in the requirements file instead of deciding it.

Each answer is logged with its decider: `human` for explicit answers, `default accepted (human)` for batch-accepted defaults.

## Asked individually (options as shown to the human)

| # | Question | Options (first is the recommended default) |
|---|---|---|
| Q11 | Price and quantity caps: confirm or change? | Confirm caps / Change them |
| Q17 | Can one order contain several items, or one item per order? | One item per order (Recommended) / Multiple items (cart) |
| Q24 | When the data file is corrupt, what happens on the next write? | Keep a .corrupt backup (Recommended) / Overwrite it |
| Defaults | Accept the recommended defaults for all questions not asked separately? | Accept all (Recommended) / I'll list changes |

## Batch defaults (accepted together)

**Scope**
- Q1 Login or roles? Default: none, single local owner.
- Q2 Edit or delete items? Default: out of scope, add only.
- Q5 Is an order stored as a record? Default: yes, with a sequential ID (`ORD-0001`), global and never reused.
- Q7 Is rating included? Default: yes, optional, whole numbers 1 to 5 (SHOULD).
- Q12 Can one item be rated repeatedly? Default: yes, average over all ratings.
- Q18 Does the owner need to view order history? Default: no.

**Inputs**
- Q3 Duplicate item names? Default: reject, case-insensitive, trimmed.
- Q9 Maximum lengths? Default: name 80, category 40, description 500; name and category required after trimming; empty description counts as missing.
- Q14 Are quantity 0 and price 0 allowed when adding an item? Default: yes.
- Q16 Order quantity at least 1? Default: yes, whole number.
- Q19 Price input format? Default: plain decimal, at most 2 decimal places; reject exponents, separators, symbols, extra decimals; no silent rounding.
- Q20 Control characters, HTML or Markdown characters in text fields? Default: accept printable text, reject control characters, escape on output, do not strip on input.

**Outputs**
- Q4 Search scope? Default: one box matching name or category, partial, case-insensitive.
- Q6 Money representation and display? Default: integer cents internally, shown with 2 decimals and a `$` prefix.
- Q10 Receipt storage? Default: `data/receipts/<orderId>.md`, git-ignored.
- Q13 Empty search query? Default: list all items.
- Q15 Is the receipt viewable in the UI? Default: confirmation with order ID and a link to view the receipt as plain text; no download or print.
- Q21 Timestamp format? Default: ISO 8601 UTC.
- Q22 Sorting? Default: Add Item list newest first; search results by name A to Z, case-insensitive.

**Errors**
- Q8 Concurrent orders for the last item? Default: serialise writes; second order rejected with the insufficient-stock message.
- Q23 Error body and HTTP statuses? Default: uniform JSON with a stable `reason` code and fixed message naming the field and rule, never echoing raw input; 400 validation, 404 unknown item or order, 409 oversell or duplicate name, 500 storage failure.

**Security**
- Q25 Network binding? Default: 127.0.0.1 only, configurable port.
- Q26 Body size and content type? Default: max 10 KB (413 otherwise), JSON for API writes; HTML responses carry a Content-Security-Policy and `X-Content-Type-Options: nosniff`.

**Non-functional**
- Q27 Scale and speed? Default: up to 1,000 items and 10,000 orders; search under 200 ms, page load under 500 ms locally.
- Q28 Browsers and accessibility? Default: current Chrome, Edge, Firefox; plain accessible HTML with labelled fields; no JS frameworks.
- Q29 Quality thresholds? Default: 90% line and branch coverage, `npm audit` high clean, Node 20 and 22 in CI, every FR/NFR traced to a test.

## Answers
Never stored here. Every run asks the four individual questions again; answers go into the clarifications log of `requirements.md`.
