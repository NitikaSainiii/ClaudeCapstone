---
name: verify-plant-shop
description: 'Runs the Leaf & Pot verification gate (lint, prettier, types, unit and integration tests, build, coverage, receipt check) and summarizes real results. Use after every implementation task and before code review or PR.'
---

# Verify plant shop

Run from the repository root, in order. Do not stop at the first failure; collect every result.

| # | Command | Pass criterion |
|---|---|---|
| 1 | `npm run lint` | No errors. List any warnings in the report |
| 2 | `npm run prettier:check` | "All matched files use Prettier code style!" |
| 3 | `npm run check-types` | Exit 0 |
| 4 | `npm test` | All unit tests pass |
| 5 | `npm run test:integration` | All pass. Skip only if `__tests__/integration/` has no tests yet, and say so |
| 6 | `npm run build` | Exit 0 and `build/server.js` exists. Skip only until `src/` exists, and say so |

**Full mode** (Step 7 and the PR) also:
- Run `npm run test:coverage:all`; report line and branch coverage for `src/**`. Target at least 90%.
- Confirm the receipt content-quality integration test passed in step 5: required fields present, total = unit price x quantity, no `undefined`/`NaN`/`null`/`[object Object]`, `Not Found` for missing optional fields, special characters escaped, no paths or secrets.
- Run `npm audit --audit-level=high`.

## Report format
- A table of each step with pass or fail and its key output line (test counts, coverage).
- For each failure: the command, the relevant output excerpt, and the likely cause.
- Never mark a step passed without running it. Never edit tests just to make them pass.
