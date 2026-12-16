---
paths:
  - "src/**"
---

- Validate before any write: name required (max 80), category (max 40), description optional (max 500), price >= 0, stock a whole number >= 0.
- Process boundary: only `server.ts` touches `process`. Storage goes through an injected file-system interface.
- Concurrent orders: serialise writes; a second order for the last unit is rejected.
- All output is HTML-escaped; receipts escape Markdown special characters.
- Money is integer cents internally, shown with 2 decimals.
- Missing optional fields render as `Not Found`; no ratings renders `No ratings yet`; empty search renders `No plants found`.
- A missing or corrupt data file means start empty, never crash.
- Typed errors (`reason`, `{ cause }`); fixed messages that never leak paths or raw input.
