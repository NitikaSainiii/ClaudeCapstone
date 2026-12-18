# LEAF-001: Plant shop inventory, search and ordering

**As a** shop owner, **I want** a simple web app where I can add plants with their
details, search for them, and take purchase orders, **so that** I can manage stock and
sales without a spreadsheet.

## Acceptance criteria (high level)
1. Add Item page: add a plant with name, category, price, quantity in stock and an
   optional short description; added items are listed on the same page.
2. Search page: search by name or category (partial, case-insensitive). Results show all
   details. No match shows a clear "No plants found" message. Any missing optional field
   is shown as "Not Found".
3. Purchase order: from a result I can order a quantity. The order is saved with item,
   quantity, total price and timestamp, and stock is reduced. Ordering more than the
   available stock is rejected with a clear message.
4. Each order produces a receipt document (Markdown) with order ID, item, quantity,
   unit price, total and timestamp.
5. (Stretch) Rate an item 1 to 5; the average shows on search results.

## Constraints
- All input is validated (price >= 0, quantity is a whole number, name required, length limits).
- Data is stored in a local JSON file. If it is missing or corrupt, the app starts empty
  and does not crash.
- Error messages shown to users never reveal file paths or secrets.
