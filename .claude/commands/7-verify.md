---
description: 'SDLC Step 7 – Run the full verification suite and the receipt content-quality check; record verification.md'
---

Use the `testing` subagent (Agent tool). Run the `verify-plant-shop` skill in **full** mode, including `npm run test:coverage:all`. Then:

1. **CI-equivalent run.** Use a clean clone with `core.autocrlf=false` and run every command from `.github/workflows/nodejs.yml`, in order.
2. **Content quality.** Run the receipt content-quality integration test against a real order's receipt (see the testing rule).
3. **Smoke run.** Add item, search, order, rating, receipt.

Record every command, its result and the coverage in `docs/LEAF-001/verification.md`, with a requirement-by-requirement matrix and any limitations. Do not mark anything as passed unless you ran it. Stop for my approval.
